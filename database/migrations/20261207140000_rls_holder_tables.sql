-- 2026-12-07 · B-267: RLS на таблицах, к которым обращаются capability-домены,
-- но где ни одна политика не называла роль-держателя.
--
-- Источник: docs/PERMISSIONS-MATRIX-2026-12-06.md §4B (17 строк на 11 таблиц;
-- `tests`/`test_questions`/`test_assignments` повторяются под двумя
-- capability, `test_answers`/`test_attempts` — тоже).
--
-- Что было: у `tests`, `test_questions`, `test_attempts`, `test_answers`,
-- `questions` RLS вообще не включён, и anon/authenticated читали их напрямую
-- через PostgREST (Worker ходит user-клиентом с JWT, поэтому политики
-- действуют и на него). У `teacher_assignments`/`teacher_subjects` политики
-- были, но область задавалась только `auth.uid()`, без роли: строка
-- `teacher_subjects` открывалась любому, чей id записан в `teacher_id`.
--
-- Что делает: включает RLS на пяти открытых таблицах и даёт им минимальные
-- политики (чтение — свои/своей группы/опубликованное, запись — автор или
-- сервис-роль), а на уже закрытых таблицах заменяет uid-область на
-- «uid + роль teacher» и добавляет запись автору назначения. Сервис-роль
-- (`service_role`) обходит RLS, поэтому маршруты, которые ходят service-клиентом
-- (teacher/tests.ts, teacher/students.ts, tests/04-attempts.ts), не меняются.
--
-- Миграция идемпотентна: `enable row level security` повторяем, перед каждым
-- `create policy` стоит `drop policy if exists`. Не применять без отдельного
-- решения: после неё прямой PostgREST-доступ сузится.

-- ── tests: каталог публикует, кабинет читает и правит своё ────────────────
alter table public.tests enable row level security;

drop policy if exists tests_select_catalog_or_author on public.tests;
create policy tests_select_catalog_or_author on public.tests
  for select to authenticated
  using (
    is_published is true
    or created_by = (select auth.uid())
    or private.has_app_role((select auth.uid()), 'admin')
  );

drop policy if exists tests_insert_author_teacher on public.tests;
create policy tests_insert_author_teacher on public.tests
  for insert to authenticated
  with check (
    created_by = (select auth.uid())
    and private.has_app_role((select auth.uid()), 'teacher')
  );

drop policy if exists tests_update_author_teacher on public.tests;
create policy tests_update_author_teacher on public.tests
  for update to authenticated
  using (
    (created_by = (select auth.uid()) and private.has_app_role((select auth.uid()), 'teacher'))
    or private.has_app_role((select auth.uid()), 'admin')
  )
  with check (
    (created_by = (select auth.uid()) and private.has_app_role((select auth.uid()), 'teacher'))
    or private.has_app_role((select auth.uid()), 'admin')
  );

drop policy if exists tests_delete_author_teacher on public.tests;
create policy tests_delete_author_teacher on public.tests
  for delete to authenticated
  using (
    (created_by = (select auth.uid()) and private.has_app_role((select auth.uid()), 'teacher'))
    or private.has_app_role((select auth.uid()), 'admin')
  );

-- ── test_questions: связка тест↔вопрос ───────────────────────────────────
alter table public.test_questions enable row level security;

drop policy if exists test_questions_select_published_or_author on public.test_questions;
create policy test_questions_select_published_or_author on public.test_questions
  for select to authenticated
  using (
    exists (
      select 1 from public.tests t
      where t.id = test_questions.test_id
        and (t.is_published is true or t.created_by = (select auth.uid()))
    )
    or private.has_app_role((select auth.uid()), 'admin')
  );

drop policy if exists test_questions_write_author_teacher on public.test_questions;
create policy test_questions_write_author_teacher on public.test_questions
  for all to authenticated
  using (
    private.has_app_role((select auth.uid()), 'teacher')
    and exists (
      select 1 from public.tests t
      where t.id = test_questions.test_id and t.created_by = (select auth.uid())
    )
  )
  with check (
    private.has_app_role((select auth.uid()), 'teacher')
    and exists (
      select 1 from public.tests t
      where t.id = test_questions.test_id and t.created_by = (select auth.uid())
    )
  );

-- ── test_attempts: попытка принадлежит студенту, преподавателю — его тесты ─
alter table public.test_attempts enable row level security;

drop policy if exists test_attempts_select_own_or_teacher on public.test_attempts;
create policy test_attempts_select_own_or_teacher on public.test_attempts
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or private.has_app_role((select auth.uid()), 'admin')
    or (
      private.has_app_role((select auth.uid()), 'teacher')
      and (
        exists (
          select 1 from public.tests t
          where t.id = test_attempts.test_id and t.created_by = (select auth.uid())
        )
        or exists (
          select 1 from public.test_assignments ta
          where ta.test_id = test_attempts.test_id and ta.teacher_id = (select auth.uid())
        )
      )
    )
  );

drop policy if exists test_attempts_insert_own on public.test_attempts;
create policy test_attempts_insert_own on public.test_attempts
  for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists test_attempts_update_own on public.test_attempts;
create policy test_attempts_update_own on public.test_attempts
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ── test_answers: ответ принадлежит попытке, попытка — студенту ───────────
alter table public.test_answers enable row level security;

drop policy if exists test_answers_select_own_or_teacher on public.test_answers;
create policy test_answers_select_own_or_teacher on public.test_answers
  for select to authenticated
  using (
    exists (
      select 1 from public.test_attempts a
      where a.id = test_answers.attempt_id
        and (
          a.user_id = (select auth.uid())
          or (
            private.has_app_role((select auth.uid()), 'teacher')
            and (
              exists (
                select 1 from public.tests t
                where t.id = a.test_id and t.created_by = (select auth.uid())
              )
              or exists (
                select 1 from public.test_assignments ta
                where ta.test_id = a.test_id and ta.teacher_id = (select auth.uid())
              )
            )
          )
        )
    )
    or private.has_app_role((select auth.uid()), 'admin')
  );

drop policy if exists test_answers_write_own on public.test_answers;
create policy test_answers_write_own on public.test_answers
  for all to authenticated
  using (
    exists (
      select 1 from public.test_attempts a
      where a.id = test_answers.attempt_id and a.user_id = (select auth.uid())
    )
  )
  with check (
    exists (
      select 1 from public.test_attempts a
      where a.id = test_answers.attempt_id and a.user_id = (select auth.uid())
    )
  );

-- ── questions: банк правит admin, преподаватель читает вопросы своих тестов ─
alter table public.questions enable row level security;

drop policy if exists questions_select_author_teacher on public.questions;
create policy questions_select_author_teacher on public.questions
  for select to authenticated
  using (
    private.has_app_role((select auth.uid()), 'admin')
    or private.has_app_role((select auth.uid()), 'moderator')
    or (
      private.has_app_role((select auth.uid()), 'teacher')
      and exists (
        select 1
        from public.test_questions tq
        join public.tests t on t.id = tq.test_id
        where tq.question_id = questions.id and t.created_by = (select auth.uid())
      )
    )
  );

drop policy if exists questions_write_admin on public.questions;
create policy questions_write_admin on public.questions
  for all to authenticated
  using (private.has_app_role((select auth.uid()), 'admin'))
  with check (private.has_app_role((select auth.uid()), 'admin'));

-- ── teacher_assignments: область преподавателя — только с ролью teacher ───
alter table public.teacher_assignments enable row level security;

drop policy if exists teacher_assignments_select_scope_v1 on public.teacher_assignments;
drop policy if exists teacher_assignments_select_scope_v2 on public.teacher_assignments;
create policy teacher_assignments_select_scope_v2 on public.teacher_assignments
  for select to authenticated
  using (
    (teacher_id = (select auth.uid()) and private.has_app_role((select auth.uid()), 'teacher'))
    or student_id = (select auth.uid())
    or private.has_app_role((select auth.uid()), 'admin')
  );

-- ── teacher_subjects: читает сам преподаватель и admin ────────────────────
alter table public.teacher_subjects enable row level security;

drop policy if exists teacher_subjects_select_scope_v1 on public.teacher_subjects;
drop policy if exists teacher_subjects_select_scope_v2 on public.teacher_subjects;
create policy teacher_subjects_select_scope_v2 on public.teacher_subjects
  for select to authenticated
  using (
    (teacher_id = (select auth.uid()) and private.has_app_role((select auth.uid()), 'teacher'))
    or private.has_app_role((select auth.uid()), 'admin')
  );

-- ── test_assignments: автор назначения пишет его сам ─────────────────────
alter table public.test_assignments enable row level security;

drop policy if exists test_assignments_teacher_write on public.test_assignments;
create policy test_assignments_teacher_write on public.test_assignments
  for all to authenticated
  using (
    private.has_app_role((select auth.uid()), 'teacher')
    and teacher_id = (select auth.uid())
  )
  with check (
    private.has_app_role((select auth.uid()), 'teacher')
    and teacher_id = (select auth.uid())
  );

-- ── test_assignment_students: строки принадлежат назначению автора ───────
alter table public.test_assignment_students enable row level security;

drop policy if exists test_assignment_students_teacher_write on public.test_assignment_students;
create policy test_assignment_students_teacher_write on public.test_assignment_students
  for all to authenticated
  using (
    private.has_app_role((select auth.uid()), 'teacher')
    and exists (
      select 1 from public.test_assignments ta
      where ta.id = test_assignment_students.assignment_id
        and ta.teacher_id = (select auth.uid())
    )
  )
  with check (
    private.has_app_role((select auth.uid()), 'teacher')
    and exists (
      select 1 from public.test_assignments ta
      where ta.id = test_assignment_students.assignment_id
        and ta.teacher_id = (select auth.uid())
    )
  );

-- ── homeworks: преподаватель читает задания своей области ────────────────
alter table public.homeworks enable row level security;

drop policy if exists homeworks_select_teacher_scope on public.homeworks;
create policy homeworks_select_teacher_scope on public.homeworks
  for select to authenticated
  using (
    private.has_app_role((select auth.uid()), 'teacher')
    and (
      created_by = (select auth.uid())
      or assigned_teacher = (select auth.uid())
      or exists (
        select 1 from public.teacher_assignments ta
        where ta.teacher_id = (select auth.uid())
          and (
            ta.group_id = homeworks.group_id
            or ta.student_id = homeworks.created_by
          )
      )
    )
  );

-- ── my_assignments: сознательно без роли ─────────────────────────────────
-- Политики my_assignments_select_own / insert_own (20261028) уже строже
-- ролевой: строка видна только своему user_id. Добавление `student` сузило бы
-- трекер преподавателю и админу, а `teacher` открыл бы чужие личные записи —
-- это личный трекер, а не учебная ведомость. Поэтому здесь только проверка,
-- что RLS включён, и никаких новых политик.
alter table public.my_assignments enable row level security;
