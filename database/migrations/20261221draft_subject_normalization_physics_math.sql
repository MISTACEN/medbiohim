-- =============================================================================
-- DRAFT 2026-12-21 — pack-195 (волна 20): нормализация «Физика/Математика» →
-- дисциплины (BL-3). НЕ ПРИМЕНЯТЬ без ревью и решения владельца.
-- План и доказательства: docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md
--
-- Прод-БД в рамках задачи открывалась только на чтение (SELECT). Файл —
-- черновик: всё в одной транзакции, в конце `rollback;` (заменить на `commit;`
-- только после сверки preflight/postflight с ожидаемыми числами).
--
-- ЭТАП 1 (этот файл, активные строки):
--   * `Оптика, атомная физика` (s3, id 1d0ce209-…) — сейчас is_active=false,
--     slug=null; на неё уже ссылаются 28 пар расписания и site_content
--     `subject_plan:optics` (код plans.ts ждёт slug='optics' и active).
--     Делаем slug='optics', is_active=true. Часы уже верные: 18/57/33=108, 3 з.е., Зачет.
--   * `Механика, электричество` (s2, id 2771c184-…) — is_active=false, slug=null;
--     часы 26/42/76=144, 4 з.е., Экзамен (88 вопросов банка physics совпадают
--     с официальным списком экзамена «Механика, электричество», семестр 02).
--     Делаем slug='mechanics_electricity', is_active=true.
--   * `physics` (95a82e82-…) и `math` (d4094aa8-…) НЕ трогаем на этапе 1:
--     они остаются временными контейнерами легаси-банков, пока контент не
--     перенесён (этап 2). Gradebook-записей у них нет; их часы — копии
--     оптики s3 и теории вероятностей s3, не самостоятельные данные плана.
--   * Никаких INSERT в subject_gradebook_entries: все 7 семестровых записей
--     уже есть у реальных дисциплин. Черновик 20261220draft_curriculum_physics_math.sql
--     (Физика 180/5/экзамен, Математика 108/3/зачёт) НЕ применять — он
--     противоречит curriculum_master.json и текущей БД.
--
-- ЭТАП 2 (ниже закомментирован, только ПОСЛЕ контентного переноса):
--   перенос тестов/вопросов/коллекций, архивация physics/math.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Девять релевантных строк: 7 семестровых строк 4 дисциплин + 2 контейнера
--      (physics, math). До шага активны 4 из них: physics, math, probability,
--      математический_анализ; ожидается 9 строк.
select id, slug, name, is_active, course_number, semester, control_type,
       lecture_hours, practice_hours, self_study_hours, total_hours, credits
from public.subjects
where id in (
  '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1',  -- physics (контейнер)
  'd4094aa8-0c3a-48a7-965e-8c89585248bf',  -- math (контейнер)
  '5511de1a-ab0f-42e5-8385-b06c2440628d',  -- probability (active)
  '9ae0d620-1673-496e-9d35-5be5936fc2b7',  -- математический_анализ s1 (active)
  '2b1e2939-bc11-47e5-acc9-c08f8822ec39',  -- Математический анализ s2 (inactive)
  'b048d072-0b95-416f-8072-981c8052feb5',  -- Механика, электричество s1 (inactive)
  '2771c184-9d13-4cff-ba43-eb59e0461b6e',  -- Механика, электричество s2 (inactive)
  '1d0ce209-ebae-4503-8201-6727dba66add',  -- Оптика, атомная физика s3 (inactive)
  'b2e317b4-4cc5-42cf-92d6-929a4e6ff539'   -- Оптика, атомная физика s4 (inactive)
)
order by name, semester;

-- 0.2. Целевые slug свободны (ожидается 0 строк).
select slug, count(*)::int as n
from public.subjects
where slug in ('optics', 'mechanics_electricity')
group by slug;

-- 0.3. Строки, которые будут активированы (ожидается ровно 2 строки,
--      обе is_active=false, slug is null, часы как в мастере).
select id, name, semester, is_active, slug, lecture_hours, practice_hours,
       self_study_hours, total_hours, credits, control_type
from public.subjects
where id in ('1d0ce209-ebae-4503-8201-6727dba66add',
             '2771c184-9d13-4cff-ba43-eb59e0461b6e');

-- 0.4. Оптика s3 уже держит 28 пар расписания и gradebook-запись (ожидается 28 и 1).
select
  (select count(*)::int from public.schedule_entries where subject_id = '1d0ce209-ebae-4503-8201-6727dba66add') as optics_schedule_entries,
  (select count(*)::int from public.subject_gradebook_entries where subject_id = '1d0ce209-ebae-4503-8201-6727dba66add') as optics_gradebook,
  (select count(*)::int from public.subject_gradebook_entries where subject_id = '2771c184-9d13-4cff-ba43-eb59e0461b6e') as mechanics_gradebook;

-- 0.5. У контейнеров physics/math нет gradebook-записей (ожидается 0 и 0).
select
  (select count(*)::int from public.subject_gradebook_entries where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1') as physics_gradebook,
  (select count(*)::int from public.subject_gradebook_entries where subject_id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf') as math_gradebook;

-- 0.6. Активных строк со slug до шага (ожидается 17).
select count(*)::int as active_with_slug
from public.subjects where is_active and slug is not null;

-- -----------------------------------------------------------------------------
-- 1. Оптика, атомная физика (s3): slug='optics', active=true
--    Ожидается: UPDATE 1.
-- -----------------------------------------------------------------------------
update public.subjects
set slug = 'optics',
    is_active = true
where id = '1d0ce209-ebae-4503-8201-6727dba66add'
  and name = 'Оптика, атомная физика'
  and semester = 3
  and course_number = 2
  and is_active = false
  and slug is null
  and total_hours = 108
  and credits = 3.00
  and control_type = 'Зачет';

-- -----------------------------------------------------------------------------
-- 2. Механика, электричество (s2): slug='mechanics_electricity', active=true
--    Ожидается: UPDATE 1.
-- -----------------------------------------------------------------------------
update public.subjects
set slug = 'mechanics_electricity',
    is_active = true
where id = '2771c184-9d13-4cff-ba43-eb59e0461b6e'
  and name = 'Механика, электричество'
  and semester = 2
  and course_number = 1
  and is_active = false
  and slug is null
  and total_hours = 144
  and credits = 4.00
  and control_type = 'Экзамен';

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (внутри транзакции, до rollback)
-- -----------------------------------------------------------------------------
-- 3.1. Ожидается 2 строки.
select id, slug, name, is_active, semester, total_hours, credits, control_type
from public.subjects
where slug in ('optics', 'mechanics_electricity')
order by slug;

-- 3.2. Дублей активных slug нет (ожидается 0 строк).
select slug, count(*)::int as n
from public.subjects
where is_active and slug is not null
group by slug
having count(*) > 1;

-- 3.3. Активных строк со slug стало 19 (17 + 2).
select count(*)::int as active_with_slug
from public.subjects where is_active and slug is not null;

-- -----------------------------------------------------------------------------
-- ЭТАП 2 — ЗАКОММЕНТИРОВАН. Раскомментировать ТОЛЬКО после контентного
-- переноса (docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md §(г), этап 2):
--   * 13 unpublished-дублей math архивированы;
--   * тесты/вопросы/модули/темы перенесены на математический_анализ и
--     mechanics_electricity/optics;
--   * content_collections.subject_slug и knowledge_shards пересобраны.
-- Гарды ниже не дадут архивировать контейнер, пока на нём есть тесты/вопросы.
-- -----------------------------------------------------------------------------

-- -- 2.1. Одиночные портальные тесты (после переноса тем/модулей):
-- -- update public.tests set subject_id = '2771c184-9d13-4cff-ba43-eb59e0461b6e',
-- --        module_id = null, topic_id = null
-- --  where source_key = 'portal_mc_test:physics-phys-mech';   -- ожидается 1
-- -- update public.tests set subject_id = '1d0ce209-ebae-4503-8201-6727dba66add',
-- --        module_id = null, topic_id = null
-- --  where source_key = 'portal_mc_test:physics-phys-optics'; -- ожидается 1
--
-- -- 2.2. Математика: перенос 40 вопросов и 3 тестов на активный мат.анализ
-- --      (13 дублей предварительно заархивированы контентной задачей).
-- -- update public.tests
-- --    set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7'
-- --  where subject_id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf'
-- --    and source_key in ('full:legacy_qbs:math',
-- --                       'portal_mc_test:math-math-derivatives-basic',
-- --                       'portal_mc_test:math-math-vectors-basic'); -- ожидается 3
--
-- -- 2.3. Коллекции: смена subject_slug (ключи не меняем).
-- -- update public.content_collections
-- --    set subject_slug = 'математический_анализ'
-- --  where key in ('lecture-set:math', 'ticket-bank:math')
-- --    and subject_slug = 'math';                                -- ожидается 2
--
-- -- 2.4. 31 exam_questions мат.анализа: subject_id неактивной s2-строки →
-- --      активная строка (по решению владельца; subject_slug уже верный).
-- -- update public.exam_questions
-- --    set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7'
-- --  where subject_slug = 'математический_анализ'
-- --    and subject_id = '2b1e2939-bc11-47e5-acc9-c08f8822ec39';   -- ожидается 31
--
-- -- 2.5. Архивация контейнеров physics/math — ТОЛЬКО когда на них 0 tests и
-- --      0 questions (иначе 0 строк). Ожидается 2 строки.
-- -- update public.subjects s
-- --    set is_active = false,
-- --        slug = null
-- --  where s.id in ('95a82e82-42a7-4bdb-8694-9dddd0d7b4c1',
-- --                 'd4094aa8-0c3a-48a7-965e-8c89585248bf')
-- --    and not exists (select 1 from public.tests t where t.subject_id = s.id)
-- --    and not exists (select 1 from public.questions q where q.subject_id = s.id);

-- -----------------------------------------------------------------------------
-- ROLLBACK: черновик не должен оставить изменений. После ревью и сверки
-- postflight заменить `rollback;` на `commit;` (отдельным применением).
-- -----------------------------------------------------------------------------
rollback;
