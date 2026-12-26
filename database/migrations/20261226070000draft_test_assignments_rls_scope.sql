-- =============================================================================
-- TESTASSIGN-RLS-SCOPE / pack-365 (волна 52, 26.12.2026):
-- RLS-политика test_assignments_teacher_write (20261207140000:235-244) не сверяет
-- область преподавателя с public.teacher_assignments: любой authenticated с ролью
-- teacher может вставить/изменить/удалить назначение с teacher_id = себе и любыми
-- group_id/студентами (и строки test_assignment_students к нему) мимо кабинета.
-- При этом у authenticated в прод-БД есть INSERT/UPDATE/DELETE на обе таблицы.
--
-- ВАРИАНТ A — REVOKE записи у authenticated (выбран):
--   * все записи в test_assignments/test_assignment_students идут только через
--     service-клиент Worker после проверки области (список путей ниже);
--   * пользовательский supabase-клиент (под RLS) только читает (SELECT).
--   Политика for all остаётся как есть для чтения, но писать под authenticated
--   больше нельзя вовсе — дыра закрыта без правки текста политики.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Файл выполнен begin … rollback; (при применении заменить
-- последний rollback на commit). Прод-БД в рамках pack-365 не менялась.
--
-- Замер в прод-БД 26.12 (read-only, information_schema.role_table_grants):
--   authenticated: test_assignments → DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE;
--   authenticated: test_assignment_students → те же 7 прав.
--   pg_policies (26.12):
--     test_assignments: test_assignments_teacher_write (ALL),
--                       test_assignments_select_teacher_or_group_v2 (SELECT)
--     test_assignment_students: test_assignment_students_teacher_write (ALL),
--                               test_assignment_students_select_own_v2 (SELECT)
--
-- Пути записи (все — service-клиент, RLS обходится, проверка области в Worker):
--   workers/api/src/routes/teacher/assigned-tests/01-create.ts:45 createServiceClient
--     :84-97   insert public.test_assignments (group-назначения, по одному на группу)
--     :104-115 insert public.test_assignments (personal-назначение, group_id null)
--     :127-128 insert public.test_assignment_students (строки студентам)
--   workers/api/src/routes/teacher/assigned-tests/03-delete.ts:15 createServiceClient
--     :19-21   delete public.test_assignments (test_assignment_students — on delete cascade,
--              20261107090000_test_assignments.sql:35)
--   Других insert/update/delete по этим таблицам в workers/api/src, src и database/migrations нет
--   (проверено rg 26.12: совпадений .insert(/.update(/.delete( по test_assignment* вне этих двух файлов нет).
--   Чтения под RLS (SELECT) — routes/teacher/assigned-tests/02-list.ts, 04-analytics.ts, 05-export.ts,
--   routes/tests/assignment-gate.ts:85-127, routes/tests/02-history.ts:114-122, routes/telegram-digest.ts:189 —
--   не затрагиваются.
--
-- Что делаем (минимально):
--   revoke insert, update, delete on table public.test_assignments from authenticated;
--   revoke insert, update, delete on table public.test_assignment_students from authenticated;
--   grant select остаётся как есть.
--   TRUNCATE/REFERENCES/TRIGGER у authenticated не вызываются через PostgREST (PostgREST
--   не умеет TRUNCATE/references/trigger) — этот черновик их не трогает; при желании
--   снять отдельным решением (TRUNCATE — не RLS-защищённая операция).
--
-- Откат (вернуть права authenticated, если после применения что-то пошло не так):
--   grant insert, update, delete on table public.test_assignments to authenticated;
--   grant insert, update, delete on table public.test_assignment_students to authenticated;
--   (исходный набор у authenticated — 7 прав: DELETE, INSERT, REFERENCES, SELECT,
--    TRIGGER, TRUNCATE, UPDATE на каждую из двух таблиц.)
--
-- Проверка после применения (ожидается 0 строк):
--   select table_name, privilege_type from information_schema.role_table_grants
--   where table_schema='public'
--     and table_name in ('test_assignments','test_assignment_students')
--     and grantee='authenticated' and privilege_type in ('INSERT','UPDATE','DELETE');
--   -- а SELECT на месте: ... and privilege_type='SELECT' → 2 строки
-- =============================================================================

begin;

-- guard 1: grant'ы записи действительно есть (иначе revoke — no-op и проблема в другом)
do $$
declare v_cnt int;
begin
  select count(*) into v_cnt
  from information_schema.role_table_grants
  where table_schema = 'public'
    and table_name in ('test_assignments', 'test_assignment_students')
    and grantee = 'authenticated'
    and privilege_type in ('INSERT', 'UPDATE', 'DELETE');
  if v_cnt < 6 then
    raise exception 'TESTASSIGN-RLS-SCOPE: expected 6 write grants (3 per table) to authenticated, found %', v_cnt;
  end if;
end $$;

revoke insert, update, delete on table public.test_assignments from authenticated;
revoke insert, update, delete on table public.test_assignment_students from authenticated;

-- guard 2: запись снята, SELECT остался
do $$
declare v_w int;
declare v_s int;
declare v_sel int;
begin
  select count(*) into v_w
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'test_assignments'
    and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE');
  select count(*) into v_s
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'test_assignment_students'
    and grantee = 'authenticated' and privilege_type in ('INSERT', 'UPDATE', 'DELETE');
  if v_w <> 0 or v_s <> 0 then
    raise exception 'TESTASSIGN-RLS-SCOPE: write grants remain (assignments=%, students=%)', v_w, v_s;
  end if;
  select count(*) into v_sel
  from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'test_assignments'
    and grantee = 'authenticated' and privilege_type = 'SELECT';
  if v_sel = 0 then
    raise exception 'TESTASSIGN-RLS-SCOPE: SELECT grant to authenticated disappeared';
  end if;
end $$;

rollback;
