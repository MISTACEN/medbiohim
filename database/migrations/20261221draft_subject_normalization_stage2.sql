-- =============================================================================
-- DRAFT 2026-12-21 — pack-215 (волна 22): SUBJ-NORMALIZE этап 2.
-- Контент физики/математики → нормализованные дисциплины.
-- НЕ ПРИМЕНЯТЬ без ревью. В конце `rollback;` (заменить на `commit;` только
-- после сверки preflight/postflight с ожидаемыми числами).
--
-- Предусловие: этап 1 (20261221draft_subject_normalization_physics_math.sql)
-- УЖЕ применён (optics s3 и mechanics_electricity s2 активны, slug заданы).
-- План и факты: docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md;
-- доказательства этапа 2: docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md.
--
-- Что делает (механическая часть разнесения):
--   МАТЕМАТИКА (d4094aa8, контейнер) → МАТЕМАТИЧЕСКИЙ АНАЛИЗ (9ae0d620, active s1):
--     * 40 вопросов (18 pub open + 9 mcq + 13 archived-дублей text_key) → 9ae0d620,
--       module_id/topic_id → «Математический анализ» (f7e892ba / 24dd67f9);
--     * 3 теста (full:legacy_qbs:math 40, derivatives 4, vectors 5) → 9ae0d620;
--     * content_collections lecture-set:math, ticket-bank:math → subject_slug
--       'математический_анализ' (ключи коллекций не меняем);
--     * exam_questions мат.анализа (31) — subject_id неактивной s2 2b1e2939 → 9ae0d620
--       (subject_slug уже 'математический_анализ');
--     * ticket_banks: «Экзаменационный банк — Математика» и «Билеты по мат.анализу»
--       → subject_id 9ae0d620 (у первого ещё subject_slug/name → мат.анализ);
--     * модуль/тема контейнера math гасятся (is_published=false / archived_at),
--       контейнер math → is_active=false, slug=null (archived_at в subjects НЕТ).
--   ФИЗИКА (95a82e82, контейнер) → МЕХАНИКА, ЭЛЕКТРИЧЕСТВО (2771c184, active s2)
--     + ОПТИКА, АТОМНАЯ ФИЗИКА (1d0ce209, active s3):
--     * 88 open с непустым topic (дословно официальный список экзамена «Механика,
--       электричество», сем. 02; docs/PHYSICS-MATH-ETALONS-2026-12-05.md §2.1)
--       + 5 mcq «Механика — базовый» (pm1..pm5) → 2771c184;
--     * 4 mcq «Оптика — базовый» (po1..po4) → 1d0ce209;
--     * для механики и оптики создаются модуль + тема «... — банк вопросов»
--       (сейчас у них 0 модулей/тем);
--     * portal_mc_test:physics-phys-mech → 2771c184, physics-phys-optics → 1d0ce209;
--     * 22 open БЕЗ темы (tickets.json, общий курс; 17–22 оптика/атом/ядерная/
--       биофизика) — РЕШЕНИЕ ВЛАДЕЛЬЦА, остаются на контейнере physics;
--     * тест full:legacy_qbs:physics (119, содержит все три группы) остаётся на
--       physics до контентного разделения (новый source_key, напр.
--       full:legacy_qbs:physics_optics) — в этом SQL не делится;
--     * physics-модуль/тема, content_collections (lecture-set:phys,
--       ticket-bank:physics), ticket_bank physics, exam_questions physics (22),
--       materials physics (31 docx) — остаются на контейнере physics;
--     * архивация контейнера physics ЗАБЛОКИРОВАНА гардами (22 вопроса + тест +
--       коллекции): UPDATE ожидается 0 строк.
--   PROBABILITY (5511de1a) — уже нормализована (27 mcq, 1 тест, 31 пара
--     расписания, 47 exam_questions, 1 gradebook); изменений нет.
--   site_content subject_plan:optics — проверено: slug/subject_slug='optics',
--     28 недель, 18 ч лекций / 57 ч практики, зачёт — совпадает со строкой s3;
--     после этапа 1 RPC medbiohim_get_student_subject_plan('optics') резолвит
--     subject; правка payload НЕ требуется.
--   subject_plan:mechanics_electricity в site_content отсутствует (плана нет).
--   knowledge_shards — пересборка скриптом (см. блок 4 в конце, закомментирован).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Этап 1 применён: optics (s3) и mechanics_electricity (s2) активны со slug.
--      Ожидается: 2 строки (id/slug/name/is_active).
select id, slug, name, semester, is_active, total_hours, credits, control_type
from public.subjects
where id in ('1d0ce209-ebae-4503-8201-6727dba66add',
             '2771c184-9d13-4cff-ba43-eb59e0461b6e')
order by slug;

-- 0.2. До шага: tests / questions / modules по 6 дисциплинам.
--      Ожидается: physics 3/119/1, math 3/40/1, probability 1/27/1,
--      математический_анализ 1/31/1, optics 0/0/0, mechanics_electricity 0/0/0.
select s.id, s.slug, s.is_active,
       (select count(*)::int from public.tests t where t.subject_id = s.id) as tests,
       (select count(*)::int from public.questions q where q.subject_id = s.id) as questions,
       (select count(*)::int from public.modules m where m.subject_id = s.id) as modules
from public.subjects s
where s.id in ('95a82e82-42a7-4bdb-8694-9dddd0d7b4c1',
               'd4094aa8-0c3a-48a7-965e-8c89585248bf',
               '5511de1a-ab0f-42e5-8385-b06c2440628d',
               '9ae0d620-1673-496e-9d35-5be5936fc2b7',
               '1d0ce209-ebae-4503-8201-6727dba66add',
               '2771c184-9d13-4cff-ba43-eb59e0461b6e')
order by s.slug;

-- 0.3. 13 дублей math↔математический_анализ по text_key: все 13 archived+unpublished.
--      Ожидается: 13 строк, все archived=true, pub=false; в мат.анализе — pub=true.
select count(*)::int as dup_pairs,
       count(*) filter (where q.is_published)::int as dup_published,
       count(*) filter (where q.archived_at is not null)::int as dup_archived
from public.questions q
where q.subject_id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf'
  and q.text_key in (select q2.text_key from public.questions q2
                     where q2.subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7');

-- 0.4. У optics/mechanics_electricity нет модулей и тем (ожидается 0 строк).
select m.id, m.subject_id, m.title
from public.modules m
where m.subject_id in ('1d0ce209-ebae-4503-8201-6727dba66add',
                       '2771c184-9d13-4cff-ba43-eb59e0461b6e');

-- 0.5. Коллекции physics/math (ожидается 4 строки: 2+2).
select key, subject_slug, kind, title,
       (select count(*)::int from public.content_collection_items i where i.collection_key = c.key) as items
from public.content_collections c
where subject_slug in ('physics', 'math')
order by subject_slug, key;

-- 0.6. exam_questions: 31 мат.анализа висят на неактивной s2 2b1e2939; physics 22 — на physics.
select subject_slug, subject_id, count(*)::int as n
from public.exam_questions
where subject_slug in ('physics', 'math', 'математический_анализ', 'probability',
                       'optics', 'mechanics_electricity')
group by 1, 2
order by 1, 2;

-- 0.7. ticket_banks трёх банков.
select id, subject_id, subject_name, subject_slug, title, mode
from public.ticket_banks
where subject_slug in ('physics', 'math', 'математический_анализ')
   or id in ('82474af9-4e44-4cd4-aa31-ba9395d635b1',
             '1b49506e-a694-46f8-9f0e-fd15d3ef6e9b',
             '1ebe2513-645a-494a-aa78-f0083dcc873b')
order by subject_slug, title;

-- -----------------------------------------------------------------------------
-- 1. МАТЕМАТИКА → МАТЕМАТИЧЕСКИЙ АНАЛИЗ (active s1 9ae0d620)
-- -----------------------------------------------------------------------------

-- 1.1. 40 вопросов math (18 pub open + 9 mcq + 13 archived-дублей) →
--      subject 9ae0d620, module f7e892ba, topic 24dd67f9.
--      Ожидается: UPDATE 40.
update public.questions
set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7',
    module_id  = 'f7e892ba-a701-45bb-aa3c-b8d890d6ecda',
    topic_id   = '24dd67f9-3c9e-4c16-9503-97a645cc0926'
where subject_id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf';

-- 1.2. 3 теста math → subject 9ae0d620, module/topic мат.анализа.
--      Ожидается: UPDATE 3.
update public.tests
set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7',
    module_id  = 'f7e892ba-a701-45bb-aa3c-b8d890d6ecda',
    topic_id   = '24dd67f9-3c9e-4c16-9503-97a645cc0926'
where subject_id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf'
  and source_key in ('full:legacy_qbs:math',
                     'portal_mc_test:math-math-derivatives-basic',
                     'portal_mc_test:math-math-vectors-basic');

-- 1.3. Коллекции math → subject_slug 'математический_анализ'. Ожидается: UPDATE 2.
update public.content_collections
set subject_slug = 'математический_анализ',
    updated_at   = now()
where key in ('lecture-set:math', 'ticket-bank:math')
  and subject_slug = 'math';

-- 1.4. 31 exam_questions мат.анализа: subject_id неактивной s2 2b1e2939 → active s1 9ae0d620.
--      Ожидается: UPDATE 31.
update public.exam_questions
set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7',
    updated_at = now()
where subject_slug = 'математический_анализ'
  and subject_id = '2b1e2939-bc11-47e5-acc9-c08f8822ec39';

-- 1.5. ticket_banks: «Экзаменационный банк — Математика» → мат.анализ. Ожидается: UPDATE 1.
update public.ticket_banks
set subject_id   = '9ae0d620-1673-496e-9d35-5be5936fc2b7',
    subject_name = 'Математический анализ',
    subject_slug = 'математический_анализ',
    updated_at   = now()
where id = '82474af9-4e44-4cd4-aa31-ba9395d635b1'
  and subject_slug = 'math';

-- 1.6. ticket_banks: «Билеты по мат.анализу — legacy-банк» subject_id s2 → active s1.
--      Ожидается: UPDATE 1.
update public.ticket_banks
set subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7',
    updated_at = now()
where id = '1b49506e-a694-46f8-9f0e-fd15d3ef6e9b'
  and subject_id = '2b1e2939-bc11-47e5-acc9-c08f8822ec39';

-- 1.7. Тема/модуль контейнера math — гасим (только если пусты). Ожидается: UPDATE 1 / 1.
update public.topics tp
set is_published = false,
    archived_at  = now()
where tp.id = '4ff11299-792d-41dd-9ec8-9a82256a50a2'
  and not exists (select 1 from public.questions q where q.topic_id = tp.id)
  and not exists (select 1 from public.tests t where t.topic_id = tp.id);

update public.modules m
set is_published = false
where m.id = '39e8ac50-c8a1-4bff-8497-fa6068c30881'
  and not exists (select 1 from public.questions q where q.module_id = m.id)
  and not exists (select 1 from public.tests t where t.module_id = m.id);

-- 1.8. Контейнер math → is_active=false, slug=null. archived_at в subjects НЕТ.
--      Гарды: 0 tests/вопросов/коллекций/модулей/билетов на math.
--      Ожидается: UPDATE 1.
update public.subjects s
set is_active = false,
    slug      = null
where s.id = 'd4094aa8-0c3a-48a7-965e-8c89585248bf'
  and s.slug = 'math'
  and not exists (select 1 from public.tests t where t.subject_id = s.id)
  and not exists (select 1 from public.questions q where q.subject_id = s.id)
  and not exists (select 1 from public.content_collections c where c.subject_slug = 'math')
  and not exists (select 1 from public.ticket_banks b where b.subject_id = s.id)
  and not exists (select 1 from public.modules m where m.subject_id = s.id and m.is_published);

-- -----------------------------------------------------------------------------
-- 2. ФИЗИКА → МЕХАНИКА, ЭЛЕКТРИЧЕСТВО (2771c184) + ОПТИКА (1d0ce209)
-- -----------------------------------------------------------------------------

-- 2.1. Модуль + тема для механики и оптики (детерминированные id, в БД не заняты).
--      Ожидается: INSERT 1 × 4.
insert into public.modules (id, subject_id, title, order_index, is_published)
values ('c2150001-0000-4000-8000-000000000001',
        '2771c184-9d13-4cff-ba43-eb59e0461b6e',
        'Механика, электричество', 1, true);

insert into public.topics (id, module_id, title, order_index, is_published)
values ('c2150002-0000-4000-8000-000000000001',
        'c2150001-0000-4000-8000-000000000001',
        'Механика, электричество — банк вопросов', 1, true);

insert into public.modules (id, subject_id, title, order_index, is_published)
values ('c2150001-0000-4000-8000-000000000002',
        '1d0ce209-ebae-4503-8201-6727dba66add',
        'Оптика, атомная физика', 1, true);

insert into public.topics (id, module_id, title, order_index, is_published)
values ('c2150002-0000-4000-8000-000000000002',
        'c2150001-0000-4000-8000-000000000002',
        'Оптика, атомная физика — банк вопросов', 1, true);

-- 2.2. 88 open-вопросов physics с непустым topic (официальный список «Механика,
--      электричество», сем. 02) → 2771c184. Список source_key — из
--      seeds/content/portals/ticket-banks/physics.json (topic != '').
--      Ожидается: UPDATE 88.
update public.questions
set subject_id = '2771c184-9d13-4cff-ba43-eb59e0461b6e',
    module_id  = 'c2150001-0000-4000-8000-000000000001',
    topic_id   = 'c2150002-0000-4000-8000-000000000001'
where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and type = 'open'
  and source_key in (
      'legacy_qbs:physics:physics-d8d64ba533', 'legacy_qbs:physics:physics-e8632039c2', 'legacy_qbs:physics:physics-6c51e80a9d',
      'legacy_qbs:physics:physics-81fcf39e9c', 'legacy_qbs:physics:physics-18e53205ec', 'legacy_qbs:physics:physics-a8e4b0551c',
      'legacy_qbs:physics:physics-ae9670d161', 'legacy_qbs:physics:physics-d52a68e253', 'legacy_qbs:physics:physics-9db7af6286',
      'legacy_qbs:physics:physics-bb500e7ddc', 'legacy_qbs:physics:physics-54fe29bb13', 'legacy_qbs:physics:physics-d17dfc1c01',
      'legacy_qbs:physics:physics-2f2fef918e', 'legacy_qbs:physics:physics-64f298a21a', 'legacy_qbs:physics:physics-ea430f3175',
      'legacy_qbs:physics:physics-8c230b48d0', 'legacy_qbs:physics:physics-6e132e9fea', 'legacy_qbs:physics:physics-c5a5be51ec',
      'legacy_qbs:physics:physics-c39e8da9dd', 'legacy_qbs:physics:physics-7a19455d9c', 'legacy_qbs:physics:physics-28349c8835',
      'legacy_qbs:physics:physics-55ae03095d', 'legacy_qbs:physics:physics-50c9af492e', 'legacy_qbs:physics:physics-95f10aeb81',
      'legacy_qbs:physics:physics-2b2856c0bb', 'legacy_qbs:physics:physics-0b41bb9db1', 'legacy_qbs:physics:physics-152d256ed2',
      'legacy_qbs:physics:physics-b85e15a39d', 'legacy_qbs:physics:physics-3acd807eab', 'legacy_qbs:physics:physics-7d345e05df',
      'legacy_qbs:physics:physics-c632e5a126', 'legacy_qbs:physics:physics-589e2b6528', 'legacy_qbs:physics:physics-b8adf790a6',
      'legacy_qbs:physics:physics-16534963ab', 'legacy_qbs:physics:physics-498f78f057', 'legacy_qbs:physics:physics-888a2de49d',
      'legacy_qbs:physics:physics-d866170ff9', 'legacy_qbs:physics:physics-7a8dae0c44', 'legacy_qbs:physics:physics-aa79f6105f',
      'legacy_qbs:physics:physics-2b20034b7b', 'legacy_qbs:physics:physics-5ec71e7290', 'legacy_qbs:physics:physics-adb0e78686',
      'legacy_qbs:physics:physics-61e56861bc', 'legacy_qbs:physics:physics-6420c9fc5e', 'legacy_qbs:physics:physics-116ed6ede2',
      'legacy_qbs:physics:physics-6036f7e6e2', 'legacy_qbs:physics:physics-2480af223b', 'legacy_qbs:physics:physics-b1d2e0244b',
      'legacy_qbs:physics:physics-1ecf2a1bb1', 'legacy_qbs:physics:physics-8a5e7c3041', 'legacy_qbs:physics:physics-de316a46c8',
      'legacy_qbs:physics:physics-b2f79141fa', 'legacy_qbs:physics:physics-b9f351744b', 'legacy_qbs:physics:physics-6c8b99132b',
      'legacy_qbs:physics:physics-cc3f339c8d', 'legacy_qbs:physics:physics-8fe7d340b1', 'legacy_qbs:physics:physics-2d5f04e34d',
      'legacy_qbs:physics:physics-d44c15ff54', 'legacy_qbs:physics:physics-fd9985eca1', 'legacy_qbs:physics:physics-c1d4ca4812',
      'legacy_qbs:physics:physics-bfec649a74', 'legacy_qbs:physics:physics-f07ee0654e', 'legacy_qbs:physics:physics-106c54cc45',
      'legacy_qbs:physics:physics-d796c65a04', 'legacy_qbs:physics:physics-6cae29be14', 'legacy_qbs:physics:physics-59f95426b7',
      'legacy_qbs:physics:physics-5b31513f60', 'legacy_qbs:physics:physics-a75c86b40c', 'legacy_qbs:physics:physics-af73eb071c',
      'legacy_qbs:physics:physics-47639358c4', 'legacy_qbs:physics:physics-d56cb4e924', 'legacy_qbs:physics:physics-7a344591dd',
      'legacy_qbs:physics:physics-a99d2bc65c', 'legacy_qbs:physics:physics-718035aa9b', 'legacy_qbs:physics:physics-cb668626ab',
      'legacy_qbs:physics:physics-0b23af9d3b', 'legacy_qbs:physics:physics-7da0985c4e', 'legacy_qbs:physics:physics-fc17abe1e3',
      'legacy_qbs:physics:physics-1ed0359ba1', 'legacy_qbs:physics:physics-a79703dde4', 'legacy_qbs:physics:physics-9ea9b5c1e0',
      'legacy_qbs:physics:physics-c1b8b21328', 'legacy_qbs:physics:physics-d90edd7e89', 'legacy_qbs:physics:physics-78b51a8787',
      'legacy_qbs:physics:physics-a52f3d9ba1', 'legacy_qbs:physics:physics-ba851110ce', 'legacy_qbs:physics:physics-262784914a',
      'legacy_qbs:physics:physics-f8bace7098'
  );

-- 2.3. 5 mcq «Механика — базовый» (pm1..pm5) → 2771c184. Ожидается: UPDATE 5.
update public.questions
set subject_id = '2771c184-9d13-4cff-ba43-eb59e0461b6e',
    module_id  = 'c2150001-0000-4000-8000-000000000001',
    topic_id   = 'c2150002-0000-4000-8000-000000000001'
where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and type = 'mcq'
  and source_key in ('legacy_qbs:physics:pm1', 'legacy_qbs:physics:pm2',
                     'legacy_qbs:physics:pm3', 'legacy_qbs:physics:pm4',
                     'legacy_qbs:physics:pm5');

-- 2.4. 4 mcq «Оптика — базовый» (po1..po4) → 1d0ce209. Ожидается: UPDATE 4.
update public.questions
set subject_id = '1d0ce209-ebae-4503-8201-6727dba66add',
    module_id  = 'c2150001-0000-4000-8000-000000000002',
    topic_id   = 'c2150002-0000-4000-8000-000000000002'
where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and type = 'mcq'
  and source_key in ('legacy_qbs:physics:po1', 'legacy_qbs:physics:po2',
                     'legacy_qbs:physics:po3', 'legacy_qbs:physics:po4');

-- 2.5. Тесты: «Механика — базовый» → 2771c184, «Оптика — базовый» → 1d0ce209.
--      Ожидается: UPDATE 1 / 1.
update public.tests
set subject_id = '2771c184-9d13-4cff-ba43-eb59e0461b6e',
    module_id  = 'c2150001-0000-4000-8000-000000000001',
    topic_id   = 'c2150002-0000-4000-8000-000000000001'
where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and source_key = 'portal_mc_test:physics-phys-mech';

update public.tests
set subject_id = '1d0ce209-ebae-4503-8201-6727dba66add',
    module_id  = 'c2150001-0000-4000-8000-000000000002',
    topic_id   = 'c2150002-0000-4000-8000-000000000002'
where subject_id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and source_key = 'portal_mc_test:physics-phys-optics';

-- 2.6. Оставшиеся 22 open без темы (список ниже — для контроля, НЕ переносятся):
--      решение владельца. Они остаются на physics вместе с тестом
--      full:legacy_qbs:physics (119), модулем/темой physics, коллекциями
--      physics, ticket_bank physics и 22 exam_questions physics.
--
--   source_key 22 общих open-вопросов (tickets.json):
--   'legacy_qbs:physics:physics-t-9355bf22ee', 'legacy_qbs:physics:physics-t-20019e4aa6', 'legacy_qbs:physics:physics-t-c956a123ba',
--   'legacy_qbs:physics:physics-t-65c2ebb5f7', 'legacy_qbs:physics:physics-t-5e5bee0881', 'legacy_qbs:physics:physics-t-3f68420d0c',
--   'legacy_qbs:physics:physics-t-6837dc7e2d', 'legacy_qbs:physics:physics-t-1c72dd2733', 'legacy_qbs:physics:physics-t-5fe9826282',
--   'legacy_qbs:physics:physics-t-f7567028e1', 'legacy_qbs:physics:physics-t-4884b89c36', 'legacy_qbs:physics:physics-t-1577acf1ba',
--   'legacy_qbs:physics:physics-t-69f6b2aade', 'legacy_qbs:physics:physics-t-164ff60cff', 'legacy_qbs:physics:physics-t-386c096e00',
--   'legacy_qbs:physics:physics-t-95a92d6ce2', 'legacy_qbs:physics:physics-t-2125e430af', 'legacy_qbs:physics:physics-t-b960e4422c',
--   'legacy_qbs:physics:physics-t-022862ee12', 'legacy_qbs:physics:physics-t-6e2ce295ff', 'legacy_qbs:physics:physics-t-e250a2af05',
--   'legacy_qbs:physics:physics-t-1856476083'
--
-- 2.7. Попытка архивации контейнера physics. Гарды не пропустят, пока на нём
--      22 вопроса / 1 тест / 2 коллекции / 1 опубликованный модуль.
--      Ожидается: UPDATE 0 (ЗАБЛОКИРОВАНО до решения владельца).
update public.subjects s
set is_active = false,
    slug      = null
where s.id = '95a82e82-42a7-4bdb-8694-9dddd0d7b4c1'
  and s.slug = 'physics'
  and not exists (select 1 from public.tests t where t.subject_id = s.id)
  and not exists (select 1 from public.questions q where q.subject_id = s.id)
  and not exists (select 1 from public.content_collections c where c.subject_slug = 'physics')
  and not exists (select 1 from public.ticket_banks b where b.subject_id = s.id)
  and not exists (select 1 from public.modules m where m.subject_id = s.id and m.is_published);

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (внутри транзакции, до rollback)
-- -----------------------------------------------------------------------------

-- 3.1. Итог по дисциплинам. Ожидается:
--   physics: 1 tests, 22 questions, 1 modules (контейнер активен — решение по 22);
--   mechanics_electricity: 1 tests, 93 questions, 1 modules;
--   optics: 1 tests, 4 questions, 1 modules;
--   математический_анализ: 4 tests, 71 questions (31+18 pub open+9 mcq+13 archive), 1 modules;
--   math: 0/0/1 (модуль не опубликован), is_active=false, slug=null;
--   probability: 1/27/1 (без изменений).
select s.id, s.slug, s.is_active,
       (select count(*)::int from public.tests t where t.subject_id = s.id) as tests,
       (select count(*)::int from public.questions q where q.subject_id = s.id) as questions,
       (select count(*)::int from public.questions q where q.subject_id = s.id and q.is_published and q.archived_at is null) as questions_live,
       (select count(*)::int from public.modules m where m.subject_id = s.id and m.is_published) as modules_pub
from public.subjects s
where s.id in ('95a82e82-42a7-4bdb-8694-9dddd0d7b4c1',
               'd4094aa8-0c3a-48a7-965e-8c89585248bf',
               '5511de1a-ab0f-42e5-8385-b06c2440628d',
               '9ae0d620-1673-496e-9d35-5be5936fc2b7',
               '1d0ce209-ebae-4503-8201-6727dba66add',
               '2771c184-9d13-4cff-ba43-eb59e0461b6e')
order by s.slug;

-- 3.2. Дублей активных slug нет (ожидается 0 строк).
select slug, count(*)::int as n
from public.subjects
where is_active and slug is not null
group by slug
having count(*) > 1;

-- 3.3. Вопросы по дисциплинам × тип/публикация (ожидается: physics 22 open pub;
--      mechanics 88 open + 5 mcq pub; optics 4 mcq pub; мат.анализ 31 pub open
--      + 18 pub open + 9 pub mcq + 13 archived open; math — 0 строк).
select s.slug, q.type, q.is_published,
       (q.archived_at is not null) as archived, count(*)::int as n
from public.questions q
join public.subjects s on s.id = q.subject_id
where q.subject_id in ('95a82e82-42a7-4bdb-8694-9dddd0d7b4c1',
                       'd4094aa8-0c3a-48a7-965e-8c89585248bf',
                       '9ae0d620-1673-496e-9d35-5be5936fc2b7',
                       '1d0ce209-ebae-4503-8201-6727dba66add',
                       '2771c184-9d13-4cff-ba43-eb59e0461b6e')
group by 1, 2, 3, 4
order by 1, 2, 3, 4;

-- 3.4. text_key-дубли теперь все внутри мат.анализа: 13 ключей встречаются дважды
--      (31 pub+live против 13 archived+unpublished). Ожидается: dup_text_keys=13,
--      live_dup_keys=0, archived_dup_rows=13.
select
  (select count(*)::int from (
     select text_key from public.questions
     where subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7' and text_key is not null
     group by text_key having count(*) > 1) d) as dup_text_keys,
  (select count(*)::int from (
     select text_key from public.questions
     where subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7' and text_key is not null
       and is_published and archived_at is null
     group by text_key having count(*) > 1) d) as live_dup_keys,
  (select count(*)::int from public.questions
   where subject_id = '9ae0d620-1673-496e-9d35-5be5936fc2b7'
     and (archived_at is not null or not is_published)) as inactive_rows;

-- 3.5. exam_questions после: мат.анализ — 31 на активной 9ae0d620; physics — 22 на physics.
select subject_slug, subject_id, count(*)::int as n
from public.exam_questions
where subject_slug in ('physics', 'математический_анализ')
group by 1, 2
order by 1, 2;

-- 3.6. Тесты после (по дисциплинам).
select s.slug, t.source_key, t.title, t.is_published,
       (select count(*)::int from public.test_questions tq where tq.test_id = t.id) as n
from public.tests t
left join public.subjects s on s.id = t.subject_id
where t.id in ('9fe8fbd4-ab7a-4740-a7ec-a36545983ed7',
               'c6d125e4-1327-45b1-bc10-cc9e86846d35',
               'a0a94b37-c6ab-4b0b-9d4e-44fcb17d40c6',
               '79f8327c-ed28-4285-a666-2df5793793ac',
               'b68511be-2a76-491a-8537-98c03a6aaa9a',
               'aa79393b-3ed9-4ad2-8023-67d76d163b20',
               'c0180c12-6586-474d-b219-ffa5b8885d93')
order by s.slug, t.source_key;

-- 3.7. Коллекции после (math пусто; у physics без изменений).
select key, subject_slug, kind, title from public.content_collections
where key in ('lecture-set:math', 'ticket-bank:math', 'lecture-set:phys', 'ticket-bank:physics')
order by key;

-- -----------------------------------------------------------------------------
-- 4. KNOWLEDGE_SHARDS — НЕ В ЭТОМ SQL (нужны правки кода + пересборка).
--    После правок tools/knowledge/lib/portals.mjs (FILE_SUBJECTS, TICKET_SUBJECTS,
--    MC_PORTAL_SUBJECTS) и tools/knowledge/build_index.mjs (SUBJECT_ORDER):
--      node tools/knowledge/build_index.mjs --check     # сверка с диском (read-only)
--      node tools/knowledge/build_index.mjs             # пересобрать seeds/content/knowledge
--      node tools/knowledge/import_knowledge_db.mjs --dry    # отчёт (read-only)
--      node tools/knowledge/import_knowledge_db.mjs --apply  # upsert в knowledge_shards
--    и ТОЛЬКО после появления новых шардов удалить старые ключи:
--      delete from public.knowledge_shards where subject in ('physics','math'); -- ожидается 4 (2+2)
--    Сейчас в БД 4 шарда (physics/lectures 96, physics/portal 129, math/lectures 64,
--    math/portal 58); их payload содержит url '/subjects/physics?...' и '/subjects/math?...',
--    поэтому простой сменой subject-ключа не чинятся — нужна пересборка.
-- -----------------------------------------------------------------------------

-- -----------------------------------------------------------------------------
-- ROLLBACK: черновик не должен оставить изменений. После ревью и сверки
-- postflight заменить `rollback;` на `commit;` (отдельным применением).
-- -----------------------------------------------------------------------------
rollback;
