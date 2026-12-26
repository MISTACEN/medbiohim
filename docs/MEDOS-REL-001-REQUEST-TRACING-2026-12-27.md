# MEDOS REL-001 — сквозной request-id и структурный лог запроса Worker (27.12.2026)

**Статус:** код + тесты + CI; прод-деплой после пуша.
**Источник:** `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §4 REL-001.

## Что было

- Next-прокси (`src/app/api/v1/[...path]/route.ts`) уже принимал/пробрасывал `x-request-id` (безопасный вид 1..64 `[A-Za-z0-9._-]`), но Worker в top-middleware **генерировал новый** `x-request-id` и игнорировал входящий — сквозного id не было; `requireAuth`/`requireAdmin` читали сырой заголовок без валидации.
- Не было структурированного access-лога запроса (route/status/duration/error_code) — только `console.error` в `onError` и запись `api_error_log`.

## Сделано

- **`workers/api/src/lib/response.ts`:** `normalizeRequestId(raw)` — принимает `1..64` символов `[A-Za-z0-9._-]`, иначе генерирует 16-hex; защита от инъекции/мусора в лог и заголовок.
- **`workers/api/src/lib/request-tracing.ts`:** Hono-middleware `requestTracing()`:
  - нормализует входящий `x-request-id` и выставляет его в ответ;
  - после обработчика пишет одну JSON-строку `{"event":"http_request","request_id", "method","route","status","duration_ms","error_code"}`;
  - `route` — шаблон Hono (`c.req.routePath`) или pathname, обрезка 200; query/body/заголовки/тексты ошибок не логируются;
  - `error_code` для ответов ≥400 извлекается из клона JSON `{error:{code}}`; при исключении — `INTERNAL` и `status=500`.
- **`workers/api/src/index.ts`:** top-middleware заменён на `requestTracing()` (+ отдельно `x-mbh-api-source: cloudflare`); неиспользуемый `requestId` убран.
- **`workers/api/src/middleware/auth.ts`:** `requireAuth`/`requireAdmin` используют `normalizeRequestId` — тот же id, что в ответе/логе, без доверия сырому заголовку.
- **`workers/api/test/request-tracing.test.js`** (новый, 5 тестов): `normalizeRequestId` negative (65 симв., пробел, перевод строки, пусто, null); middleware сохраняет валидный id и логирует route/status/duration/error_code без query/body; невалидный id отбрасывается и заменяется 16-hex; `422` логирует `error_code=VALIDATION_ERROR`; исключение → `500`/`INTERNAL` с тем же id и без текста исключения.

Next-прокси не менялся: валидация/проброс `x-request-id` и ответный заголовок уже реализованы (REL-001 в `route.ts:68-74, 97, 127, 182`).

## Проверки (27.12)

| Проверка | Результат |
|---|---|
| `workers/api`: `npx tsc --noEmit -p tsconfig.json` | **0** |
| `workers/api`: `node --test test/request-tracing.test.js` | **5/5** |
| `workers/api`: `npm test` | **1796/1796** |
| Root: `architecture-fitness` + `controller-budget` | **9/9** |

## Осталось по REL-001 (вне этого среза)

- Дашборды/агрегации по JSON-логам (error rate, p95/p99, storage/AI/catalog health) — платформенная часть Cloudflare/внешнего мониторинга; лог уже отдаёт нужные поля (`route`, `status`, `duration_ms`, `error_code`, `request_id`).
- `retry`/`provider`/`cost_band` в строке лога: у AI-вызовов своя телеметрия (`ai_events`, `admin-ai-usage`); связывание по `request_id` — следующий шаг.
- `api_error_log` уже пишет `requestId` из `x-request-id` ответа (`index.ts` onError).

## OMH-догон (27.12)

Найдены ещё 9 копий старого паттерна `c.req.header("x-request-id") || requestId()` в `workers/api/src/routes/colloquium/attempts.ts`, `colloquium/drawings.ts`, `colloquium.ts` — заменены на `normalizeRequestId(c.req.header("x-request-id"))` (импорт `requestId` убран). В `requestTracing()` после обработчика `c.res.headers.set("x-request-id", rid)` — даже raw-Response маршруты, выставившие свой id (materials/chemistry/trainers/teacher-export), отдают в заголовке единый trace id, совпадающий с JSON-логом. `workers/api` tsc = 0.
