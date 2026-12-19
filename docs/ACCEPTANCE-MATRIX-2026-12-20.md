# Матрица приёмки на двух хостах — 20.12.2026 (BL-7)

Пак `pack-101` (перевыпуск `pack-98`), волна 12. Только чтение: GET/HEAD-пробы без входа
и без секретов; пароли/токены не использовались и не печатались, в БД ничего не
записывалось, код/скрипты/`package.json` не менялись.

- Репозиторий: `medbiohim-main`, ветка `main`; `git rev-parse HEAD` в момент прогона —
  `bf530aba64e629cdae9730898b38ba8d26d0d1d2`; `git status --short` — чисто (чужих правок
  в дереве на момент старта не было).
- Хосты (оба обязательны, `docs/CURRENT-STATE-2026-12-10.md` §1):
  `https://medbiohim.vercel.app` и `https://medbiohim.layero.app`.

## 1. Что показал GET-прогон `scripts/qa-regress-12.mjs` (факт, 20.12.2026)

```bash
$ node scripts/qa-regress-12.mjs
qa-regress-12: У-641, GET-пробы без входа (только чтение), таймаут 15000 мс
хосты: https://medbiohim.layero.app, https://medbiohim.vercel.app
...
Итог: проб 24, OK 24, FAIL 0
EXIT=0
```

Проверено по 12 проб на каждый хост (гостевые HTML-страницы + гейты API).

### 1.1. `medbiohim.layero.app`

| № | сценарий | путь | ждём | статус | мс | байт | итог |
|---|---|---|---|---|---:|---:|---|
| 1 | Гость: главная | `/` | 200 | 200 | 1909 | 23658 | OK |
| 2 | Гость: страница входа | `/login` | 200 | 200 | 262 | 23732 | OK |
| 3 | Гость: учёба (гейт входа) | `/study` | 200 | 200 | 258 | 24041 | OK |
| 4 | Гость: тесты и тренажёры | `/tests` | 200 | 200 | 280 | 24875 | OK |
| 5 | Гость: диагностикум | `/trainers/diagnosticum` | 200 | 200 | 254 | 23571 | OK |
| 6 | Гость: аттестации | `/attestations` | 200 | 200 | 261 | 24109 | OK |
| 7 | Гость: библиотека | `/library` | 200 | 200 | 427 | 25378 | OK |
| 8 | Гость: настройки (профиль) | `/settings` | 200 | 200 | 537 | 23929 | OK |
| 9 | API: health воркера | `/api/v1/health` | 200 | 200 | 8826 | 1121 | OK |
| 10 | API: индекс знаний (гейт) | `/api/v1/knowledge/manifest` | 401 | 401 | 305 | 129 | OK |
| 11 | API: медиа (гость не получает файл) | `/api/media/qa-regress-12-no-such-key` | 401/404 | 404 | 275 | 80 | OK |
| 12 | API: каталог предметов (гейт) | `/api/v1/subjects` | 401 | 401 | 384 | 129 | OK |

### 1.2. `medbiohim.vercel.app`

| № | сценарий | путь | ждём | статус | мс | байт | итог |
|---|---|---|---|---|---:|---:|---|
| 1 | Гость: главная | `/` | 200 | 200 | 1297 | 24297 | OK |
| 2 | Гость: страница входа | `/login` | 200 | 200 | 446 | 24371 | OK |
| 3 | Гость: учёба (гейт входа) | `/study` | 200 | 200 | 404 | 24680 | OK |
| 4 | Гость: тесты и тренажёры | `/tests` | 200 | 200 | 453 | 25523 | OK |
| 5 | Гость: диагностикум | `/trainers/diagnosticum` | 200 | 200 | 417 | 24210 | OK |
| 6 | Гость: аттестации | `/attestations` | 200 | 200 | 281 | 24748 | OK |
| 7 | Гость: библиотека | `/library` | 200 | 200 | 437 | 26017 | OK |
| 8 | Гость: настройки (профиль) | `/settings` | 200 | 200 | 423 | 24568 | OK |
| 9 | API: health воркера | `/api/v1/health` | 200 | 200 | 688 | 776 | OK |
| 10 | API: индекс знаний (гейт) | `/api/v1/knowledge/manifest` | 401 | 401 | 207 | 129 | OK |
| 11 | API: медиа (гость не получает файл) | `/api/media/qa-regress-12-no-such-key` | 401/404 | 401 | 291 | 84 | OK |
| 12 | API: каталог предметов (гейт) | `/api/v1/subjects` | 401 | 401 | 198 | 129 | OK |

Наблюдения из прогона:

- Байты HTML совпадают по смыслу, но не до байта: Layero — 23658/23732/…, Vercel —
  24297/24371/… (разные сборки/оболочка; на Vercel это `X-Vercel-Cache`-ответ).
- `/api/media/<несуществующий ключ>`: Layero — **404**, Vercel — **401** (оба безопасны,
  ожидание допускает 401/404; то же отмечено в `docs/QA-REGRESS-12-2026-12-20.md`).
- Layero `/api/v1/health` в этом прогоне — **8826 мс** и 1121 Б (на Vercel 688 мс / 776 Б):
  холодный старт бэкенда Layero; таймаут 15 с не превышен.

## 2. Матрица 8 команд (`pack-13` / BL-7)

Статус — только по фактам этого прогона, `docs/QA-E2E-PAGES-2026-12-20.md` (BL-5) и
`docs/QA-REGRESS-12-2026-12-20.md`. «Не запускалось» ≠ «не работает» — причина указана.

| Команда | Что проверяет | layero.app | vercel.app | Как запустить | Что нужно | Статус по фактам |
|---|---|---|---|---|---|---|
| `tools/ops/verify-hosts.mjs` | `GET /` (200 + `X-Medbiohim-Build`), `/api/v1/health` 200, `/api/v1/subjects` 401, `/api/v1/auth/me` 401, `POST /auth/login` фейком 401; оба воркера `/health`; Layero — ретраи на 503 `backend_starting` | не запускался в паке (внутри есть POST-проба); факты по GET: `/` 200, build `local`; health/subjects 401; auth/me 401 | не запускался в паке; факты: `/` 200, `X-Medbiohim-Build` = `bf530aba…` = HEAD; health 200; subjects 401; auth/me 401 | `node tools/ops/verify-hosts.mjs [--json] [--timeout=20000] [--retries=4]` (оба хоста + 2 воркера зашиты в скрипт) | сеть; секреты не нужны (фейковый логин) | **Готов, не прогнан целиком.** Хосты в скрипте уже оба (`tools/ops/verify-hosts.mjs:29-32`); POST-шаг — причина, по которой в read-only паке не запускался. Покрытие его GET-проверок закрыто независимо (см. §1 и §3). |
| `tools/ops/smoke.mjs` | 5 GET: `/api/v1/health` 200, `/api/v1/subjects` 401, `/api/v1/tests` 401, `/api/v1/auth/me` 401, `/api/v1/srs/admin/images` 401/403 | **прогнан:** с дефолтным `--timeout=5000` — 3/5 (health 5014 мс и subjects 5007 мс — AbortError, холодный старт); с `--timeout=20000` — **5/5 OK**, exit 0 (health 1546 мс) | **прогнан:** **5/5 OK**, exit 0 (health 949 мс) | `node tools/ops/smoke.mjs --base=https://medbiohim.layero.app --timeout=20000`; то же с `--base=https://medbiohim.vercel.app` (дефолт — `http://localhost:3200`, для прода `--base` обязателен) | сеть; секреты не нужны | **Работает на обоих.** Для Layero нужен `--timeout ≥ 15000–20000` (дефолт 5 с меньше холодного старта Layero — ложный FAIL). |
| `tools/ops/route-smoke.mjs` | Все префиксы маршрутов воркера из `workers/api/src/index.ts` (строки `v1.route(...)`): живой HEAD/GET; дефект = 404/5xx (кроме штатного 501 catch-all), 401/403 — честный гейт | **прогнан:** 84 проверено, дефектов **0**, auth-gate 62, только подпути 19, exit 0 | **прогнан:** 84 проверено, дефектов **0**, auth-gate 62, только подпути 19, exit 0 | `node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app` / `--base=https://medbiohim.layero.app` (дефолт — vercel; `--json` только печатает, файл — `--json <путь>`) | сеть; секреты не нужны | **Зелёный на обоих** (20.12, HEAD `bf530aba`). |
| `tools/ops/smoke-deploy.mjs` | 5 шагов **под сессией студента**: health → вход → `/me` → каталог (subjects/tests непустые) → попытка (старт + финиш) и разбор вопроса | не запускался: шаг «попытка» делает POST и **пишет попытку в прод-БД** — вне read-only пакета | то же | `SMOKE_EMAIL=… SMOKE_PASSWORD=… node tools/ops/smoke-deploy.mjs --base=https://medbiohim.<host> [--json отчёт.json]` | тестовый студент с доступом к тесту (`SMOKE_EMAIL`/`SMOKE_PASSWORD` в env, не в репо); **база по умолчанию — воркер** `medbiohim-api.ryazansevegor.workers.dev`, для хостов нужен `--base`; создаёт реальную попытку | **Не подтверждён ни на одном хосте** (нет кредов + запись в прод-БД). Без кредов скрипт честно краснеет на шаге «сессия». |
| `tools/ops/offline-token-check.mjs --strict` | Статика офлайн-контура (`offline.html`, `sw.js`, outbox, refresh) + живые: `/offline.html` 200, `/sw.js` 200, `POST /api/auth/refresh` без cookie и с мусорной cookie, `GET /api/v1/auth/me` 401; ручной чек-лист DevTools | не запускался (внутри `POST /api/auth/refresh`); по коду — тот же контур, что на Vercel | не запускался (POST вне разрешённого GET-прогона); сборка = HEAD (`bf530aba`) | `node tools/ops/offline-token-check.mjs --strict [--base https://medbiohim.<host>]` (дефолт — vercel) | сеть; секреты не нужны; `--strict` → exit 1 при любом FAIL | **Ожидаемо красный до правки скрипта (BL-6):** строки `tools/ops/offline-token-check.mjs:165-168` ждут `422 MISSING_COOKIE`, а код с 19.12 (`src/app/api/auth/refresh/route.ts:94-101`) отдаёт `401 INVALID_REFRESH` → живая проверка «refresh без refresh-cookie» не сойдётся на сборке с BL-6. Статическая проверка `:109` проходит только потому, что `MISSING_COOKIE` остался в комментарии `route.ts:98`. Живой прогон в этом паке не делался. |
| `npm run test:e2e:pages` (`scripts/e2e-live-pages.mjs`) | Вход через `/login`, обход 17 маршрутов (`STOPS`), сбор `console.error`/`pageerror`, скриншоты + `report.json`; HTTP-статус навигации **не проверяется** | не запускался; в BL-5 Layero не проверялся; на этой машине headless падает до логина (нет `chromium_headless_shell-1248`) | не запускался (нет `E2E_EMAIL`/`E2E_PASSWORD` → exit 2); BL-5 20.12: 17 маршрутов + `/login` → 200 в headless Chromium, challenge-запросов нет; 07.12 был 403 (B-252) | `E2E_BASE=https://medbiohim.<host> npm run test:e2e:pages` (дефолт `E2E_BASE` — vercel; `E2E_OUT` — куда писать скриншоты) | `E2E_EMAIL`/`E2E_PASSWORD` (студент с доступом к закрытым страницам и админ — env, не репо); Chromium; `E2E_CHANNEL=chromium` или `npx playwright install chromium` (находка BL-5: нет headless-shell) | **BLOCKED (BL-5):** решение владельца «стенд без защиты vs bypass» + креды + браузер. Формально `npm run test:e2e:pages` есть в `package.json:45`; без кредов — exit 2. |
| `SMOKE_BASE_URL=$H npx playwright test e2e/smoke.spec.ts e2e/roles.spec.ts` | `smoke.spec.ts` — гостевые экраны: `PUBLIC_PAGES` 8 (200 + нет error boundary + `aside.app-sidebar`), `GATED_PAGES` 5 (честный гейт) + `/`, `/login`, `/register`; `roles.spec.ts` — студент/преподаватель/админ не видят чужие кабинеты | не запускался (нужен Chromium; для `roles` — 3 аккаунта) | не запускался (то же) | `SMOKE_BASE_URL=https://medbiohim.<host> npx playwright test e2e/smoke.spec.ts e2e/roles.spec.ts` (если `SMOKE_BASE_URL` не задан, `playwright.config.ts` сам поднимает `next start` на `127.0.0.1:3100`) | Chromium (см. BL-5: `channel: "chromium"` или `npx playwright install chromium`); `roles.spec.ts` — `E2E_STUDENT/TEACHER/ADMIN_EMAIL+PASSWORD` (без них тесты роли **пропускаются**); `smoke.spec.ts` — гостевой, секретов не требует | **Не подтверждён на хостах.** Гостевая часть (`smoke.spec.ts`) секретов не требует и годна для прод-прогона (если браузер установлен); ролевая часть — после выдачи тестовых аккаунтов. В этом паке не запускался. |
| `tools/ops/regression-postdeploy.mjs` | Локально: целостность чек-листа `test/e2e-regression-checklist.md` (`node --test test/regression-checklist.test.mjs`), печать матрицы R-01…R-12, `npx playwright test --list` (сколько тестов/файлов, 3/3 дорогих сценария) | н/д — скрипт не трогает сеть и не делит хосты | н/д — то же | `node tools/ops/regression-postdeploy.mjs [--list-only]` | Node + установленный `@playwright/test` (только `--list`, браузер не запускается); секреты не нужны | **Выполнен 20.12:** 12 сценариев (11 авто / 1 ручной), целостность `pass 4, fail 0`, `playwright --list` — 45 тестов в 7 файлах, дорогие 3/3, **exit 0**. Живой прогон сценариев — за человеком/CI с кредами (команду печатает скрипт). |
| *(доп. по брифу)* `scripts/qa-regress-12.mjs` | 12 GET-проб на хост (8 гостевых страниц + 4 гейта API), оба хоста по умолчанию | **24/24 OK, FAIL 0**, exit 0 | **24/24 OK, FAIL 0**, exit 0 | `node scripts/qa-regress-12.mjs` (`--dry`, `--base=…`, `--timeout=…`) | сеть; секреты не нужны | **Зелёный на обоих** (см. §1). |

## 3. Дополнительные GET-пробы этого пака (факт, 20.12.2026)

Помимо `qa-regress-12` выполнены только read-only GET/HEAD-пробы: `smoke.mjs`,
`route-smoke.mjs`, `curl -I /`. `verify-hosts.mjs` (POST-фейк-логин),
`smoke-deploy.mjs` (пишет попытку), `offline-token-check.mjs` (POST refresh),
`test:e2e:pages` и Playwright (браузер/креды) — **не запускались**.

### 3.1. Версия сборки (`curl -s -D - -o /dev/null`)

```
HEAD = bf530aba64e629cdae9730898b38ba8d26d0d1d2
--- medbiohim.layero.app
HTTP/1.1 200 OK
Server: nginx
X-Medbiohim-Build: local
--- medbiohim.vercel.app
HTTP/1.1 200 OK
Server: Vercel
X-Matched-Path: /
X-Medbiohim-Build: bf530aba64e629cdae9730898b38ba8d26d0d1d2
X-Vercel-Cache: HIT
```

- **Vercel: сборка = HEAD** (`bf530aba…`).
- **Layero: `X-Medbiohim-Build: local`** — заголовок не привязан к коммиту; равенство
  сборок «сверить одинаковый `X-Medbiohim-Build` с `git rev-parse HEAD`» (критерий BL-7)
  на Layero **не проверяемо** этим заголовком (известное наблюдение QA-REGRESS, §5 п.5).

### 3.2. `smoke.mjs`

```
### LAYERO (дефолтный таймаут 5000 мс)
health                 ERR       200   FAIL  5014
каталог без входа      ERR       401   FAIL  5007
тесты без входа        401       401     OK  3647
профиль без входа      401       401     OK  331
SRS-фото без входа     401   401/403     OK  342
провалено 2 из 5 (AbortError)
EXIT=1

### LAYERO --timeout=20000
health                 200       200     OK  1546
каталог без входа      401       401     OK  320
тесты без входа        401       401     OK  288
профиль без входа      401       401     OK  592
SRS-фото без входа     401   401/403     OK  328
все пять проверок прошли
EXIT=0

### VERCEL
health                 200       200     OK  949
каталог без входа      401       401     OK  251
тесты без входа        401       401     OK  205
профиль без входа      401       401     OK  450
SRS-фото без входа     401   401/403     OK  205
все пять проверок прошли
EXIT=0
```

### 3.3. `route-smoke.mjs --timeout=15000`

```
vercel.app:  Итог: 84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути (501/405 на корне): 19   EXIT=0
layero.app:  Итог: 84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути (501/405 на корне): 19   EXIT=0
```

### 3.4. `regression-postdeploy.mjs`

```
сценариев: 12; авто: 11; ручных: 1
test/regression-checklist.test.mjs: pass 4, fail 0
собрано тестов: 45 в файлах: 7
дорогие сценарии (У-642) в списке: 3/3
спеки: authorized.spec.ts, critical-paths.spec.ts, regression-expensive.spec.ts,
       reload-auth.spec.ts, roles.spec.ts, smoke.spec.ts, visual.spec.ts
Итог У-643: ✔ чек-лист цел, спеки собраны     EXIT=0
```

## 4. Итог BL-7 (честный статус)

| Слой | layero.app | vercel.app | Доказательство |
|---|---|---|---|
| Гостевые страницы (8) + 4 гейта API | ✅ 12/12 | ✅ 12/12 | `qa-regress-12` 24/24, §1 |
| Гостевой API-smoke (5 проб) | ✅ 5/5 с `--timeout≥15000` | ✅ 5/5 | §3.2 |
| Все префиксы маршрутов воркера (84) | ✅ 0 дефектов | ✅ 0 дефектов | §3.3 |
| Версия сборки = HEAD | ❓ `X-Medbiohim-Build: local` | ✅ `bf530aba…` = HEAD | §3.1 |
| Авторизованные сценарии R-03…R-11 | ❌ не проверялись | ❌ не проверялись | нужны креды + браузер (BL-5) |
| Браузерные прогоны (Playwright, test:e2e:pages) | ❌ не проверялись | ❌ не проверялись (BL-5 20.12: гостевые 200 без challenge) | BL-5 `docs/QA-E2E-PAGES-2026-12-20.md` |
| Офлайн/истечение токена (`offline-token-check --strict`) | ❌ не проверялся | ❌ не проверялся; ожидается красный из-за BL-6 | §2 строка 5 |

**Вывод:** гостевой read-only слой (страницы, гейты, API-префиксы) 20.12 подтверждён на
**обоих** хостах. Полная приёмка по матрице `docs/CURRENT-STATE-2026-12-10.md` §1 **не
подтверждена**: не хватает авторизованных сценариев и браузерных прогонов, а на Layero
нельзя сверить версию сборки с HEAD. BL-7 остаётся частично закрытым (read-only часть —
да, end-to-end — нет).

## 5. Что нужно решить владельцу

1. **BL-5 (главный блокер приёмки):** выбрать вариант — (1) стенд без защиты
   (`E2E_BASE=http://localhost:3000` / preview без Deployment Protection) или
   (2) `VERCEL_AUTOMATION_BYPASS_SECRET` + `x-vercel-protection-bypass` для прода.
   Без этого `test:e2e:pages` и Playwright на прод-домене нестабильны (07.12 — 403, 20.12 — 200).
   Дополнительно правка `scripts/e2e-live-pages.mjs` (различать 403-challenge, `channel: "chromium"`)
   из `docs/QA-E2E-PAGES-2026-12-20.md` — чужой файл, не применялась.
2. **Тестовые аккаунты в env (не в репо):** студент с группой и тестом → `SMOKE_EMAIL/PASSWORD`
   и `E2E_EMAIL/PASSWORD`; для `roles.spec.ts` — `E2E_STUDENT_*`, `E2E_TEACHER_*`, `E2E_ADMIN_*`.
   Без них `smoke-deploy.mjs`, `test:e2e:pages`, ролевая часть Playwright и R-03…R-11 невозможны.
3. **Layero:** привязать `X-Medbiohim-Build` к коммиту (или другой маркер сборки) — иначе
   критерий «одинаковый build = HEAD» на Layero не проверяем. Учесть холодный старт Layero
   (`/api/v1/health` 8.8 с): для `smoke.mjs` нужен `--timeout ≥ 15000–20000`, для CI —
   ретраи/прогрев.
4. **BL-6 (устаревший скрипт):** `tools/ops/offline-token-check.mjs:165-168` и
   `test/auth-cookies.test.mjs:75` всё ещё ждут `422 MISSING_COOKIE` — обновить под
   `401 INVALID_REFRESH` (иначе `--strict` гарантированно красный на сборке с BL-6).
   Файлы чужие — не менялись.
5. **`smoke-deploy.mjs` на проде:** он создаёт реальную попытку в прод-БД — либо
   разрешить с тестовым студентом, либо гонять на стенде; база по умолчанию у него —
   воркер, а не хост (`--base` обязателен).
6. **CI:** `.github/workflows/smoke.yml` проверяет только `APP_URL = https://medbiohim.vercel.app` —
   Layero в CI не проверяется вовсе. Добавить второй адрес (или матрицу хостов) —
   чужой файл, не менялся.

## 6. Как закрыть BL-7 полностью (runbook, после решений §5)

```bash
H1=https://medbiohim.vercel.app; H2=https://medbiohim.layero.app

# 1. Хосты и воркеры (оба внутри) — без секретов
node tools/ops/verify-hosts.mjs

# 2. Гостевой smoke и все префиксы — без секретов, на каждый хост
for H in $H1 $H2; do
  node tools/ops/smoke.mjs --base=$H --timeout=20000
  node tools/ops/route-smoke.mjs --base=$H --timeout=15000
done

# 3. Сценарии под входом (нужны SMOKE_EMAIL/SMOKE_PASSWORD; пишет попытку в БД)
for H in $H1 $H2; do
  SMOKE_EMAIL=… SMOKE_PASSWORD=… node tools/ops/smoke-deploy.mjs --base=$H
done

# 4. Офлайн/токен (после правки BL-6)
for H in $H1 $H2; do node tools/ops/offline-token-check.mjs --strict --base=$H; done

# 5. Браузер: страницы под студентом (нужны E2E_EMAIL/E2E_PASSWORD, Chromium)
for H in $H1 $H2; do E2E_BASE=$H npm run test:e2e:pages; done

# 6. Playwright: гостевой smoke и роли (нужны Chromium и 3 аккаунта для roles)
for H in $H1 $H2; do
  SMOKE_BASE_URL=$H npx playwright test e2e/smoke.spec.ts e2e/roles.spec.ts
done

# 7. Локальный ритуал чек-листа (без сети)
node tools/ops/regression-postdeploy.mjs

# 8. Сверка версий
git rev-parse HEAD
curl -sI $H1 | grep -i x-medbiohim-build
curl -sI $H2 | grep -i x-medbiohim-build
```

## 7. Границы этого пака

- Менялся только этот файл: `docs/ACCEPTANCE-MATRIX-2026-12-20.md`.
- `package.json`, `package-lock.json`, `scripts/**`, `tools/ops/**`, `workers/api/src/index.ts`,
  `src/**` — не менялись. Маршруты не добавлялись (строки «импорт + `v1.route(...)`» нет).
- Полные `npm test` / `npx vitest run` / `next build` / `workers/api npm run check` не
  запускались; миграции не создавались и не применялись; `.env*` не читались.
