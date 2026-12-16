-- Пак 1 / стр.11: эталоны открытых вопросов не должны читаться напрямую.
--
-- Проверено на живой БД 2026-12-16: у `anon` и `authenticated` оставались
-- табличные гранты (SELECT/INSERT/UPDATE/DELETE/TRUNCATE) на `public.questions`.
-- RLS `questions_read` пускает `authenticated` к любой опубликованной строке,
-- поэтому прямой PostgREST-запрос
--   GET /rest/v1/questions?select=answer,answer_pattern,solution_steps
-- отдаёт эталон открытого вопроса (и `options` с флагами `correct` у закрытых).
-- Черновик supabase/migrations/20261209120000_questions_rls_answer_grants.sql
-- не применён и, кроме того, оставляет `options` (а в нём `correct`).
--
-- Что делает миграция: отзывает табличные права и выдаёт `authenticated`
-- только безопасные колонки чтения (без answer, options, explanation,
-- answer_pattern, solution_steps). Запись остаётся прежней (RLS
-- questions_write_admin пускает только admin); worker-маршруты, которым эталон
-- нужен (admin/questions, tests/03-banks, questions.ts, preparation.ts), уже
-- читают его service-клиентом или с фолбэком на service.
--
-- ФАЙЛ НЕ ПРИМЕНЁН. Перед применением убедиться, что на проде задеплоен код,
-- где чтения с answer/options идут service-клиентом:
--   routes/questions.ts, routes/tests/03-banks.ts, routes/preparation.ts
--   (hydrateMatchingColumns), routes/admin/questions.ts (фолбэк уже есть).
-- Откат: grant all on public.questions to anon, authenticated;

begin;

revoke select, insert, update, delete, truncate, references, trigger
  on public.questions from anon;
revoke select, insert, update, delete, truncate, references, trigger
  on public.questions from authenticated;

-- Безопасные колонки для чтения студентом/преподавателем.
grant select (
  id, subject_id, module_id, topic_id, type, text, media, difficulty,
  is_published, created_at, archived_at, source, source_key,
  source_item_id, answer_status, is_hook,
  provenance_status, provenance_source, provenance_version, provenance_checked_at
) on public.questions to authenticated;

-- Запись — только через RLS questions_write_admin (admin).
grant insert, update, delete on public.questions to authenticated;

commit;
