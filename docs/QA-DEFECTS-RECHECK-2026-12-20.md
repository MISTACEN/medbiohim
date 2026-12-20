---
tags: [qa, prod, medbiohim, defects, recheck]
date: 2026-12-20
wave: 15
pack: 148
repo_head: 4806b3bd
updated: 2026-12-20 ночь, волна 18, pack-177 (статусы после волн 16–17)
source: docs/QA-DEFECTS-PROD-2026-12-07.md
---

# QA-DEFECTS-PROD-2026-12-07 — перепроверка 20.12.2026 (pack-148)

Проверка «что из прод-дефектов 07.12 ещё воспроизводимо» на `main` @ `4806b3bd`
(рабочее дерево грязное — 117 записей других паков, не трогалось). Только чтение:
код/контент/тесты + `SELECT` в прод-БД (node + pg, `DB_URL` из `.env.local`, без вывода
строки подключения) + read-only GET к прод-воркеру под QA-учёткой (пароль не печатался).
Ничего в коде, данных и прод-БД не менялось.

Критерии статуса в таблице: **закрыт** — фикс/тест/прод подтверждают; **открыт** —
симптом воспроизводится на `main`/проде; **неясно** — нужен внешний шаг/решение.

## Сводная таблица

| ID | суть | статус | доказательство (commit/test/код/прод) | что делать | в очередь? |
|---|---|---|---|---|---|
| QA-01 | `/materials/:id/file` → 404 при 200 на `file-url` | **закрыт** (`05f8ae88`, pack-154) — на проде проверить после деплоя | **Фикс:** `05f8ae88` — единый `resolveMaterialFileSource` (`workers/api/src/routes/materials/shared.ts:183`) для `file-url` и `/file`: `vuz:*/id:*` не путь → `available:false`, `candidates` 0, `SOURCE_KEY_UNRESOLVED`; `/file` → 404 `FILE_NOT_LINKED`; `external_url` только наш origin. Тесты: `materials-file-contract` 6/6 (проверено 20.12 ночь), `materials` 11/11, typecheck 0. Было на 20.12 дня: `file-url` 200 (`candidates_count: 6`, `available: true`), `file` → 404 `FILE_NOT_FOUND`; 47 материалов `vuz:*` без `external_url` → 404, 10 с `external_url` → 200 | ~~не считать `candidates_count` признаком наличия файла; либо проверять объект/`external_url`~~ — сделано; после деплоя воркера повторить `GET …/112cd8b2-…/file-url` → ожидается `available:false` | нет (закрыт; см. «Осталось») |
| QA-02 / B-251 | 404 аватара на всех страницах (Worker отставал от `main`) | **закрыт** | `d95a0d40` (19.12): `workers/api/src/routes/auth/03-me.ts:56` отдаёт `has_uploaded_avatar`. Живой прод `/api/v1/auth/me` 200: поле `has_uploaded_avatar: false`, `avatar_key` не отдаётся. Клиент не запрашивает файл при `false`: `src/components/layout/TopBar.tsx:36`, тест `topbar-avatar.test.tsx` | — | нет |
| QA-03 | потерянные α/β в вариантах (q54, q132, q138, q228–230, q257) | **закрыт** (`ab50ef5b`, pack-157) | `489b2517` (08.12) + `095ed0f8` (19.12): q54 «γ-глобулинов», q132/q138 «α-глобулина А», q228–q230 `β/α/α, β` — ок. **q257:** `ab50ef5b` (pack-157) → вариант «α, β-агглютинины» в `public/content/physiology/krov-endokrin.json`; `grep "содержащей ((" public/content/physiology/krov-endokrin.json` → 0; коллекция `physiology:krov-endokrin` переимпортирована в прод (`--apply`, updated 1, `updated_at` 2026-12-20 04:50:48+00); SELECT в прод-БД: строк с `содержащей ((` — 0, с `α, β-агглютинины` — 1 | — | нет |
| QA-04 | римская V → Y (IY/YII/YIII/IУ) | **закрыт** | `489b2517` (08.12), `public/content/physiology/krov-endokrin.json`; `grep -rno "IY\|YII\|YIII\|IУ" public/content/physiology/*.json` → пусто; q181 «IV плазменный фактор…» | — | нет |
| QA-05 | интерактивная «последовательность» недостижима | **закрыт** | `b212cd89` + `c2f16119` (07.12): банки разделены по занятиям, тесты занятия собираются из срезов; вход `src/components/physiology/PhysiologyPractice.tsx:597-600` («2 · Тесты занятия»). Механика: `src/lib/physiologyContent.ts:184`, `src/components/physiology/TestRunner.tsx:59-64`. Живой проклик прода 08.12 — `docs/QA-PHYSIOLOGY-CHEMISTRY-MAP-2026-12-08.md` §3.3 (q8/q9, счётчик «N из M», вердикты). Тесты: `TestRunner.test.tsx` 6/6 pass; эвристика находит 9 ordering-вопросов. Красный `lesson-tests-resolve.test.tsx` (см. «Осталось» п.2) — починен `917f5956` (20.12): мок отдаёт `content-collections` (`physiology:index/slug`), physiology 105/105 | — | нет |
| QA-06 | `/api/v1/profile` → 501 | **закрыт** (`12265105`, pack-164) — на проде проверить после деплоя | **Фикс:** `12265105` — `v1.all("/profile", …)` (`workers/api/src/index.ts:374`) отдаёт 404 `NOT_FOUND` до catch-all 501; тест `workers/api/test/qa06-profile-route.test.js` 5/5 (проверено 20.12 ночь). Было на 20.12 дня: живой прод `GET /api/v1/profile` → 501 `ROUTE_NOT_MIGRATED`; клиент маршрут не зовёт (профиль — `PATCH /settings/profile`, `src/lib/endpoints.ts:511`) | ~~решить: удалить/алиасить мёртвый маршрут или оставить~~ — маршрут отвечает 404 вместо 501; после деплоя `GET /api/v1/profile` → 404 | нет |
| QA-07 | CLS на `/study` (скелетоны 53→2664 px, `#day-goal` после `hub.ready`) | **закрыт** (правка — `75accf3b`, pack-156; `377124b2`; остаток QA-07b — `2059d18a`, pack-173, закрыт) | **Фикс:** `75accf3b` — `AgendaTimeline.tsx:146` скелетон `min-h-[360px]` + 3 строки; `DailyGoalCard.tsx:46` скелетон `min-h-[228px]`; `src/app/study/page.tsx` слот `#day-goal` в разметке всегда (loading — скелетон), study 118/118, tsc 0, design-contract 4/4. `377124b2` — `page.tsx` 205→200 строк (бюджет архитектуры). **QA-07b** (обнаружено verify-7: `MinuteSessionCard` без резерва ~122 px): `2059d18a` (pack-173) — `MinuteSessionCard.tsx:110` скелетон `min-h-[308px]` + `aria-busy`, слот `#minute-session` всегда в `page.tsx:100`; тесты `minute-session-card` + `study-loading-slots`; study 120/120 | ~~применить правку из QA-07 и перезамерить~~ — правка в `main`; **остаток:** повторный Lighthouse CLS-замер `/study` на проде (`perf:lighthouse`) | нет (замер — в «Осталось») |
| QA-08 | потеряны степени ×10¹²/×10⁹ | **закрыт** | `489b2517` (08.12): q85/q86 → `4-5,1×10¹² /л`, q166 → `×10⁹/л`/`×10¹² /л`; `grep "х1012\|х109\|х 109\|10 9/л"` по `public/content/physiology/*.json` → пусто. Мелочь: в q166 вариант «180 - 320 х 10⁹/л» (кириллическая `х` с пробелом) | опционально выровнять q166 | нет |
| QA-09 | нет `h1` на `/` и `/tests` | **закрыт** (`5deadfbe`, pack-155) | **Фикс:** `5deadfbe` — sr-only `h1` в SSR-ветке загрузки главной, `src/app/page.tsx:29` (`<h1 className="sr-only">Главная — Медбиохим</h1>`), только в loading-ветке (после гидрации — h1 из `HomeSignedOut`/`HomeHero`); тест `src/components/home/__tests__/home-page-h1.test.tsx`; tsc 0, a11y-landmarks 4/4, design-contract 4/4. `/tests`: `d64dcd73` (10.12), `src/app/tests/page.tsx:29` и `:40`, тест `tests-page-h1.test.tsx` 2/2 | — | нет |
| QA-10 | текст вопросов: обрезки, вклейки, пунктуация | **закрыт** (`ab50ef5b`, pack-157) | **Фикс:** `ab50ef5b` — `krov-endokrin.json` 22 правки: OCR-мусор 19 строк (q29, 44, 77, 78, 80, 84, 89, 110, 117, 120, 137, 145, 147, 153, 162, 165, 209, 234, 253) + эндокринология q2/q4/q42/q53 (q79 без дефекта); JSON ok, physiology-content 30/30, portal-content 11/11; коллекция `physiology:krov-endokrin` переимпортирована в прод (`--apply`, updated 1) | — | нет |
| QA-11 | у студента без группы вкладка «Тесты» пустая (гипотеза) | **закрыт / опровергнут** | `docs/QA-PHYSIOLOGY-CHEMISTRY-MAP-2026-12-08.md` §1: гейт только по `specialty_slug` (`workers/api/src/routes/tests/shared.ts:88-117`); у `physiology`/`chemistry_*` `specialty_slug = NULL` → доступны всем авторизованным; у QA-учётки группа «МБХ 201» есть; на живом API 72 теста физиологии, `TestsHub` — 49 банков / 2887 вопросов | — | нет |
| QA-12 / B-252 | `test:e2e:pages` красный из-за Vercel bot-protection (403) | **открыт / blocked** (BL-5 — `BLOCKED`, pack-83; не менялся) | `docs/QA-E2E-PAGES-2026-12-20.md`: 20.12 с этого хоста 403 не воспроизводится (17 маршрутов + `/login` → 200, challenge нет), но 07.12 был; `scripts/e2e-live-pages.mjs:51` не отличает 403-challenge от ошибки, нет bypass-заголовка, нет headless-shell на машине (Playwright 1.64.1 без `chromium_headless_shell-1248`); нужны креды `E2E_EMAIL/PASSWORD` | решение владельца: стенд без защиты (`E2E_BASE`) или `VERCEL_AUTOMATION_BYPASS_SECRET` + правка скрипта (3 части в доке) | **да, внешний (владелец Vercel + QA)** |

Связи: B-251 ≡ QA-02, B-252 ≡ QA-12. Соседние P-54/P-113 (из `docs/LOGS-PROBLEMS-2026-11-26.md:4652`):
закрыты 28.11 (503 → честный 404, добавлен фолбэк на `external_url`) — **already-done**; остаточный
404 «при живом `external_url`» — это уже QA-01.

### Обновление 20.12 ночь (волна 18, pack-177): что закрыто волнами 16–17

Статусы в таблице выше обновлены по `git log` / коду / тестам / прод-БД (20.12, 16:05 RTZ,
`main` @ `e16f4235`). Все коммиты — в `main`; прод-проверка после деплоя воркера/фронта
остаётся за координатором (доступ к деплою у детей закрыт).

| ID | что закрыло | тест / проверка (20.12 ночь) | прод-статус |
|---|---|---|---|
| QA-01 | `05f8ae88` (pack-154): `resolveMaterialFileSource` (`materials/shared.ts:183`) — `vuz:*/id:*` не путь | `node --test workers/api/test/materials-file-contract.test.js` → 6/6 pass | после деплоя: `GET …/112cd8b2-…/file-url` → `available:false`, `SOURCE_KEY_UNRESOLVED` |
| QA-03 | `ab50ef5b` (pack-157): q257 → «α, β-агглютинины» | `grep "содержащей ((" public/content/physiology/krov-endokrin.json` → 0; `grep -c "агглютинины"` → 38 | прод-БД (`content_collection_items`, `physiology:krov-endokrin`): `содержащей ((` — 0, `α, β-агглютинины` — 1; `updated_at` 2026-12-20 04:50:48+00 |
| QA-06 | `12265105` (pack-164): `v1.all("/profile")` → 404 `NOT_FOUND` (`workers/api/src/index.ts:374`) | `node --test workers/api/test/qa06-profile-route.test.js` → 5/5 pass | после деплоя: `GET /api/v1/profile` → 404 |
| QA-07 | `75accf3b` (pack-156) + `377124b2` (бюджет строк `study/page.tsx`); остаток **QA-07b** (`MinuteSessionCard`) — `2059d18a` (pack-173) | код: `AgendaTimeline.tsx:146` `min-h-[360px]`, `DailyGoalCard.tsx:46` `min-h-[228px]`, `MinuteSessionCard.tsx:110` `min-h-[308px]`, слоты `#day-goal`/`#minute-session` в `study/page.tsx:97,100`; study 120/120, fitness 6/6, design 4/4 (паки) | **ещё нужен** повторный Lighthouse CLS-замер `/study` на проде |
| QA-09 | `5deadfbe` (pack-155): sr-only `h1` в loading-ветке `src/app/page.tsx:29` | тест `src/components/home/__tests__/home-page-h1.test.tsx` (пак: SSR 1 h1 в любом состоянии), a11y-landmarks 4/4 | — |
| QA-10 | `ab50ef5b` (pack-157): 19 OCR-строк + эндокринология q2/q4/q42/q53 | physiology-content 30/30, portal-content 11/11 (пак) | коллекция `physiology:krov-endokrin` переимпортирована в прод (`--apply`, updated 1) |

QA-12 / BL-5 — **без изменений: открыт** (`BL-5` в `TASK_QUEUE` — `BLOCKED`, pack-83:
403 Vercel на `test:e2e:pages` 20.12 не воспроизводится, нужен выбор владельца —
`E2E_BASE` без защиты / `VERCEL_AUTOMATION_BYPASS_SECRET` / отдельный домен;
подробности `docs/QA-E2E-PAGES-2026-12-20.md`).

## Детали по открытым (топ-7)

> Снимок 20.12 дня (pack-148): ниже — состояние на момент проверки. QA-01, QA-03, QA-06,
> QA-07, QA-09, QA-10 закрыты вечером того же дня (см. «Обновление 20.12 ночь» выше);
> из открытых актуален только QA-12.

### QA-01 — `/file` 404 при живом `file-url` (живой прод, 20.12)
- `GET /api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file-url` → **200**,
  `object_key: "vuz:99_НЕРАЗОБРАННОЕ_формулы.txt"`, `candidates_count: 6`, `available: true`;
- `GET /api/v1/materials/112cd8b2-…/file` → **404** `FILE_NOT_FOUND`
  «Файл не найден ни в Upstash Blob, ни в исходном хранилище.»
- Причина: `workers/api/src/routes/materials/shared.ts:139` (`resolveSourceMeta`) возвращает
  `sourcePath: key` даже для не-путевых `source_key`; `materialSourceCandidateKeys`
  (`shared.ts:51-96`) строит из него 6 вариантов `vuz:…`; `02-file.ts:69` считает
  `available: candidates.length > 0`, а `02-file.ts:82-180` честно не находит ни одного объекта
  в Blob/Storage и отдаёт 404. В прод-БД: 531 published-материал, `file_id` не заполнен ни у
  одного; 47 материалов с неразрешимым `source_key` (`vuz:*`) и без `external_url` — все дают
  этот симптом. 10 материалов с `external_url` (атласы, `histology-library:*`/`vuz-library:*`)
  отдают **200** (проверено `HEAD` на `e07970e7-…`).

### QA-03 — остался один вариант
`public/content/physiology/krov-endokrin.json`, вопрос 257: `"сыворотки, содержащей (( – агглютинины"`.
Остальные из списка (q54, q132, q138, q228–230) исправлены.

### QA-06 — 501 воспроизводится, клиент не зовёт
Живой запрос → 501 `ROUTE_NOT_MIGRATED` («This endpoint has not been migrated to Cloudflare
Workers yet.»). В `src/` нет обращений к `/api/v1/profile`; используется `/settings/profile`.

### QA-07 — правка из реестра не применена
`AgendaTimeline.tsx:142-147` (скелетон без `min-h`), `study/page.tsx:99-101` (`#day-goal`
только при `hub.ready`), `DailyGoalCard.tsx:45-58` (скелетон без фиксированной высоты).
Нужен повторный замер после правки.

### QA-09 — `/tests` закрыт, `/` остался
SSR `/` (guest, без JS) → 0 `<h1>`; SSR `/tests` → `<h1 class="sr-only">` есть.
После гидрации на `/` h1 появляется (HomeSignedOut/HomeHero), но статический обход (как в
отчёте 07.12) `/` по-прежнему видит страницу без h1.

### QA-10 — контент не чинился
См. список q-номеров в таблице; строки проверены в JSON. Отдельного контракт-теста на эти
строки нет.

### QA-12 — проверка 20.12 не воспроизводит 403
Подробности и предлагаемая правка — `docs/QA-E2E-PAGES-2026-12-20.md` §«Факт-проверка».

## Осталось / наблюдения

1. ~~В очередь (по убыванию): QA-01 (P1…), QA-03 q257, QA-07 (P2), QA-09 `/`, QA-10 (P3),
   QA-06, QA-12~~ — **обновлено 20.12 ночь (pack-177):** QA-01, QA-03, QA-06, QA-07 (+QA-07b),
   QA-09, QA-10 закрыты (см. таблицу выше и «Обновление 20.12 ночь»). Осталось:
   - **QA-12 / BL-5** — открыт, заблокирован на решении владельца Vercel (`BLOCKED`, pack-83);
   - **QA-07** — повторный Lighthouse CLS-замер `/study` на проде после деплоя (`perf:lighthouse`);
   - **QA-01, QA-06** — подтвердить на живом проде после деплоя воркера (`file-url` → `available:false`;
     `GET /api/v1/profile` → 404).
2. **Попутно:** `npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx`
   на HEAD 4806b3bd **красный** — тест падает по таймауту, компонент рендерит «Нет связи с
   сервером» (стаб `fetch` в тесте не срабатывает). Это не дефект QA-05 (механика покрыта
   `TestRunner.test.tsx` 6/6), но тест-страж среза тестов занятия сейчас не зелёный.
   — **починено `917f5956` (20.12, MIGRATE-15 W1):** мок отдаёт `content-collections`
   (`physiology:index`/`slug`), physiology 105/105.
3. Рабочее дерево: 117 изменённых/новых путей других паков — не читались как «свои»,
   ничего не трогалось; отчёт создан только этим файлом.
4. Прод-проба: вход QA-учёткой через Supabase password grant (креды из `.env.local`,
   не печатались), далее только GET; в БД — только `SELECT` (`materials/files/subjects/content_sources`).

## Как воспроизвести

```bash
# 1. Контент (QA-03/04/08/10)
grep -rno "IY\|YII\|YIII\|IУ\|(( – агглютинины\|х1012\|132-164 г/\|агранулоциы" public/content/physiology/*.json

# 2. Тесты точечно
npx vitest run src/components/test-prep/__tests__/tests-page-h1.test.tsx   # 2/2
npx vitest run src/components/physiology/__tests__/TestRunner.test.tsx    # 6/6
npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx  # красный (см. п.2)

# 3. Живой прод (под QA-сессией, read-only GET)
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/auth/me       # has_uploaded_avatar: false
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/profile       # 20.12 дня: 501 ROUTE_NOT_MIGRATED; после деплоя 12265105 → 404 NOT_FOUND
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file-url  # 20.12 дня: 200; после деплоя 05f8ae88 → available:false, SOURCE_KEY_UNRESOLVED
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file      # 20.12 дня: 404 FILE_NOT_FOUND; после деплоя → 404 FILE_NOT_LINKED
```
