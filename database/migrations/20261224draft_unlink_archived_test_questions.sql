-- =============================================================================
-- ARCHIVED-LINKS-CLEANUP / pack-309 (волна 41, 24.12.2026):
-- убрать из public.test_questions 955 связей с архивными вопросами
-- (questions.archived_at is not null).
--
-- Зачем: связь архивного вопроса с тестом искажает число вопросов теста, план
-- покрытия и статистику. Архивные вопросы в тесты не возвращаем (решение 16.12),
-- значит связи надо убрать. Правится ТОЛЬКО public.test_questions:
--   * public.questions не трогаем (ни archived_at, ни is_published, ни text);
--   * order_index остальных связей теста не трогаем и не перенумеровываем —
--     после удаления в нумерации возможны дыры, это осознанно (чтение идёт
--     order by order_index, дыры ни на что не влияют).
--
-- Вход (выгрузка, только чтение): сканирование прод-БД → arch_pairs.json,
-- 955 записей {test_id, test_key, test_pub, test_arch, question_id, q_key, q_pub, arch_date}.
-- Пересчёт по выгрузке (pack-309, скрипт на Python) сошёлся с брифом:
--   * связей (пар тест↔вопрос): 955; дублей пар (test_id, question_id) — 0;
--   * вопросов: 697 различных (все q_pub = false, т.е. неопубликованные);
--   * тестов затронуто: 56 = 53 опубликованных + 3 архивных (test_arch not null);
--   * в опубликованных тестах: 766 связей (53 теста);
--   * в архивных тестах: 189 связей (3 теста):
--     * histology-test-derived-mixed-2007 — 94 связ.
--     * hist_testset:e93083eeaddd — 62 связ.
--     * histology-test-derived-cytology — 33 связ.
--   * даты архивации вопросов: 2026-10-05 … 2026-12-23 (899 из 955 — 2026-12-13);
--   * у 3 из 697 вопросов (все — orphans:histology, архив 2026-10-05) source_key
--     = null, поэтому откат «по source_key» невозможен — только по uuid
--     (бэкап-таблица или arch_pairs.json).
--
-- Топ-10 тестов по числу удаляемых связей:
--    1. histology-test-derived-mixed-2007 (5d35202b-719a-523a-b280-ef4672a13506) — 94
--    2. hist_testset:e93083eeaddd (5ccb50e5-88e4-4786-b517-cff27d5159fb) — 62
--    3. histology-mbh:embryology (c2a4df64-0aca-49eb-bbf4-2d47084f5329) — 62
--    4. histology-test-derived-embryology (ac224d19-9392-59d2-b442-d915a6ceedd3) — 61
--    5. hist_testset:bdd58f623b83 (bc5e267a-f73f-42c9-b730-b085a2ac4614) — 49
--    6. topic-test:b1000001-0000-4000-8000-000000000005 (bba1349b-b7c9-4f6e-bbda-2978dd60dfed) — 38
--    7. histology-mbh:cytology (b137a7ca-9ffb-4d10-bfa3-f48686c8ff3d) — 35
--    8. histology-test-derived-cytology (46a83064-868f-5962-8e23-ea936318baaf) — 33
--    9. full:legacy_ticks (6d862f40-8c3e-4570-ab53-cdfd28f7ff66) — 30
--   10. local:t-orgchem-3.4 (6b2e9040-4ca4-5209-9177-92a6f07e4007) — 30
--
-- ВЫБОР ЗАПРОСА: вариант Б — одно условие по архиву, без списка 955 uuid:
--     delete from public.test_questions tq using public.questions q
--      where q.id = tq.question_id and q.archived_at is not null;
-- Почему не вариант А (перечисление 955 пар через IN):
--   1) короче на ~950 строк и не гниёт: условие «архивный вопрос» — инвариант,
--      а список uuid устаревает при любом импорте/архивации между выгрузкой и
--      применением (в выгрузке есть вопросы, архивированные 2026-12-23, т.е.
--      за день до волны — список уже «плавает»);
--   2) идемпотентен: повторный прогон удаляет 0 строк (rowCount 0), а не падает
--      и не требует правки списка;
--   3) объём удаления предсказуем: ожидаемый rowCount = 955, и это зафиксировано
--      жёстким guard-блоком ниже — если в БД не 955 (и не 0 = уже применено)
--      связей с архивом, транзакция останавливается исключением ДО delete.
-- Минус варианта Б (удалит и связи, появившиеся после выгрузки) закрыт guard'ом:
-- такие связи меняют счёт и остановят миграцию, а не удалятся молча.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. Файл обёрнут в begin … rollback; — при применении
-- заменить последний rollback на commit. Применяет координатор после ревью и
-- сверки preflight/postflight. Прод-БД в рамках pack-309 не трогалась.
--
-- Идемпотентность: guard допускает 955 (первый прогон) и 0 (уже применено);
-- delete по условию архива; бэкап-таблица создаётся с if not exists.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений). Точный снимок удаляемых строк, включая
--    order_index, — основа точного отката. Ожидается: CREATE TABLE / SELECT 955.
--    RLS + revoke как в 20261222draft_subjects_merge_physiology.sql:211.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_test_questions_archived_309 as
select tq.test_id,
       tq.question_id,
       tq.order_index,
       now() as backed_up_at
  from public.test_questions tq
  join public.questions q on q.id = tq.question_id
 where q.archived_at is not null;

alter table public._backup_test_questions_archived_309 enable row level security;
revoke all on public._backup_test_questions_archived_309 from anon, authenticated;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): общие числа.
-- Ожидается: archived_links = 955, archived_links_pub_tests = 766,
-- archived_links_arch_tests = 189, archived_tests = 56,
-- archived_tests_pub = 53, archived_questions_total = 697.
-- total_links_before — запомнить: после delete должно стать ровно
-- total_links_before - 955.
-- -----------------------------------------------------------------------------
select count(*)::int                                                       as archived_links,
       count(*) filter (where t.is_published)::int                         as archived_links_pub_tests,
       count(*) filter (where t.archived_at is not null)::int              as archived_links_arch_tests,
       count(distinct tq.test_id)::int                                     as archived_tests,
       count(distinct tq.test_id) filter (where t.is_published)::int       as archived_tests_pub,
       count(distinct tq.question_id)::int                                 as archived_questions_total
  from public.test_questions tq
  join public.questions q on q.id = tq.question_id
  left join public.tests t on t.id = tq.test_id
 where q.archived_at is not null;

select count(*)::int as total_links_before from public.test_questions;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): сверка по каждому из 56 тестов выгрузки.
-- Ожидается 56 строк, ok = true у всех (links_now = links_expected), сумма
-- links_expected = 955. Строка с ok = false => в БД расхождение с выгрузкой:
-- остановиться и разобраться (guard ниже тоже остановит при сумме <> 955).
-- -----------------------------------------------------------------------------
with expected(test_id, test_key, links_expected, test_pub) as (values
  ('5d35202b-719a-523a-b280-ef4672a13506'::uuid, 'histology-test-derived-mixed-2007', 94, false),
  ('5ccb50e5-88e4-4786-b517-cff27d5159fb'::uuid, 'hist_testset:e93083eeaddd', 62, false),
  ('c2a4df64-0aca-49eb-bbf4-2d47084f5329'::uuid, 'histology-mbh:embryology', 62, true),
  ('ac224d19-9392-59d2-b442-d915a6ceedd3'::uuid, 'histology-test-derived-embryology', 61, true),
  ('bc5e267a-f73f-42c9-b730-b085a2ac4614'::uuid, 'hist_testset:bdd58f623b83', 49, true),
  ('bba1349b-b7c9-4f6e-bbda-2978dd60dfed'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000005', 38, true),
  ('b137a7ca-9ffb-4d10-bfa3-f48686c8ff3d'::uuid, 'histology-mbh:cytology', 35, true),
  ('46a83064-868f-5962-8e23-ea936318baaf'::uuid, 'histology-test-derived-cytology', 33, false),
  ('6d862f40-8c3e-4570-ab53-cdfd28f7ff66'::uuid, 'full:legacy_ticks', 30, true),
  ('6b2e9040-4ca4-5209-9177-92a6f07e4007'::uuid, 'local:t-orgchem-3.4', 30, true),
  ('9c326439-e50c-588f-ba36-d9f83f8c6568'::uuid, 'local:t-orgchem-3.2', 28, true),
  ('7ff5d445-f444-5578-a385-18003dcc3a97'::uuid, 'local:t-orgchem-3.10', 26, true),
  ('b56cc441-ec2b-581a-928b-c81e3ada0ff9'::uuid, 'local:t-orgchem-3.5', 25, true),
  ('d7982947-8fe3-558c-bdf8-2f892ad8bd47'::uuid, 'local:t-orgchem-1.4', 22, true),
  ('57862487-7fd5-5dca-ac47-d1f4ef6ea534'::uuid, 'local:t-orgchem-3.12', 22, true),
  ('376a562f-d515-5545-9357-530cd766fc70'::uuid, 'local:t-orgchem-3.8', 22, true),
  ('5609e6eb-4a49-5816-a898-c6dbf8872ad0'::uuid, 'local:t-orgchem-3.13', 21, true),
  ('98f57d8b-868b-4064-b9d6-59b2dfdffcae'::uuid, 'hist_testset:55ba5c4397c8', 19, true),
  ('bd02e7a6-96e5-4e1b-ae1a-53e13614307e'::uuid, 'hist_testset:768e17927a7e', 19, true),
  ('88497152-b4fd-4887-8fb1-fc95d69fb959'::uuid, 'hist_testset:89f327fc82ac', 18, true),
  ('03b0082e-1587-5245-ac3d-a15694d7649f'::uuid, 'local:t-orgchem-3.1', 18, true),
  ('302d4d63-99be-5415-ac22-799d29485d0a'::uuid, 'local:t-orgchem-3.3', 18, true),
  ('8447d2bb-6e33-59eb-b218-24f46d8b01a0'::uuid, 'local:t-orgchem-1.3', 16, true),
  ('b460e9e8-a61e-5c53-8d92-087a5f979094'::uuid, 'local:t-orgchem-2.1', 16, true),
  ('e4c05f03-582c-4772-adb9-621f40f2fa0a'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000003', 16, true),
  ('2d5b1c82-005f-57f1-a07a-9562724805d2'::uuid, 'local:t-orgchem-1.2', 15, true),
  ('fc26fbc9-d89f-5a8c-98c7-a504b0366851'::uuid, 'local:t-orgchem-3.11', 15, true),
  ('9fe8fbd4-ab7a-4740-a7ec-a36545983ed7'::uuid, 'full:legacy_qbs:math', 13, true),
  ('850e48d2-ed0d-59e2-b3e7-531d06cea63e'::uuid, 'local:t-orgchem-1.1', 13, true),
  ('020595b8-60bb-489d-b4db-1472ba5922a4'::uuid, 'orphans:physiology', 13, true),
  ('c59ae87c-b24c-5b48-a4ab-106ea8cf887c'::uuid, 'local:t-orgchem-3.7', 11, true),
  ('b6d1e6b5-2a77-4a6c-8a9e-2a5f6e9c0d11'::uuid, 'histology-mbh-complete-trainer', 9, true),
  ('d7071c26-9278-4234-b753-ea4c96bebf15'::uuid, 'chem-archive:l4', 8, true),
  ('f8d8838e-5284-5c96-94f8-bae2cb0a8e20'::uuid, 'local:t-orgchem-3.9', 8, true),
  ('0556a114-e018-5fee-b09c-177a40e85919'::uuid, 'local:t-orgchem-3.6', 7, true),
  ('6c2ea402-9362-4e0f-995a-1dae436ec721'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000001', 7, true),
  ('5955f3b2-df10-4878-bf48-68e54de13839'::uuid, 'phys_full:physiology', 4, true),
  ('39393303-0bda-458f-8a7d-a734ddfc77c6'::uuid, 'chem-archive:l8', 3, true),
  ('3099bcdb-8f19-4d46-b952-6852a8261a9c'::uuid, 'manual:chemistry-alcohols-phenols-ethers:full-80', 3, true),
  ('32645aaa-fa28-494e-ae81-5b4069aa4f80'::uuid, 'orphans:histology', 3, true),
  ('772b8d83-f48f-485d-b076-9f5efc96d214'::uuid, 'phys_full:krov-endokrin', 3, true),
  ('80d02fd1-c50d-47c3-a352-8cbe86b3517a'::uuid, 'chem-archive:l14', 2, true),
  ('1532ac63-1ee9-456a-8c27-c6bb48101630'::uuid, 'chem-archive:t-geterotsikly', 2, true),
  ('29564479-ebb7-4c81-9d0d-4e5ca640d053'::uuid, 'histology-mbh:general-blood', 2, true),
  ('a9e04a31-1aa6-48c6-b934-e9e223c7f343'::uuid, 'histology-mbh:general-muscle', 2, true),
  ('5de9f9a5-74cb-40d2-a4ca-4492a91b4119'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000009', 2, true),
  ('5b49b297-87ba-41bc-9e11-a6ad8f29729a'::uuid, 'chem-archive:l1', 1, true),
  ('5ced054f-394c-40c2-a6a0-a500bda93be5'::uuid, 'chem-archive:l7', 1, true),
  ('232e31d3-a41f-4a4e-8412-90233d4617e4'::uuid, 'histology-mbh:general-epithelium', 1, true),
  ('9191cc37-81db-4b4f-a98f-2c47b3df705e'::uuid, 'phys_testset:95dd542a18af', 1, true),
  ('92addf28-b7e8-4ed0-bb56-d7598167adff'::uuid, 'phys_testset:fbcbb1ac3e07', 1, true),
  ('fcea1b5e-c0ff-4343-9e36-4eb8f95679a7'::uuid, 'portal_mc_test:physchem-selfcheck-4', 1, true),
  ('6acf98b5-8bf9-437b-ab0a-59c109b43eb0'::uuid, 'topic-test:039c7379-0aa8-4717-852d-423fdd9b56cb', 1, true),
  ('bff355be-3be0-4ee7-a135-79c6efce0031'::uuid, 'topic-test:26618da7-05b1-4078-8f3b-18e89adeaf3a', 1, true),
  ('3532e431-a37e-4449-b7bd-f758cfbe4e58'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000014', 1, true),
  ('17ef0950-78bb-4beb-a680-69f183431a88'::uuid, 'topic-test:b1000001-0000-4000-8000-000000000019', 1, true)
),
actual as (
  select tq.test_id, count(*)::int as links_now
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
   where q.archived_at is not null
   group by tq.test_id
)
select e.test_key,
       e.test_id,
       e.test_pub,
       e.links_expected,
       coalesce(a.links_now, 0)                                  as links_now,
       coalesce(a.links_now, 0) = e.links_expected               as ok
  from expected e
  left join actual a on a.test_id = e.test_id
 order by e.links_expected desc, e.test_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3: guard. 955 — первый прогон; 0 — миграция уже применена
-- (идемпотентный повтор, delete ниже удалит 0 строк); любое другое число —
-- остановка ДО delete с точным сообщением.
-- -----------------------------------------------------------------------------
do $$
declare
  n_links int;
begin
  select count(*)::int into n_links
    from public.test_questions tq
    join public.questions q on q.id = tq.question_id
   where q.archived_at is not null;

  if n_links = 0 then
    raise notice 'pack-309: связей с архивными вопросами 0 — миграция уже применена, удалять нечего';
  elsif n_links <> 955 then
    raise exception 'pack-309: ожидалось 955 связей с архивными вопросами, найдено % — остановка до DELETE, сверь arch_pairs.json', n_links;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. DELETE: связи тестов с архивными вопросами.
-- Ожидаемый rowCount: DELETE 955 (при повторном прогоне — DELETE 0).
-- -----------------------------------------------------------------------------
delete from public.test_questions tq
 using public.questions q
 where q.id = tq.question_id
   and q.archived_at is not null;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1: контрольный запрос из брифа — должно стать 0.
-- Ожидается: archived_links_left = 0.
-- -----------------------------------------------------------------------------
select count(*)::int as archived_links_left
  from public.test_questions tq
  join public.questions q on q.id = tq.question_id
 where q.archived_at is not null;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: общий счётчик связей и сверка по бэкапу.
-- 2a. total_links_after должно быть равно total_links_before - 955 (из PREFLIGHT 1).
-- 2b. по каждому из 56 тестов: удалено = links_expected из PREFLIGHT 2,
--     осталось = links_before - удалено (links_before видно в PREFLIGHT 2 как
--     links_now, либо как left_links + deleted_links здесь); archived_left = 0.
-- -----------------------------------------------------------------------------
select count(*)::int as total_links_after from public.test_questions;

with deleted as (
  select b.test_id, count(*)::int as deleted_links
    from public._backup_test_questions_archived_309 b
   group by b.test_id
)
select d.test_id,
       t.source_key,
       d.deleted_links,
       (select count(*)::int from public.test_questions tq where tq.test_id = d.test_id) as left_links
  from deleted d
  left join public.tests t on t.id = d.test_id
 order by d.deleted_links desc, t.source_key;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3: questions не тронуты.
-- Ожидается: archived_questions = 697 (как в PREFLIGHT 1), questions_total —
-- то же, что до миграции (единственный DML файла — delete из test_questions).
-- -----------------------------------------------------------------------------
select count(*)::int                                              as questions_total,
       count(*) filter (where archived_at is not null)::int       as archived_questions
  from public.questions;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — точно, вместе с order_index: вставить связи обратно из
--    бэкап-таблицы, созданной шагом 0 (она остаётся в БД после commit).
--      begin;
--      insert into public.test_questions (test_id, question_id, order_index)
--      select test_id, question_id, order_index
--        from public._backup_test_questions_archived_309
--      on conflict (test_id, question_id) do nothing;        -- ожидается INSERT 0 955
--      -- проверка: снова 955
--      select count(*) as archived_links_restored
--        from public.test_questions tq
--        join public.questions q on q.id = tq.question_id
--       where q.archived_at is not null;                     -- ожидается 955
--      commit;
--    После успешного отката бэкап-таблицу можно удалить
--    (drop table public._backup_test_questions_archived_309;) — отдельным шагом,
--    не раньше сверки.
--
-- 2) Если бэкап-таблицы нет (её не создавали) — откат из arch_pairs.json
--    скриптом-восстановителем: 955 пар (test_id, question_id) грузятся во
--    временную таблицу, дальше короткий INSERT … SELECT. order_index в выгрузке
--    нет, поэтому он назначается заново (в конец теста) — это единственное
--    отличие от точного отката; uuid теста и вопроса восстанавливаются 1:1.
--      create temp table _rollback_pairs_309(
--        test_id uuid not null, question_id uuid not null, ord int not null);
--      -- CSV из arch_pairs.json (столбцы test_id, question_id, ord=номер строки
--      -- в выгрузке) залить в _rollback_pairs_309 через \copy или COPY.
--      insert into public.test_questions (test_id, question_id, order_index)
--      select r.test_id,
--             r.question_id,
--             coalesce((select max(tq.order_index)
--                         from public.test_questions tq
--                        where tq.test_id = r.test_id), 0)
--               + row_number() over (partition by r.test_id order by r.ord)
--        from _rollback_pairs_309 r
--      on conflict (test_id, question_id) do nothing;
--      -- ожидается INSERT 0 955; контрольный count(*) по архивным = 955.
--    Восстановление «по source_key» невозможно: у 3 из 697 вопросов
--    (orphans:histology, архив 2026-10-05) source_key = null.
--
-- 3) questions, их archived_at и order_index остальных связей откат не требует —
--    они не менялись.
-- =============================================================================
