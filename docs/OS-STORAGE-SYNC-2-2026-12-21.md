# OS-STORAGE-SYNC-2 — конфликт версий `409 VERSION_CONFLICT` и «сохранить обе версии»

Волна 29 (22.12.2026). Задача `OS-STORAGE-SYNC-2` (P3), эпик OS-STORAGE-SYNC
(`docs/MEDBIOHIM-OS-EPICS-2026-12-21.md`, §OS-STORAGE-SYNC, строки 39, 68–74; OS-114, строка 149).
Инкремент 1 (`src/lib/offline/status.ts`, `use-sync-status.ts`, `SyncIndicator`) уже в main —
здесь инкремент 2: серверный ответ 409 и разрешение конфликта без молчаливой перезаписи (§20.1).

## Что сделано

| Слой | Файл | Что |
|---|---|---|
| клиент | `src/lib/offline/queue.ts` | `OutboxItem.conflict/conflict_current/conflict_at/if_match`; `flush` различает 409 (`conflict: true`): запись остаётся в очереди, помечается и пропускается в следующих прогонах, остальные записи идут дальше; `FlushReport.conflicts`; `conflicts()`, `get()`, `discard()`, `replace()`, `append()`; `OutboxStore.update()` |
| клиент | `src/lib/offline/conflict.ts` | чистые правила: `isConflictCode`, `conflictCurrentFrom`, `serverBase`, `buildKeepLocalRetry`, `collectionPath`, `buildKeepBothRecord`, `CONFLICT_CHOICES` |
| клиент | `src/lib/offline/index.ts` | `flushOutbox` → 409 даёт `lastSyncResult() === "conflict"`; `listConflicts`, `resolveConflictKeepLocal`, `resolveConflictKeepServer`, `resolveConflictKeepBoth`, `acceptedServerVersions` |
| клиент | `src/lib/offline/db.ts` | IndexedDB-хранилище: `update()` (`put` по `id`) |
| сервер | `workers/api/src/lib/version-conflict.ts` | `detectVersionConflict`, `parseVersionExpectation`, `sameVersion`, `normalizeVersion`, `versionStamp`, `versionConflictResult` (`fail("VERSION_CONFLICT", …, 409)`), `guardVersion` |
| тесты | `src/lib/__tests__/offline-queue.test.ts`, `offline-conflict.test.ts`, `offline-status.test.ts` | поведение очереди при 409, разрешение конфликта, приоритет состояния `conflict` |
| тесты | `workers/api/test/version-conflict.test.js` | 11 кейсов: совпало / не совпало / нет ожидания / пусто / строки / числа / `If-Match` / форма 409 / `guardVersion` |
| док | `docs/OS-STORAGE-SYNC-2-2026-12-21.md` | этот файл |

`src/lib/offline/status.ts` не менялся: вход `lastSend: "conflict"` уже даёт состояние `conflict`
(и оно приоритетнее `sending`/`waiting_network` — проверено тестом).

## Контракт `409 VERSION_CONFLICT` (сервер)

**Запрос.** Клиент присылает версию, которую правил, одним из способов:

| Источник | Пример | Приоритет |
|---|---|---|
| заголовок `If-Match` | `If-Match: W/"2026-12-21T10:00:00.000Z"`, `"7"`, `v9` | 1 |
| тело `expected_version` | номер версии (`2` или `"2"`) | 2 |
| тело `base_updated_at` | ISO-время `updated_at`, которое видел клиент | 3 |

Пустое значение, `null`, `*` (`If-Match: *`) — ожидания нет, запись проходит без проверки
(старые клиенты и офлайн-записи, созданные до инкремента 2). Пустой `If-Match` пропускается
к полям тела.

**Сравнение** (`sameVersion`): строки — после снятия `W/`, кавычек и пробелов; ISO-время — по
моменту (`2026-12-21T10:00:00Z` ≡ `2026-12-21T10:00:00.000Z`); числа и числовые строки — как
числа (`"3"` ≡ `3`, `3` ≡ `3.0`); `0` — валидное ожидание, а не «пусто». Сравнивается с
`updated_at` текущей строки, а если его нет — с `version_no`.

**Ответ при несовпадении** — `409`, тело записи НЕ меняется (конфликт не применяется):

```json
{
  "ok": false,
  "error": {
    "code": "VERSION_CONFLICT",
    "message": "Запись на сервере уже изменилась — сохранение не применено. Оставьте серверную версию или сохраните обе.",
    "details": { "current": { "id": "lec-1", "updated_at": "2026-12-21T10:05:00.000Z", "version_no": 4 } }
  },
  "requestId": "…"
}
```

`details.current` — `{ id, updated_at, version_no }` (что не передано — `null`); если строки нет
вовсе — `current: null`. Клиентский `normalizeApiResult` сохраняет `details` как `error.details`,
оттуда `conflictCurrentFrom` берёт `current`.

**Подключение в маршруте** (одна строка после чтения текущей записи и проверки владельца, до
записи в БД):

```ts
// my-lectures.ts / my-questions.ts — из src/routes: "../lib/version-conflict.ts"
// card-packs/02-crud.ts — из src/routes/card-packs: "../../lib/version-conflict.ts"
import { guardVersion } from "../lib/version-conflict.ts";
// …
const conflict = guardVersion({ headers: c.req.raw.headers, body: input }, store.items[index], rid);
if (conflict) return c.json(conflict.body, conflict.status as 409);
```

`guardVersion` возвращает `null` (можно писать) или готовый `{ body, status: 409 }` из
`fail("VERSION_CONFLICT", …, 409)`. Для `card-packs` строка читает текущую строку пака
(`.select("id,updated_at,version_no")` до `update`) — там строка не читается заранее.

### Эндпоинты, куда надо вставить строку

Все три — PATCH «своих» сущностей, куда в будущем пишет офлайн-редактор; все три в зоне волны 26
(`routes/{my-lectures,my-questions,card-packs}`), поэтому **не трогались**:

| Файл:строка | Точка вставки | Что сравнивать |
|---|---|---|
| `workers/api/src/routes/my-lectures.ts:184` (после проверки владельца, перед `const updated = {…}` на 185) | `const current = store.items[index];` | `store.items[index]` (`id`, `updated_at`) |
| `workers/api/src/routes/my-questions.ts:179` (после `if (!own(…))`, перед `const merged = …` на 184) | `const current = store.items[index];` | `store.items[index]` (`id`, `updated_at`) |
| `workers/api/src/routes/card-packs/02-crud.ts:74` (в начале `try`, до `.update(patch)` на 77) | дочитать `updated_at` пака (`select("id,updated_at")…maybeSingle()`), либо добавить `.eq("updated_at", base)` в сам `update` | строка `card_packs` |

Сейчас офлайн-очередь (`submitOrQueue`) пишет только `POST /trainers/feed/answer` и
`POST /srs/review` — это не PATCH и не версионные записи; подключение helper'а к ним не требуется.

## Как клиент различает и разрешает конфликт

1. `flushOutbox` отправляет запись (`api(item.path, { method, body, headers: If-Match })`).
2. Ответ `409` с кодом `VERSION_CONFLICT` (также `CONFLICT`/`VERSION_MISMATCH`) — не временная
   ошибка (`isTemporaryFailure` его не знает) и не окончательный отказ (422/401):
   - запись НЕ снимается и НЕ отправляется повторно сама (`if (item.conflict) continue`);
   - ей ставятся `conflict: true`, `conflict_current` (из `details.current`), `conflict_at`;
   - остальные записи очереди уходят дальше — конфликт не блокирует outbox;
   - после прогона `report.conflicts > 0` → `lastSyncResult() === "conflict"` →
     `deriveSyncState` даёт состояние `conflict` («Конфликт версий»), а не `error`/`synced`.
   - `FlushReport` получил поле `conflicts` (число записей с неразрешённым конфликтом).
3. `listConflicts()` — записи, ждущие решения. Решения (все — в `src/lib/offline/index.ts`):

| Решение | Функция | Что происходит с очередью | Что на сервере |
|---|---|---|---|
| «Оставить серверную» | `resolveConflictKeepServer(id)` | запись удаляется из outbox; `{ path, at, current }` пишется в `acceptedServerVersions()` | без изменений |
| «Сохранить локальную» | `resolveConflictKeepLocal(id)` | та же запись (тот же `id`/место в очереди) получает новый `client_id`, `base_updated_at` = `updated_at` сервера (или `expected_version` = `version_no`), `If-Match: W/"<версия>"`, признаки конфликта сняты; сразу `flushOutbox()` | PATCH проходит проверку и заменяет серверную версию локальной |
| «Сохранить обе версии» | `resolveConflictKeepBoth(id)` | локальная версия добавляется НОВОЙ записью: `method: "POST"`, путь коллекции (`/my-lectures/<id>` → `/my-lectures`), без `id` и полей ожидания версии, новый `client_id`; конфликтная PATCH-запись снимается; сразу `flushOutbox()` | сервер создаёт вторую запись; серверная остаётся нетронутой |

«Сохранить обе версии» не перезаписывает серверную версию и не теряет локальную: локальный текст
целиком уходит новым POST, `client_id` новый (повтор новой записи идемпотентен сам по себе).
Подписи для UI — `CONFLICT_CHOICES` в `conflict.ts`.

Если сервер не прислал версию в 409 (`details.current` пуст), «сохранить локальную» уходит без
ожидания (`If-Match` пуст) — это осознанный повтор поверх серверной версии по выбору пользователя.

## Проверки

```bash
# из корня репозитория
npx vitest run src/lib/__tests__/offline-queue.test.ts src/lib/__tests__/offline-status.test.ts \
  src/lib/__tests__/offline-conflict.test.ts 2>&1 | grep -E "Test Files|Tests "
npx tsc --noEmit -p tsconfig.json
node --test test/architecture-fitness.test.mjs 2>&1 | grep -E "^ℹ (tests|pass|fail)"
# из workers/api
cd workers/api
npx tsc --noEmit -p tsconfig.json
node --test test/version-conflict.test.js 2>&1 | grep -E "^ℹ (tests|pass|fail)"
```

## Что осталось

- Вставить строку `guardVersion` в три PATCH-маршрута выше (после снятия зоны волны 26) — тогда
  сервер начнёт отвечать 409 на реальные правки.
- Клиент должен прикладывать `base_updated_at`/`expected_version` к офлайн-PATCH-записям
  (сейчас `submitOrQueue` шлёт только POST; очередь поля сохраняет, если они есть в payload).
- UI выбора («Сохранить мою версию» / «Оставить серверную» / «Сохранить обе версии») поверх
  `listConflicts()` и `resolveConflict*` — шаг (3) OS-STORAGE-SYNC.
- `src/lib/api/client.ts` `codeForStatus`: 409 без `error.code` в теле сейчас даст код `""` и
  запись будет снята как окончательный отказ; сервер по контракту код присылает всегда, но
  одна строка `if (status === 409) return "VERSION_CONFLICT";` закрыла бы и прокси-ответы
  (файл вне зоны этого пака — не менялся).
- `acceptedServerVersions()` — журнал за сессию (не переживает перезагрузку; сама запись уже
  удалена из outbox).
