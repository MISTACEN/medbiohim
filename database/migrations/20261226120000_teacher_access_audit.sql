-- =============================================================================
-- TEACHER-AUDIT-ACCESS / wave61 (26.12.2026): минимальный аудит доступа
-- преподавателя к данным студентов (кто, маршрут, студент, время).
-- Решение владельца 26.12: вариант А — минимальный аудит, без хранения самих
-- данных студентов (только идентификаторы и контекст действия).
--
-- Что делает миграция (additive, идемпотентная, данные не меняются):
--   1. создаёт таблицу public.teacher_access_audit;
--   2. индексы по времени, по автору и по студенту (для разбора инцидентов);
--   3. RLS без политик + revoke у anon/authenticated (доступа с клиента нет);
--      писать может только service_role — из Worker, lib/teacher-audit.ts
--      (маршруты teacher/students.ts, teacher/assignments.ts, teacher/review.ts);
--   4. комментарии к таблице и колонкам, включая retention: хранение не менее
--      1 года; чистка записей старше года — отдельной задачей/регламентом.
--
-- В файле только DDL; обёрнут в begin … commit, как соседние additive-миграции
-- (20261225120000_*, 20261226060000_*), отката в конце файла нет.
--
-- Проверка после применения (read-only):
--   select relname, relrowsecurity from pg_class
--    where relname = 'teacher_access_audit';
--   -- ожидается: relrowsecurity = true
--   select grantee, privilege_type from information_schema.role_table_grants
--    where table_schema = 'public' and table_name = 'teacher_access_audit'
--      and grantee in ('anon', 'authenticated');
--   -- ожидается: ни строки
--   select indexname from pg_indexes
--    where schemaname = 'public' and tablename = 'teacher_access_audit'
--    order by 1;
--   -- ожидается: 3 индекса (+ первичный ключ): created_at, (actor_id, created_at),
--   --            (student_id, created_at)
-- =============================================================================

begin;

create table if not exists public.teacher_access_audit (
  id bigserial primary key,
  created_at timestamptz not null default now(),
  actor_id uuid not null,
  action text not null,
  student_id uuid null,
  route text not null default '',
  meta jsonb not null default '{}'::jsonb
);

create index if not exists teacher_access_audit_created_at_idx
  on public.teacher_access_audit (created_at);

create index if not exists teacher_access_audit_actor_created_idx
  on public.teacher_access_audit (actor_id, created_at);

create index if not exists teacher_access_audit_student_created_idx
  on public.teacher_access_audit (student_id, created_at);

alter table public.teacher_access_audit enable row level security;

revoke all on table public.teacher_access_audit from anon, authenticated;
revoke all on sequence public.teacher_access_audit_id_seq from anon, authenticated;

-- Пишет только сервисный клиент Worker (service_role, обходит RLS).
-- Явный grant — чтобы право не зависело от default privileges проекта.
grant select, insert on table public.teacher_access_audit to service_role;
grant usage, select on sequence public.teacher_access_audit_id_seq to service_role;

comment on table public.teacher_access_audit is
  'Журнал доступа преподавателей к данным студентов (TEACHER-AUDIT-ACCESS, 26.12.2026): кто (actor_id), действие (action), студент (student_id), маршрут (route), время (created_at). Пишет только service_role из Worker (lib/teacher-audit.ts); anon и authenticated доступа не имеют (RLS без политик + revoke). Хранение не менее 1 года; чистка записей старше года — отдельной задачей.';

comment on column public.teacher_access_audit.id is
  'Первичный ключ журнала (bigserial).';
comment on column public.teacher_access_audit.created_at is
  'Когда произошёл доступ (по умолчанию now()). Хранение записей — не менее 1 года.';
comment on column public.teacher_access_audit.actor_id is
  'Кто получил доступ: id пользователя из контекста запроса (users.id / auth.uid). Пишется только service_role.';
comment on column public.teacher_access_audit.action is
  'Действие/маршрут чтения: например teacher.students.list, teacher.students.detail, teacher.assignments.list.';
comment on column public.teacher_access_audit.student_id is
  'Студент, чьи данные читались (для списочных маршрутов — null).';
comment on column public.teacher_access_audit.route is
  'Фактический путь HTTP-запроса (c.req.path).';
comment on column public.teacher_access_audit.meta is
  'Дополнительный контекст действия (jsonb, по умолчанию пустой объект); персональных данных студентов не содержит.';

commit;
