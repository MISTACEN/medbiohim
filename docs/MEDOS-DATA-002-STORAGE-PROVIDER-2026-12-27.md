# MEDOS DATA-002 — провайдер хранилища из metadata файла (27.12.2026)

**Статус:** срез «provider routing» выполнен и проверен; оставшиеся пункты DATA-002 перечислены ниже.
**Источник:** `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §DATA-002 (storage provider metadata).

## Что было

- `workers/api/src/routes/files.ts` при загрузке писал `storage_provider: "upstash_blob"` всегда — даже если `getStorageBackend()` выбрал B2 (B2 имеет приоритет при настроенных `B2_*`).
- Скачивание `GET /files/:id/download` и метаданные `GET /files/:id` брали `getStorageBackend(c.env)` (текущий приоритет env), игнорируя `files.storage_provider` записи: B2 мог «перехватить» upstash_blob-файл и наоборот; для `unknown`/`external`/`spaceweb` бэкенд не был определён.

## Сделано

- `workers/api/src/lib/b2.ts`: новый экспорт `getStorageBackendByName(env, "b2" | "upstash")` — конкретный бэкенд без env-приоритета (`b2Backend` / `upstashBackend`).
- `workers/api/src/routes/files.ts`:
  - `getBucketForFile(env, file)` — маршрутизация по `file.storage_provider`: `b2` → B2, `upstash_blob` → Upstash; `unknown`/`external`/`spaceweb`/пусто → **null** (не угадываем; отдаём `FILE_UNAVAILABLE` 503 / `download.status="unavailable"`);
  - `GET /:id/download`: `getBucketForFile(c.env, file)` вместо `getBucket(c.env)`; при null — `503 FILE_UNAVAILABLE` «Файл хранится в неподключённом архивном хранилище»;
  - `GET /:id`: download-ссылка только если `getBucketForFile` вернул бэкенд;
  - загрузка пишет фактический провайдер выбранного бэкенда: `storage_provider: bucket.provider === "b2" ? "b2" : "upstash_blob"` (оба значения разрешены `files_storage_provider_check`; `b2` оставлен в CHECK как исторический).
- Тесты: `upload-limits.test.js` (ждёт условную запись провайдера), `supabase-contract.test.js` (source-scan: `getBucketForFile`, `getStorageBackendByName(env,"b2"/"upstash")`, вызов в обоих маршрутах).

## OMH-догон: остальные читатели `files` (27.12)

Тот же класс ошибки найден в других маршрутах, читающих `files` и подписывающих/отдающих объект через `getStorageBackend(c.env)`: добавлен `getStorageBackendForProvider(env, providerRaw)` в `workers/api/src/lib/b2.ts`, `files.ts` делегирует в него; по metadata `storage_provider` теперь маршрутизируются:
- `group-library/download.ts` (select + signedReadUrl по `file.storage_provider`);
- `mentor/documents.ts` (`BridgeFile.storage_provider`, select + `bucket` по `access.file.storage_provider`);
- `admin/preparation-submissions.ts` (список очереди: select `storage_provider`, `keys` хранит `{key,provider}`, подпись на строку);
- `trainers/04-mine.ts` (список «Своих препаратов»: select `storage_provider`, `keys` `{key,provider}`, подпись на строку);
- `trainers/user-image.ts` (select + backend после чтения metadata; нет provider → null/404);
- `workshop/catalog.ts` (select + чтение PDF бэкендом `pdf.storage_provider`).
Остаток: `workshop/items.ts` читает `workshop_item_files` (в таблице нет `storage_provider`; `file_id` — nullable FK на `files`) — нужна отдельная миграция/метаданные. `storage.ts` пишет/читает свои ключи без `files` (текущий backend) — не затронуто. Тесты-сканы обновлены (supabase-contract: `getStorageBackendForProvider` в files.ts / `getStorageBackendByName` в b2.ts; mentor-documents: select с `storage_provider`); tsc workers/api = 0.

## Проверки (27.12)

| Проверка | Результат |
|---|---|
| `workers/api`: `npx tsc --noEmit -p tsconfig.json` | **0** |
| `workers/api`: `npm test` | **1791/1791** |
| `node --test test/upload-limits.test.js test/supabase-contract.test.js test/file-access-personal.test.js` | **25/25** |
| Root `node --test test/architecture-fitness.test.mjs test/controller-budget.test.mjs` | **9/9** (файлы в бюджете: files.ts 332, b2.ts 189) |
| Прод-БД (read-only): `select storage_provider,status,count(*),count(object_key) from public.files group by 1,2` | `unknown/deleted 1/1` — активных файлов с иным/неизвестным провайдером нет; строку не перезаписываем |

## Что осталось по DATA-002 (вне этого среза)

- **Idempotency-Key на upload**: колонки/уникального ключа нет; повтор загрузки создаёт новый файл. Нужна схема (`files.idempotency_key` или таблица запросов) + RPC/индекс; отдельная задача.
- **Диагностика наличия объекта для legacy `unknown`**: текущая строка `unknown/deleted` (1 шт., object_key есть) — статус `deleted`, восстанавливать нечего; для будущих `unknown` нужен read-only probe через B2/Upstash API (у бэкендов интерфейс не имеет `head`; потребуется метод `exists`).
- **`storage_version`/`mime`/`size`** уже есть в `files` (mime_type, size_bytes, sha256, storage_provider, object_key); версия схемы хранилища не ведётся.
- Остальные маршруты, пишущие в хранилище (`storage.ts`, `group-library`, `workshop`, `trainers`, `mentor/documents`), создают объекты в текущем бэкенде и не читают старые записи `files` — их маршрутизация по metadata не требуется.

## Rollback

Реверт коммита (изменения только в коде/тестах); прод-БД не менялась. Файлы, уже записанные с неверным `upstash_blob` при настроенном B2, отсутствуют (активных B2-файлов в `files` нет: 0 строк b2/spaceweb/external).
