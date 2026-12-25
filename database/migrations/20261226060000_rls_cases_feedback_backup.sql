-- SEC-003 / волна 50 (26.12.2026): три таблицы public без RLS и с полными
-- правами anon/authenticated читались публичным anon-ключом через PostgREST.
--
-- Замер координатора 26.12 (прод-БД, read-only):
--   relrowsecurity=false у public.cases (1 строка), public.case_questions (3),
--   public.diagnosticum_feedback_backup_20261205 (138 строк: user_id, feedback);
--   у anon и authenticated были гранты SELECT/INSERT/UPDATE/DELETE на все три.
--   Проверка живым запросом с NEXT_PUBLIC_SUPABASE_ANON_KEY:
--     GET /rest/v1/cases?select=*            → 200, content-range 0-0/1
--     GET /rest/v1/case_questions?select=*   → 206, 0-0/3
--     GET /rest/v1/diagnosticum_feedback_backup_20261205?select=* → 206, 0-0/138
--
-- Что делает миграция (только защита, данные не меняются):
--   1. включает RLS на трёх таблицах;
--   2. резервная таблица обратной связи диагностикума — только service_role
--      (грантов у anon/authenticated не остаётся; RLS без политик = никого);
--   3. у anon снимаются все гранты на cases/case_questions (анонимно они не
--      нужны нигде: студент читает условие кейса через SECURITY DEFINER RPC
--      medbiohim_cases_for_questions, он же и остаётся единственным путём);
--   4. authenticated — только admin/moderator (те же роли, что у админ-маршрута
--      admin/cases.ts: CONTENT_MODERATORS = ['admin','moderator'],
--      проверка private.has_app_role((select auth.uid()), …) — как в
--      политиках 20261207140000_rls_holder_tables.sql).
--
-- Откат (вернуть ровно как было — RLS off и гранты Supabase по умолчанию):
--   alter table public.cases disable row level security;
--   alter table public.case_questions disable row level security;
--   alter table public.diagnosticum_feedback_backup_20261205 disable row level security;
--   grant all on table public.cases, public.case_questions, public.diagnosticum_feedback_backup_20261205 to anon, authenticated;
--   drop policy if exists cases_staff_all_v1 on public.cases;
--   drop policy if exists case_questions_staff_all_v1 on public.case_questions;

begin;

alter table public.cases enable row level security;
alter table public.case_questions enable row level security;
alter table public.diagnosticum_feedback_backup_20261205 enable row level security;

revoke all on table public.diagnosticum_feedback_backup_20261205 from anon, authenticated;
revoke all on table public.cases from anon;
revoke all on table public.case_questions from anon;

drop policy if exists cases_staff_all_v1 on public.cases;
create policy cases_staff_all_v1 on public.cases
  for all to authenticated
  using (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  )
  with check (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  );

drop policy if exists case_questions_staff_all_v1 on public.case_questions;
create policy case_questions_staff_all_v1 on public.case_questions
  for all to authenticated
  using (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  )
  with check (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
  );

commit;

-- Проверка после применения (read-only):
--   select relname, relrowsecurity from pg_class
--    where relname in ('cases','case_questions','diagnosticum_feedback_backup_20261205');
--   -- ожидается: true, true, true
--   select tablename, policyname, cmd from pg_policies
--    where tablename in ('cases','case_questions') order by 1,2;
--   -- ожидается: cases_staff_all_v1, case_questions_staff_all_v1 (ALL)
--   select grantee, table_name, privilege_type from information_schema.role_table_grants
--    where table_name in ('cases','case_questions','diagnosticum_feedback_backup_20261205')
--      and grantee in ('anon','authenticated') order by 2,1,3;
--   -- ожидается: ни строки для anon; для authenticated — только cases/case_questions
--   -- Под anon-ключом: GET /rest/v1/cases?select=* → 401 (permission denied).
