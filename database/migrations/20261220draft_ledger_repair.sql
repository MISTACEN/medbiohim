-- 20261220draft_ledger_repair.sql — ЧЕРНОВИК (У-611 / pack-106). НЕ ПРИМЕНЯТЬ как есть.
--
-- Аудит и обоснование: docs/MIGRATION-LEDGER-2026-12-20.md
-- Замер: 2026-12-20. Base commit аудита 3fe80378856e24ccb065d675ca803bda6299ebb5
-- (перед записью файла HEAD уже 0dc2cb98547c4ee2ad1c74e0fd822acafa4f2800 — другие паки
--  коммитят параллельно; прод-БД на момент записи: remote 244 / local 277 / remote_only 15 / local_only 48).
--
-- ЧТО ДЕЛАЕТ (только если maintainer заменит последний `rollback;` на `commit;`):
--   вставляет в supabase_migrations.schema_migrations 44 строки (version, name, created_by)
--   для миграций, которых нет в ledger, но чьи объекты найдены в прод-БД (read-only проверка
--   каталога 2026-12-20): 43 версии из database/migrations (44 файла — у 20261206200000 их два)
--   + 1 версия из supabase/migrations: 20261212120000_test_answer_ordering.
--   DDL не выполняется. statements = NULL, rollback = NULL, idempotency_key = NULL —
--   как у 14 строк, вставленных 2026-12-05 (created_by = 'migrations-reconcile-2026-12-05').
--
-- ЧЕГО НЕ ДЕЛАЕТ:
--   * НЕ отмечает 5 неприменённых миграций database/migrations:
--     20261216140000, 20261216140200, 20261217120000, 20261217130000, 20261217140000;
--   * НЕ отмечает файлы supabase/migrations: 20261016120000 и 20261016130000 (уже применены
--     под версиями ledger 20261015164454 и 20261015165138 — их надо переименовать, а не вставлять),
--     20261107150000 (не применена: вьюх нет), 20261209120000 и 20261209130000 (не применены);
--   * не трогает ни одной существующей строки ledger и не выполняет DDL.
--
-- ЗАПУСК В ТЕКУЩЕМ ВИДЕ безопасен: файл заканчивается `rollback;` — всё откатывается.
--
-- ПРИМЕНЕНИЕ (решение maintainer'а):
--   1) прочитать docs/MIGRATION-LEDGER-2026-12-20.md;
--   2) заменить последнюю строку `rollback;` на `commit;`;
--   3) выполнить файл целиком;
--   4) проверить: node scripts/check-migration-ledger.mjs
--      ожидается: remote 288, local 277, local_only 5, remote_only 16
--      (15 старых версий, чьи файлы лежат только в supabase/migrations, + 20261212120000,
--       пока его файл не перенесён в database/migrations).
--
-- ОТКАТ ПОСЛЕ ПРИМЕНЕНИЯ (вернуть ledger как был; других строк с этой меткой нет):
--   begin;
--   delete from supabase_migrations.schema_migrations
--    where created_by = 'ledger-repair-2026-12-20'
--      and version in (
--   '20261206120000', '20261206180000', '20261206200000', '20261207120000', '20261207140000',
--   '20261207150000', '20261207160000', '20261207170000', '20261207180000', '20261212120000',
--   '20261213120000', '20261213160000', '20261213180000', '20261213200000', '20261213220000',
--   '20261213230000', '20261213233000', '20261213235000', '20261214010000', '20261214020000',
--   '20261214120000', '20261214180000', '20261214210000', '20261214220000', '20261214230000',
--   '20261214232000', '20261214233000', '20261215000000', '20261215120000', '20261215130000',
--   '20261215190000', '20261215200000', '20261215203000', '20261215210000', '20261215213000',
--   '20261216010000', '20261216020000', '20261216030000', '20261216070000', '20261219120000',
--   '20261219190000', '20261219230000', '20261219230100', '20261220100000'
--   );
--   -- ожидается DELETE 44
--   commit;   -- либо rollback;, если нужно только посмотреть
--   -- после отката: remote 244, local 277, remote_only 15, local_only 48

begin;

-- 1. Preflight (только чтение; при любом несовпадении — exception и ничего не пишется).
do $$
declare
  v_existing integer;
  v_anchors integer;
  v_drafts integer;
begin
  -- 1.1 Ни одна из 44 целевых версий ещё не отмечена (ожидается 0).
  select count(*) into v_existing
    from supabase_migrations.schema_migrations
   where version in (
  '20261206120000', '20261206180000', '20261206200000', '20261207120000', '20261207140000',
  '20261207150000', '20261207160000', '20261207170000', '20261207180000', '20261212120000',
  '20261213120000', '20261213160000', '20261213180000', '20261213200000', '20261213220000',
  '20261213230000', '20261213233000', '20261213235000', '20261214010000', '20261214020000',
  '20261214120000', '20261214180000', '20261214210000', '20261214220000', '20261214230000',
  '20261214232000', '20261214233000', '20261215000000', '20261215120000', '20261215130000',
  '20261215190000', '20261215200000', '20261215203000', '20261215210000', '20261215213000',
  '20261216010000', '20261216020000', '20261216030000', '20261216070000', '20261219120000',
  '20261219190000', '20261219230000', '20261219230100', '20261220100000'
     );
  if v_existing <> 0 then
    raise exception 'ledger repair preflight: % из 44 версий уже есть в ledger — ничего не вставляю', v_existing;
  end if;

  -- 1.2 Якоря применённых миграций: 13 объектов, по одному-двум на разные версии (ожидается 13).
  select (to_regclass('public.content_links') is not null)::int
       + (to_regclass('public.lab_templates') is not null)::int
       + (to_regclass('public.app_flags') is not null)::int
       + (to_regclass('public.knowledge_shards') is not null)::int
       + (to_regclass('public.agent_runs') is not null)::int
       + (to_regclass('public.ai_events') is not null)::int
       + (to_regclass('public.content_collections') is not null)::int
       + (to_regprocedure('public.community_quarantine_if_threshold_impl(uuid,integer)') is not null)::int
       + (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'srs_cards' and column_name = 'image_url'))::int
       + (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'srs_cards' and column_name = 'source_href'))::int
       + (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'questions' and column_name = 'text_key'))::int
       + (to_regclass('public.questions_subject_text_key_idx') is not null)::int
       + (exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'community_posts' and column_name = 'hidden_at'))::int
    into v_anchors;
  if v_anchors <> 13 then
    raise exception 'ledger repair preflight: якорей % из 13 — это не та база или схема уехала', v_anchors;
  end if;

  -- 1.3 Защита от не той базы: объекты НЕприменённых черновиков, которых в прод-БД быть не должно (ожидается 0).
  select (to_regclass('public.api_error_log') is not null)::int
       + (to_regclass('public.group_library_materials') is not null)::int
       + (to_regclass('public.disputed_question_queue') is not null)::int
    into v_drafts;
  if v_drafts <> 0 then
    raise exception 'ledger repair preflight: найдены объекты неприменённых черновиков (%) — проверь базу', v_drafts;
  end if;
end
$$;

-- 2. Отметки: 44 версии, только version/name/created_by. ON CONFLICT DO NOTHING — повторный запуск безопасен.
insert into supabase_migrations.schema_migrations (version, name, created_by)
values
  ('20261206120000', 'srs_card_image', 'ledger-repair-2026-12-20'),
  ('20261206180000', 'colloquium_attempts', 'ledger-repair-2026-12-20'),
  ('20261206200000', 'colloquium_drawings', 'ledger-repair-2026-12-20'),
  ('20261207120000', 'b109_answer_status', 'ledger-repair-2026-12-20'),
  ('20261207140000', 'rls_holder_tables', 'ledger-repair-2026-12-20'),
  ('20261207150000', 'b109_exclude_missing_from_score', 'ledger-repair-2026-12-20'),
  ('20261207160000', 'b264_workshop_child_policies', 'ledger-repair-2026-12-20'),
  ('20261207170000', 'diagnosticum_caption_points', 'ledger-repair-2026-12-20'),
  ('20261207180000', 'telegram_homework_drafts', 'ledger-repair-2026-12-20'),
  ('20261212120000', 'test_answer_ordering', 'ledger-repair-2026-12-20'),  -- файл в supabase/migrations (канонический database/migrations его пока не содержит)
  ('20261213120000', 'labs_public_tables', 'ledger-repair-2026-12-20'),
  ('20261213160000', 'topic_progress', 'ledger-repair-2026-12-20'),
  ('20261213180000', 'topic_closed_counts', 'ledger-repair-2026-12-20'),
  ('20261213200000', 'daily_target_xp', 'ledger-repair-2026-12-20'),
  ('20261213220000', 'streak', 'ledger-repair-2026-12-20'),
  ('20261213230000', 'short_answer', 'ledger-repair-2026-12-20'),
  ('20261213233000', 'tests_description', 'ledger-repair-2026-12-20'),
  ('20261213235000', 'long_answer', 'ledger-repair-2026-12-20'),
  ('20261214010000', 'reference_entries', 'ledger-repair-2026-12-20'),
  ('20261214020000', 'test_variant_numbers', 'ledger-repair-2026-12-20'),
  ('20261214120000', 'own_quizzes', 'ledger-repair-2026-12-20'),
  ('20261214180000', 'subject_outline', 'ledger-repair-2026-12-20'),
  ('20261214210000', 'cases', 'ledger-repair-2026-12-20'),
  ('20261214220000', 'question_hooks', 'ledger-repair-2026-12-20'),
  ('20261214230000', 'agent_passports', 'ledger-repair-2026-12-20'),
  ('20261214232000', 'confidence_levels', 'ledger-repair-2026-12-20'),
  ('20261214233000', 'content_links_backfill', 'ledger-repair-2026-12-20'),
  ('20261215000000', 'content_links', 'ledger-repair-2026-12-20'),
  ('20261215120000', 'question_state_confidence', 'ledger-repair-2026-12-20'),
  ('20261215130000', 'content_collections', 'ledger-repair-2026-12-20'),
  ('20261215190000', 'ai_events', 'ledger-repair-2026-12-20'),
  ('20261215200000', 'agent_passport_role', 'ledger-repair-2026-12-20'),
  ('20261215203000', 'agent_runs', 'ledger-repair-2026-12-20'),
  ('20261215210000', 'agent_runs_plan_kind', 'ledger-repair-2026-12-20'),
  ('20261215213000', 'agent_runs_rls_policies', 'ledger-repair-2026-12-20'),
  ('20261216010000', 'ordering_question_type', 'ledger-repair-2026-12-20'),
  ('20261216020000', 'content_versions_note', 'ledger-repair-2026-12-20'),
  ('20261216030000', 'srs_source_href', 'ledger-repair-2026-12-20'),
  ('20261216070000', 'question_snapshot_criteria', 'ledger-repair-2026-12-20'),
  ('20261219120000', 'knowledge_shards', 'ledger-repair-2026-12-20'),
  ('20261219190000', 'app_flags', 'ledger-repair-2026-12-20'),
  ('20261219230000', 'community_quarantine', 'ledger-repair-2026-12-20'),
  ('20261219230100', 'question_text_key', 'ledger-repair-2026-12-20'),
  ('20261220100000', 'quarantine_threshold_fix', 'ledger-repair-2026-12-20')
on conflict (version) do nothing;

-- 3. Контроль: ожидается ровно 44 строки с этой меткой (если меньше — часть версий уже была в ledger).
select created_by, count(*) as inserted_rows
  from supabase_migrations.schema_migrations
 where created_by = 'ledger-repair-2026-12-20'
 group by created_by;

rollback;
