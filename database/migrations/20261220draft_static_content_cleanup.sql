-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-119b / волна 13, 2026-12-20)
-- MIGRATE-6, вариант B′: судьба зеркала site_content → static_content:*.
-- Отчёт: docs/MIGRATE-6-STATIC-CONTENT-2026-12-20.md
--
-- Снимок прод-БД (2026-12-20, только SELECT):
--   site_content всего строк: 181
--   static_content:*          : 135 строк
--     octet_length(payload::text) суммарно : 12 738 187 байт (~12.1 МБ JSON-текста)
--     pg_column_size(payload) суммарно     :  3 817 111 байт (~3.6 МБ на диске)
--     updated_at: 2026-11-30T07:03:06Z … 2026-12-19T13:57:22Z
--   прочие ключи (не static_content:*)    : 46 строк (plans, lectures,
--     attestation:*, cloze*, slides*, explain*, breakdown*, …)
--
-- Кто читал static_content:* (rg -n "static_content" src workers/api/src):
--   ТОЛЬКО workers/api/src/routes/admin-content-extras.ts:
--     GET /admin/content/em-captions     → static_content:em-captions
--     GET /admin/content/bonus-manifest  → static_content:bonus-manifest
--   Остальные 133 ключа — 0 читателей (мёртвый слой).
--
-- ЧТО СДЕЛАНО ДО ПРИМЕНЕНИЯ ЭТОГО ФАЙЛА:
--   1) tools/content/mirror_static_content.mjs больше НЕ пишет static_content:*
--      (только Storage + манифест; старая запись — под флагом --legacy-site-content).
--   2) Оба манифеста админки теперь сидятся в content_collections
--      (tools/content/import_collections.mjs → manifest:em-captions,
--      manifest:bonus-manifest, kind='manifest', один документ = один элемент).
--      БЕЗ `node tools/content/import_collections.mjs --apply` (или npm run seed)
--      и БЕЗ переключения admin-content-extras.ts на content_collections
--      удалять 2 ключа НЕЛЬЗЯ — админские экраны получат 404.
--
-- КАК ПРИМЕНЯТЬ (после ревью):
--   выполнить целиком в одной транзакции; в конце стоит `rollback;` —
--   заменить на `commit;` только если preflight = ожидаемым числам,
--   а postflight: static_rows = 0, остальные ключи целы (46).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select) — состояние ДО удаления
-- -----------------------------------------------------------------------------
-- Ожидается на 2026-12-20: total 181, static_rows 135, other_rows 46,
--   static_text_bytes 12738187, static_col_bytes 3817111,
--   manifest_keys_present 2.
select
  count(*)::int                                                           as total_rows,
  count(*) filter (where key like 'static_content:%')::int                as static_rows,
  count(*) filter (where key not like 'static_content:%')::int            as other_rows,
  sum(octet_length(payload::text)) filter (where key like 'static_content:%')::bigint
                                                                          as static_text_bytes,
  sum(pg_column_size(payload)) filter (where key like 'static_content:%')::bigint
                                                                          as static_col_bytes,
  count(*) filter (where key in ('static_content:em-captions',
                                 'static_content:bonus-manifest'))::int   as manifest_keys_present
from public.site_content;

-- Сами два «живых» ключа (их содержимое должно уже лежать в content_collections
-- как manifest:em-captions / manifest:bonus-manifest — проверить ОТДЕЛЬНЫМ
-- select'ом на content_collection_items перед commit):
--
-- select c.key, count(i.*)::int as items
--   from public.content_collections c
--   left join public.content_collection_items i on i.collection_key = c.key
--  where c.key in ('manifest:em-captions', 'manifest:bonus-manifest')
--  group by 1;
-- Ожидается: по одной строке на ключ, items = 1.

-- Топ-5 самых крупных ключей слоя (для журнала; ожидается как в отчёте):
select key, octet_length(payload::text) as text_bytes, pg_column_size(payload) as col_bytes
  from public.site_content
 where key like 'static_content:%'
 order by octet_length(payload::text) desc
 limit 5;

-- -----------------------------------------------------------------------------
-- 1. УДАЛЕНИЕ слоя static_content:*
-- -----------------------------------------------------------------------------
-- Удаляется ровно префикс `static_content:%`; ключи plans/lectures/attestation/
-- cloze/slides/explain/breakdown и т. п. (46 строк) не затрагиваются.
delete from public.site_content
 where key like 'static_content:%';

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select) — состояние ПОСЛЕ удаления
-- -----------------------------------------------------------------------------
-- Ожидается: static_rows 0, other_rows 46, total_rows 46.
select
  count(*)::int                                                as total_rows,
  count(*) filter (where key like 'static_content:%')::int     as static_rows,
  count(*) filter (where key not like 'static_content:%')::int as other_rows
from public.site_content;

-- Ни один «живой» ключ не пропал (ожидается: 46 строк, по 1 на каждый ключ):
select key
  from public.site_content
 order by key;

-- -----------------------------------------------------------------------------
-- 3. ФИНАЛ: по умолчанию rollback (драфт не применён).
--    При утверждении: заменить `rollback;` на `commit;`.
-- -----------------------------------------------------------------------------
rollback;
