# MEDOS DATA-003 — атомарное сохранение карт-паков (27.12.2026)

**Статус:** код + миграция применены в прод-БД (27.12), worker-тесты 1791/1791, CI после пуша.
**Источник:** `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §DATA-003 (неатомарное сохранение card packs).

## Проблема (до)

`POST /api/v1/card-packs` (`workers/api/src/routes/card-packs/02-crud.ts:31-48`) и импорт (`03-import.ts:27-44`) делали отдельные PostgREST-запросы: вставка `card_packs` → пачки `card_pack_items` по 25 → `recordVersionBestEffort`. Сбой на середине оставлял пак без карточек/версии; повтор запроса создавал дубль; идемпотентного ключа не было.

## Решение

### Миграция `database/migrations/20261227130000_card_pack_atomic_save.sql` (применена, ledger `20261227130000`)
- `card_packs.idempotency_key text` + частичный уникальный индекс `card_packs_owner_idempotency_uniq (owner_id, idempotency_key) where idempotency_key is not null`.
- RPC `public.medbiohim_save_card_pack(p_owner_id uuid, p_title, p_description, p_source, p_is_published, p_subject_slug, p_subject_id, p_items jsonb, p_idempotency_key, p_version_source, p_version_note) returns jsonb`:
  - `security definer`, `set search_path = ''`; **EXECUTE только `service_role`** (revoke public/anon/authenticated);
  - валидация: title 1..200, description ≤1000, source ∈ {user,ai}, items 1..100, front/back ≤2000 (card допустима с картинкой без текста — как `normalizeItems`), `image_file_id` UUID или null;
  - **идемпотентность:** повтор с тем же `(owner_id, idempotency_key)` возвращает существующий пак `{pack, card_count, idempotent:true}` без дублей; гонка закрыта `on conflict (owner_id, idempotency_key) where idempotency_key is not null do nothing`;
  - одной транзакцией: пак → items (`order_index` по порядку массива) → версия 1 в `content_versions` (`card_packs`, `row_key={"id":...}`, та же форма, что `packSnapshot`: title/description/subject_slug/subject_id/items);
  - любая ошибка откатывает всю функцию (plpgsql).

### Worker
- `workers/api/src/routes/card-packs/shared.ts`: `packIdempotencyKey(c, input)` (заголовок `Idempotency-Key` или `idempotency_key`/`request_id` тела, ≤128) и `savePackAtomic(c, input, items, versionSource, versionNote)` через `createServiceClient(c.env).rpc("medbiohim_save_card_pack", …)`; если сервисного клиента/`rpc` нет — `null` → прежний путь (fallback не хуже прежнего).
- `02-crud.ts` (создание) и `03-import.ts` (импорт опубликованного пака) вызывают `savePackAtomic` первыми; при успехе возвращают `{pack, card_count}` и НЕ вызывают `insertItems`/`recordVersionBestEffort` повторно (версия уже в RPC). Старый путь оставлен fallback'ом без сервисного ключа.

## Проверки (27.12)

| Проверка | Результат |
|---|---|
| `node --test test/user-content-subject.test.js test/versions-reports.test.js test/card-packs.test.js` | **28/28** (включая новый «DATA-003: создание атомарное и идемпотентное по Idempotency-Key»: повтор → тот же id, 1 пак / 1 карточка / 1 версия) |
| `node --test test/card-pack-atomic.test.js` | **2/2** (source-scan: RPC/Idempotency-Key в create/import, fallback `insertItems`; SQL: индекс, definer, search_path='', grants только service_role, `on conflict`, content_versions) |
| `workers/api`: `npx tsc --noEmit -p tsconfig.json` | **0** |
| `workers/api`: `npm test` | **1791/1791** |
| Миграция dry-run (BEGIN … ROLLBACK, `psql`) | `DRY_OK`: новый пак → 1 item → 1 версия; повтор по ключу `idempotent=true` тот же pack; пустой title/items → `22023`; rollback без следов |
| Применение в прод-БД (`psql -1`) | exit 0; `authenticated EXECUTE=f`, `service_role=t`; `idempotency_key` column=1, индекс=1; ledger-строка `20261227130000` (remote 302) |
| Проба применённой функции в транзакции с ROLLBACK | `DRY_OK pack=… items=1 versions=1` |
| `scripts/migration-ledger-guard.mjs` offline / `--remote` | offline ok (versions 304), remote ok (ledger 302 + 2 known pending) |
| root `node --test test/migration-ledger-guard.test.mjs test/architecture-fitness.test.mjs` | **8/8** |

## Rollback

```sql
drop function if exists public.medbiohim_save_card_pack(uuid,text,text,text,boolean,text,uuid,jsonb,text,text,text);
drop index if exists public.card_packs_owner_idempotency_uniq;
alter table public.card_packs drop column if exists idempotency_key;
delete from supabase_migrations.schema_migrations where version = '20261227130000';
```
Код: revert коммита; fallback-путь (без RPC) остаётся рабочим.

## Остаётся (следующие шаги DATA-003/REL-002)

- Отдельный rate limit по IP в дополнение к суточной квоте `aiDailyQuota` (генерация уже под user-квотой и `withAiCall`).
- Атомарность правки состава пака (`PATCH` меняет только метаданные) и restore-пути `05-audit.ts:97-100` (сейчас delete items + insertItems — отдельный RPC на будущее).
- DATA-002 (storage provider routing по metadata для legacy B2) и REL-001/002 — отдельные задачи.
