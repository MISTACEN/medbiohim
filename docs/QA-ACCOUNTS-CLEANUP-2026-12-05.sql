-- ============================================================================
--  ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без явного решения владельца проекта.
--  Баги: B-153 / B-204 — тестовые (QA/e2e) аккаунты попали в реальные учебные
--  группы и видны студентам в составе группы, рейтингах, ДЗ и каталоге тестов.
--
--  Снимок базы: 2026-12-05, прод Supabase (роль postgres), read-only разбор.
--  Отчёт: docs/QA-ACCOUNTS-CLEANUP-2026-12-05.md
--
--  Всё ниже — точечные изменения ПО КОНКРЕТНЫМ id (никаких LIKE/шаблонов
--  в UPDATE/DELETE: шаблон по email однажды снесёт реального студента).
--  Скрипт идемпотентен: повторный запуск ничего не меняет.
--  Каждый блок можно применять отдельно. Блок 6 (полное удаление) — только
--  после блоков 1–5 и только по отдельному разрешению.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- ШАГ 0. Предпроверка (только чтение). Выполнить и сохранить вывод.
-- ---------------------------------------------------------------------------

select u.id, u.email, u.full_name, u.created_at::date as created,
       coalesce((select string_agg(r.code, ',') from public.user_roles ur
                 join public.roles r on r.id = ur.role_id
                 where ur.user_id = u.id), '') as roles
from public.users u
where u.id in (
  '96b03e23-9682-4152-98bc-4b594e5f5cd5',  -- e2e.student.2026@gmail.com
  'cdc9d1ad-081c-4644-b75f-40c016d44ab7',  -- e2e-student@medbiohim.test
  '8404a5a6-ade7-4e5a-aa22-16d83d1f95be',  -- qa-student@medbiohim.test
  'b33a1be2-e1d2-4011-927c-fa4b49e09aca',  -- qa-proverka@medbiohim.test (starosta + admin)
  '9e0e1a53-45be-41a5-a4df-506e01b0be50',  -- audit.student.mx2y7ol8@medbiohim.test
  'ec830758-68ef-4635-9dac-03e740274800',  -- audit-bot-21ac285c@test.local
  'b9e8ceb2-14bd-4772-8a29-49790bb77ccb',  -- e2e-admin@medbiohim.test
  'e9ec4ec5-dcf6-41d0-a336-b80da8680b9e',  -- qa-admin@medbiohim.test
  'a0821a1f-c241-492b-9f19-b04235e88105',  -- qa-teacher@medbiohim.test
  '0fd85bc9-ce70-4a3d-a80a-fb0af76a7c1a',  -- e2e-teacher@medbiohim.test
  '5a16df4b-8af6-4364-91b8-0d9ad1069d7b'   -- audit.teacher.mx2y7ol8@medbiohim.test
)
order by u.created_at;

select gm.id as membership_id, gm.user_id, u.email, g.code as group_code,
       gm.role_in_group::text, gm.is_active, gm.joined_at::date
from public.group_memberships gm
join public.users u on u.id = gm.user_id
join public.groups g on g.id = gm.group_id
where gm.user_id in (
  '96b03e23-9682-4152-98bc-4b594e5f5cd5',
  'cdc9d1ad-081c-4644-b75f-40c016d44ab7',
  '8404a5a6-ade7-4e5a-aa22-16d83d1f95be',
  'b33a1be2-e1d2-4011-927c-fa4b49e09aca',
  '9e0e1a53-45be-41a5-a4df-506e01b0be50',
  'ec830758-68ef-4635-9dac-03e740274800'
)
order by g.code, gm.joined_at;

-- Ожидаемо на 2026-12-05: 7 строк, из них 6 is_active = true
-- (МБХ-201: 5, группа «ре»: 1), одна строка уже is_active = false.

-- ---------------------------------------------------------------------------
-- ШАГ 1. Бэкап (rollback-точка). Отдельная транзакция, только создание таблиц.
-- ---------------------------------------------------------------------------

begin;

create schema if not exists qa_cleanup;

create table if not exists qa_cleanup.bak_20261205_group_memberships as
select * from public.group_memberships
where id in (
  '2efd9321-021b-44bb-832b-d869e780f7bc',
  'd3c23466-8f58-4038-8367-97a3b84c0e8c',
  'e2a5efdf-f179-403a-9bb3-c5dc43d777a0',
  'd8764bc1-f139-4b8f-a3b9-02d61138e487',
  '85d10df1-c29d-42e7-9bbe-3766da8c291d',
  'b880cf89-ab7d-4d7b-95f4-391e88cd0527'
);

create table if not exists qa_cleanup.bak_20261205_user_roles as
select * from public.user_roles
where (user_id, role_id) in (
  ('b9e8ceb2-14bd-4772-8a29-49790bb77ccb', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- e2e-admin / admin
  ('e9ec4ec5-dcf6-41d0-a336-b80da8680b9e', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- qa-admin / admin
  ('b33a1be2-e1d2-4011-927c-fa4b49e09aca', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- qa-proverka / admin
  ('0fd85bc9-ce70-4a3d-a80a-fb0af76a7c1a', '0487992b-f435-4c43-99dd-c36b93384208'), -- e2e-teacher / teacher
  ('a0821a1f-c241-492b-9f19-b04235e88105', '0487992b-f435-4c43-99dd-c36b93384208'), -- qa-teacher / teacher
  ('5a16df4b-8af6-4364-91b8-0d9ad1069d7b', '0487992b-f435-4c43-99dd-c36b93384208')  -- audit.teacher / teacher
);

create table if not exists qa_cleanup.bak_20261205_activity_events as
select * from public.activity_events
where user_id in (
  'b33a1be2-e1d2-4011-927c-fa4b49e09aca',
  '9e0e1a53-45be-41a5-a4df-506e01b0be50',
  '8404a5a6-ade7-4e5a-aa22-16d83d1f95be'
);

create table if not exists qa_cleanup.bak_20261205_tests as
select * from public.tests
where id in (
  '5ad3d948-56a4-4a62-a5a1-44d4d91f1fe6',  -- qa-teacher: «QA: нервная система (2 вопроса)»
  'd155c4f2-bcb6-41fb-83f8-66101e0102af'   -- qa-teacher: «Приёмка M5: назначение преподавателем»
);

create table if not exists qa_cleanup.bak_20261205_homeworks as
select * from public.homeworks
where id = 'a38ade56-0111-4188-bca2-f5bcc683548b'; -- qa-proverka: «Аудит: домашнее задание» (МБХ-201)

commit;

-- ---------------------------------------------------------------------------
-- ШАГ 2. Убрать тестовые аккаунты из состава групп.
-- is_active = false — именно этот флаг фильтруют все читатели состава:
--   workers/api/src/routes/staff/01-groups.ts:40      (староста/админ)
--   workers/api/src/routes/teacher/core.ts:38         (кабинет преподавателя)
--   workers/api/src/routes/teacher/students.ts        (список студентов)
--   workers/api/src/routes/groups.ts:78,86            (размер и «мои группы»)
--   workers/api/src/routes/study-prep/quest-routes.ts:138 (лига группы)
-- role_in_group сбрасываем в 'student': иначе повторное вступление
-- (block8/03-join-requests.ts:94 ставит только is_active = true) вернёт
-- qa-proverka права старосты.
-- ---------------------------------------------------------------------------

begin;

update public.group_memberships
   set is_active = false,
       role_in_group = 'student'
 where is_active = true
   and id in (
     '2efd9321-021b-44bb-832b-d869e780f7bc', -- e2e-student@medbiohim.test, МБХ-201
     'e2a5efdf-f179-403a-9bb3-c5dc43d777a0', -- e2e.student.2026@gmail.com, МБХ-201
     'd8764bc1-f139-4b8f-a3b9-02d61138e487', -- qa-student@medbiohim.test, МБХ-201
     '85d10df1-c29d-42e7-9bbe-3766da8c291d', -- qa-proverka@medbiohim.test, МБХ-201 (была starosta)
     'd3c23466-8f58-4038-8367-97a3b84c0e8c', -- audit.student.mx2y7ol8@medbiohim.test, МБХ-201
     'b880cf89-ab7d-4d7b-95f4-391e88cd0527'  -- audit-bot-21ac285c@test.local, группа «ре»
   );

-- Ожидаемо: UPDATE 6.

commit;

-- ---------------------------------------------------------------------------
-- ШАГ 3. Снять админские и преподавательские роли с тестовых аккаунтов.
-- Пароли этих учёток не менялись и неизвестны; админ-роль открывает SQL-консоль
-- с service-role (P-153), поэтому снятие роли обязательно, а не «на потом».
-- Роль student НЕ трогаем: строка user_roles(student) остаётся, чтобы не
-- ломать FK/аудит; фактически аккаунт уже ни в одной активной группе.
-- ---------------------------------------------------------------------------

begin;

delete from public.user_roles
 where (user_id, role_id) in (
   ('b9e8ceb2-14bd-4772-8a29-49790bb77ccb', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- e2e-admin  -> admin
   ('e9ec4ec5-dcf6-41d0-a336-b80da8680b9e', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- qa-admin   -> admin
   ('b33a1be2-e1d2-4011-927c-fa4b49e09aca', '2b1f5e17-3a26-4ed4-bb22-b03e82f237a2'), -- qa-proverka-> admin
   ('0fd85bc9-ce70-4a3d-a80a-fb0af76a7c1a', '0487992b-f435-4c43-99dd-c36b93384208'), -- e2e-teacher   -> teacher
   ('a0821a1f-c241-492b-9f19-b04235e88105', '0487992b-f435-4c43-99dd-c36b93384208'), -- qa-teacher    -> teacher
   ('5a16df4b-8af6-4364-91b8-0d9ad1069d7b', '0487992b-f435-4c43-99dd-c36b93384208')  -- audit.teacher -> teacher
 );

-- Ожидаемо: DELETE 6.

commit;

-- ---------------------------------------------------------------------------
-- ШАГ 4. Убрать тестовые артефакты из выдачи студентам.
-- 4a. Два опубликованных теста qa-teacher лежат в общем каталоге:
--     GET /tests читает is_published = true AND archived_at is null.
-- 4b. QA-ДЗ qa-proverka висит в МБХ-201 со сроком 05.12.2026 и видно всем
--     восьми реальным участникам. Список ДЗ (homework/01-create.ts:39-44)
--     НЕ фильтрует status/archived, поэтому status = 'archived' не помогает —
--     а тип homework_status вообще знает только ('open','completed'), так что
--     UPDATE status = 'archived' упадёт. Единственный способ спрятать, не
--     удаляя строку: group_id = null — задание становится «личным» и видно
--     только автору (qa-proverka). Сданные работы при этом сохраняются.
-- ---------------------------------------------------------------------------

begin;

update public.tests
   set is_published = false,
       archived_at = now()
 where archived_at is null
   and id in (
     '5ad3d948-56a4-4a62-a5a1-44d4d91f1fe6',
     'd155c4f2-bcb6-41fb-83f8-66101e0102af'
   );
-- Ожидаемо: UPDATE 2.

update public.homeworks
   set group_id = null
 where group_id = 'a1000000-0000-4000-8000-000000000002'  -- МБХ-201
   and id = 'a38ade56-0111-4188-bca2-f5bcc683548b';
-- Ожидаемо: UPDATE 1.

commit;

-- ---------------------------------------------------------------------------
-- ШАГ 5. Убрать тестовые аккаунты из недельного рейтинга (глобальный /league).
-- /api/v1/league читает activity_events без привязки к группе
-- (workers/api/src/routes/league.ts:112-144 и RPC medbiohim_week_leaderboard),
-- поэтому is_active = false их НЕ скрывает: на неделе 30.11–04.12
-- qa-proverka набрала 19 × test_finished = 190 очков и стояла второй.
-- Здесь 22 события трёх тестовых учёток. Если предпочитаете не удалять —
-- эквивалент: добавить в RPC/выборку фильтр по активным участникам групп
-- (это отдельная правка кода, не SQL).
-- Кэш лиги живёт 120 с (league.ts:40) — новое состояние видно через ≤ 2 мин.
-- ---------------------------------------------------------------------------

begin;

delete from public.activity_events
 where user_id in (
   'b33a1be2-e1d2-4011-927c-fa4b49e09aca',  -- 19 событий
   '9e0e1a53-45be-41a5-a4df-506e01b0be50',  -- 2 события
   '8404a5a6-ade7-4e5a-aa22-16d83d1f95be'   -- 1 событие
 )
   and created_at >= '2026-11-01'::timestamptz;  -- предохранитель: только недавние

-- Ожидаемо: DELETE 22.

commit;

-- ---------------------------------------------------------------------------
-- ШАГ 6. НЕ ВЫПОЛНЯТЬ без отдельного разрешения: полное удаление учёток.
--
-- Что произойдёт (проверено по pg_constraint):
--   tests.created_by            -> ON DELETE SET NULL  (тест останется, но уже
--                                  без автора; поэтому сначала шаг 4a!)
--   homeworks.created_by        -> ON DELETE CASCADE   (удалит и сданные работы)
--   group_memberships/user_roles/activity_events/test_attempts/homework_submissions
--                               -> ON DELETE CASCADE
--
-- auth.users удалять из SQL нельзя: Supabase Auth хранит пароли/сессии, и
-- прямые DELETE в auth-схеме ломают GoTrue. Правильный путь —
--   DELETE {SUPABASE_URL}/auth/v1/admin/users/{id}
-- с ключом service_role, по одному на учётку.
-- Публичную строку удалять ПЕРВОЙ (каскады), auth-строку — второй,
-- иначе останется «призрак»: вход работает, public.users нет.
-- ---------------------------------------------------------------------------

/*
begin;

delete from public.users
 where id in (
   '96b03e23-9682-4152-98bc-4b594e5f5cd5',
   'cdc9d1ad-081c-4644-b75f-40c016d44ab7',
   '8404a5a6-ade7-4e5a-aa22-16d83d1f95be',
   'b33a1be2-e1d2-4011-927c-fa4b49e09aca',
   '9e0e1a53-45be-41a5-a4df-506e01b0be50',
   'ec830758-68ef-4635-9dac-03e740274800',
   'b9e8ceb2-14bd-4772-8a29-49790bb77ccb',
   'e9ec4ec5-dcf6-41d0-a336-b80da8680b9e',
   'a0821a1f-c241-492b-9f19-b04235e88105',
   '0fd85bc9-ce70-4a3d-a80a-fb0af76a7c1a',
   '5a16df4b-8af6-4364-91b8-0d9ad1069d7b'
 );

commit;
*/

-- ---------------------------------------------------------------------------
-- ШАГ 7. Проверка после применения (только чтение).
-- ---------------------------------------------------------------------------

-- 7.1 В реальной группе не осталось тестовых:
select g.code, count(*) as active_members
from public.group_memberships gm
join public.groups g on g.id = gm.group_id
where gm.is_active
group by g.code
order by g.code;
-- Ожидаемо: МБХ-201 — 8 (было 13), «МБ-301» — 0.

select gm.id, u.email, g.code
from public.group_memberships gm
join public.users u on u.id = gm.user_id
join public.groups g on g.id = gm.group_id
where gm.is_active
  and (u.email ilike '%@medbiohim.test' or u.email ilike '%@example.invalid'
       or u.email ilike '%@test.local' or u.email ilike '%medbiohim-test.dev'
       or u.email ilike 'e2e.%' or u.email ilike 'qa-%' or u.email ilike 'audit.%');
-- Ожидаемо: 0 строк.

-- 7.2 Админов и преподавателей среди тестовых нет:
select r.code, count(*) as n
from public.user_roles ur join public.roles r on r.id = ur.role_id
join public.users u on u.id = ur.user_id
where r.code in ('admin','teacher')
  and (u.email ilike '%@medbiohim.test' or u.email ilike '%example.invalid'
       or u.email ilike '%@test.local' or u.email ilike '%medbiohim-test.dev'
       or u.email ilike 'e2e.%' or u.email ilike 'qa-%' or u.email ilike 'audit.%')
group by r.code;
-- Ожидаемо: 0 строк. После очистки в базе остаётся 1 админ (владелец
-- ryazansevegor@hotmail.com) и 1 преподаватель (ryazansevegor@gmail.com).

-- 7.3 Недельный рейтинг без тестовых:
select u.email, sum(case a.kind
         when 'test_finished' then 10 when 'assignment_updated' then 8
         when 'homework_marked' then 5 when 'srs_review' then 2
         when 'lecture_opened' then 2 when 'quest_chest' then 3
         when 'tutor_message' then 1 else 0 end) as points
from public.activity_events a left join public.users u on u.id = a.user_id
where a.created_at >= date_trunc('week', now())
group by u.email order by points desc;
-- Ожидаемо: ни одной учётки @medbiohim.test / @example.invalid / @test.local.

-- 7.4 В группе МБХ-201 не осталось тестовых ДЗ и опубликованных тестов:
select h.id, h.title, h.group_id
from public.homeworks h join public.groups g on g.id = h.group_id
where g.code = 'МБХ-201';
-- Ожидаемо: 0 строк (QA-ДЗ переведено в личные).

select t.id, t.title, t.is_published, t.archived_at
from public.tests t join public.users u on u.id = t.created_by
where u.email ilike '%@medbiohim.test' or u.email ilike '%example.invalid';
-- Ожидаемо: 0 опубликованных; 3 строки archived_at is not null.

-- ---------------------------------------------------------------------------
-- ОТКАТ (если что-то пошло не так). Выполнять в обратном порядке.
-- ---------------------------------------------------------------------------
/*
begin;
-- шаг 5
insert into public.activity_events
select * from qa_cleanup.bak_20261205_activity_events b
where not exists (select 1 from public.activity_events e where e.id = b.id);
-- шаг 4b
update public.homeworks h set group_id = b.group_id
from qa_cleanup.bak_20261205_homeworks b where h.id = b.id;
-- шаг 4a
update public.tests t set is_published = b.is_published, archived_at = b.archived_at
from qa_cleanup.bak_20261205_tests b where t.id = b.id;
-- шаг 3
insert into public.user_roles select * from qa_cleanup.bak_20261205_user_roles b
where not exists (select 1 from public.user_roles ur
                  where ur.user_id = b.user_id and ur.role_id = b.role_id);
-- шаг 2
update public.group_memberships gm
   set is_active = b.is_active, role_in_group = b.role_in_group
from qa_cleanup.bak_20261205_group_memberships b
where gm.id = b.id;
commit;
*/

-- После сверки и недели наблюдений бэкап-схему удалить отдельным решением:
--   drop schema qa_cleanup cascade;
