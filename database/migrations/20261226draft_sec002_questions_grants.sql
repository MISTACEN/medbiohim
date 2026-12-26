-- =============================================================================
-- SEC-002 (MEDOS remediation plan 2026-12-25, §2): сырые таблицы ответов
-- `public.questions` и `public.exam_questions` у клиентских ролей.
--
-- ЧЕРНОВИК (26.12.2026). НЕ ПРИМЕНЁН. Прод-БД в рамках аудита не менялась
-- (только read-only SELECT и пробы в BEGIN … ROLLBACK).
--
-- Замер прода 26.12 (pg_class.relacl / pg_attribute.attacl / pg_policies):
--   * questions:        RLS on, force off; relacl =
--       {postgres=arwdDxtm, anon=arwdDxtm, authenticated=arwdDxtm,
--        service_role=arwdDxtm}; колоночных attacl нет.
--       Политики: questions_read (authenticated, is_published),
--       questions_select_author_teacher (authenticated, admin/moderator или
--       teacher-автор теста), questions_write_admin (authenticated, ALL, admin).
--       anon-политик нет (поэтому anon видит 0 строк, но гранты ALL на таблице
--       включая TRUNCATE/REFERENCES/TRIGGER — лишние).
--   * exam_questions:   RLS on, force off; relacl =
--       {postgres=arwdDxtm, authenticated=arwdDxtm, service_role=arwdDxtm};
--       anon грантов не имеет. Политики: exam_questions_student_read_v2
--       (authenticated, is_published), exam_questions_manager_{insert,update,
--       delete}_v2 (authenticated, teacher/moderator/admin).
--
-- Что делает эта миграция (аддитивно и идемпотентно):
--   1. Полностью отзывает гранты у `anon` на `questions` (в т.ч. TRUNCATE,
--      REFERENCES, TRIGGER) и у `PUBLIC` на обе таблицы.
--   2. Для `authenticated` отзывает табличный SELECT и выдаёт колоночный
--      allowlist БЕЗ эталонов:
--        questions: без answer, options, explanation, answer_pattern,
--                   solution_steps (и без служебного text_key);
--        exam_questions: без answer.
--   3. Снимает у `authenticated` TRUNCATE/REFERENCES/TRIGGER (не нужны
--      PostgREST и не покрыты RLS).
--   4. Сохраняет INSERT/UPDATE/DELETE у `authenticated`: это существующие
--      staff-workflow (RLS questions_write_admin — только admin;
--      exam_questions_manager_* — teacher/moderator/admin). Отзыв DML сломает
--      админку/импорт до перевода их на service-клиент (см. отчёт,
--      список кодовых правок).
--   5. Явно подтверждает SELECT/INSERT/UPDATE/DELETE у service_role.
--
-- ПРЕДУСЛОВИЕ ПЕРЕД ПРИМЕНЕНИЕМ (обязательно): задеплоить кодовые правки,
-- где пользовательский клиент читает скрытые колонки (после миграции они
-- получат permission denied):
--   workers/api/src/routes/exam-questions.ts:41,55,134,142   (exam_questions.answer)
--   workers/api/src/routes/tickets.ts:102,123               (exam_questions.answer)
--   workers/api/src/routes/admin/questions.ts:18,30,46,59   (exam_questions.*)
--   workers/api/src/routes/admin/overview.ts:90,97          (exam_questions.answer)
--   workers/api/src/routes/ai/chat.ts:330                   (questions.explanation)
--   workers/api/src/lib/exam-agent.ts:104                   (уже service; сверить)
--   workers/api/src/routes/search/sources/*.ts              (service через collect.ts)
-- Остальные чтения sensitive-колонок уже идут через
-- `createServiceClient(c.env) ?? c.get("supabase")` и переживут миграцию при
-- наличии service-role key; если ключа нет — деградация/503, а не тихая утечка.
--
-- Откат (вернуть точное состояние прода на 26.12):
--   begin;
--   grant all on public.questions to anon, authenticated;
--   grant all on public.exam_questions to authenticated;
--   revoke select (id, subject_id, module_id, topic_id, type, text, media,
--     difficulty, is_published, created_at, archived_at, source, source_key,
--     source_item_id, answer_status, is_hook, provenance_status,
--     provenance_source, provenance_version, provenance_checked_at)
--     on public.questions from authenticated;
--   revoke select (id, subject_id, subject_name, subject_slug, topic, text,
--     kind, type, for_exam, for_ticket, source, is_published, created_at,
--     updated_at, plan_module_id, plan_topic_id, plan_status, sort_order,
--     answer_status) on public.exam_questions from authenticated;
--   commit;
-- (табличные grant all восстанавливают доступ ко всем колонкам; revoke
--  колоночных записей лишь чистит pg_attribute.attacl)
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- Guard 1: роли и таблицы существуют, RLS включён на обеих таблицах.
-- -----------------------------------------------------------------------------
do $$
declare
  v_missing text := '';
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    v_missing := v_missing || 'role anon; ';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    v_missing := v_missing || 'role authenticated; ';
  end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then
    v_missing := v_missing || 'role service_role; ';
  end if;
  if to_regclass('public.questions') is null then
    v_missing := v_missing || 'table public.questions; ';
  end if;
  if to_regclass('public.exam_questions') is null then
    v_missing := v_missing || 'table public.exam_questions; ';
  end if;
  if v_missing <> '' then
    raise exception 'SEC-002: не найдены объекты: %', v_missing;
  end if;

  if not (select relrowsecurity from pg_class where oid = 'public.questions'::regclass) then
    raise exception 'SEC-002: RLS выключен на public.questions — миграция остановлена';
  end if;
  if not (select relrowsecurity from pg_class where oid = 'public.exam_questions'::regclass) then
    raise exception 'SEC-002: RLS выключен на public.exam_questions — миграция остановлена';
  end if;

  -- service_role должен сохранить чтение сырых таблиц (им пользуются воркеры).
  if not has_table_privilege('service_role', 'public.questions', 'SELECT') then
    raise exception 'SEC-002: service_role не имеет SELECT на public.questions';
  end if;
  if not has_table_privilege('service_role', 'public.exam_questions', 'SELECT') then
    raise exception 'SEC-002: service_role не имеет SELECT на public.exam_questions';
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- Guard 2: все колонки allowlist и все скрываемые колонки существуют
-- (защита от schema drift: опечатка/переименование не должны «молча» выдать
--  лишнее или упасть посреди миграции).
-- -----------------------------------------------------------------------------
do $$
declare
  v_missing text := '';
  v_col text;
  v_safe_questions text[] := array[
    'id', 'subject_id', 'module_id', 'topic_id', 'type', 'text', 'media',
    'difficulty', 'is_published', 'created_at', 'archived_at', 'source',
    'source_key', 'source_item_id', 'answer_status', 'is_hook',
    'provenance_status', 'provenance_source', 'provenance_version',
    'provenance_checked_at'
  ];
  v_safe_exam_questions text[] := array[
    'id', 'subject_id', 'subject_name', 'subject_slug', 'topic', 'text',
    'kind', 'type', 'for_exam', 'for_ticket', 'source', 'is_published',
    'created_at', 'updated_at', 'plan_module_id', 'plan_topic_id',
    'plan_status', 'sort_order', 'answer_status'
  ];
  v_secret_questions text[] := array[
    'answer', 'options', 'explanation', 'answer_pattern', 'solution_steps'
  ];
  v_secret_exam_questions text[] := array['answer'];
begin
  foreach v_col in array v_safe_questions || v_secret_questions loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'questions' and column_name = v_col
    ) then
      v_missing := v_missing || 'questions.' || v_col || '; ';
    end if;
  end loop;
  foreach v_col in array v_safe_exam_questions || v_secret_exam_questions loop
    if not exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'exam_questions' and column_name = v_col
    ) then
      v_missing := v_missing || 'exam_questions.' || v_col || '; ';
    end if;
  end loop;
  if v_missing <> '' then
    raise exception 'SEC-002: не найдены колонки: %', v_missing;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. public.questions: anon/PUBLIC — полностью; authenticated — только safe SELECT.
-- -----------------------------------------------------------------------------
revoke all on public.questions from public;
revoke all on public.questions from anon;

revoke select, truncate, references, trigger on public.questions from authenticated;
-- INSERT/UPDATE/DELETE остаются (RLS questions_write_admin: только admin).

grant select (
  id, subject_id, module_id, topic_id, type, text, media,
  difficulty, is_published, created_at, archived_at, source,
  source_key, source_item_id, answer_status, is_hook,
  provenance_status, provenance_source, provenance_version,
  provenance_checked_at
) on public.questions to authenticated;

-- -----------------------------------------------------------------------------
-- 2. public.exam_questions: anon/PUBLIC — полностью; authenticated — без answer.
-- -----------------------------------------------------------------------------
revoke all on public.exam_questions from public;
revoke all on public.exam_questions from anon;

revoke select, truncate, references, trigger on public.exam_questions from authenticated;
-- INSERT/UPDATE/DELETE остаются (RLS exam_questions_manager_*: teacher/moderator/admin).

grant select (
  id, subject_id, subject_name, subject_slug, topic, text,
  kind, type, for_exam, for_ticket, source, is_published,
  created_at, updated_at, plan_module_id, plan_topic_id,
  plan_status, sort_order, answer_status
) on public.exam_questions to authenticated;

-- -----------------------------------------------------------------------------
-- 3. service_role: явно подтверждаем доступ (идемпотентно; миграция их не сужает).
-- -----------------------------------------------------------------------------
grant select, insert, update, delete on public.questions to service_role;
grant select, insert, update, delete on public.exam_questions to service_role;

commit;

-- =============================================================================
-- Проверка после применения (read-only, ожидаемые значения):
--   select 'questions' t, 'anon' r,
--          has_table_privilege('anon','public.questions','SELECT') as table_select,
--          has_column_privilege('anon','public.questions','answer','SELECT') as answer_select
--   union all
--   select 'exam_questions','anon',
--          has_table_privilege('anon','public.exam_questions','SELECT'),
--          has_column_privilege('anon','public.exam_questions','answer','SELECT');
--   -- ожидается: false / false для обеих таблиц
--
--   select table_name, column_name
--     from information_schema.column_privileges
--    where table_schema='public' and grantee='authenticated'
--      and privilege_type='SELECT'
--      and table_name in ('questions','exam_questions')
--      and column_name in ('answer','options','explanation','answer_pattern','solution_steps');
--   -- ожидается: 0 строк
--
--   -- под authenticated (любой sub): безопасные колонки читаются,
--   -- answer/options/explanation дают permission denied;
--   -- под anon: обе таблицы permission denied.
--
-- PostgREST-замечание: запрос с select=* под authenticated теперь вернёт
-- permission denied на скрытой колонке; клиенты обязаны перечислять безопасные
-- колонки явно (или ходить через серверные проекции/эндпоинты).
-- =============================================================================
