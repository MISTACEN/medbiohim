# PdfMentor: чек-лист включения и решение по 152-ФЗ (Ф7-05)

**Дата:** 2026-12-07 · **Base:** `main @ 6ebc7dc1` · **Статус:** предложение, решение за владельцем.
**Связанные документы:** `docs/architecture/MEDBIOHIM_PDFMENTOR_API_CONTRACT.md` (v1.2),
`docs/architecture/MEDBIOHIM_PDFMENTOR_MIGRATION_PLAN.md`, `docs/HANDOFF-MEDBIOHIM-PDFMENTOR-2026-11-21.md` §8,
`docs/SITE-NERVES-2026-11-27.md` (P-194, P-196), `docs/CONSOLIDATED-STATE-2026-11-27.md` (P-198).

Документ отвечает на четыре вопроса: что уже сделано в коде, как включить по шагам, что происходит
при выключенном флаге и какие данные уходят наружу. Раздел 6 — про 152-ФЗ и варианты.

---

## 1. Что включено сейчас

Код на `main` полный, но мост закрыт конфигурацией, а не отсутствием кода:

| Условие в коде | Файл:строка | Следствие |
| --- | --- | --- |
| `enabled = Boolean(mentorUrl) && MENTOR_ENABLED !== "0"` | `workers/api/src/routes/mentor/index.ts:50` | `/mentor/config` отдаёт `enabled:false`, пока нет `PDFMENTOR_URL` |
| `if (c.env.MENTOR_ENABLED === "0") → 503` | `index.ts:74` (`/sso`), `index.ts:162` (`/sso/exchange`) | выключатель гасит и SSO, и обмен кода |
| то же для документов | `documents.ts:167`, `documents.ts:245` | чтение файла и проверка прав закрыты |
| то же для результатов | `results.ts:113` | приём результатов закрыт |
| `if (!secret) return { ok:false, reason:"unconfigured" }` | `model.ts:125` | без `BRIDGE_SECRET` любой HMAC-вызов = 401 |

Фактическое состояние production по отчётам (свежих живых проверок в этой сессии не было —
доступа к Cloudflare нет):

- `MENTOR_ENABLED=0` задан на Worker `medbiohim-api`, `/mentor/config` → `enabled:false`,
  `POST /mentor/sso` → 503 — проверено 2026-11-22 (`HANDOFF…` §8, M2).
- `BRIDGE_SECRET` и `PDFMENTOR_URL` **не заданы** (там же). `MENTOR_ENABLED` в `workers/api/wrangler.toml`
  отсутствует — значит в репозитории флаг в положении «включено», и прод держится на переменной в Cloudflare.
  Это ровно то расхождение, из которого вырос P-196.

Замечание по коду: комментарий `index.ts:73` («гасит только кнопку и документы, а вход продолжает работать»)
устарел — строки 74–77 гасят и `/sso`. Комментарий остался от отчёта P-194 до правки; путает при чтении,
но поведение верное.

---

## 2. Чек-лист включения

Порядок обязателен: миграции → секреты Worker → проверка версии Worker → сторона PdfMentor → фронт → смоук.
Все шаги, кроме доступа к Cloudflare и Supabase, выполняются на `main` без изменений кода.

### Шаг 0. Зафиксировать исходное состояние (5 минут)

```bash
curl -s https://medbiohim.vercel.app/api/v1/mentor/config -H "Authorization: Bearer <token>"
```

Ожидаемо сейчас: `{"ok":true,"data":{"enabled":false,"mentor_url":null,"bridge_signed":false}}`.
Если `bridge_signed:true` — секрет уже задан кем-то, и мост ближе к включению, чем в отчётах: дальше
сверять с владельцем, а не включать.

### Шаг 1. Миграции (10 минут, нужен доступ к Supabase)

Нужны две таблицы, обе аддитивные:

| Файл | Таблица | Статус по отчётам |
| --- | --- | --- |
| `database/migrations/20261120_bridge_document_reads.sql` | `bridge_document_reads` | применена 2026-11-21/22 (M1) |
| `database/migrations/20261123_bridge_document_results.sql` | `bridge_document_results` | **на 2026-11-27 не была применена** (P-198) |

Проверка (read-only):

```sql
select to_regclass('public.bridge_document_reads')   as reads,
       to_regclass('public.bridge_document_results') as results;
```

Оба значения не `NULL` — идём дальше. `results` = `NULL` — применить `20261123_bridge_document_results.sql`
(создаёт таблицу, индексы, включает RLS, делает `revoke all` у `anon`/`authenticated`), затем повторить
запрос. Без этой таблицы `POST /mentor/results` на каждом пуше отвечает 503 `DB_UNAVAILABLE`
(`results.ts:180-196`) — PdfMentor будет бесконечно повторять из очереди.

### Шаг 2. Секреты Worker (10 минут, Cloudflare)

Значения создаются на месте и никуда не копируются — ни в репозиторий, ни в отчёт, ни в чат.

```bash
cd workers/api
# 32+ байта; тот же секрет должен лежать в PdfMentor
openssl rand -hex 32 | npx wrangler secret put BRIDGE_SECRET --name medbiohim-api
npx wrangler secret put PDFMENTOR_URL --name medbiohim-api   # https-origin, без пути и слэша на конце
```

`PDFMENTOR_URL` проходит через `normalizeMentorUrl` (`model.ts:44-57`): допускается только `https`, либо
`http` для `localhost`/`127.0.0.1`/`[::1]`; логин/пароль в URL запрещены; путь срезается до `origin`.
Если адрес не проходит проверку, `config` вернёт `enabled:false` **без ошибки** — это самая частая
причина «секрет задал, а не работает».

Снять выключатель: удалить переменную `MENTOR_ENABLED` из Cloudflare (или поставить `1`).
Порядок «сначала секреты, потом снять флаг» важен: при обратном порядке `/config` на короткое время
покажет `enabled:true` при `bridge_signed:false`, и вход будет падать на 401 у PdfMentor.

### Шаг 3. Проверить, что версия Worker подхватила конфигурацию

Изменение секретов (`wrangler secret put`) применяется к работающему Worker без отдельного `deploy`:
wrangler сам создаёт новую версию скрипта. Переменные, заданные в панели Cloudflare (`[vars]`/Variables),
применяются **новой версией** — если после снятия `MENTOR_ENABLED` флаг остался, нужен деплой:

```bash
# вариант без push в main: workflow deploy-medbiohim-api.yml, workflow_dispatch
# либо maintainer: cd workers/api && npx wrangler deploy
```

Критерий шага: `GET /api/v1/mentor/config` → `enabled:true`, `bridge_signed:true`, `mentor_url` = ожидаемый origin.

### Шаг 4. Сторона PdfMentor (вне этого репозитория)

1. `MEDBIOHIM_BRIDGE_URL` — origin MEDBIOHIM **без слэша**. Важно: указывать адрес Worker
   (`https://medbiohim-api.ryazansevegor.workers.dev`), а не сайт. Сайт-прокси вырезает заголовки
   `x-bridge-timestamp`/`x-bridge-signature` (allowlist в `src/app/api/v1/[...path]/route.ts:86`) и
   буферизует ответ целиком (`:136`), поэтому чтение через Vercel = 401 и память под размер файла.
2. Тот же `BRIDGE_SECRET`, что в шаге 2.
3. `POST {MEDBIOHIM_BRIDGE_URL}/api/v1/mentor/sso/exchange` — подпись `hex(HMAC-SHA256(secret, "<ts>.<code>"))`,
   заголовки `x-bridge-timestamp`, `x-bridge-signature`, `x-bridge-client: pdfmentor`.
4. Приём формы `POST /login/sso` с полями `code`, `intent` — адрес берётся из `form_action`, который отдаёт
   `/mentor/sso` (`index.ts:146`), а не хардкодится.

Если PdfMentor отвечает 503 `MENTOR_NOT_CONFIGURED` — не задан `PDFMENTOR_URL`; 401 — расхождение секретов
или часов больше 120 с (`model.ts:132`).

### Шаг 5. Фронтенд

Деплой не нужен: страницы `/mentor` и `/mentor/lecture/[materialId]` уже на `main`, кнопки появляются
сами при `config.enabled === true` (`src/app/mentor/page.tsx:62`). Проверить, что в проде та же сборка,
где эти страницы есть (пункт «PdfMentor» в сайдбаре, `Sidebar.tsx:34`).

### Шаг 6. Смоук (15 минут, под своей учётной записью)

1. `/mentor` → кнопка «Открыть PdfMentor» → переход на домен PdfMentor, в URL **нет** `code`.
2. `/mentor/lecture/<id материала>` → «Открыть PdfMentor» → тот же аккаунт, повторной регистрации нет.
3. В логах Worker: `[mentor:sso] issued` с `requestId` и `intent` — кода в строке нет (`index.ts:135`).
4. Повторный обмен того же кода → 401 `NOT_FOUND` (код одноразовый, `store.ts` `getdel`).
5. Если включён контент (см. §6): чтение файла → в `bridge_document_reads` появилась строка `allowed`
   с `bytes`; отзыв группы → следующее чтение `forbidden`/403 без нового входа.

### Откат

`MENTOR_ENABLED=0` + проверка `/mentor/config` → `enabled:false`; `/mentor/sso` → 503.
Ни секреты, ни таблицы удалять не нужно. Отдельный деплой для отката не требуется, если флаг задан
секретом; если переменной панели — применяется новая версия (шаг 3).

---

## 3. Что происходит при выключенном флаге (сейчас)

| Маршрут | Ответ | Что видит пользователь |
| --- | --- | --- |
| `GET /mentor/config` | 200, `enabled:false`, `mentor_url:null` | на `/mentor` блок «PdfMentor пока не открыт в этом окружении», кнопок нет (`page.tsx:86-98`) |
| `POST /mentor/sso` | 503 `MENTOR_DISABLED` | кнопки нет, вызвать можно только руками |
| `POST /mentor/sso/exchange` | 503 `MENTOR_DISABLED` | PdfMentor получает 503 и не логинит |
| `POST /mentor/documents/access` | 503 `MENTOR_DISABLED` | — |
| `GET /mentor/documents/:id/content` | 503 `MENTOR_DISABLED` | — |
| `POST /mentor/results` | 503 `MENTOR_DISABLED` | PdfMentor повторяет из очереди |
| остальной API (`/materials`, `/tests`, `/trainers`, …) | без изменений | сайт работает полностью; читалка `/reader?material=…` остаётся основной |

Плюс к этому: без `BRIDGE_SECRET` те же HMAC-маршруты отдают 401 `UNAUTHORIZED` (`model.ts:125`),
то есть защита двухслойная — флаг и секрет. Содержимое файлов при выключенном флаге не покидает
MEDBIOHIM ни по одному пути: единственный выход байтов — `documents.ts:298`, и он за флагом.

---

## 4. Какие данные уходят и где это в коде

Три разных потока, их нельзя смешивать.

### 4.1. Личность (SSO) — MEDBIOHIM → PdfMentor

`workers/api/src/routes/mentor/index.ts:210-223` возвращает PdfMentor: `user_id`, `email`,
`email_verified`, `name`, `intent`, `expires_at`. Это персональные данные; `email_verified`
существует ровно для того, чтобы PdfMentor склеивал аккаунты только по подтверждённому адресу.
Код одноразовый, 60 с (`model.ts:11`), в query и в лог не попадает (`index.ts:135`).

### 4.2. Содержимое документа — MEDBIOHIM → PdfMentor (единственный путь байтов)

| Точка | Файл:строка | Что именно |
| --- | --- | --- |
| Проверка прав и метаданные | `workers/api/src/routes/mentor/documents.ts:165-240` | `name` (`files.original_name`), `mime_type`, `size_bytes`, `checksum` (`sha256`), `content_url` — **без байтов** |
| Маршрут потока | `documents.ts:243` | `GET /mentor/documents/:id/content?user_id=…` |
| Чтение из хранилища | `documents.ts:296` | `getStorageBackend(env).get(object_key)` |
| **Отдача байтов наружу** | `documents.ts:298-306` | `new Response(object.body, …)`, `Cache-Control: private, no-store` |
| Аудит чтения | `documents.ts:149-162` (`insert` на `:155`) | `file_id`, `user_id`, `outcome`, `bytes` — след, не содержимое |
| Сборщик URL на клиенте | `src/lib/endpoints.ts:385`, `:387` | `endpoints.mentor.documentAccess/content` — в `src/` нет вызовов, кроме самого объявления |
| Сайт-прокси (если пойдут через Vercel) | `src/app/api/v1/[...path]/route.ts:86`, `:136`, `:149` | HMAC-заголовки не форвардятся; тело буферизуется целиком |
| SSO из браузера | `src/lib/mentor-sso.ts:28-47` | уходят только `code` и `intent`, содержимого нет |
| Карточка материала | `src/app/mentor/lecture/[materialId]/page.tsx:140-162` | только вход в среду и ссылка в читалку; файл не передаётся |

Обратный поток содержимого — `workers/api/src/routes/mentor/results.ts:111-220`: PdfMentor присылает
`fragments[].text` (до 4000 символов × 5000), `pages`, `route`; всё это пишется в
`bridge_document_results` (`:180-190`). То есть текст документа **возвращается** в MEDBIOHIM и хранится
в `jsonb` — это тоже обработка содержимого, а не только «получение результата».

### 4.3. Учебный контекст

`POST /mentor/context` (`index.ts:230-257`) — маршрут MEDBIOHIM для авторизованного пользователя:
предмет, тема, `weak_concepts`, `learning_goal`. Наружу сам по себе не ходит; передача в PdfMentor
возможна только если её сделает клиент, а в `src/` такого вызова нет.

**Вывод по фактам:** сегодня ни один байт документа не уходит — мешает флаг и отсутствие секретов.
Но включение не требует ни строчки кода: достаточно двух секретов (P-196). Это и есть главный риск.

---

## 5. Тестовый стенд: SSO без реального PdfMentor

Цель — проверить контракт (форма, подпись, одноразовость, отсутствие кода в URL), не поднимая PdfMentor.

### 5.1. Worker локально

`workers/api/.dev.vars` (файл в `.gitignore`, `workers/api/.gitignore:4`; значения — сгенерированные,
не прод-секреты):

```
BRIDGE_SECRET=dev-only-secret-please-rotate-0000000000
PDFMENTOR_URL=http://127.0.0.1:9099
APP_ENV=development
MENTOR_ENABLED=1
SUPABASE_URL=<тот же, что в .env.local>
SUPABASE_ANON_KEY=<...>
SUPABASE_SERVICE_ROLE_KEY=<...>
UPSTASH_REDIS_REST_URL=<...>
UPSTASH_REDIS_REST_TOKEN=<...>
```

```bash
cd workers/api && npx wrangler dev --port 8787
```

`APP_ENV=development` важен: без Redis код живёт в памяти изолята, и `index.ts:124` не отдаёт 503 —
стенд работает без Upstash.

### 5.2. Заглушка PdfMentor (60 строк, вне репозитория)

Пишется в скретч-каталог, принимает форму, сама подписывает обмен и печатает личность:

```js
// sso-stub.mjs — node sso-stub.mjs
import { createHmac } from "node:crypto";
import http from "node:http";
const SECRET = process.env.BRIDGE_SECRET;
const API = "http://127.0.0.1:8787/api/v1/mentor";

http.createServer(async (req, res) => {
  if (req.method !== "POST" || req.url !== "/login/sso") { res.writeHead(404).end(); return; }
  let body = "";
  for await (const chunk of req) body += chunk;
  const form = new URLSearchParams(body);           // code, intent
  const code = form.get("code") || "";
  const ts = Math.floor(Date.now() / 1000);
  const signature = createHmac("sha256", SECRET).update(`${ts}.${code}`).digest("hex");
  const exchange = await fetch(`${API}/sso/exchange`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-bridge-client": "pdfmentor",
      "x-bridge-timestamp": String(ts),
      "x-bridge-signature": signature,
    },
    body: JSON.stringify({ code }),
  });
  console.log("exchange:", exchange.status, await exchange.text());
  res.writeHead(200, { "content-type": "text/plain" }).end("ok");
}).listen(9099, "127.0.0.1");
```

### 5.3. Прогон

1. Войти на локальный фронт (или взять access token из вкладки Network авторизованной сессии).
2. `POST /api/v1/mentor/config` → `enabled:true`, `bridge_signed:true`.
3. `POST /api/v1/mentor/sso` `{"intent":"login"}` → `code`, `form_action: http://127.0.0.1:9099/login/sso`.
4. Открыть страницу, которая отправляет форму, либо повторить форму `curl`-ом:
   `curl -X POST http://127.0.0.1:9099/login/sso -d "code=<code>&intent=login"`.
5. В консоли заглушки — `200` и JSON с `user_id`/`email`/`name`; это доказывает, что подпись и хранилище кода работают.
6. Повторить шаг 4 с тем же кодом → `401 NOT_FOUND` (одноразовость).
7. Подменить `BRIDGE_SECRET` в заглушке → `401 UNAUTHORIZED` (подпись проверяется до расходования кода).
8. `MENTOR_ENABLED=0` в `.dev.vars`, перезапуск → `/config` `enabled:false`, `/sso` 503.
9. Проверить, что в логах Worker нет строки с кодом (только `requestId` и `intent`).

### 5.4. Проверка Document Bridge без PdfMentor

```bash
TS=$(date +%s); FILE=<uuid>; USER=<uuid>
SIG=$(node -e "console.log(require('crypto').createHmac('sha256','dev-only-secret-please-rotate-0000000000').update('$TS.document:$FILE:$USER').digest('hex'))")
curl -s -o /tmp/out.bin -D- "http://127.0.0.1:8787/api/v1/mentor/documents/$FILE/content?user_id=$USER" \
  -H "x-bridge-timestamp: $TS" -H "x-bridge-signature: $SIG"
sha256sum /tmp/out.bin   # сверить с files.sha256
```

Ожидаемо: `200`, `Content-Type` из `mime_type`, sha256 совпадает, в `bridge_document_reads` строка
`allowed` с `bytes`. Чужой файл (`users/<другой id>/…`) — `403 FORBIDDEN`; без подписи — `401`.

**Ограничение стенда:** он проверяет MEDBIOHIM-сторону. Настоящий PdfMentor (свои `external_sources`,
внутренняя авторизация, выдача `code` формой) так не проверяется — это остаётся приёмкой на их стороне.

---

## 6. 152-ФЗ

### 6.1. Что именно передаётся

| Категория | Состав | Направление | Персональные данные? |
| --- | --- | --- | --- |
| Личность | `user_id` (uuid), `email`, `email_verified`, `name` | MEDBIOHIM → PdfMentor, сервер-сервер | да, напрямую |
| Метаданные файла | имя файла, mime, размер, sha256 | MEDBIOHIM → PdfMentor | имя файла — вероятно (может содержать ФИО, группу, номер зачётки) |
| Содержимое файла | байты любого формата из `users/<id>/…` и `histology/…` | MEDBIOHIM → PdfMentor | зависит от файла; личные загрузки студентов — почти наверняка |
| Результат обработки | цитаты (`fragments[].text`, до 4000 симв.), страницы, маршрут обучения | PdfMentor → MEDBIOHIM, хранение в `bridge_document_results` | производные от содержимого |
| Аудит | `file_id`, `user_id`, `outcome`, `bytes`, время | внутри MEDBIOHIM | да (факт чтения чужих файлов) |

### 6.2. Почему это риск, а не формальность

1. **Наружу уходит не агрегат, а документ.** `files` — это личная библиотека (`users/<uuid>/…`), а
   `documents.ts:61` пускает в бридж и её, и общий `histology/`. Значит в PdfMentor может уехать
   конспект студента, скан зачётки, чужая методичка с ФИО.
2. **Обработчик — другой оператор.** `MEDBIOHIM_PDFMENTOR_TARGET_ARCHITECTURE.md:94` фиксирует, что
   PdfMentor «документирует хранение и обработку данных в РФ». Это заявление в документе, а не договор
   поручения обработки (ст. 6 ч. 3 152-ФЗ), и не подтверждение региона размещения. Пока это так,
   проверять нечего.
3. **Нет основания обработки в интерфейсе.** Согласия на передачу документов третьей стороне нет
   ни в `/mentor`, ни в загрузке файлов; нет и уведомления, что документ уйдёт из MEDBIOHIM.
4. **Нет удаления и срока хранения.** В контракте нет ни `delete`, ни TTL: после отзыва файла в MEDBIOHIM
   `bridge_document_results` продолжает хранить цитаты, а копия в PdfMentor остаётся.
5. **Включается конфигом, а не решением.** Ни `APP_ENV`, ни отдельного флага содержимого в коде нет —
   P-196. Достаточно завести два секрета, и передача начнётся в production без записи о решении
   и без ревью кода.
6. **Трансграничность неизвестна.** Vercel/Cloudflare/Supabase — вне РФ; куда именно попадает копия
   документа у PdfMentor, из репозитория не определяется. При трансграничной передаче нужен отдельный
   режим уведомления РКН, которого нет.

### 6.3. Варианты и цена

| Вариант | Что делаем | Цена | Что остаётся нерешённым |
| --- | --- | --- | --- |
| **A. Только SSO, без содержимого** | разделить флаг: `MENTOR_ENABLED` — вход, новый `MENTOR_CONTENT_ENABLED` (по умолчанию `0`) — документы и результаты; в Prod включить только вход | 2–3 ч кода в `workers/api/src/routes/mentor/{documents,results}.ts` + тест, деплой Worker, без миграций | PdfMentor не может открыть документ — остаётся внешняя среда; Ф7-05 закрывается частично |
| **B. Содержимое только общих файлов** | в `loadAccessibleFile` пускать в контент только `object_key.startsWith("histology/")`, личные `users/<id>/` в PdfMentor не уходят никогда | 3–4 ч (условие в `documents.ts:119-124`, тест на два кейса) + A как база | учебный файл тоже может содержать персональные данные — нужен ручной контроль загрузок в `histology/` |
| **C. Анонимизация** | не отправлять `email`/`name`; отдавать обезличенное имя файла (`sha256.pdf`), не отдавать `original_name` | 4–6 ч + правки на стороне PdfMentor (иначе их логи получат ФИО) | содержимое всё равно идентифицирует; даёт ложное чувство защиты, а PdfMentor теряет осмысленные имена |
| **D. Только dev** | оставить production выключенным, гонять мост между локальными инстансами | 0 ч (уже так) | Ф7-05 не закрывается, PdfMentor-приёмка не сделана |

### 6.4. Рекомендация

**Делать A сейчас, B — после письменного подтверждения от PdfMentor, C — не делать, D — как страховка.**

Обоснование по коду, а не по общим соображениям:

- Вход (SSO) передаёт `email`/`name`, но это ровно те данные, которые уже лежат в MEDBIOHIM, и они
  нужны только для склейки аккаунтов; риск здесь меньше, чем у документа.
- Содержимое — единственный поток, который нельзя отозвать: в контракте нет удаления, а
  `bridge_document_results` хранит цитаты бессрочно. Пока этого нет, включать передачу файлов нельзя.
- Разделение флага — 2–3 часа и полностью в границах `workers/api/src/routes/mentor/*`. Это дешевле,
  чем любая юридическая работа, и снимает главный риск: «включили секрет — включилась передача».
- `histology/` как единственный разрешённый префикс (вариант B) использует различие, которое в коде уже
  есть (`documents.ts:60-62`), и не требует новой таблицы или нового согласия на личные файлы.

Что должно быть на бумаге до варианта B (запросить у PdfMentor, 1 экран текста):
регион хранения и обработки; срок хранения оригинала и производных; механика удаления по запросу;
кто оператор, кто обработчик; есть ли поручение обработки по ст. 6 152-ФЗ.

---

## 7. Что нужно от владельца

Объём интеграции (что входит) уже предложен отдельно — `DEC-08` (SSO, контекст, чтение документа,
приём результатов). Этот документ не пересматривает объём: он отвечает на вопросы «в каком порядке
включать» и «чем закрыть 152-ФЗ». Разница только в порядке — Document Bridge предлагается включать
вторым шагом, за отдельным флагом, потому что сейчас один `BRIDGE_SECRET` включает и вход, и выгрузку.

1. **Выбрать режим**: A (вход без содержимого) — рекомендация; D (только dev) — если приёмки нет;
   B — только вместе с письменным подтверждением от PdfMentor.
2. **Разрешить работы шага 1–2** (миграция `20261123`, два секрета) — это изменение production-конфигурации,
   без отдельного разрешения не выполняется.
3. **Подтвердить, что `bridge_document_reads` можно хранить бессрочно** (или задать срок) — таблица
   копит `user_id` + `file_id` по каждому чтению.
4. **Назвать ответственного за 152-ФЗ**: кто читает подтверждение от PdfMentor и принимает решение по B.
5. **Разрешить правку «флаг содержимого»** (вариант A) как отдельную задачу, если выбран не D.

---

## 8. Не проверено в этой сессии

- Реальные значения секретов прода (доступа к Cloudflare нет) и текущий ответ `/mentor/config` —
  только по отчётам от 2026-11-22/27.
- Наличие `bridge_document_results` в проде после 2026-11-27 — нужен read-only запрос (шаг 1).
- Живой SSO с настоящим PdfMentor и открытие внешнего документа — не выполнялись.
- Поведение стенда §5 в этой среде не запускалось (`wrangler dev` требует зависимостей и портов);
  команды приведены как проверяемая инструкция, а не как доказанный результат.
