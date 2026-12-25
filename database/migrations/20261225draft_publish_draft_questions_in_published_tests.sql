-- =============================================================================
-- PUB-TEST-DRAFT-Q / pack-331 (волна 47, 25.12.2026):
-- опубликовать 144 черновых вопроса, которые сцеплены с опубликованными тестами
-- (39 тестов), имеют готовый ответ (answer_status = 'known', answer непустой) и НЕ
-- имеют опубликованного близнеца (тот же public.questions.text_key) ни в своём
-- тесте, ни в каком-либо другом. Набор считается по одной формуле:
--   211 уникальных черновых вопросов в опубликованных тестах
--   − 66 (есть опубликованный близнец по text_key)
--   − 1  (answer_status = 'missing' без близнеца)
--   = 144.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН — ждёт слова владельца.
-- Файл обёрнут в begin … rollback; (при применении заменить последний rollback на
-- commit). Прод-БД в рамках pack-331 не менялась (только SELECT).
--
-- Что в прод-БД (замер 25.12.2026, только SELECT; см. docs/PUB-TEST-DRAFT-Q-2026-12-25.md):
--   * опубликованных тестов (is_published, archived_at is null): 248;
--     связей test_questions в них 15 465: живых (вопрос is_published) 14 464,
--     черновых 235, архивных 766 (архивные связи — отдельная задача pack-309,
--     20261224draft_unlink_archived_test_questions.sql, этот файл её не касается);
--   * 235 черновых связей = 211 уникальных черновых вопросов (24 вопроса сцеплены
--     с двумя опубликованными тестами) в 39 тестах;
--   * из 211: 66 — есть опубликованный близнец (тот же text_key), 106 — архивный
--     близнец, 12 — черновой близнец, 27 — без близнеца вообще;
--   * 200 known (142 mcq, 57 open, 1 matching) / 11 missing (1 из них с пустым
--     answer: hist_mcq:cabee8d18e36, hist_testset:14758fb8c7b4).
--
-- Состав списка 144 (замер 25.12.2026):
--   * все 144: answer_status = 'known', answer непустой, опубликованного близнеца нет;
--   * по префиксу source_key: chem-part1-* 86, legacy_ticks 25, methodichka 10,
--     dvgmu-orgchem-2016 7, hist_mcq 6, phys_open 6, manual 2,
--     dvgmu-2016-p1-3.13 1, dvgmu-2016-p1-3.4 1;
--   * по типу: mcq 103, open 40, matching 1; по предмету: chemistry 107, biology 25,
--     histology 6, physiology 6; с media 25;
--   * связей с опубликованными тестами: 158 (130 вопросов — в одном тесте,
--     14 вопросов — в двух тестах; поэтому одна строка UPDATE добавляет 158 живых
--     связей в 39 тестах).
--
-- ВНИМАНИЕ, ЦЕНА РЕШЕНИЯ (прочитать до применения):
--   1. 106 из 144 имеют АРХИВНОГО близнеца по text_key (архив 2026-12-13 — 212 пар,
--      2026-11-24 — 36, 2026-12-16 — 13; в основном chem-part1 против dvgmu):
--      это вопросы, которые прятали/архивировали как дубли (см. docs/CHEM-B277B-2026-12-22.md:44,180,
--      docs/DUPLICATES-SITE-2026-12-13.md). Публикация вернёт их в живой банк.
--   2. 12 из 144 имеют ЧЕРНОВОГО близнеца; один такой близнец — внутри самого списка
--      (0525eda1-7666-44fb-ad00-f007e793b4d0 chem-part1-t3_4-q050 и
--      c06fa2cc-8958-4e4e-a2c9-e847e2070d7c dvgmu-2016-p1-3.4:70, текст «Мономер
--      для получения поливинилхлорида», ответ CH₂=CHCl у обоих).
--   3. Только 26 из 144 не имеют близнеца вообще.
--   4. 22 черновые связи (22 вопроса) уже имеют опубликованного близнеца В ТОМ ЖЕ
--      тесте, ещё 44 вопроса (76 связей всего) — опубликованного близнеца в другом
--      тесте. Они в список НЕ входят, но это довод за равноправный вариант
--      «не публиковать, а снять 235 черновых связей из test_questions»: студент
--      черновиков всё равно не видит, а связь черновика с тестом ничего не даёт,
--      тогда как публикация возвращает в живой банк 106+12 потенциальных дублей.
--      Решение — за владельцем; этот файл — вариант «публиковать», один, наиболее
--      осторожный по составу (без missing и без опубликованного близнеца).
--
-- Что НЕ трогается:
--   * text, answer, options, answer_status, archived_at, media, text_key — не меняются;
--   * 77 черновых связей (67 уникальных вопросов: 66 с опубликованным близнецом +
--     1 missing) остаются черновиками, связи — как есть;
--   * публикация не удаляет и не добавляет связи test_questions: 235 черновых связей
--     остаются, 158 из них становятся живыми (вопрос опубликован);
--   * 766 архивных связей (pack-309), tests, seeds — не трогаются;
--   * seeds/content/** к списку не при чём: ни один из 211 source_key не встречается
--     в seeds (скан 186 файлов .json/.js/.mjs), признаков публикации (isPublished /
--     published / draft) в seeds/content/portals нет; черновики — состояние БД.
--
-- Идемпотентность: список 144 заморожен один раз — в бэкап-таблице (шаг 0);
-- guard допускает 144 (первый прогон) и 0 (уже применено); update идёт по бэкапу;
-- guard дополнительно сверяет бэкап с ДИНАМИЧЕСКИМ пересчётом кандидатов на момент
-- запуска (если БД ушла с 25.12 — исключение ДО update, а не молчаливая правка).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений): снимок 144 строк ДО публикации (is_published=false,
--    answer, text_key, source_key, answer_status, created_at) — основа точного
--    отката и сверки. Здесь же единожды перечислен список 144 (по одному uuid в
--    строке). Ожидается: CREATE TABLE / INSERT 0 144 (повторно — INSERT 0 0).
--    RLS + revoke как в 20261222draft_subjects_merge_physiology.sql:211.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_questions_pub331_20261225 (
  id uuid primary key,
  source_key text,
  text_key text,
  answer text,
  answer_status text,
  is_published boolean not null,
  created_at timestamptz,
  backed_up_at timestamptz not null default now()
);

alter table public._backup_questions_pub331_20261225 enable row level security;
revoke all on public._backup_questions_pub331_20261225 from anon, authenticated;

insert into public._backup_questions_pub331_20261225
  (id, source_key, text_key, answer, answer_status, is_published, created_at)
select q.id, q.source_key, q.text_key, q.answer, q.answer_status, q.is_published, q.created_at
  from public.questions q
 where q.id = any(array[
    '54c88dfd-616f-41a4-b2d9-1e587db4f0e1'::uuid, '8bdc8557-2373-4697-a226-27155fe36076'::uuid, '466a1d0a-070a-4db3-b566-7b727dc6b3ef'::uuid, '1310a24d-b971-4f53-9263-6b1f62db1ce8'::uuid, 'a24e115b-1b68-4022-8fc5-d25d8f3ba469'::uuid, 'a1c37aea-2494-4654-bc46-7fe135d8385f'::uuid,
    'a77d3f43-0236-4c14-9aab-44eb1b47c931'::uuid, '9afc45f2-ce57-49d5-88d3-55060d63e08a'::uuid, 'bef51707-3f27-45a5-b48a-44b218984ef3'::uuid, 'e793ee9a-2e0e-4043-a98a-edfc476d27ea'::uuid, '1ba57383-c4b7-4aff-9cec-a80083d3a0ef'::uuid, '68bdb6d3-1f3d-4dcd-bfd7-075127564a9e'::uuid,
    'e383ae8d-4f7d-4ba7-ba89-5a2297015c33'::uuid, 'f064b696-9233-463a-95e0-1c25b11b601e'::uuid, '65bbf454-4621-4c6c-92e1-054381ffbdd7'::uuid, 'be60feb9-daac-4a7b-8198-71ac69600037'::uuid, '245f5548-d49a-43f3-9e68-9e638f915b4a'::uuid, 'a39fade8-f5c1-47ef-8ca1-f0f8e32e7be6'::uuid,
    '769b6b6c-037d-4d49-b89a-34da52508254'::uuid, '64227ef6-6666-49e9-a46a-507529cc2a88'::uuid, '32cd3257-13d3-456a-bb9a-c52f911274a9'::uuid, '1278c075-4fae-4dd3-8fb3-1140a5fd1ee1'::uuid, '7a9fc770-5e11-4eb9-93ae-f15195379a83'::uuid, 'a6616aa3-e7f0-4052-9570-87d6c83f0c88'::uuid,
    '3384ad4a-c871-4156-b45b-3cfde4239975'::uuid, '0e32b006-b51b-47a9-a81d-f5e2ad8a5109'::uuid, 'a9515b48-251d-4506-a6a6-6d14f8af7a74'::uuid, '3f696bae-b224-4f3d-9002-49bce7cbbb8f'::uuid, '5d52201a-fa63-4678-9764-20d5eca06988'::uuid, '6f154396-768d-4778-a29d-342347f9e53c'::uuid,
    '7944cca1-aef9-4309-985a-8ec0407fd233'::uuid, '1d098c5e-02cf-4131-9bff-1417581a5970'::uuid, 'c63f8c21-9015-4345-89a3-bd709884f280'::uuid, 'b29ac6af-aed0-4829-9c58-509b94e40463'::uuid, '96120f2e-712a-46a7-823f-fed5290b9208'::uuid, '15a4cfde-160a-4b4f-9462-942a7bca5f1f'::uuid,
    '17e367e9-a8a8-4609-b98d-3177f1afb7d1'::uuid, '0e73b839-0615-41e1-b82c-c3254bf129ca'::uuid, '3d0d7b22-47c0-4974-a7e0-3f8e1dbeaf5c'::uuid, '0876f3bd-9438-48b8-be34-ac1051c9d11c'::uuid, 'b9a6308d-bae6-4359-8ded-4aa7335d5df0'::uuid, '6da62558-a35f-482c-9bff-48d839ac39dc'::uuid,
    'fd6bf754-4fb8-4151-8c15-851aafbd1c08'::uuid, 'f00b77fb-2669-4cdb-8761-8a12263986fd'::uuid, '3ac800b0-6c51-40eb-8f3d-8dfc41749d38'::uuid, '5accb3f8-6c20-4c37-b17e-01410438cbce'::uuid, '28b7a31d-5035-47cb-9663-d830d1587879'::uuid, '513bc18b-3074-4760-a133-48f06988108f'::uuid,
    'a8000a23-820d-4aa1-adb9-195875f4f990'::uuid, 'bac8f2f4-9212-4cce-ae8c-cb2da8b56864'::uuid, 'fcd41f7a-6b14-46bc-9259-7d11b38112ef'::uuid, 'b0426974-bb70-47f3-aa25-f9ed445ec560'::uuid, 'ef3907fd-89ad-44f7-bd0a-57c02ab9182d'::uuid, '29d69fd6-c735-41e6-845f-a69907be8c37'::uuid,
    'd9f1291f-1a0e-4c29-99c4-77dfc1785c4b'::uuid, 'bffbd70a-392e-4b9f-b052-cc767fa822ed'::uuid, '2c59f952-b686-4a85-9d05-b15a9ccbc4f9'::uuid, 'b28f95ff-62fb-4619-bfb3-f90a36a73443'::uuid, '9cd9a087-f9c6-4607-b710-0c76951ec85a'::uuid, '736b667b-f017-4d64-8df9-3c50e702d52c'::uuid,
    'e88b3e0f-6fbb-43f4-afcc-4fb30febe2b3'::uuid, '8d3ad1a0-bbbd-4faa-a0f7-2cc0287e2a23'::uuid, 'ded09916-3c15-4a2f-88f6-ea64c502864e'::uuid, '85e2793c-e0ee-44b5-b1e4-8288675f899c'::uuid, '7f8cbb89-c35a-46dc-857c-b0ff401c3ccd'::uuid, '5a36843e-849f-480c-9118-f2aa21d7305f'::uuid,
    'eabd9d1b-68e5-4ddb-9c6a-faf52c7b2133'::uuid, '832ae26e-518e-4cf2-82a2-be9cf72375c5'::uuid, 'fb9def0c-7a46-43bb-a26f-859be57eda80'::uuid, '0887f905-7394-42ed-bc2d-0fb942ed81b4'::uuid, '47ab7375-724c-4482-adf7-ed6a9fba87c7'::uuid, '98a7e78a-6e48-4d5b-bb68-781f70bf8a58'::uuid,
    'f79bc3f2-ecc3-45d2-b000-83919a9ca9b2'::uuid, '054e519c-93fb-4011-88ff-5fd547046911'::uuid, 'f02ff77a-64c3-4705-aa24-8f908ef31ceb'::uuid, '9d061b51-e01c-4071-8347-0b81db14a1a1'::uuid, 'cf126608-18f5-4ea5-968d-41b7ce1757e7'::uuid, '4f77eb54-17ad-49ae-bb2f-63385c771112'::uuid,
    '7298c3a2-7153-476a-9292-d1b5205f82f7'::uuid, 'bb363594-e9cb-4117-853c-8d7c918adfc7'::uuid, 'ed9dc679-ea9d-4d3d-b801-d7f443781e2b'::uuid, 'dfa55ef8-d412-40cb-b38f-8cdbb6a60e5f'::uuid, 'f342271d-6de8-4703-a72d-3ce7f37c5546'::uuid, '0525eda1-7666-44fb-ad00-f007e793b4d0'::uuid,
    '843a6b4a-adea-495c-81a3-2dbd87b0ef54'::uuid, 'cbff7002-3f19-441f-911d-ff1836f7c808'::uuid, '150e907e-c6cd-4785-bddb-5bc6b31dfecd'::uuid, 'c06fa2cc-8958-4e4e-a2c9-e847e2070d7c'::uuid, 'f7c78785-e03b-50b1-be0a-8fa853750322'::uuid, '447eb736-4d57-5021-9a1a-f6b4248740d5'::uuid,
    '34e21d8c-7fa7-5bad-8ae2-77c662926640'::uuid, '8053f277-1e79-54ff-a302-652e4e185767'::uuid, '2438ccdc-304e-52e5-aae6-844ba58075ec'::uuid, '456c2b11-45ff-548a-9c02-8002b1216ed3'::uuid, '665974a3-5d16-54ff-9837-600c0812deb1'::uuid, '688f6750-1856-44fb-ae6a-58770f6ddff9'::uuid,
    'b06f1e1a-1397-47b0-b691-4ad3e6dd0708'::uuid, '4698f22b-fa8a-42c8-babb-d79755bc3ebf'::uuid, '9c2ec87f-1859-44ef-9d94-d16ded1ebbaa'::uuid, '24c86d8b-0ddd-44eb-891f-be0ffb339b09'::uuid, 'dbe16b47-660c-4d04-97fb-f4f5e8fb364c'::uuid, 'ee43f3a6-212a-4836-a937-0da4750f7350'::uuid,
    '4d2c53de-ebb5-4ee7-abcb-96498acff089'::uuid, '3d6e513a-d327-4a84-88ce-a2b93990ee09'::uuid, '78056fb4-03b5-466e-98a9-a908293d6eda'::uuid, '62197044-9620-4e73-9c15-cf2821dbb086'::uuid, '0c6fa2de-fdf3-45bd-a618-3cea18af6fd8'::uuid, 'dbe6c514-bb05-493f-83a4-3a421eaed84f'::uuid,
    'bdac026f-79e3-4393-98ad-de4e844128ba'::uuid, 'e820acf5-9e40-41ea-8d6c-4aeb7bd9c3d5'::uuid, 'be677b0b-cdad-4947-b7ea-6ad5d990fb45'::uuid, '05a691c9-3405-44be-aef8-883a773e7f68'::uuid, '01271281-13e2-4a0b-b8e0-dfcfdbbb499a'::uuid, 'ec92f9cb-54d5-47f9-a1d9-e71e111e5b46'::uuid,
    'dc3ba071-4845-47cd-aa1a-1fc35415f0ee'::uuid, 'fa904497-5248-4eb1-a151-3b7bbb815a68'::uuid, 'a3257cf7-cc33-4c11-b688-b0bc8d5646aa'::uuid, 'e09fb963-4fa1-4b72-8fa9-73c61a4e4b67'::uuid, '230672f0-17a5-4cbb-967d-62bf40e40344'::uuid, 'fc6c1e29-b1c9-4007-a41d-a795d7b5bf79'::uuid,
    'b2c8c28c-1e78-4932-8528-5b9efb1128d9'::uuid, '0e7f4a21-bdf6-4c8c-9526-80c40a0efb6b'::uuid, '81b5cd7c-ff6f-4300-b290-5030b424e357'::uuid, '4ab14057-7d6a-4e22-b73b-00a46001f21b'::uuid, '3fa9a483-8dfe-4c58-a4a2-05b564841cf1'::uuid, 'ab9894bf-b7b8-4b73-b200-918a1051d080'::uuid,
    '89b6884a-39b1-4528-88d8-c1ef5b84c5e1'::uuid, '50dcd537-1477-4d4b-bc5d-644d1aaa9d16'::uuid, 'edc532c9-8c9b-409e-8145-97479a9ec117'::uuid, '86d59cac-4d69-46dc-bc17-44c6a6ae4fb9'::uuid, 'a5495d4f-16b6-4fe2-9beb-c18b4b2a714a'::uuid, '4fa91f05-5ea8-4dda-a23a-46810c8236f1'::uuid,
    '441dbaae-c83e-40d2-88ef-d4e738826651'::uuid, '8b8d97df-941e-454b-ad38-6aa3ee8a6dba'::uuid, '4d7557b8-2238-4a7e-bc74-0393491af549'::uuid, 'a003f082-d32b-4ef1-84f3-b0e1fa56f49f'::uuid, '4594428f-3fcd-4138-9acf-5ec7b97280dd'::uuid, 'e56b55c4-3792-483d-999c-e417d32e2497'::uuid,
    'aebec62a-79a9-47a9-aa50-087112ffae11'::uuid, '506d5be5-100d-4166-a4c2-0aab9416fac6'::uuid, '71b409cf-a87b-49f6-99d8-166c4dbe433c'::uuid, 'caea829e-bd58-4c04-8262-e15a3f432811'::uuid, 'f750878c-9b1b-4a72-b9de-dd80dfcfd34a'::uuid, '68be9c24-3f81-4c0b-807a-078fe0b7ff23'::uuid
 ]::uuid[])
on conflict (id) do nothing;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): общие числа до изменений.
-- Ожидается:
--   backup_rows = 144, backup_snapshot_drafts = 144 (в бэкапе у всех is_published=false);
--   draft_links_in_pub_tests = 235, draft_questions = 211;
--   live_links_before = 14464, live_questions_before = 7812, draft_questions_before = 945.
-- Запомнить: после UPDATE live_links должно стать 14464 + 158 = 14622,
--   live_questions 7812 + 144 = 7956, draft_questions 945 − 144 = 801,
--   draft_links_in_pub_tests 235 − 158 = 77.
-- -----------------------------------------------------------------------------
select (select count(*)::int from public._backup_questions_pub331_20261225)                       as backup_rows,
       (select count(*)::int from public._backup_questions_pub331_20261225 where not is_published) as backup_snapshot_drafts,
       (select count(*)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and not q.is_published and q.archived_at is null)                                       as draft_links_in_pub_tests,
       (select count(distinct q.id)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and not q.is_published and q.archived_at is null)                                       as draft_questions,
       (select count(*)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and q.is_published and q.archived_at is null)                                           as live_links_before,
       (select count(*)::int from public.questions where is_published and archived_at is null)      as live_questions_before,
       (select count(*)::int from public.questions where not is_published and archived_at is null)  as draft_questions_before;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): состав списка и риски.
-- Ожидается 1 строка:
--   target_rows = 144, known = 144, known_with_answer = 144,
--   with_pub_twin = 0 (инвариант списка), with_archived_twin = 106,
--   with_draft_twin = 12, with_no_twin = 26.
-- Если with_pub_twin > 0 или known_with_answer < 144 — остановиться и пересчитать
-- список (это же ловит guard).
-- -----------------------------------------------------------------------------
with b as (
  select id from public._backup_questions_pub331_20261225
),
x as (
  select q.id,
         q.answer_status,
         (q.answer is not null and length(q.answer) > 0)                            as has_answer,
         (select count(*)::int from public.questions y
           where y.id <> q.id and y.text_key = q.text_key
             and y.is_published and y.archived_at is null)                          as pub_twins,
         (select count(*)::int from public.questions y
           where y.id <> q.id and y.text_key = q.text_key
             and not y.is_published and y.archived_at is null)                      as draft_twins,
         (select count(*)::int from public.questions y
           where y.id <> q.id and y.text_key = q.text_key
             and y.archived_at is not null)                                         as archived_twins
    from public.questions q
   where q.id in (select id from b)
)
select count(*)::int                                                                     as target_rows,
       count(*) filter (where answer_status = 'known')::int                              as known,
       count(*) filter (where answer_status = 'known' and has_answer)::int               as known_with_answer,
       count(*) filter (where pub_twins > 0)::int                                        as with_pub_twin,
       count(*) filter (where pub_twins = 0 and archived_twins > 0)::int                 as with_archived_twin,
       count(*) filter (where pub_twins = 0 and archived_twins = 0 and draft_twins > 0)::int as with_draft_twin,
       count(*) filter (where pub_twins = 0 and archived_twins = 0 and draft_twins = 0)::int as with_no_twin
  from x;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3 (только чтение): 39 затронутых тестов и что в них станет живым.
-- Ожидается 39 строк; live_from_list_total = 158 (сумма), live_after = live_before +
-- live_from_list; drafts_after = drafts_before − live_from_list (живых связей из
-- списка в тесте столько же, сколько черновых связей этих вопросов: 158).
-- -----------------------------------------------------------------------------
select t.source_key                                                                        as test_key,
       t.id                                                                                as test_id,
       count(*) filter (where q.is_published and q.archived_at is null)::int                as live_before,
       count(*) filter (where not q.is_published and q.archived_at is null)::int            as drafts_before,
       count(*) filter (where not q.is_published and q.archived_at is null
                          and q.id in (select id from public._backup_questions_pub331_20261225))::int as live_from_list
  from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  join public.questions q on q.id = tq.question_id
 where t.is_published and t.archived_at is null
   and exists (select 1 from public.test_questions tq2
                 join public.questions q2 on q2.id = tq2.question_id
                where tq2.test_id = t.id and not q2.is_published and q2.archived_at is null)
 group by t.id, t.source_key
 order by drafts_before desc, t.source_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 4: guard. 144 — первый прогон; 0 черновых из списка (и 144 уже
-- опубликованных) — миграция уже применена (идемпотентный повтор, update ниже
-- изменит 0 строк); любое другое число — остановка ДО UPDATE с точным сообщением.
-- Дополнительно: инварианты списка (known + непустой answer, 0 опубликованных
-- близнецов) и сверка бэкапа с динамическим пересчётом кандидатов (та же формула,
-- что дала 144 на 25.12): расхождение = БД ушла с 25.12, остановка до UPDATE.
-- -----------------------------------------------------------------------------
do $$
declare
  n_target int;
  n_still_draft int;
  n_already_pub int;
  n_pub_twin int;
  n_not_known int;
  n_derived int;
  n_diff int;
begin
  select count(*)::int into n_target from public._backup_questions_pub331_20261225;

  select count(*) filter (where not q.is_published)::int,
         count(*) filter (where q.is_published)::int
    into n_still_draft, n_already_pub
    from public._backup_questions_pub331_20261225 b
    join public.questions q on q.id = b.id;

  select count(*)::int into n_pub_twin
    from public._backup_questions_pub331_20261225 b
    join public.questions q on q.id = b.id
   where exists (select 1 from public.questions y
                  where y.id <> q.id and y.text_key = q.text_key
                    and y.is_published and y.archived_at is null);

  select count(*)::int into n_not_known
    from public._backup_questions_pub331_20261225 b
    join public.questions q on q.id = b.id
   where q.answer_status <> 'known' or q.answer is null or length(q.answer) = 0;

  if n_target <> 144 then
    raise exception 'pack-331: в бэкапе % строк вместо 144 — остановка до UPDATE', n_target;
  end if;

  if n_still_draft = 0 then
    raise notice 'pack-331: черновых из списка 0 — миграция уже применена, публиковать нечего';
    if n_already_pub <> 144 then
      raise exception 'pack-331: черновых из списка 0, но опубликованных из списка % вместо 144 — остановка, сверь состояние', n_already_pub;
    end if;
    return;
  end if;

  if n_still_draft <> 144 then
    raise exception 'pack-331: ожидалось 144 черновых строк из списка, найдено % — остановка до UPDATE (часть списка уже опубликована отдельно)', n_still_draft;
  end if;

  if n_pub_twin <> 0 then
    raise exception 'pack-331: у % вопросов списка появился опубликованный близнец (text_key) — состояние изменилось, остановка до UPDATE', n_pub_twin;
  end if;

  if n_not_known <> 0 then
    raise exception 'pack-331: у % вопросов списка answer_status <> known или пустой answer — остановка до UPDATE', n_not_known;
  end if;

  -- динамический пересчёт: черновые вопросы в опубликованных тестах, known, непустой
  -- answer, без опубликованного близнеца по text_key (та же формула, что дала 144).
  with drafts as (
    select distinct q.id, q.text_key, q.answer_status, q.answer
      from public.tests t
      join public.test_questions tq on tq.test_id = t.id
      join public.questions q on q.id = tq.question_id
     where t.is_published and t.archived_at is null
       and not q.is_published and q.archived_at is null
  ),
  derived as (
    select d.id
      from drafts d
     where d.answer_status = 'known'
       and d.answer is not null and length(d.answer) > 0
       and not exists (select 1 from public.questions y
                        where y.id <> d.id and y.text_key = d.text_key
                          and y.is_published and y.archived_at is null)
  )
  select (select count(*)::int from derived) into n_derived;

  if n_derived <> 144 then
    raise exception 'pack-331: динамический пересчёт даёт % кандидатов вместо 144 — состояние БД изменилось с 25.12.2026, пересчитать список до UPDATE', n_derived;
  end if;

  with drafts as (
    select distinct q.id, q.text_key, q.answer_status, q.answer
      from public.tests t
      join public.test_questions tq on tq.test_id = t.id
      join public.questions q on q.id = tq.question_id
     where t.is_published and t.archived_at is null
       and not q.is_published and q.archived_at is null
  ),
  derived as (
    select d.id
      from drafts d
     where d.answer_status = 'known'
       and d.answer is not null and length(d.answer) > 0
       and not exists (select 1 from public.questions y
                        where y.id <> d.id and y.text_key = d.text_key
                          and y.is_published and y.archived_at is null)
  )
  select count(*)::int into n_diff
    from ((select id from public._backup_questions_pub331_20261225
           except
           select id from derived)
          union all
          (select id from derived
           except
           select id from public._backup_questions_pub331_20261225)) s;

  if n_diff <> 0 then
    raise exception 'pack-331: список в бэкапе и динамический набор расходятся на % строк — остановка до UPDATE', n_diff;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. UPDATE: публикация 144 черновых вопросов (ровно по бэкапу, только черновых).
-- Ожидаемый rowCount: UPDATE 144 (повторный прогон — UPDATE 0, но guard вернёт notice).
-- -----------------------------------------------------------------------------
update public.questions q
   set is_published = true
  from public._backup_questions_pub331_20261225 b
 where b.id = q.id
   and not q.is_published;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1 (из бэкапа): снимок до UPDATE и живые строки из бэкапа.
-- Ожидается:
--   backup_rows = 144;
--   backup_snapshot_published = 0, backup_snapshot_drafts = 144 (снимок ДО изменения
--     не переписывался: в бэкапе у всех is_published = false);
--   backup_live_published = 144 — число строк с is_published = true из бэкапа
--     (join с public.questions), ровно 144; backup_live_published_unarchived = 144.
-- -----------------------------------------------------------------------------
select (select count(*)::int from public._backup_questions_pub331_20261225)                                                        as backup_rows,
       (select count(*)::int from public._backup_questions_pub331_20261225 where is_published)                                     as backup_snapshot_published,
       (select count(*)::int from public._backup_questions_pub331_20261225 where not is_published)                                as backup_snapshot_drafts,
       (select count(*)::int
          from public._backup_questions_pub331_20261225 b
          join public.questions q on q.id = b.id
         where q.is_published)                                                                                                     as backup_live_published,
       (select count(*)::int
          from public._backup_questions_pub331_20261225 b
          join public.questions q on q.id = b.id
         where q.is_published and q.archived_at is null)                                                                          as backup_live_published_unarchived;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: общие счётчики.
-- Ожидается: live_links_after = 14622 (было 14464 + 158), draft_links_in_pub_tests = 77
-- (было 235 − 158), live_questions_after = 7956 (7812 + 144),
-- draft_questions_after = 801 (945 − 144), archived_links_in_pub_tests = 766 (без изменений).
-- -----------------------------------------------------------------------------
select (select count(*)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and q.is_published and q.archived_at is null)                                              as live_links_after,
       (select count(*)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and not q.is_published and q.archived_at is null)                                          as draft_links_in_pub_tests,
       (select count(*)::int
          from public.test_questions tq
          join public.tests t on t.id = tq.test_id
          join public.questions q on q.id = tq.question_id
         where t.is_published and t.archived_at is null
           and q.archived_at is not null)                                                             as archived_links_in_pub_tests,
       (select count(*)::int from public.questions where is_published and archived_at is null)        as live_questions_after,
       (select count(*)::int from public.questions where not is_published and archived_at is null)    as draft_questions_after;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3: 39 тестов после UPDATE.
-- Ожидается 39 строк; live_after = live_before + live_from_list (PREFLIGHT 3),
-- drafts_after = drafts_before − live_from_list; сумма live_after = 3908 + 158 = 4066,
-- сумма drafts_after = 235 − 158 = 77.
-- -----------------------------------------------------------------------------
select t.source_key                                                                        as test_key,
       count(*) filter (where q.is_published and q.archived_at is null)::int                as live_after,
       count(*) filter (where not q.is_published and q.archived_at is null)::int            as drafts_after
  from public.test_questions tq
  join public.tests t on t.id = tq.test_id
  join public.questions q on q.id = tq.question_id
 where t.is_published and t.archived_at is null
   and exists (select 1 from public.test_questions tq2
                 join public.questions q2 on q2.id = tq2.question_id
                where tq2.test_id = t.id and not q2.is_published and q2.archived_at is null)
 group by t.id, t.source_key
 order by drafts_after desc, t.source_key;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 4: что стало близнецами среди живых после публикации (ожидаемо, НЕ
-- ошибка — но владелец должен знать):
-- Ожидается 2 строки (2 группы по 2):
--   * 0525eda1-7666-44fb-ad00-f007e793b4d0 (chem-part1-t3_4-q050) и
--     c06fa2cc-8958-4e4e-a2c9-e847e2070d7c (dvgmu-2016-p1-3.4:70) — точный дубль
--     «Мономер для получения поливинилхлорида», ответ CH₂=CHCl у обоих;
--   * 7944cca1-aef9-4309-985a-8ec0407fd233 (chem-part1-t3_10-q016) и
--     1d098c5e-02cf-4131-9bff-1417581a5970 (chem-part1-t3_10-q017) — НЕ дубль:
--     α- и γ-гидроксимасляная кислота, text_key склеил греческие буквы
--     (ответы «лактид» и «лактон» различаются).
-- -----------------------------------------------------------------------------
with b as (select id from public._backup_questions_pub331_20261225)
select q.text_key,
       count(*)::int as in_group,
       string_agg(q.source_key, ', ' order by q.source_key) as source_keys
  from public.questions q
 where q.text_key in (select q2.text_key from public.questions q2 where q2.id in (select id from b))
   and q.is_published and q.archived_at is null
 group by q.text_key
having count(*) > 1
 order by q.text_key;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — точно, по бэкап-таблице (она остаётся в БД после commit):
--      begin;
--      update public.questions q
--         set is_published = false
--        from public._backup_questions_pub331_20261225 b
--       where b.id = q.id
--         and not b.is_published;                    -- ожидается UPDATE 144
--      -- проверка: снова live_links = 14464, draft_links_in_pub_tests = 235,
--      -- live_questions = 7812, draft_questions = 945
--      commit;
--    После успешного отката бэкап-таблицу можно удалить
--    (drop table public._backup_questions_pub331_20261225;) — отдельным шагом, не
--    раньше сверки.
--
-- 2) Если бэкап-таблицы нет (её не создавали): откат скриптом из scratch-выгрузки
--    pack-331/perq.json (144 id с verdict = 'CANDIDATE'):
--      update public.questions set is_published = false
--       where id = any(array['…144 uuid…']::uuid[]) and is_published;
--                                                    -- ожидается UPDATE 144
--    (тот же список uuid, что в шаге 0.)
--
-- 3) text, answer, options, answer_status, archived_at, text_key, связи
--    test_questions и тесты откат не требуют — они не менялись.
--
-- 4) Только имена/структура: бэкап-таблица публичная (_backup_…), RLS включён,
--    revoke у anon/authenticated сделан — студенту не видна.
-- =============================================================================
