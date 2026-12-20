# Матрица приёмки на двух хостах — 21.12.2026 (BL-7-PROBE, pack-185, волна 19)

Прогон полного набора приёмочных команд BL-7 из `.agent-system/state/BLOCKERS.md:11`
по двум прод-хостам: `https://medbiohim.vercel.app` и `https://medbiohim.layero.app`.
Только чтение/гостевые пробы: без входа, без секретов, без записи в БД; скрипты,
`package.json`/`package-lock.json`, `workers/api/src/index.ts` не менялись; маршруты
не добавлялись. Единственный созданный файл — этот отчёт.

- Репозиторий: `medbiohim-main`, ветка `main`.
- `git rev-parse HEAD` на старте прогона: `31a043ff03545c1ea2de0ed16551e81e64d80320`,
  `git status --short` — чисто.
- Во время прогона другие дети/координатор продолжали коммитить в `main` (волна 19):
  `31a043ff` → `2e8182ef` (docs волна 19) → `8795cb75` (TEST-GATE, pack-187) →
  `abeef427` (BL-6-FOLLOWUP, pack-184). `HEAD` на момент составления отчёта —
  `abeef42703c8145f9d5bf93d6b1d0767633f0364`.
- Чужие правки в рабочем дереве (не трогались): `M docs/MIGRATE-15-STATIC-GATE-2026-12-20.md`,
  `M docs/architecture/STATIC-FREE-PLAN-2026-12-19.md`, ранее также `M test/auth-cookies.test.mjs`.
- Время прогона: 2026-12-20 11:30–11:40 UTC (20.12 ~21:30–21:40 RTZ+10), хост — Windows, bash, Node v26.8.1.

## 1. Сводная таблица

| Проверка | vercel.app | layero.app | X-Medbiohim-Build / `git rev-parse HEAD` | Вердикт |
|---|---|---|---|---|
| `node tools/ops/verify-hosts.mjs --timeout=20000` | **прогнан: 5/5 OK** + воркеры `api` и `telegram` 200 OK | **прогнан: 5/5 OK** (тот же запуск, хосты внутри скрипта) | Vercel: `2e8182ef…` (= HEAD на тот момент); Layero: `local`; workers: `revision 2026-11-26-split`, `telegram configured=true` | **OK, exit 0** (12 строк, `провалено: 0`) |
| `node tools/ops/smoke.mjs --base=$H --timeout=20000` | **5/5 OK**, exit 0 (health 1425 мс) | **5/5 OK**, exit 0 (health 1681 мс) | — | **OK на обоих** |
| `node tools/ops/route-smoke.mjs --base=$H --timeout=15000` | 85 проверено, **дефектов 1**: `/api/v1/profile` → 404; auth-gate 62, subroutes-only 19; **exit 1** | то же самое, 85 / дефектов 1 (`/api/v1/profile` → 404); **exit 1** | — | **1 ложный дефект скрипта** (намеренный 404 по QA-06, см. §3) — фактически OK на обоих |
| `node tools/ops/smoke-deploy.mjs --base $H` | health ✔ 200 (1410 мс); шаг «сессия» ✖ (`нет SMOKE_EMAIL / SMOKE_PASSWORD`); **exit 1** | health ✔ 200 (1776 мс); шаг «сессия» ✖ (то же); **exit 1** | — | **BLOCKED: нет кредов** (шаги под входом не проверялись; запись попытки в БД не выполнялась) |
| `node tools/ops/offline-token-check.mjs --strict --base $H` | **15/15 ✔**, exit 0; live: `/offline.html` 200 (3061 Б), `/sw.js` 200 (7923 Б), refresh без cookie → 401 `INVALID_REFRESH`, битая cookie → 401, `/auth/me` без Bearer → 401 | **15/15 ✔**, exit 0 (те же 5 live-проверок) | — | **OK на обоих; BL-6 на проде закрыт по факту** (401, не 422) |
| `E2E_BASE=$H npm run test:e2e:pages` | **не запускался по существу: exit 2** — `Нужны E2E_EMAIL и E2E_PASSWORD` | **exit 2** — то же | — | **BLOCKED: нет кредов** |
| `SMOKE_BASE_URL=$H npx playwright test e2e/smoke.spec.ts e2e/roles.spec.ts` | **17 passed, 3 skipped** (роли — без `E2E_STUDENT/TEACHER/ADMIN_*`), **exit 0** (8.0 с) | **17 passed, 3 skipped**, **exit 0** (10.0 с) | — | **OK (гостевой слой) на обоих**; ролевая часть — BLOCKED (креды) |
| `node tools/ops/regression-postdeploy.mjs` | н/д — локальный ритуал, сеть не трогает | н/д | — | **OK, exit 0**: 12 сценариев (11 авто / 1 ручной), чек-лист `pass 4, fail 0`, `playwright --list` 45 тестов / 7 файлов, дорогие 3/3 |
| `X-Medbiohim-Build` vs `git rev-parse HEAD` | Vercel: `8795cb75…` — **предок HEAD** (`abeef427…`), отставание на 1 коммит (main двигался во время прогона; в 11:30 отдавал `31a043ff`, в 11:32 — `2e8182ef`, в 11:38 — `8795cb75`) | Layero: **`local`** — заголовок к коммиту не привязан | HEAD: `abeef42703c8145f9d5bf93d6b1d0767633f0364` | Vercel: **деплой следует за main** (с лагом ~минуты); Layero: **проверка версии невозможна** (известное ограничение) |

Итог прогона: **7 из 9 команд выполнены полностью на обоих хостах и зелены** (с оговоркой
по `route-smoke` — см. §3), 2 заблокированы отсутствием тестовых кредов (`smoke-deploy`,
`test:e2e:pages`), 3 ролевых Playwright-теста пропущены по той же причине.

## 2. Сырые выводы команд

### 2.1. `verify-hosts.mjs` (11:32:26 UTC)

```
verify-hosts: 2026-12-20T11:32:26.460Z
хост             проверка                      статус  попытки      мс  итог  деталь
Vercel           GET / (версия)                   200        1      846    OK  X-Medbiohim-Build: 2e8182eff457fd9b74863ac3ebe4a3bcda2442c0
Vercel           GET /api/v1/health               200        1     1909    OK  2026-11-26-split
Vercel           GET /api/v1/subjects (гость)     401        1      222    OK  401
Vercel           GET /api/v1/auth/me (гость)      401        1      343    OK  401
Vercel           POST /auth/login (фейк)          401        1      467    OK  INVALID_CREDENTIALS
Layero           GET / (версия)                   200        1     1066    OK  X-Medbiohim-Build: local
Layero           GET /api/v1/health               200        1      942    OK  2026-11-26-split
Layero           GET /api/v1/subjects (гость)     401        1      367    OK  401
Layero           GET /api/v1/auth/me (гость)      401        1      314    OK  401
Layero           POST /auth/login (фейк)          401        1      740    OK  INVALID_CREDENTIALS
Worker api       GET /health                      200        1     1644    OK  {"ok":true,…,"revision":"2026-11-2…"}
Worker telegram  GET /health                      200        1      787    OK  ok, configured=true
все проверки прошли   EXIT=0
```
(Фейковый логин `probe@invalid.test` — безвредная гостевая проба, не запись; холодный старт Layero в этот раз не проявился — 503 `backend_starting` не было ни на одном запросе.)

### 2.2. `smoke.mjs --timeout=20000`

```
Vercel: health 200 OK 1425 | каталог 401 OK 294 | тесты 401 OK 231 | профиль 401 OK 241 | SRS-фото 401 OK 225   → все пять проверок прошли  EXIT=0
Layero: health 200 OK 1681 | каталог 401 OK 300 | тесты 401 OK 313 | профиль 401 OK 309 | SRS-фото 401 OK 302   → все пять проверок прошли  EXIT=0
```

### 2.3. `route-smoke.mjs --timeout=15000`

```
vercel.app: 85 проверено, дефектов: 1, гейтов авторизации: 62, только подпути (501/405 на корне): 19   EXIT=1
layero.app: 85 проверено, дефектов: 1, гейтов авторизации: 62, только подпути (501/405 на корне): 19   EXIT=1
Единственный «дефект» на обоих: ✗ 404 /api/v1/profile (defect:not-found)
```
(Было 84 маршрута 20.12 — стало 85, т.к. `workers/api/src/index.ts` теперь содержит
`v1.all("/profile", …)` и `extractRoutePrefixes` учитывает `v1.all`.)

### 2.4. `offline-token-check.mjs --strict`

```
Vercel: Итог У-640: 15/15 ✔   EXIT=0
  прод /offline.html → 200 (3061 Б); /sw.js → 200 (7923 Б);
  refresh без refresh-cookie → 401 INVALID_REFRESH + очистка кук; refresh с битой cookie → 401; /auth/me без Bearer → 401
Layero: Итог У-640: 15/15 ✔   EXIT=0  (те же строки, HTTP 200/200/401/401/401)
```
Это опровергает ожидание прошлого отчёта («`--strict` ожидаемо красный из-за BL-6»):
после деплоя фикса `src/app/api/auth/refresh/route.ts` прод отдаёт `401 INVALID_REFRESH`,
и скрипт сходится на обоих хостах.

### 2.5. `smoke-deploy.mjs` (без кредов)

```
Vercel: ✔ health — 200 за 1410 мс
        ✖ сессия — нет SMOKE_EMAIL / SMOKE_PASSWORD — шаги под входом не проверены
        SMOKE: есть красные шаги; провалено: сессия   EXIT=1
Layero: ✔ health — 200 за 1776 мс
        ✖ сессия — нет SMOKE_EMAIL / SMOKE_PASSWORD — шаги под входом не проверены
        SMOKE: есть красные шаги; провалено: сессия   EXIT=1
```
Шаги «вход / `/me` / каталог / вопрос / попытка» не выполнялись — кредов нет,
в прод-БД ничего не писалось.

### 2.6. `test:e2e:pages`

```
Vercel: > node scripts/e2e-live-pages.mjs
        Нужны E2E_EMAIL и E2E_PASSWORD (админ/студент с доступом к закрытым страницам)   EXIT=2
Layero: то же, EXIT=2
```

### 2.7. Playwright `smoke.spec.ts` + `roles.spec.ts`

Браузер на машине установлен: `%LOCALAPPDATA%/ms-playwright/{chromium-1248,
chromium_headless_shell-1248}`, Playwright 1.64.1, проект `chromium` из
`playwright.config.ts:25-30`. Запуск с `SMOKE_BASE_URL=$H` (webServer не поднимался).

```
Vercel: Running 20 tests using 8 workers → 3 skipped, 17 passed (8.0s)   EXIT=0
Layero: Running 20 tests using 8 workers → 3 skipped, 17 passed (10.0s)  EXIT=0
```
- 17 passed — весь гостевой `smoke.spec.ts` (главная + Ctrl+K, 8 публичных разделов
  `/tests /schedule /subjects /materials /atlas /community /help /changelog`, 5 гейтов
  `/homework /bookmarks /tutor /teacher /admin`, `/login`, FOUC-тема) — **HTTP 200,
  без error boundary и `pageerror` на обоих хостах**.
- 3 skipped — `roles.spec.ts` (студент/преподаватель/админ): нет
  `E2E_STUDENT_* / E2E_TEACHER_* / E2E_ADMIN_*` (`e2e/roles.spec.ts:18-22,32-35`).
- Bot-protection Vercel (B-252) в этом прогоне **не сработала**: ни curl, ни 17
  браузерных тестов не получили 403.

### 2.8. `regression-postdeploy.mjs`

```
сценариев: 12; авто: 11; ручных: 1
test/regression-checklist.test.mjs: pass 4, fail 0
собрано тестов: 45 в файлах: 7
дорогие сценарии (У-642) в списке: 3/3
спеки: authorized.spec.ts, critical-paths.spec.ts, regression-expensive.spec.ts,
       reload-auth.spec.ts, roles.spec.ts, smoke.spec.ts, visual.spec.ts
Итог У-643: ✔ чек-лист цел, спеки собраны   EXIT=0
```

### 2.9. Заголовки сборки (curl, 11:38 UTC)

```
HEAD = abeef42703c8145f9d5bf93d6b1d0767633f0364
--- medbiohim.vercel.app
Server: Vercel
X-Medbiohim-Api-Mode: cloudflare-only
X-Medbiohim-Build: 8795cb7530aa63143aa78edd915b2ff0a1773416   (предок HEAD, 1 коммит назад)
X-Vercel-Cache: HIT
--- medbiohim.layero.app
Server: nginx
X-Medbiohim-Api-Mode: cloudflare-only
X-Medbiohim-Build: local
```
- За прогон Vercel трижды сменил `X-Medbiohim-Build` (`31a043ff` → `2e8182ef` → `8795cb75`),
  повторяя коммиты волны в `main`. Т.е. **Vercel деплоится с каждого коммита `main`**
  и на момент фиксации отставал от HEAD ровно на последний коммит (`abeef427`, pack-184).
- **Layero по-прежнему отдаёт `local`** — сверить версию сборки с HEAD нельзя.

## 3. Находка: `/api/v1/profile` → 404 — намеренный ответ, ложный «дефект» `route-smoke`

- `workers/api/src/index.ts:370-378`: комментарий «QA-06: `/api/v1/profile` — мёртвый путь…
  Отвечаем честным 404, а не 501-заглушкой» и `v1.all("/profile", …)` возвращает
  `fail("NOT_FOUND", "Not found", 404)`. Это сделано осознанно (pack-164, `12265105`),
  чтобы клиент получил честный 404 вместо `ROUTE_NOT_MIGRATED`.
- `tools/ops/route-smoke.mjs:83` (`classify`) считает **любой** 404 дефектом
  (`defect:not-found`) и не знает про намеренные 404-ловушки; `extractRoutePrefixes`
  (`:63-71`) с некоторого момента включает и `v1.all(...)`, поэтому в списке появился
  `/profile` (85-й префикс).
- Живой curl подтверждает одинаковый ответ на обоих хостах:
  `HTTP/1.1 404 Not Found`, `Content-Type: application/json`.
- **Вывод:** прод здоров; «дефект 1» в `route-smoke` — расхождение скрипта с
  осознанным контрактом QA-06. Скрипт — чужой файл, не правился. Варианты: либо
  добавить `/api/v1/profile` в исключения/allowlist `classify` (или считать 404 +
  `NOT_FOUND` для известных ловушек `info:dead-path`), либо убрать `v1.all` из
  извлечения префиксов. Это решение владельца/следующего пака.

## 4. Что не запускалось и почему

| Что | Причина | Как запустить, когда появится |
|---|---|---|
| `smoke-deploy.mjs` — шаги «вход / `/me` / каталог / вопрос / попытка» | нет `SMOKE_EMAIL` / `SMOKE_PASSWORD` в env; шаг «попытка» к тому же пишет реальную попытку в прод-БД | `SMOKE_EMAIL=… SMOKE_PASSWORD=… node tools/ops/smoke-deploy.mjs --base=$H` (тестовый студент; лучше на стенде) |
| `E2E_BASE=$H npm run test:e2e:pages` | exit 2: нет `E2E_EMAIL` / `E2E_PASSWORD` | `E2E_EMAIL=… E2E_PASSWORD=… E2E_BASE=$H npm run test:e2e:pages` (нужен Chromium; теперь он установлен) |
| `roles.spec.ts` (3 теста) | нет `E2E_STUDENT_*`, `E2E_TEACHER_*`, `E2E_ADMIN_*` — тесты сами `test.skip` | задать 3 пары env и повторить `SMOKE_BASE_URL=$H npx playwright test e2e/roles.spec.ts` |
| Авторизованные сценарии R-03…R-11 (`authorized`, `reload-auth`, `critical-paths`, `regression-expensive`, `visual`) | те же креды + запись попыток/ДЗ в прод-БД; в BL-7-наборе не значатся, но входят в чек-лист R-01…R-12 | `SMOKE_TEST_EMAIL=… SMOKE_TEST_PASSWORD=… SMOKE_BASE_URL=$H npx playwright test …` (см. вывод `regression-postdeploy`) |
| Ручной R-12 (Telegram/PdfMentor/платежи) | ручной по определению | по разделу чек-листа |
| Ручной чек-лист DevTools Offline (7 шагов, печатает `offline-token-check`) | нужен браузер с сессией и ручными переключениями Offline/очисткой cookie | вручную |
| `X-Medbiohim-Build` на Layero | заголовок `local`, к коммиту не привязан | нужна правка сборки Layero (чужой конфиг/скрипт) — решение владельца |

## 5. Итог BL-7 (честный статус на 21.12.2026)

| Слой | vercel.app | layero.app | Доказательство |
|---|---|---|---|
| `verify-hosts` (2 хоста + 2 воркера, 12 проб, фейк-логин) | ✅ 12/12 | ✅ (тот же запуск) | §2.1, exit 0 |
| Гостевой API-smoke (5 проб) | ✅ 5/5 | ✅ 5/5 | §2.2 |
| Все префиксы маршрутов воркера (85) | ⚠️ 1 «дефект» = намеренный 404 `/profile` (QA-06); фактически 0 | ⚠️ то же | §2.3, §3 |
| Офлайн/истечение токена (`--strict`, 15 проверок) | ✅ 15/15 (BL-6 закрыт на проде) | ✅ 15/15 | §2.4 |
| Браузерный гостевой smoke (Playwright, 17 тестов) | ✅ 17/17 | ✅ 17/17 | §2.7 |
| Локальный ритуал `regression-postdeploy` | ✅ exit 0 | н/д | §2.8 |
| Версия сборки = HEAD | ⚠️ `8795cb75` = предок HEAD (лаг 1 коммит из-за коммитов волны в момент прогона); деплой следует за main | ❓ `local` — непроверяемо | §2.9 |
| `smoke-deploy` под сессией | ❌ нет кредов | ❌ нет кредов | §2.5 |
| `test:e2e:pages` | ❌ нет кредов (exit 2) | ❌ нет кредов (exit 2) | §2.6 |
| Playwright `roles.spec.ts` (3 роли) | ❌ skip (нет кредов) | ❌ skip | §2.7 |
| Сценарии R-03…R-11 под входом | ❌ не запускались (креды + запись в БД) | ❌ | §4 |

**Вывод:** гостевой, сетевой и браузерно-гостевой слои приёмки 21.12 подтверждены
на **обоих** хостах полностью (включая живой офлайн/refresh-контур и Playwright-smoke).
Остались только пункты, упирающиеся в **тестовые аккаунты в env** (`smoke-deploy`,
`test:e2e:pages`, `roles.spec.ts`, R-03…R-11) и в **версию сборки Layero**
(`local`). Плюс мелкий технический долг: `route-smoke` считает дефектом намеренный
404 `/api/v1/profile` (QA-06).

## 6. Осталось (для закрытия BL-7)

1. Выдать тестовые аккаунты (в env, не в репо): `SMOKE_EMAIL/PASSWORD`, `E2E_EMAIL/PASSWORD`,
   `E2E_STUDENT_*`, `E2E_TEACHER_*`, `E2E_ADMIN_*` — и прогнать `smoke-deploy.mjs`,
   `test:e2e:pages`, `roles.spec.ts` на обоих хостах (сейчас Chromium установлен,
   гостевой Playwright уже зелёный).
2. Привязать `X-Medbiohim-Build` на Layero к коммиту (сейчас `local`) — иначе критерий
   «одинаковый build = HEAD» на Layero не проверяем; на Vercel всё сходится с лагом
   на коммиты, которые волна дописывает в `main` в момент прогона.
3. Решить по `route-smoke` и `/api/v1/profile`: признать 404 намеренным (исключение в
   `tools/ops/route-smoke.mjs:83` / `:63-71`) — тогда exit 0 на обоих хостах; скрипт
   не менялся (чужой файл).
4. Прогнать ручной R-12 и ручной DevTools-offline чек-лист (7 шагов из
   `offline-token-check.mjs`) с сессией.
