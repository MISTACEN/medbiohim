-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-137 / У-084b, волна 14, 2026-12-20)
-- Аудит и воронка: docs/CHEM-THEMATIC-MAP-2026-12-20.md
-- Прод-БД: только select на этапе аудита; снимок 2026-12-20 (после применённого pack-82).
--
-- Цель:
--   738 живых вопросов химии без topic_id и module_id (source_key: portal_mc 428,
--   methodichka 55, dvgmu-2017-p2 254, manual 1).
--   Этот файл закрывает 360 однозначно маппируемых вопросов:
--     methodichka:<тема>:<n>            55  (код темы в source_key, 1:1 с public.topics)
--     portal_mc:<источник>:<id>        304  (код темы/название источника в mc-*.json;
--                                            для chem-archive-* — по уже размеченному
--                                            семейству chem-archive:*; chem2-alkaloids —
--                                            «Алкалоиды» = 3.13; physchem-selfcheck-5 —
--                                            «Химическая кинетика и катализ»)
--     manual:chemistry-alcohols-phenols-ethers:q10  1  (mc-файл «Тема 3.5»)
--   Остальные 378 — не маппятся детерминированно (см. док, раздел «Требует человека»):
--     254 dvgmu-2017-p2, 102 physchem-selfcheck-1..4, 15 chemistry-organic-part2-geterocikly,
--     7 конфликтов «источник vs близнецы» — в этот файл НЕ входят.
--
-- Тема → модуль: у всех 22 тем химии module_id =
--   modules.id = 3dfb946f-6b80-4b76-8755-7c858d6f7538
--   «План занятий 2026/2027 — органическая и физическая химия»,
--   он же выводится из public.topics при update (q.module_id = t.module_id).
--
-- КАК ПРИМЕНЯТЬ (после ревью): одним куском; в конце стоит `rollback;` —
-- заменить на `commit;` только если postflight-числа совпали с ожидаемыми.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select)
-- -----------------------------------------------------------------------------
-- Снимок до применения. Ожидается: chem_all 3293, chem_live 2091,
--   live_with_module 1353, live_without_module 738, live_no_module_with_topic 0,
--   live_no_module_no_topic 738, module_filled 2488, all_with_topic 2488.
select
  count(*)::int                                                          as chem_all,
  count(*) filter (where is_published and archived_at is null)::int       as chem_live,
  count(*) filter (where is_published and archived_at is null
                     and module_id is not null)::int                      as live_with_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null)::int                          as live_without_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is not null)::int  as live_no_module_with_topic,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is null)::int      as live_no_module_no_topic,
  count(*) filter (where module_id is not null)::int                      as module_filled,
  count(*) filter (where topic_id is not null)::int                       as all_with_topic
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc';

-- Карта: 360 пар (question_id, topic_id) — ожидается 360 строк.
-- Сверка «пара → вопрос» и «тема → модуль» (ожидается 360 / 0 / 0 / 19).
with map(qid, tid) as (values
  -- question_id, topic_id
  ('aa48a1a6-6841-480c-92ea-a55e9efd862a'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- manual:chemistry-alcohols-phenols-ethers:q10
, ('0f7ea6b9-af78-49e8-a155-97eb25f0a8ea'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- methodichka:1.2:33
, ('a4befc61-20c3-406d-b7cf-63974bbe7411'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- methodichka:1.4:50
, ('daf6fdff-dceb-4bea-9b43-05695aedb339'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- methodichka:2.1:21
, ('b91cf323-3d7c-444a-9ffb-aad2553bf6bc'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- methodichka:2.1:23
, ('1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:34
, ('a14519ae-70fc-4374-9994-d9d66bad6496'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:48
, ('65923c86-c4b3-4a1a-8c16-f5745d3be3ec'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:49
, ('adb14955-39a6-4723-b8ab-8c944cb01398'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:50
, ('43d3c641-52b7-4f19-9648-e08ec8d413c8'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:66
, ('9b7a656b-ccc7-4154-8052-31493a13308a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:67
, ('f92d0018-0e29-4737-9cb5-4b4ba62a3962'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:68
, ('ce054f85-0234-4d04-aa6f-a276904c77cd'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:75
, ('48ff3057-a1d5-45d6-97ce-4f5bd2944ed9'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:76
, ('5926faff-3e4f-4b88-bc6d-400e636ecae1'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:77
, ('ad236480-3319-47e2-82e2-074cbe295a92'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:78
, ('c9bfbfd3-2c83-408b-901e-fbe4ab8d9205'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:79
, ('36b9eb25-668b-41a7-8b7f-07bbf8f10d47'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- methodichka:3.11:31
, ('dee93bfc-d56f-4df4-a15e-d12534f9fbd5'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:43
, ('5a77e618-2118-4698-a7d9-f8006480215f'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:44
, ('eb340c88-f890-47e0-9a7b-42fb454f75ac'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:45
, ('e218ce81-029e-4d50-88fd-b7966dc457f2'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:44
, ('dc01d200-019e-43d8-a8a2-7ae6038e5d8c'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:48
, ('12767826-c474-49e8-8583-1a581632d3e1'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:5
, ('ef532d2e-942f-4022-8d9a-343815f8157f'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:54
, ('0e752d93-e6a5-41da-8dfc-357461945f28'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:6
, ('1862879d-cff3-413e-b9ea-bf7cca70e8f9'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- methodichka:3.2:52
, ('e711d9e0-6e6f-45eb-b926-1dba83045992'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:31
, ('eab022e5-c034-43da-ae61-14a300bdfd6b'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:37
, ('664b9359-0b8f-4ee9-8900-6c8a4eac869e'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:39
, ('33b41263-0235-49ec-ab27-6791a6988849'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:40
, ('e249867e-9b4a-4722-b314-8dc5a3eabf6b'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:49
, ('565ad803-bf80-4dc8-9b14-af25a2d33988'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:54
, ('fef8de3c-f353-4349-b6fa-d1a36159a0bc'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:58
, ('14a20bc9-9201-4ee9-a885-4e4009f158c9'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:26
, ('bfd7d122-b2f9-433b-a558-6cc3cae051e1'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:27
, ('87f479cf-99a7-4fbd-a84c-365762790dfc'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:30
, ('fb56107f-7945-4934-b8c7-1e86bc1afe73'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:31
, ('5e154904-2eb2-4d57-af60-9e4a1bb43f9e'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:60
, ('16390dda-ab90-4bfa-a2c8-4b36cab705ec'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:61
, ('48bd9fb7-3160-464a-965f-df64f5030188'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:62
, ('501afa09-2b8e-4787-8ec2-4069eacc0381'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:63
, ('873ba7f7-106e-4f05-bbdb-76777150299d'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:11
, ('442247f4-580b-4e5a-b97a-a452f65840f7'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:13
, ('b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:33
, ('ab69d05c-985b-44aa-9931-b1b04912765a'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:34
, ('11155fe7-5439-403a-94c8-88a77b8983ed'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:40
, ('31f137ae-8931-4475-ad0d-3533430722d1'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:52
, ('af1f69f5-bb54-4c60-8679-81dad4f98c3e'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:53
, ('bcf783ce-211f-466a-b99c-3bd898f22db9'::uuid, '03cfed7b-8fb6-43c0-a162-1336245a74f6'::uuid) -- methodichka:3.7:18
, ('77e37c24-2629-4568-9525-2f1da244a0a8'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- methodichka:3.8:51
, ('b50c9ed3-6383-4815-a45e-ba8fba3f555e'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- methodichka:3.8:80
, ('35c064f7-5770-4a7f-94cd-29d3e6f6450c'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:26
, ('f4cb6225-f183-42a7-98bc-a4efe97f5d44'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:27
, ('b1a2af73-a6aa-4299-a8a9-8d6d5a91161b'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:28
, ('e85d2501-707b-48d8-86c0-4f7fc3cdbe89'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:56
, ('18ad8e4b-4da1-4836-bf11-087399b17602'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:chem-archive-l1:I-73
, ('f7d6b431-21a2-4d49-a8e5-8936486df6e4'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-220
, ('aa7f7f25-4757-4167-8888-d161e497e252'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-221
, ('891d26ea-e590-43a0-a973-e956fa5725f1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-238
, ('8fcc3d2b-8504-4341-9bed-71f9876296e3'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-239
, ('786e15e7-602e-4434-8dac-e17d2e193d0e'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-245
, ('78419495-000e-459a-a0f3-45b13c0e02e1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-246
, ('021c5b40-3dce-4eff-b72e-075e0eea1da2'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-164
, ('b6616e30-ccf1-4fab-92d7-798b4ac1eaa9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-33
, ('7d56c099-7748-456e-8e14-4097b97597c6'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-38
, ('2e5aef45-29ea-429d-aa1b-4652394dd893'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-41
, ('5dfe102e-9fc8-4bd9-9530-317b4db80868'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-85
, ('0a6eb23f-1fa7-4e3c-8669-57ae40ddea40'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-268
, ('e5e1b0ad-177d-469b-99c9-e29a09ddb0ef'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-269
, ('81e3eeeb-9940-41c5-b1f6-9dfe33d9b16e'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-270
, ('aaf28a8a-b50f-4095-ac81-54e841e59e54'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-271
, ('6bb8f7ae-35f1-48ab-bd53-930a80391424'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-323
, ('f74118ee-6a18-465f-827b-2361ebd7d764'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-324
, ('10694709-3334-46bd-bc2b-7a30f5397f08'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-325
, ('e6968f20-2554-4d92-96f4-cafea7f16ac9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-326
, ('34763310-0db6-4290-849f-f7adb8b7158a'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem-archive-l6:I-70
, ('3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-140
, ('782a050c-d37a-42b5-9b29-4bbf5af2d81d'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-141
, ('9fc47b10-5705-4669-bf10-0960fa9cb743'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-168
, ('ff6556de-83e5-4da8-bddd-f2e80b11dfa5'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-archive-t-alkaloidy:II-417
, ('c1d97b54-8a7c-4d84-af32-2331f9036206'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-389
, ('8dad2313-20a9-486f-8aae-3f7ebcfcc9d9'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-390
, ('b87bccf8-612b-4f26-aa2a-d63a176a4874'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-413
, ('58256ba0-69ad-4317-8843-7b521655e221'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:35
, ('32b70b51-b0e8-40ac-a2bc-0eef3db61a6d'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:37
, ('70b2360f-12ad-4f87-8e91-53bcf301116a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:38
, ('5051f76d-ef53-4707-b8b2-46f680f165af'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:47
, ('8fb639b3-7d7d-456c-ae80-71155c0946d7'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:12
, ('24e24875-f392-4d86-962d-c7ebd39cf791'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:31
, ('99ea7716-b30d-449a-8d9c-5e6001a89715'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:32
, ('bb9d2915-92fb-4a2f-b635-e9830281b830'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:43
, ('adc54dab-864e-4ed8-8440-6da37c067111'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:44
, ('f9946fb6-f587-42eb-a992-936945f26257'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:13
, ('59be1f6f-0ba5-4d20-96f8-142f83096d3c'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:14
, ('95061498-56c0-4b61-ad22-3faa0f74d9fc'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:15
, ('92bd61cf-606e-4d0b-a143-e55c0e4033a1'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:38
, ('2fc1b101-759e-4a5d-9a16-fa7b06f426f6'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:39
, ('78b3864c-050b-4982-a718-5baf82b352d0'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:40
, ('b36c8c69-d664-4744-bf55-9dcd4dfd3c30'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:42
, ('22ea0284-0df1-40e6-8ae4-780640bd6a9d'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:46
, ('4313325e-df98-4f52-bbd1-17060bdd2013'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:47
, ('b7760839-f62a-4696-9167-6669222854c4'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:48
, ('9a3dd5fa-9a03-4784-8d28-444401871b56'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:49
, ('01825924-ef43-4ac0-8f76-5ced45f5438f'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:51
, ('db25effd-cc20-4b98-8512-a6495f13f930'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:11
, ('b8311c74-68d1-4feb-8084-84cbc0b959fd'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:12
, ('662d6e09-e3e7-4114-98df-e0d025e70fc0'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:21
, ('02a24aa0-dc0b-447c-959e-3d33bd6501ac'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:40
, ('ac4f6baa-bc3e-49b3-b0e7-c55d6ccc872e'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:7
, ('0415d906-2260-4148-a215-587a450dc0ca'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-4
, ('01358a64-bb92-4f3d-9ec0-24bf4b007412'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-7
, ('c5abdc34-9fc9-4a86-aa32-3ae784121214'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-8
, ('c6f55457-20c7-4b4e-ab95-a90395a1bca4'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-50
, ('12c1ef8f-162f-49ac-9d75-d2a0db2e4dd0'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-55
, ('44de7dc5-506f-4a6e-9f34-ea3bbac0f5ea'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-60
, ('ae08a839-41fa-495b-afcd-2a8e2067a0a3'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-61
, ('ef8d6f57-79bb-4805-9c45-b8f2716c5e7a'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:1
, ('cc716419-bc33-4aeb-93d5-9875b196b8e8'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:10
, ('e7c5b940-f9a4-4e5e-bcb7-dada109d049e'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:11
, ('eb87ff67-9be2-4dd6-8437-ef99f9d6d9ee'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:12
, ('ac676973-19b5-4d38-9c68-516a5f77c8e9'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:13
, ('4bf60dc8-89e1-432c-ad3b-ddeabde6b7e7'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:14
, ('95e48c95-285d-4af8-aeaa-a41cdb7d88c0'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:15
, ('4703a803-45ed-4243-9587-6e04f5dad9bc'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:16
, ('703a1ab2-8296-4350-a896-94e3eaae8b43'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:17
, ('82f68523-eba8-4c9d-a3a9-95da329706e6'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:18
, ('0042bfdc-b6fa-462c-9f36-4bb7cdbad522'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:2
, ('5ad026f9-5d42-4af1-b978-14b5eb047f30'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:20
, ('f82b96b4-5734-4fca-93c8-49bdffa6aaf6'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:22
, ('52a077a3-2e3c-47ab-b58b-696b0caf6cd4'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:23
, ('19e769f6-afe3-4f9c-a941-c29b3def05e3'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:24
, ('16689145-c371-4979-8134-1cd2b7b7869b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:7
, ('2f410e92-907a-455a-82d6-991fedb5853b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:8
, ('8293787f-402e-4520-8d35-a2f22a8fbb0b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:9
, ('9845e90b-37aa-4b8c-b9ea-dbcdee57c513'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:1
, ('02ac2f86-6e0a-489b-a000-b70fb8a9c40b'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:13
, ('340d5490-620d-4634-89f0-3998887800fd'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:14
, ('f92cf1c6-7f8c-47c6-8018-c57bb665cf63'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:15
, ('c8051d46-a3eb-4145-9ce3-0b33e61eccab'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:16
, ('a19fb09f-ab2e-4d15-8914-744b2fdd3678'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:19
, ('a6bd2eb0-96ea-4e81-a121-9c6740c518ac'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:21
, ('3e838c56-ac0a-4952-ac64-6821b2dc175b'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:22
, ('ced8dd64-7655-49cc-bb42-19dc4d5442e1'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:29
, ('4dded9e2-541e-482a-a22d-9c8bd2390dcd'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:3
, ('657e8f49-20ac-47aa-8178-d8cf55f10b66'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:4
, ('72cacc5c-5ba6-4837-a651-952da7e5c1d4'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:47
, ('d47efa41-6e45-4436-8456-42d80a70a985'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:48
, ('2b9678e8-4715-4ecc-a65f-4e0fedfed23f'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:49
, ('9eea1423-ecbc-431f-aa46-845a4b29ffc0'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:5
, ('f8ca8d37-699a-4ff8-8fa5-1791c7754f13'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:50
, ('4b9f204c-67b3-4545-bec5-65ee5b351525'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:6
, ('f8b9a923-6694-4031-8bb5-4667051928d4'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:19
, ('2f4fbfbe-bb9d-4b48-85a2-97890d058b14'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:27
, ('9f3bc47d-0dc9-4845-b679-489044cc6321'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:28
, ('c8757714-fa49-4c9f-bfbb-d3bfdd11aefa'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:31
, ('41658602-e313-4b68-9374-260c47181aee'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:43
, ('93cb5baa-1e73-4ed8-9b69-f74f66c13d50'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:45
, ('aa819af1-b3cb-47ae-b2c3-1386f89a2b75'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:46
, ('df530323-d477-4e50-a82c-a2bb3cff7f86'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:51
, ('9652aba2-8d56-44df-aad4-93578f06742c'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:52
, ('48c1ed50-cdd2-413c-9f38-d4f83c7cf2f3'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:6
, ('1edf6ea3-5b7c-4434-b44f-0f9a76dcb510'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:1
, ('20b5c5aa-41f9-460a-89c4-305ea1eb9be7'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:10
, ('c8b1a03d-5d91-4a57-9aee-b99dfacaa285'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:2
, ('e7e881b1-4e9e-4bb2-9461-36cad2902f9f'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:25
, ('7e90b4f5-b707-42fd-9bcc-267ed55f1941'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:26
, ('2801507a-91d0-4244-b752-c5fe9eaf89d9'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:3
, ('b4a7a9c6-ab76-4202-b820-c22474c8e424'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:30
, ('a3438e3b-366b-49c5-8a80-411e76ec4886'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:31
, ('7cb3da37-23ae-47f1-9bba-564c527b9250'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:32
, ('b6a7bae2-4bab-442a-b15e-790c389b3f2b'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:33
, ('d49ead3c-1253-4561-8c64-3e91275d91bc'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:34
, ('a19f31d3-439c-4ad2-bdbf-202ac13e6064'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:39
, ('5a54567a-cd28-4e02-a9cb-a5d897885b55'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:40
, ('25aab422-b69e-4428-8bce-8827ce9cba71'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:41
, ('da669fd4-d705-47f6-be4f-dd5d8cf4d02f'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:42
, ('6d61abb5-f585-4da1-9158-ea5473c0d251'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:8
, ('cfb5d8db-7279-40a9-ab17-4f63ae7954ad'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:9
, ('31626215-4f81-4ea3-b3b0-ac9747c83317'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem3-3-4-galogenproizvodnye-uglev:7
, ('ce618e75-feed-4c97-a243-c570bb456ef5'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:1
, ('66d25a75-8681-49d2-9e40-75ea5de59b53'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:10
, ('b7b30f3b-1974-46fb-ac0c-e476e6f4b460'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:11
, ('2ca286db-6c5a-4a00-a0d1-e4957456fb48'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:12
, ('910e10e8-95cc-4aff-8efb-698dd5aceba1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:13
, ('b21c9634-cbc7-45d4-b238-ea3a864a4055'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:14
, ('a919af65-fa8e-4652-9695-9e7293ad0a1b'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:15
, ('b9008854-eb92-41f5-a541-9a2a2033a69f'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:2
, ('a081335a-2012-4d62-8933-bc9c81ac0893'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:3
, ('54c1a56d-9240-4bbd-873a-696b135f0340'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:4
, ('7e486b8f-8f23-4202-b280-79a705d924f1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:5
, ('8d6a31a5-4976-4f9e-8c11-c8e5aa4e6438'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:6
, ('bc8a5260-dd08-4f2d-bb36-be7823514f64'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:7
, ('d2deab3d-3410-4ed3-9989-468628d1b92b'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:8
, ('cdeb1ddb-d211-47d4-bec7-ac1956fb8778'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:9
, ('c1fbb01f-67e6-4845-a92e-621bcc7efa32'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:28
, ('a0f54edd-d3ea-477a-a25e-407279909626'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:29
, ('c40287d4-e602-4a90-b498-8fb5a4a48612'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:30
, ('8a6901e6-4406-4a05-851c-3033127d3930'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:35
, ('d2e9c6fb-9479-4ad5-89c4-23a3e5f026f5'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:36
, ('711a2111-fa2d-4f13-9012-fe60216ed525'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:1
, ('0d590a5c-7fb5-4c9d-93ef-ec0a5cea69fb'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:11
, ('80b5ed2d-c73f-4217-b47f-30baace61aac'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:12
, ('4447c2dd-ca27-489c-88ef-6603fb561a5c'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:19
, ('4118cf13-69c3-4d30-9a00-c4427612100b'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:20
, ('6dbfd173-9b78-41f0-8266-29ba2990b0d3'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:21
, ('d590244e-af8d-4892-97fd-a9b88bc3622c'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:22
, ('cea41e1f-82ef-4941-b0e2-0757625e6a0e'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:23
, ('06586185-d231-462c-990f-c453e4d068de'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:35
, ('efbac25e-837d-4bb2-8a38-a3fcd1be4d17'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:36
, ('b3bf5a73-23f3-4ca8-ac31-c86d329cab73'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:38
, ('3eb8632c-f8f6-4cbf-ba7f-c4460c9037a5'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:46
, ('10c36bd4-c56e-43a9-984c-41ff5b152b1f'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:1
, ('0d992c44-36df-4cf1-a290-14e2db6c9e13'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:10
, ('310ce18d-1efc-4498-b311-e061fea1365a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:11
, ('c3db7521-3a04-4ef1-8cfb-13d7a92b9067'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:12
, ('54a846fe-ee1f-4143-9f78-fe83b98f91a9'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:13
, ('56e48ee7-b56c-434a-a4a7-0fca9f402549'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:14
, ('616ac62b-0c47-44ec-9212-5ae6128c8d04'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:15
, ('fc3ce8c1-723e-4eb7-b73c-5bcb30e8560a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:2
, ('dfba381b-e2b6-4227-b521-b863d05294a1'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:3
, ('f5408c4c-5bcd-4010-88bc-cea549b49de7'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:4
, ('6f0be399-6df4-41fe-b89e-78e0116d4f8e'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:5
, ('efc22cd5-86b4-4f4b-8da1-677cb0050212'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:6
, ('c4af1386-d68c-4ed0-b4ee-2ce08eeb1bff'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:7
, ('4fffbdd5-f8de-4fe0-afd6-760a028996af'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:8
, ('04e42b7b-2449-4794-8ad6-df151ee30fb6'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:9
, ('000ce8f8-5e20-4448-8c08-5e72c31c27f0'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:1
, ('f46ac2ba-8726-4847-8ef3-2de97c146a87'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:10
, ('a80ecef1-75e7-497f-b1c7-7a87c019ebe6'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:11
, ('079a524f-f206-4b5b-90ab-0c3ea0889253'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:12
, ('f4647a16-5137-4a1e-b7d0-11ae4a62ae2c'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:13
, ('138664a0-3a7e-4949-a498-44600998a278'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:14
, ('e1878209-b502-4ab3-8d1a-6c278e7467e4'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:15
, ('14374434-1cf8-4e7a-893d-f261b2bed7e9'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:2
, ('c242424b-e34f-43b9-8c2f-cb39a21f3d30'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:3
, ('92755193-e4ce-4e86-aae1-5a24d067032e'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:4
, ('9b81e729-f4c0-4687-893f-bfbb62a60f7f'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:5
, ('517639d2-65af-48a9-a9b7-31c78c263941'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:6
, ('3034ee05-cb12-4d41-9e38-47dfbb1daf0d'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:7
, ('d0e1b88e-7ad0-401d-9444-bde1947f9c48'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:8
, ('538417ed-71bb-4ac1-9f0f-e528f93c5ea8'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:9
, ('e156e2e0-bb0f-48bb-bb2e-c43e421872c0'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:1
, ('d626dc31-a8eb-4494-a553-3571f4576ded'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:10
, ('63913a2c-fd42-42c1-b0b3-53d36029120b'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:18
, ('b373683f-f295-473b-b08c-8712ead29835'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:2
, ('0a1c7a79-56bf-4f5e-b947-7ee5f48858d7'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:20
, ('92409c8b-dc2a-4fec-a592-3b87cb4977ba'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:22
, ('e331a0bd-7cc1-434e-a1d5-83a5fcdc7100'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:26
, ('2f7a37a6-fab8-4467-b057-cfeb7988a138'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:28
, ('43f106ed-8580-4bd9-9233-c5a80a9b8937'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:3
, ('188ca94f-47a5-416c-ba66-54553ea62b26'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:30
, ('e59dafe3-a2eb-4018-8cf5-c5a92c088fca'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:5
, ('305a4254-5ca9-43f7-91be-54eacfc4a79f'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:9
, ('53cfefb4-1e8f-46be-87fd-62e2e3bf5eee'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:1
, ('5b38006a-8e3c-45ed-aabc-01d586ed08e2'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:10
, ('00a70337-31c4-40f8-88f3-2979667c2e06'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:11
, ('ade8d4e9-ea63-46c4-bee7-8e9541ec35cc'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:13
, ('0787f67b-a560-41b7-8bed-f78127f56f63'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:14
, ('a0c5e232-2a9d-4656-93d7-bb151ca13ba0'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:15
, ('71976848-bc0b-4773-801f-016a093d3479'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:16
, ('49802573-9aa1-446a-8531-324e2f7f299b'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:17
, ('effc37dd-9d7a-4c02-bbd9-ae3d44c501ff'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:18
, ('ac2f2d86-e466-49be-9e2e-33328bb17466'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:22
, ('a23fb93c-9603-4996-8b50-0dcc10956cd4'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:23
, ('64feeca9-1e8f-4a1a-bd8a-b4fe90f6b88c'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:25
, ('a8f291f1-c8a8-42df-a85a-235ea588fa07'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:27
, ('d7124db4-69d3-4143-9bfd-7f2bfeae6899'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:29
, ('23f83ab0-f729-4b20-aafe-33ce099489ab'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:3
, ('95344387-522e-4e65-904d-d2b971db0f27'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:35
, ('fc786129-9853-4940-99c7-9e0173446e41'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:37
, ('f0506704-3a25-4174-9bcf-0ef254b094b2'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:38
, ('c16cfc0e-3aab-4e0a-9e07-f4987cf3cf3d'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:5
, ('9cd23c49-b58c-4207-b74a-8c5e0cdc8de8'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:7
, ('c86c7267-5790-4069-a2ef-2d0bc6b997ea'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:9
, ('12a41324-d14a-4e50-a7d3-41abe6cdba10'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:10
, ('1fd03740-7d2f-4c85-ac00-b972e3cb3d92'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:11
, ('f370d779-393d-41b1-ba3f-c2d675677254'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12
, ('b177764f-19d0-4033-b2be-edf560294dea'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:13
, ('c9c543f1-730e-4917-bb57-a185ff4126fa'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:15
, ('46572a59-f5e9-447d-a673-b6105cebd904'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:17
, ('fb7a3150-b758-403c-8a8d-b55acd24def0'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:19
, ('44485132-a65f-4585-b05c-725ec07ef784'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:3
, ('42495490-6982-4997-81a2-8c16c5ab96e5'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:34
, ('cd5f6085-149b-40c5-a5d4-9ae37b6e86b8'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:35
, ('52d3f83a-6e9d-425f-9954-db96e8c19c0e'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:36
, ('4fe17ef6-8e43-4d1c-8f73-062091796a36'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:4
, ('2f509586-6247-43a7-b073-fa09898769f9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:47
, ('5bb998e1-20bb-4034-9b81-467f7ee3e1a2'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:48
, ('dea9729a-376d-4b8f-928a-7a2be5181409'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:49
, ('a6aab963-e6e0-4a59-a772-de84111a6398'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:7
, ('00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8
, ('7b366828-d87d-4aa9-9377-d52ca095496a'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:9
, ('c3a3e56d-f91a-4a4c-9b9d-71c15aae7e20'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:1
, ('4972d9e8-3d6b-4172-a049-a0355be13379'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:10
, ('642e5130-bf71-4a6f-978b-cae8b080100a'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:12
, ('0fa6204f-e011-46fa-a3e9-cc4bd827bf7e'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:14
, ('9e308016-8018-43fe-8a10-30523775c9b5'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:16
, ('d72ae131-ee19-4430-99c5-89db5c54e39a'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:17
, ('15b17624-47e2-47bf-a011-876ebfcec503'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:18
, ('dae18041-483e-4e8d-9b63-648218ce9eb6'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:19
, ('6db312a2-6e22-4c44-ae9e-46543b224dc5'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:2
, ('44d5630b-2f9d-4cf3-8782-ecf6b08c6485'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:20
, ('d941127e-8b0b-455a-909f-581aaedb744f'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:21
, ('c17c1563-0b8e-4f35-98b9-6c8796af26b7'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:23
, ('f4ced275-6dde-477e-9f54-3b62f562fe84'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:25
, ('183897c9-d3a1-4566-adbd-358ec275a27d'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:27
, ('7658bf9b-d1f4-443a-bd8d-4a8b3ecfbc39'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:29
, ('1548a47d-6a22-46c7-9568-70ca2b1ceb7f'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:3
, ('6d31e9f8-f960-48ed-a857-d52d2ccb16f6'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:31
, ('b4126bdc-4d55-49d7-9a0a-bb89c6c7fe07'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:33
, ('fab36885-509f-46c8-905c-a7301fc6d818'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:35
, ('d58854e8-1b2d-4ee5-bb92-9cd3e9fcf257'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:37
, ('d74309eb-b674-4936-8611-af7fa000f67c'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:39
, ('2fd55485-6bb1-4b1a-90e9-216832b968bc'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:4
, ('72aaef3e-b2ce-4010-b571-4f4852a368f0'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:41
, ('9017e8a2-d8b2-47b8-8e94-bb90c8c9be97'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:43
, ('4e75f64e-912d-4212-b1ab-d8c903c9af42'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:45
, ('dcc136de-acde-41a9-bae4-8c4f0c37d430'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:5
, ('19e61a05-bae3-4eb6-9476-dab3a0eb8513'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:6
, ('f5594676-4bbc-4f15-b113-0770ce5a5dbf'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:8
, ('0569a014-2cbb-4959-a6ae-08cea1f60d47'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-1
, ('a167e79c-0c63-4893-ad31-35ae10b4127a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-10
, ('4b395789-e0f3-43d1-afda-4de3cfee8a8a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-11
, ('dec4a2e2-14b3-479b-9fd6-87c197906a69'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-12
, ('86496882-c311-4685-a8da-7b85fd53e1d8'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-13
, ('fd5a06cd-9e76-4706-9a47-46d82b72084f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-14
, ('6b3ea495-249b-4513-9c15-bc1287ec8ab7'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-15
, ('7d2237cf-fe5c-44ba-968b-cba2bbad515a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-16
, ('de95e168-0a18-4eb6-a735-d342a7e46caf'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-17
, ('7c50cdd0-dec1-47eb-bb48-d4f528e2a653'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-18
, ('0d4f4cc3-cb59-4791-a161-0163b3c8ebfa'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-19
, ('f8a4f52b-6723-48b2-9d9c-1dfd3dfb0e0d'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-2
, ('07a7cf9f-7eb6-45e5-8fcd-a215d92f76ba'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-20
, ('5d2a5b21-6633-4c60-aed4-06bc00e47478'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-21
, ('7b152208-2376-4bbc-9459-d264ac7619c6'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-22
, ('4c4be75d-dccf-4d9c-8f22-a3c8929f8c1f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-23
, ('8b0e2120-bc66-4973-97ef-3f09affa46b0'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-24
, ('999711f4-c6bd-4e14-abfd-28f2261bf599'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-25
, ('3008a52f-6004-4f31-a295-3d6944b71a1b'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-26
, ('081c10d1-752e-4a28-ba6d-81fd6f5fe8c6'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-27
, ('602222a9-2b1d-4ad2-b844-ca01ac737371'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-28
, ('bc66dc04-e1a0-49bd-a971-6c0817f9e646'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-29
, ('25400f6d-6c66-4176-a650-fc1a1e1cf7e5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-3
, ('965e69f5-56ac-45a0-81fd-473f5a1dfc23'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-30
, ('b56c5576-c3d1-48d3-988d-fc9b7accfae8'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-31
, ('9c706a9d-d252-4614-822e-4d2f23f4f2b2'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-32
, ('e48728a3-89f5-44c6-83fe-373a5c14c8ef'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-33
, ('275955db-501d-43e2-bc5b-161ae2631eb5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-34
, ('c2bc355d-d7eb-4780-aa93-7ffdf2fca747'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-35
, ('63438e95-1196-4163-876a-64ee83e7c18f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-36
, ('bcd022f5-5404-47e4-b4df-dac343163845'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-37
, ('249516ac-079b-4169-9cbb-a35645a40448'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-38
, ('3de8b079-cd0b-4a87-9237-1e0e3dca01c4'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-39
, ('e2c3cebc-5acb-4308-aa05-eee4a88c4223'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-4
, ('d3739029-4b8a-42b0-b846-54855be4d63f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-5
, ('6800c3a1-b094-4e8e-854c-1b29a0e83a0b'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-6
, ('34e796ea-5cb3-481b-aef8-5f7b02f16bc2'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-7
, ('959f708d-7155-4728-8958-5ec2cbebdd32'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-8
, ('5ef8d619-d00e-4839-ae58-a56c2d356bb5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-9
)
select
  count(*)::int                                                   as map_rows,
  count(*) filter (where q.id is null)::int                       as map_missing_question,
  count(*) filter (where q.id is not null and (q.topic_id is not null or q.module_id is not null))::int as already_filled,
  count(*) filter (where q.id is not null and not (q.is_published and q.archived_at is null))::int     as not_live,
  count(distinct m.tid)::int                                      as map_topics,
  count(*) filter (where t.id is null or t.module_id is distinct from '3dfb946f-6b80-4b76-8755-7c858d6f7538')::int as topic_not_in_module
from map m
left join public.questions q on q.id = m.qid and q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
left join public.topics t on t.id = m.tid;
-- Ожидается: map_rows 360, map_missing_question 0, already_filled 0, not_live 0,
--            map_topics 19, topic_not_in_module 0.

-- -----------------------------------------------------------------------------
-- 1. UPDATE: topic_id + module_id по явным id (360 строк).
--    Идемпотентно: только живые вопросы химии, у которых topic_id и module_id = null.
-- -----------------------------------------------------------------------------
with map(qid, tid) as (values
  ('aa48a1a6-6841-480c-92ea-a55e9efd862a'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- manual:chemistry-alcohols-phenols-ethers:q10
, ('0f7ea6b9-af78-49e8-a155-97eb25f0a8ea'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- methodichka:1.2:33
, ('a4befc61-20c3-406d-b7cf-63974bbe7411'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- methodichka:1.4:50
, ('daf6fdff-dceb-4bea-9b43-05695aedb339'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- methodichka:2.1:21
, ('b91cf323-3d7c-444a-9ffb-aad2553bf6bc'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- methodichka:2.1:23
, ('1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:34
, ('a14519ae-70fc-4374-9994-d9d66bad6496'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:48
, ('65923c86-c4b3-4a1a-8c16-f5745d3be3ec'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:49
, ('adb14955-39a6-4723-b8ab-8c944cb01398'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- methodichka:3.1:50
, ('43d3c641-52b7-4f19-9648-e08ec8d413c8'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:66
, ('9b7a656b-ccc7-4154-8052-31493a13308a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:67
, ('f92d0018-0e29-4737-9cb5-4b4ba62a3962'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:68
, ('ce054f85-0234-4d04-aa6f-a276904c77cd'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:75
, ('48ff3057-a1d5-45d6-97ce-4f5bd2944ed9'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:76
, ('5926faff-3e4f-4b88-bc6d-400e636ecae1'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:77
, ('ad236480-3319-47e2-82e2-074cbe295a92'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:78
, ('c9bfbfd3-2c83-408b-901e-fbe4ab8d9205'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- methodichka:3.10:79
, ('36b9eb25-668b-41a7-8b7f-07bbf8f10d47'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- methodichka:3.11:31
, ('dee93bfc-d56f-4df4-a15e-d12534f9fbd5'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:43
, ('5a77e618-2118-4698-a7d9-f8006480215f'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:44
, ('eb340c88-f890-47e0-9a7b-42fb454f75ac'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- methodichka:3.12:45
, ('e218ce81-029e-4d50-88fd-b7966dc457f2'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:44
, ('dc01d200-019e-43d8-a8a2-7ae6038e5d8c'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:48
, ('12767826-c474-49e8-8583-1a581632d3e1'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:5
, ('ef532d2e-942f-4022-8d9a-343815f8157f'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:54
, ('0e752d93-e6a5-41da-8dfc-357461945f28'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- methodichka:3.13:6
, ('1862879d-cff3-413e-b9ea-bf7cca70e8f9'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- methodichka:3.2:52
, ('e711d9e0-6e6f-45eb-b926-1dba83045992'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:31
, ('eab022e5-c034-43da-ae61-14a300bdfd6b'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:37
, ('664b9359-0b8f-4ee9-8900-6c8a4eac869e'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:39
, ('33b41263-0235-49ec-ab27-6791a6988849'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:40
, ('e249867e-9b4a-4722-b314-8dc5a3eabf6b'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:49
, ('565ad803-bf80-4dc8-9b14-af25a2d33988'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:54
, ('fef8de3c-f353-4349-b6fa-d1a36159a0bc'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- methodichka:3.4:58
, ('14a20bc9-9201-4ee9-a885-4e4009f158c9'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:26
, ('bfd7d122-b2f9-433b-a558-6cc3cae051e1'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:27
, ('87f479cf-99a7-4fbd-a84c-365762790dfc'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:30
, ('fb56107f-7945-4934-b8c7-1e86bc1afe73'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:31
, ('5e154904-2eb2-4d57-af60-9e4a1bb43f9e'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:60
, ('16390dda-ab90-4bfa-a2c8-4b36cab705ec'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:61
, ('48bd9fb7-3160-464a-965f-df64f5030188'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:62
, ('501afa09-2b8e-4787-8ec2-4069eacc0381'::uuid, 'a86981a2-9c45-486e-a3b9-24d5961a168f'::uuid) -- methodichka:3.5:63
, ('873ba7f7-106e-4f05-bbdb-76777150299d'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:11
, ('442247f4-580b-4e5a-b97a-a452f65840f7'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:13
, ('b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:33
, ('ab69d05c-985b-44aa-9931-b1b04912765a'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:34
, ('11155fe7-5439-403a-94c8-88a77b8983ed'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:40
, ('31f137ae-8931-4475-ad0d-3533430722d1'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:52
, ('af1f69f5-bb54-4c60-8679-81dad4f98c3e'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- methodichka:3.6:53
, ('bcf783ce-211f-466a-b99c-3bd898f22db9'::uuid, '03cfed7b-8fb6-43c0-a162-1336245a74f6'::uuid) -- methodichka:3.7:18
, ('77e37c24-2629-4568-9525-2f1da244a0a8'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- methodichka:3.8:51
, ('b50c9ed3-6383-4815-a45e-ba8fba3f555e'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- methodichka:3.8:80
, ('35c064f7-5770-4a7f-94cd-29d3e6f6450c'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:26
, ('f4cb6225-f183-42a7-98bc-a4efe97f5d44'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:27
, ('b1a2af73-a6aa-4299-a8a9-8d6d5a91161b'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:28
, ('e85d2501-707b-48d8-86c0-4f7fc3cdbe89'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- methodichka:3.9:56
, ('18ad8e4b-4da1-4836-bf11-087399b17602'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:chem-archive-l1:I-73
, ('f7d6b431-21a2-4d49-a8e5-8936486df6e4'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-220
, ('aa7f7f25-4757-4167-8888-d161e497e252'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-221
, ('891d26ea-e590-43a0-a973-e956fa5725f1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-238
, ('8fcc3d2b-8504-4341-9bed-71f9876296e3'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-239
, ('786e15e7-602e-4434-8dac-e17d2e193d0e'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-245
, ('78419495-000e-459a-a0f3-45b13c0e02e1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chem-archive-l14:II-246
, ('021c5b40-3dce-4eff-b72e-075e0eea1da2'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-164
, ('b6616e30-ccf1-4fab-92d7-798b4ac1eaa9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-33
, ('7d56c099-7748-456e-8e14-4097b97597c6'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-38
, ('2e5aef45-29ea-429d-aa1b-4652394dd893'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-41
, ('5dfe102e-9fc8-4bd9-9530-317b4db80868'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:I-85
, ('0a6eb23f-1fa7-4e3c-8669-57ae40ddea40'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-268
, ('e5e1b0ad-177d-469b-99c9-e29a09ddb0ef'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-269
, ('81e3eeeb-9940-41c5-b1f6-9dfe33d9b16e'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-270
, ('aaf28a8a-b50f-4095-ac81-54e841e59e54'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-271
, ('6bb8f7ae-35f1-48ab-bd53-930a80391424'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-323
, ('f74118ee-6a18-465f-827b-2361ebd7d764'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-324
, ('10694709-3334-46bd-bc2b-7a30f5397f08'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-325
, ('e6968f20-2554-4d92-96f4-cafea7f16ac9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:chem-archive-l4:II-326
, ('34763310-0db6-4290-849f-f7adb8b7158a'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem-archive-l6:I-70
, ('3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-140
, ('782a050c-d37a-42b5-9b29-4bbf5af2d81d'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-141
, ('9fc47b10-5705-4669-bf10-0960fa9cb743'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem-archive-l8:II-168
, ('ff6556de-83e5-4da8-bddd-f2e80b11dfa5'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-archive-t-alkaloidy:II-417
, ('c1d97b54-8a7c-4d84-af32-2331f9036206'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-389
, ('8dad2313-20a9-486f-8aae-3f7ebcfcc9d9'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-390
, ('b87bccf8-612b-4f26-aa2a-d63a176a4874'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-archive-t-geterotsikly:II-413
, ('58256ba0-69ad-4317-8843-7b521655e221'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:35
, ('32b70b51-b0e8-40ac-a2bc-0eef3db61a6d'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:37
, ('70b2360f-12ad-4f87-8e91-53bcf301116a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:38
, ('5051f76d-ef53-4707-b8b2-46f680f165af'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chem-book-3-10:47
, ('8fb639b3-7d7d-456c-ae80-71155c0946d7'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:12
, ('24e24875-f392-4d86-962d-c7ebd39cf791'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:31
, ('99ea7716-b30d-449a-8d9c-5e6001a89715'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:32
, ('bb9d2915-92fb-4a2f-b635-e9830281b830'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:43
, ('adc54dab-864e-4ed8-8440-6da37c067111'::uuid, '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid) -- portal_mc:chem-book-3-11:44
, ('f9946fb6-f587-42eb-a992-936945f26257'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:13
, ('59be1f6f-0ba5-4d20-96f8-142f83096d3c'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:14
, ('95061498-56c0-4b61-ad22-3faa0f74d9fc'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:15
, ('92bd61cf-606e-4d0b-a143-e55c0e4033a1'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:38
, ('2fc1b101-759e-4a5d-9a16-fa7b06f426f6'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:39
, ('78b3864c-050b-4982-a718-5baf82b352d0'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:40
, ('b36c8c69-d664-4744-bf55-9dcd4dfd3c30'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:42
, ('22ea0284-0df1-40e6-8ae4-780640bd6a9d'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:46
, ('4313325e-df98-4f52-bbd1-17060bdd2013'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:47
, ('b7760839-f62a-4696-9167-6669222854c4'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:48
, ('9a3dd5fa-9a03-4784-8d28-444401871b56'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:49
, ('01825924-ef43-4ac0-8f76-5ced45f5438f'::uuid, '944e810b-841a-466d-8153-ef1be1b17a02'::uuid) -- portal_mc:chem-book-3-12:51
, ('db25effd-cc20-4b98-8512-a6495f13f930'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:11
, ('b8311c74-68d1-4feb-8084-84cbc0b959fd'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:12
, ('662d6e09-e3e7-4114-98df-e0d025e70fc0'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:21
, ('02a24aa0-dc0b-447c-959e-3d33bd6501ac'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:40
, ('ac4f6baa-bc3e-49b3-b0e7-c55d6ccc872e'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem-book-3-13:7
, ('0415d906-2260-4148-a215-587a450dc0ca'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-4
, ('01358a64-bb92-4f3d-9ec0-24bf4b007412'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-7
, ('c5abdc34-9fc9-4a86-aa32-3ae784121214'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem-book-3-4:B34-8
, ('c6f55457-20c7-4b4e-ab95-a90395a1bca4'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-50
, ('12c1ef8f-162f-49ac-9d75-d2a0db2e4dd0'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-55
, ('44de7dc5-506f-4a6e-9f34-ea3bbac0f5ea'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-60
, ('ae08a839-41fa-495b-afcd-2a8e2067a0a3'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chem-book-3-9:B39-61
, ('ef8d6f57-79bb-4805-9c45-b8f2716c5e7a'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:1
, ('cc716419-bc33-4aeb-93d5-9875b196b8e8'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:10
, ('e7c5b940-f9a4-4e5e-bcb7-dada109d049e'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:11
, ('eb87ff67-9be2-4dd6-8437-ef99f9d6d9ee'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:12
, ('ac676973-19b5-4d38-9c68-516a5f77c8e9'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:13
, ('4bf60dc8-89e1-432c-ad3b-ddeabde6b7e7'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:14
, ('95e48c95-285d-4af8-aeaa-a41cdb7d88c0'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:15
, ('4703a803-45ed-4243-9587-6e04f5dad9bc'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:16
, ('703a1ab2-8296-4350-a896-94e3eaae8b43'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:17
, ('82f68523-eba8-4c9d-a3a9-95da329706e6'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:18
, ('0042bfdc-b6fa-462c-9f36-4bb7cdbad522'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:2
, ('5ad026f9-5d42-4af1-b978-14b5eb047f30'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:20
, ('f82b96b4-5734-4fca-93c8-49bdffa6aaf6'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:22
, ('52a077a3-2e3c-47ab-b58b-696b0caf6cd4'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:23
, ('19e769f6-afe3-4f9c-a941-c29b3def05e3'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:24
, ('16689145-c371-4979-8134-1cd2b7b7869b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:7
, ('2f410e92-907a-455a-82d6-991fedb5853b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:8
, ('8293787f-402e-4520-8d35-a2f22a8fbb0b'::uuid, '4f97a787-7534-4393-aab9-5dddd0923860'::uuid) -- portal_mc:chem2-alkaloids:9
, ('9845e90b-37aa-4b8c-b9ea-dbcdee57c513'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:1
, ('02ac2f86-6e0a-489b-a000-b70fb8a9c40b'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:13
, ('340d5490-620d-4634-89f0-3998887800fd'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:14
, ('f92cf1c6-7f8c-47c6-8018-c57bb665cf63'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:15
, ('c8051d46-a3eb-4145-9ce3-0b33e61eccab'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:16
, ('a19fb09f-ab2e-4d15-8914-744b2fdd3678'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:19
, ('a6bd2eb0-96ea-4e81-a121-9c6740c518ac'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:21
, ('3e838c56-ac0a-4952-ac64-6821b2dc175b'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:22
, ('ced8dd64-7655-49cc-bb42-19dc4d5442e1'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:29
, ('4dded9e2-541e-482a-a22d-9c8bd2390dcd'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:3
, ('657e8f49-20ac-47aa-8178-d8cf55f10b66'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:4
, ('72cacc5c-5ba6-4837-a651-952da7e5c1d4'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:47
, ('d47efa41-6e45-4436-8456-42d80a70a985'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:48
, ('2b9678e8-4715-4ecc-a65f-4e0fedfed23f'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:49
, ('9eea1423-ecbc-431f-aa46-845a4b29ffc0'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:5
, ('f8ca8d37-699a-4ff8-8fa5-1791c7754f13'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:50
, ('4b9f204c-67b3-4545-bec5-65ee5b351525'::uuid, '669a2f0d-a9cf-4fe7-8144-853a27306c4d'::uuid) -- portal_mc:chem3-2-1-metody-identifikacii-org:6
, ('f8b9a923-6694-4031-8bb5-4667051928d4'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:19
, ('2f4fbfbe-bb9d-4b48-85a2-97890d058b14'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:27
, ('9f3bc47d-0dc9-4845-b679-489044cc6321'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:28
, ('c8757714-fa49-4c9f-bfbb-d3bfdd11aefa'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:31
, ('41658602-e313-4b68-9374-260c47181aee'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:43
, ('93cb5baa-1e73-4ed8-9b69-f74f66c13d50'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:45
, ('aa819af1-b3cb-47ae-b2c3-1386f89a2b75'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:46
, ('df530323-d477-4e50-a82c-a2bb3cff7f86'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:51
, ('9652aba2-8d56-44df-aad4-93578f06742c'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:52
, ('48c1ed50-cdd2-413c-9f38-d4f83c7cf2f3'::uuid, '1a3cebb0-2c5c-4d11-9bdc-6ebea2055389'::uuid) -- portal_mc:chem3-3-2-alkeny-alkiny-dieny:6
, ('1edf6ea3-5b7c-4434-b44f-0f9a76dcb510'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:1
, ('20b5c5aa-41f9-460a-89c4-305ea1eb9be7'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:10
, ('c8b1a03d-5d91-4a57-9aee-b99dfacaa285'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:2
, ('e7e881b1-4e9e-4bb2-9461-36cad2902f9f'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:25
, ('7e90b4f5-b707-42fd-9bcc-267ed55f1941'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:26
, ('2801507a-91d0-4244-b752-c5fe9eaf89d9'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:3
, ('b4a7a9c6-ab76-4202-b820-c22474c8e424'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:30
, ('a3438e3b-366b-49c5-8a80-411e76ec4886'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:31
, ('7cb3da37-23ae-47f1-9bba-564c527b9250'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:32
, ('b6a7bae2-4bab-442a-b15e-790c389b3f2b'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:33
, ('d49ead3c-1253-4561-8c64-3e91275d91bc'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:34
, ('a19f31d3-439c-4ad2-bdbf-202ac13e6064'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:39
, ('5a54567a-cd28-4e02-a9cb-a5d897885b55'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:40
, ('25aab422-b69e-4428-8bce-8827ce9cba71'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:41
, ('da669fd4-d705-47f6-be4f-dd5d8cf4d02f'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:42
, ('6d61abb5-f585-4da1-9158-ea5473c0d251'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:8
, ('cfb5d8db-7279-40a9-ab17-4f63ae7954ad'::uuid, '4d8f76f1-51e6-4c85-8b8c-c1765649cb7c'::uuid) -- portal_mc:chem3-3-3-monoyadernye-areny:9
, ('31626215-4f81-4ea3-b3b0-ac9747c83317'::uuid, 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid) -- portal_mc:chem3-3-4-galogenproizvodnye-uglev:7
, ('ce618e75-feed-4c97-a243-c570bb456ef5'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:1
, ('66d25a75-8681-49d2-9e40-75ea5de59b53'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:10
, ('b7b30f3b-1974-46fb-ac0c-e476e6f4b460'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:11
, ('2ca286db-6c5a-4a00-a0d1-e4957456fb48'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:12
, ('910e10e8-95cc-4aff-8efb-698dd5aceba1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:13
, ('b21c9634-cbc7-45d4-b238-ea3a864a4055'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:14
, ('a919af65-fa8e-4652-9695-9e7293ad0a1b'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:15
, ('b9008854-eb92-41f5-a541-9a2a2033a69f'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:2
, ('a081335a-2012-4d62-8933-bc9c81ac0893'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:3
, ('54c1a56d-9240-4bbd-873a-696b135f0340'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:4
, ('7e486b8f-8f23-4202-b280-79a705d924f1'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:5
, ('8d6a31a5-4976-4f9e-8c11-c8e5aa4e6438'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:6
, ('bc8a5260-dd08-4f2d-bb36-be7823514f64'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:7
, ('d2deab3d-3410-4ed3-9989-468628d1b92b'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:8
, ('cdeb1ddb-d211-47d4-bec7-ac1956fb8778'::uuid, '9f7e2820-e7de-4d07-a35f-eff6d14fb3a8'::uuid) -- portal_mc:chemistry-organic-part2-aldegidy-ketony:9
, ('c1fbb01f-67e6-4845-a92e-621bcc7efa32'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:28
, ('a0f54edd-d3ea-477a-a25e-407279909626'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:29
, ('c40287d4-e602-4a90-b498-8fb5a4a48612'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:30
, ('8a6901e6-4406-4a05-851c-3033127d3930'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:35
, ('d2e9c6fb-9479-4ad5-89c4-23a3e5f026f5'::uuid, '728f3c6e-fa0e-4fc9-a6b4-c354cee1332e'::uuid) -- portal_mc:chemistry-organic-part2-alkany-cikloalkany:36
, ('711a2111-fa2d-4f13-9012-fe60216ed525'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:1
, ('0d590a5c-7fb5-4c9d-93ef-ec0a5cea69fb'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:11
, ('80b5ed2d-c73f-4217-b47f-30baace61aac'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:12
, ('4447c2dd-ca27-489c-88ef-6603fb561a5c'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:19
, ('4118cf13-69c3-4d30-9a00-c4427612100b'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:20
, ('6dbfd173-9b78-41f0-8266-29ba2990b0d3'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:21
, ('d590244e-af8d-4892-97fd-a9b88bc3622c'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:22
, ('cea41e1f-82ef-4941-b0e2-0757625e6a0e'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:23
, ('06586185-d231-462c-990f-c453e4d068de'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:35
, ('efbac25e-837d-4bb2-8a38-a3fcd1be4d17'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:36
, ('b3bf5a73-23f3-4ca8-ac31-c86d329cab73'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:38
, ('3eb8632c-f8f6-4cbf-ba7f-c4460c9037a5'::uuid, 'abe37b88-423a-40b4-bc20-7c94fb586609'::uuid) -- portal_mc:chemistry-organic-part2-aminy:46
, ('10c36bd4-c56e-43a9-984c-41ff5b152b1f'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:1
, ('0d992c44-36df-4cf1-a290-14e2db6c9e13'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:10
, ('310ce18d-1efc-4498-b311-e061fea1365a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:11
, ('c3db7521-3a04-4ef1-8cfb-13d7a92b9067'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:12
, ('54a846fe-ee1f-4143-9f78-fe83b98f91a9'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:13
, ('56e48ee7-b56c-434a-a4a7-0fca9f402549'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:14
, ('616ac62b-0c47-44ec-9212-5ae6128c8d04'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:15
, ('fc3ce8c1-723e-4eb7-b73c-5bcb30e8560a'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:2
, ('dfba381b-e2b6-4227-b521-b863d05294a1'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:3
, ('f5408c4c-5bcd-4010-88bc-cea549b49de7'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:4
, ('6f0be399-6df4-41fe-b89e-78e0116d4f8e'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:5
, ('efc22cd5-86b4-4f4b-8da1-677cb0050212'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:6
, ('c4af1386-d68c-4ed0-b4ee-2ce08eeb1bff'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:7
, ('4fffbdd5-f8de-4fe0-afd6-760a028996af'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:8
, ('04e42b7b-2449-4794-8ad6-df151ee30fb6'::uuid, '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid) -- portal_mc:chemistry-organic-part2-geterofunkcionalnye:9
, ('000ce8f8-5e20-4448-8c08-5e72c31c27f0'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:1
, ('f46ac2ba-8726-4847-8ef3-2de97c146a87'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:10
, ('a80ecef1-75e7-497f-b1c7-7a87c019ebe6'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:11
, ('079a524f-f206-4b5b-90ab-0c3ea0889253'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:12
, ('f4647a16-5137-4a1e-b7d0-11ae4a62ae2c'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:13
, ('138664a0-3a7e-4949-a498-44600998a278'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:14
, ('e1878209-b502-4ab3-8d1a-6c278e7467e4'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:15
, ('14374434-1cf8-4e7a-893d-f261b2bed7e9'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:2
, ('c242424b-e34f-43b9-8c2f-cb39a21f3d30'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:3
, ('92755193-e4ce-4e86-aae1-5a24d067032e'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:4
, ('9b81e729-f4c0-4687-893f-bfbb62a60f7f'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:5
, ('517639d2-65af-48a9-a9b7-31c78c263941'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:6
, ('3034ee05-cb12-4d41-9e38-47dfbb1daf0d'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:7
, ('d0e1b88e-7ad0-401d-9444-bde1947f9c48'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:8
, ('538417ed-71bb-4ac1-9f0f-e528f93c5ea8'::uuid, 'f8cf6e2a-c615-4476-a7c7-40130bbdf5a8'::uuid) -- portal_mc:chemistry-organic-part2-karbonovye-kisloty:9
, ('e156e2e0-bb0f-48bb-bb2e-c43e421872c0'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:1
, ('d626dc31-a8eb-4494-a553-3571f4576ded'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:10
, ('63913a2c-fd42-42c1-b0b3-53d36029120b'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:18
, ('b373683f-f295-473b-b08c-8712ead29835'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:2
, ('0a1c7a79-56bf-4f5e-b947-7ee5f48858d7'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:20
, ('92409c8b-dc2a-4fec-a592-3b87cb4977ba'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:22
, ('e331a0bd-7cc1-434e-a1d5-83a5fcdc7100'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:26
, ('2f7a37a6-fab8-4467-b057-cfeb7988a138'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:28
, ('43f106ed-8580-4bd9-9233-c5a80a9b8937'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:3
, ('188ca94f-47a5-416c-ba66-54553ea62b26'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:30
, ('e59dafe3-a2eb-4018-8cf5-c5a92c088fca'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:5
, ('305a4254-5ca9-43f7-91be-54eacfc4a79f'::uuid, 'c5115ce9-8c4f-4a89-b4ce-d92385f14efd'::uuid) -- portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:9
, ('53cfefb4-1e8f-46be-87fd-62e2e3bf5eee'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:1
, ('5b38006a-8e3c-45ed-aabc-01d586ed08e2'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:10
, ('00a70337-31c4-40f8-88f3-2979667c2e06'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:11
, ('ade8d4e9-ea63-46c4-bee7-8e9541ec35cc'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:13
, ('0787f67b-a560-41b7-8bed-f78127f56f63'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:14
, ('a0c5e232-2a9d-4656-93d7-bb151ca13ba0'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:15
, ('71976848-bc0b-4773-801f-016a093d3479'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:16
, ('49802573-9aa1-446a-8531-324e2f7f299b'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:17
, ('effc37dd-9d7a-4c02-bbd9-ae3d44c501ff'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:18
, ('ac2f2d86-e466-49be-9e2e-33328bb17466'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:22
, ('a23fb93c-9603-4996-8b50-0dcc10956cd4'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:23
, ('64feeca9-1e8f-4a1a-bd8a-b4fe90f6b88c'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:25
, ('a8f291f1-c8a8-42df-a85a-235ea588fa07'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:27
, ('d7124db4-69d3-4143-9bfd-7f2bfeae6899'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:29
, ('23f83ab0-f729-4b20-aafe-33ce099489ab'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:3
, ('95344387-522e-4e65-904d-d2b971db0f27'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:35
, ('fc786129-9853-4940-99c7-9e0173446e41'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:37
, ('f0506704-3a25-4174-9bcf-0ef254b094b2'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:38
, ('c16cfc0e-3aab-4e0a-9e07-f4987cf3cf3d'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:5
, ('9cd23c49-b58c-4207-b74a-8c5e0cdc8de8'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:7
, ('c86c7267-5790-4069-a2ef-2d0bc6b997ea'::uuid, 'a46042a2-13f2-4203-88e6-581bc17c7a75'::uuid) -- portal_mc:organic-part1-himicheskaya-svyaz-elektronnye-e:9
, ('12a41324-d14a-4e50-a7d3-41abe6cdba10'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:10
, ('1fd03740-7d2f-4c85-ac00-b972e3cb3d92'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:11
, ('f370d779-393d-41b1-ba3f-c2d675677254'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:12
, ('b177764f-19d0-4033-b2be-edf560294dea'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:13
, ('c9c543f1-730e-4917-bb57-a185ff4126fa'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:15
, ('46572a59-f5e9-447d-a673-b6105cebd904'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:17
, ('fb7a3150-b758-403c-8a8d-b55acd24def0'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:19
, ('44485132-a65f-4585-b05c-725ec07ef784'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:3
, ('42495490-6982-4997-81a2-8c16c5ab96e5'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:34
, ('cd5f6085-149b-40c5-a5d4-9ae37b6e86b8'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:35
, ('52d3f83a-6e9d-425f-9954-db96e8c19c0e'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:36
, ('4fe17ef6-8e43-4d1c-8f73-062091796a36'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:4
, ('2f509586-6247-43a7-b073-fa09898769f9'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:47
, ('5bb998e1-20bb-4034-9b81-467f7ee3e1a2'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:48
, ('dea9729a-376d-4b8f-928a-7a2be5181409'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:49
, ('a6aab963-e6e0-4a59-a772-de84111a6398'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:7
, ('00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:8
, ('7b366828-d87d-4aa9-9377-d52ca095496a'::uuid, 'dc3a1113-122c-41cb-8d1f-71c5d8f9c192'::uuid) -- portal_mc:organic-part1-kislotnost-i-osnovnost-organiche:9
, ('c3a3e56d-f91a-4a4c-9b9d-71c15aae7e20'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:1
, ('4972d9e8-3d6b-4172-a049-a0355be13379'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:10
, ('642e5130-bf71-4a6f-978b-cae8b080100a'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:12
, ('0fa6204f-e011-46fa-a3e9-cc4bd827bf7e'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:14
, ('9e308016-8018-43fe-8a10-30523775c9b5'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:16
, ('d72ae131-ee19-4430-99c5-89db5c54e39a'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:17
, ('15b17624-47e2-47bf-a011-876ebfcec503'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:18
, ('dae18041-483e-4e8d-9b63-648218ce9eb6'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:19
, ('6db312a2-6e22-4c44-ae9e-46543b224dc5'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:2
, ('44d5630b-2f9d-4cf3-8782-ecf6b08c6485'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:20
, ('d941127e-8b0b-455a-909f-581aaedb744f'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:21
, ('c17c1563-0b8e-4f35-98b9-6c8796af26b7'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:23
, ('f4ced275-6dde-477e-9f54-3b62f562fe84'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:25
, ('183897c9-d3a1-4566-adbd-358ec275a27d'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:27
, ('7658bf9b-d1f4-443a-bd8d-4a8b3ecfbc39'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:29
, ('1548a47d-6a22-46c7-9568-70ca2b1ceb7f'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:3
, ('6d31e9f8-f960-48ed-a857-d52d2ccb16f6'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:31
, ('b4126bdc-4d55-49d7-9a0a-bb89c6c7fe07'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:33
, ('fab36885-509f-46c8-905c-a7301fc6d818'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:35
, ('d58854e8-1b2d-4ee5-bb92-9cd3e9fcf257'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:37
, ('d74309eb-b674-4936-8611-af7fa000f67c'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:39
, ('2fd55485-6bb1-4b1a-90e9-216832b968bc'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:4
, ('72aaef3e-b2ce-4010-b571-4f4852a368f0'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:41
, ('9017e8a2-d8b2-47b8-8e94-bb90c8c9be97'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:43
, ('4e75f64e-912d-4212-b1ab-d8c903c9af42'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:45
, ('dcc136de-acde-41a9-bae4-8c4f0c37d430'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:5
, ('19e61a05-bae3-4eb6-9476-dab3a0eb8513'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:6
, ('f5594676-4bbc-4f15-b113-0770ce5a5dbf'::uuid, 'bc10f5ec-6636-49c2-aa8e-85474058016c'::uuid) -- portal_mc:organic-part1-klassifikaciya-i-nomenklatura-or:8
, ('0569a014-2cbb-4959-a6ae-08cea1f60d47'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-1
, ('a167e79c-0c63-4893-ad31-35ae10b4127a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-10
, ('4b395789-e0f3-43d1-afda-4de3cfee8a8a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-11
, ('dec4a2e2-14b3-479b-9fd6-87c197906a69'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-12
, ('86496882-c311-4685-a8da-7b85fd53e1d8'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-13
, ('fd5a06cd-9e76-4706-9a47-46d82b72084f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-14
, ('6b3ea495-249b-4513-9c15-bc1287ec8ab7'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-15
, ('7d2237cf-fe5c-44ba-968b-cba2bbad515a'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-16
, ('de95e168-0a18-4eb6-a735-d342a7e46caf'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-17
, ('7c50cdd0-dec1-47eb-bb48-d4f528e2a653'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-18
, ('0d4f4cc3-cb59-4791-a161-0163b3c8ebfa'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-19
, ('f8a4f52b-6723-48b2-9d9c-1dfd3dfb0e0d'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-2
, ('07a7cf9f-7eb6-45e5-8fcd-a215d92f76ba'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-20
, ('5d2a5b21-6633-4c60-aed4-06bc00e47478'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-21
, ('7b152208-2376-4bbc-9459-d264ac7619c6'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-22
, ('4c4be75d-dccf-4d9c-8f22-a3c8929f8c1f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-23
, ('8b0e2120-bc66-4973-97ef-3f09affa46b0'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-24
, ('999711f4-c6bd-4e14-abfd-28f2261bf599'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-25
, ('3008a52f-6004-4f31-a295-3d6944b71a1b'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-26
, ('081c10d1-752e-4a28-ba6d-81fd6f5fe8c6'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-27
, ('602222a9-2b1d-4ad2-b844-ca01ac737371'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-28
, ('bc66dc04-e1a0-49bd-a971-6c0817f9e646'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-29
, ('25400f6d-6c66-4176-a650-fc1a1e1cf7e5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-3
, ('965e69f5-56ac-45a0-81fd-473f5a1dfc23'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-30
, ('b56c5576-c3d1-48d3-988d-fc9b7accfae8'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-31
, ('9c706a9d-d252-4614-822e-4d2f23f4f2b2'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-32
, ('e48728a3-89f5-44c6-83fe-373a5c14c8ef'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-33
, ('275955db-501d-43e2-bc5b-161ae2631eb5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-34
, ('c2bc355d-d7eb-4780-aa93-7ffdf2fca747'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-35
, ('63438e95-1196-4163-876a-64ee83e7c18f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-36
, ('bcd022f5-5404-47e4-b4df-dac343163845'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-37
, ('249516ac-079b-4169-9cbb-a35645a40448'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-38
, ('3de8b079-cd0b-4a87-9237-1e0e3dca01c4'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-39
, ('e2c3cebc-5acb-4308-aa05-eee4a88c4223'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-4
, ('d3739029-4b8a-42b0-b846-54855be4d63f'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-5
, ('6800c3a1-b094-4e8e-854c-1b29a0e83a0b'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-6
, ('34e796ea-5cb3-481b-aef8-5f7b02f16bc2'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-7
, ('959f708d-7155-4728-8958-5ec2cbebdd32'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-8
, ('5ef8d619-d00e-4839-ae58-a56c2d356bb5'::uuid, '8d5fc4a3-a4c0-4df4-a0a1-6e621579a684'::uuid) -- portal_mc:physchem-selfcheck-5:PC5-9
)
update public.questions q
set topic_id  = m.tid,
    module_id = t.module_id
from map m
join public.topics t on t.id = m.tid
where q.id = m.qid
  and q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and q.topic_id is null
  and q.module_id is null
  and q.is_published
  and q.archived_at is null;
-- Ожидается: UPDATE 360

-- -----------------------------------------------------------------------------
-- 2. POSTFLIGHT (select)
-- -----------------------------------------------------------------------------
-- Ожидается после UPDATE: chem_all 3293, chem_live 2091, live_with_module 1713,
--   live_without_module 378, live_no_module_with_topic 0, live_no_module_no_topic 378,
--   module_filled 2848, all_with_topic 2848.
select
  count(*)::int                                                          as chem_all,
  count(*) filter (where is_published and archived_at is null)::int       as chem_live,
  count(*) filter (where is_published and archived_at is null
                     and module_id is not null)::int                      as live_with_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null)::int                          as live_without_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is not null)::int  as live_no_module_with_topic,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is null)::int      as live_no_module_no_topic,
  count(*) filter (where module_id is not null)::int                      as module_filled,
  count(*) filter (where topic_id is not null)::int                       as all_with_topic
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc';

-- Распределение 360 привязанных по темам (ожидается 19 строк, сумма 360).
select t.title, count(*)::int as n
from public.questions q join public.topics t on t.id = q.topic_id
where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and q.id in (select qid from (values
  ('aa48a1a6-6841-480c-92ea-a55e9efd862a'::uuid)
, ('0f7ea6b9-af78-49e8-a155-97eb25f0a8ea'::uuid)
, ('a4befc61-20c3-406d-b7cf-63974bbe7411'::uuid)
, ('daf6fdff-dceb-4bea-9b43-05695aedb339'::uuid)
, ('b91cf323-3d7c-444a-9ffb-aad2553bf6bc'::uuid)
, ('1f92a973-6fcf-4f3b-b26d-fc5c9c0364fb'::uuid)
, ('a14519ae-70fc-4374-9994-d9d66bad6496'::uuid)
, ('65923c86-c4b3-4a1a-8c16-f5745d3be3ec'::uuid)
, ('adb14955-39a6-4723-b8ab-8c944cb01398'::uuid)
, ('43d3c641-52b7-4f19-9648-e08ec8d413c8'::uuid)
, ('9b7a656b-ccc7-4154-8052-31493a13308a'::uuid)
, ('f92d0018-0e29-4737-9cb5-4b4ba62a3962'::uuid)
, ('ce054f85-0234-4d04-aa6f-a276904c77cd'::uuid)
, ('48ff3057-a1d5-45d6-97ce-4f5bd2944ed9'::uuid)
, ('5926faff-3e4f-4b88-bc6d-400e636ecae1'::uuid)
, ('ad236480-3319-47e2-82e2-074cbe295a92'::uuid)
, ('c9bfbfd3-2c83-408b-901e-fbe4ab8d9205'::uuid)
, ('36b9eb25-668b-41a7-8b7f-07bbf8f10d47'::uuid)
, ('dee93bfc-d56f-4df4-a15e-d12534f9fbd5'::uuid)
, ('5a77e618-2118-4698-a7d9-f8006480215f'::uuid)
, ('eb340c88-f890-47e0-9a7b-42fb454f75ac'::uuid)
, ('e218ce81-029e-4d50-88fd-b7966dc457f2'::uuid)
, ('dc01d200-019e-43d8-a8a2-7ae6038e5d8c'::uuid)
, ('12767826-c474-49e8-8583-1a581632d3e1'::uuid)
, ('ef532d2e-942f-4022-8d9a-343815f8157f'::uuid)
, ('0e752d93-e6a5-41da-8dfc-357461945f28'::uuid)
, ('1862879d-cff3-413e-b9ea-bf7cca70e8f9'::uuid)
, ('e711d9e0-6e6f-45eb-b926-1dba83045992'::uuid)
, ('eab022e5-c034-43da-ae61-14a300bdfd6b'::uuid)
, ('664b9359-0b8f-4ee9-8900-6c8a4eac869e'::uuid)
, ('33b41263-0235-49ec-ab27-6791a6988849'::uuid)
, ('e249867e-9b4a-4722-b314-8dc5a3eabf6b'::uuid)
, ('565ad803-bf80-4dc8-9b14-af25a2d33988'::uuid)
, ('fef8de3c-f353-4349-b6fa-d1a36159a0bc'::uuid)
, ('14a20bc9-9201-4ee9-a885-4e4009f158c9'::uuid)
, ('bfd7d122-b2f9-433b-a558-6cc3cae051e1'::uuid)
, ('87f479cf-99a7-4fbd-a84c-365762790dfc'::uuid)
, ('fb56107f-7945-4934-b8c7-1e86bc1afe73'::uuid)
, ('5e154904-2eb2-4d57-af60-9e4a1bb43f9e'::uuid)
, ('16390dda-ab90-4bfa-a2c8-4b36cab705ec'::uuid)
, ('48bd9fb7-3160-464a-965f-df64f5030188'::uuid)
, ('501afa09-2b8e-4787-8ec2-4069eacc0381'::uuid)
, ('873ba7f7-106e-4f05-bbdb-76777150299d'::uuid)
, ('442247f4-580b-4e5a-b97a-a452f65840f7'::uuid)
, ('b8d1e64c-dce3-4e6e-a8ef-510117d8e224'::uuid)
, ('ab69d05c-985b-44aa-9931-b1b04912765a'::uuid)
, ('11155fe7-5439-403a-94c8-88a77b8983ed'::uuid)
, ('31f137ae-8931-4475-ad0d-3533430722d1'::uuid)
, ('af1f69f5-bb54-4c60-8679-81dad4f98c3e'::uuid)
, ('bcf783ce-211f-466a-b99c-3bd898f22db9'::uuid)
, ('77e37c24-2629-4568-9525-2f1da244a0a8'::uuid)
, ('b50c9ed3-6383-4815-a45e-ba8fba3f555e'::uuid)
, ('35c064f7-5770-4a7f-94cd-29d3e6f6450c'::uuid)
, ('f4cb6225-f183-42a7-98bc-a4efe97f5d44'::uuid)
, ('b1a2af73-a6aa-4299-a8a9-8d6d5a91161b'::uuid)
, ('e85d2501-707b-48d8-86c0-4f7fc3cdbe89'::uuid)
, ('18ad8e4b-4da1-4836-bf11-087399b17602'::uuid)
, ('f7d6b431-21a2-4d49-a8e5-8936486df6e4'::uuid)
, ('aa7f7f25-4757-4167-8888-d161e497e252'::uuid)
, ('891d26ea-e590-43a0-a973-e956fa5725f1'::uuid)
, ('8fcc3d2b-8504-4341-9bed-71f9876296e3'::uuid)
, ('786e15e7-602e-4434-8dac-e17d2e193d0e'::uuid)
, ('78419495-000e-459a-a0f3-45b13c0e02e1'::uuid)
, ('021c5b40-3dce-4eff-b72e-075e0eea1da2'::uuid)
, ('b6616e30-ccf1-4fab-92d7-798b4ac1eaa9'::uuid)
, ('7d56c099-7748-456e-8e14-4097b97597c6'::uuid)
, ('2e5aef45-29ea-429d-aa1b-4652394dd893'::uuid)
, ('5dfe102e-9fc8-4bd9-9530-317b4db80868'::uuid)
, ('0a6eb23f-1fa7-4e3c-8669-57ae40ddea40'::uuid)
, ('e5e1b0ad-177d-469b-99c9-e29a09ddb0ef'::uuid)
, ('81e3eeeb-9940-41c5-b1f6-9dfe33d9b16e'::uuid)
, ('aaf28a8a-b50f-4095-ac81-54e841e59e54'::uuid)
, ('6bb8f7ae-35f1-48ab-bd53-930a80391424'::uuid)
, ('f74118ee-6a18-465f-827b-2361ebd7d764'::uuid)
, ('10694709-3334-46bd-bc2b-7a30f5397f08'::uuid)
, ('e6968f20-2554-4d92-96f4-cafea7f16ac9'::uuid)
, ('34763310-0db6-4290-849f-f7adb8b7158a'::uuid)
, ('3ab79a4a-4cdf-46ae-b92e-b826b52f0032'::uuid)
, ('782a050c-d37a-42b5-9b29-4bbf5af2d81d'::uuid)
, ('9fc47b10-5705-4669-bf10-0960fa9cb743'::uuid)
, ('ff6556de-83e5-4da8-bddd-f2e80b11dfa5'::uuid)
, ('c1d97b54-8a7c-4d84-af32-2331f9036206'::uuid)
, ('8dad2313-20a9-486f-8aae-3f7ebcfcc9d9'::uuid)
, ('b87bccf8-612b-4f26-aa2a-d63a176a4874'::uuid)
, ('58256ba0-69ad-4317-8843-7b521655e221'::uuid)
, ('32b70b51-b0e8-40ac-a2bc-0eef3db61a6d'::uuid)
, ('70b2360f-12ad-4f87-8e91-53bcf301116a'::uuid)
, ('5051f76d-ef53-4707-b8b2-46f680f165af'::uuid)
, ('8fb639b3-7d7d-456c-ae80-71155c0946d7'::uuid)
, ('24e24875-f392-4d86-962d-c7ebd39cf791'::uuid)
, ('99ea7716-b30d-449a-8d9c-5e6001a89715'::uuid)
, ('bb9d2915-92fb-4a2f-b635-e9830281b830'::uuid)
, ('adc54dab-864e-4ed8-8440-6da37c067111'::uuid)
, ('f9946fb6-f587-42eb-a992-936945f26257'::uuid)
, ('59be1f6f-0ba5-4d20-96f8-142f83096d3c'::uuid)
, ('95061498-56c0-4b61-ad22-3faa0f74d9fc'::uuid)
, ('92bd61cf-606e-4d0b-a143-e55c0e4033a1'::uuid)
, ('2fc1b101-759e-4a5d-9a16-fa7b06f426f6'::uuid)
, ('78b3864c-050b-4982-a718-5baf82b352d0'::uuid)
, ('b36c8c69-d664-4744-bf55-9dcd4dfd3c30'::uuid)
, ('22ea0284-0df1-40e6-8ae4-780640bd6a9d'::uuid)
, ('4313325e-df98-4f52-bbd1-17060bdd2013'::uuid)
, ('b7760839-f62a-4696-9167-6669222854c4'::uuid)
, ('9a3dd5fa-9a03-4784-8d28-444401871b56'::uuid)
, ('01825924-ef43-4ac0-8f76-5ced45f5438f'::uuid)
, ('db25effd-cc20-4b98-8512-a6495f13f930'::uuid)
, ('b8311c74-68d1-4feb-8084-84cbc0b959fd'::uuid)
, ('662d6e09-e3e7-4114-98df-e0d025e70fc0'::uuid)
, ('02a24aa0-dc0b-447c-959e-3d33bd6501ac'::uuid)
, ('ac4f6baa-bc3e-49b3-b0e7-c55d6ccc872e'::uuid)
, ('0415d906-2260-4148-a215-587a450dc0ca'::uuid)
, ('01358a64-bb92-4f3d-9ec0-24bf4b007412'::uuid)
, ('c5abdc34-9fc9-4a86-aa32-3ae784121214'::uuid)
, ('c6f55457-20c7-4b4e-ab95-a90395a1bca4'::uuid)
, ('12c1ef8f-162f-49ac-9d75-d2a0db2e4dd0'::uuid)
, ('44de7dc5-506f-4a6e-9f34-ea3bbac0f5ea'::uuid)
, ('ae08a839-41fa-495b-afcd-2a8e2067a0a3'::uuid)
, ('ef8d6f57-79bb-4805-9c45-b8f2716c5e7a'::uuid)
, ('cc716419-bc33-4aeb-93d5-9875b196b8e8'::uuid)
, ('e7c5b940-f9a4-4e5e-bcb7-dada109d049e'::uuid)
, ('eb87ff67-9be2-4dd6-8437-ef99f9d6d9ee'::uuid)
, ('ac676973-19b5-4d38-9c68-516a5f77c8e9'::uuid)
, ('4bf60dc8-89e1-432c-ad3b-ddeabde6b7e7'::uuid)
, ('95e48c95-285d-4af8-aeaa-a41cdb7d88c0'::uuid)
, ('4703a803-45ed-4243-9587-6e04f5dad9bc'::uuid)
, ('703a1ab2-8296-4350-a896-94e3eaae8b43'::uuid)
, ('82f68523-eba8-4c9d-a3a9-95da329706e6'::uuid)
, ('0042bfdc-b6fa-462c-9f36-4bb7cdbad522'::uuid)
, ('5ad026f9-5d42-4af1-b978-14b5eb047f30'::uuid)
, ('f82b96b4-5734-4fca-93c8-49bdffa6aaf6'::uuid)
, ('52a077a3-2e3c-47ab-b58b-696b0caf6cd4'::uuid)
, ('19e769f6-afe3-4f9c-a941-c29b3def05e3'::uuid)
, ('16689145-c371-4979-8134-1cd2b7b7869b'::uuid)
, ('2f410e92-907a-455a-82d6-991fedb5853b'::uuid)
, ('8293787f-402e-4520-8d35-a2f22a8fbb0b'::uuid)
, ('9845e90b-37aa-4b8c-b9ea-dbcdee57c513'::uuid)
, ('02ac2f86-6e0a-489b-a000-b70fb8a9c40b'::uuid)
, ('340d5490-620d-4634-89f0-3998887800fd'::uuid)
, ('f92cf1c6-7f8c-47c6-8018-c57bb665cf63'::uuid)
, ('c8051d46-a3eb-4145-9ce3-0b33e61eccab'::uuid)
, ('a19fb09f-ab2e-4d15-8914-744b2fdd3678'::uuid)
, ('a6bd2eb0-96ea-4e81-a121-9c6740c518ac'::uuid)
, ('3e838c56-ac0a-4952-ac64-6821b2dc175b'::uuid)
, ('ced8dd64-7655-49cc-bb42-19dc4d5442e1'::uuid)
, ('4dded9e2-541e-482a-a22d-9c8bd2390dcd'::uuid)
, ('657e8f49-20ac-47aa-8178-d8cf55f10b66'::uuid)
, ('72cacc5c-5ba6-4837-a651-952da7e5c1d4'::uuid)
, ('d47efa41-6e45-4436-8456-42d80a70a985'::uuid)
, ('2b9678e8-4715-4ecc-a65f-4e0fedfed23f'::uuid)
, ('9eea1423-ecbc-431f-aa46-845a4b29ffc0'::uuid)
, ('f8ca8d37-699a-4ff8-8fa5-1791c7754f13'::uuid)
, ('4b9f204c-67b3-4545-bec5-65ee5b351525'::uuid)
, ('f8b9a923-6694-4031-8bb5-4667051928d4'::uuid)
, ('2f4fbfbe-bb9d-4b48-85a2-97890d058b14'::uuid)
, ('9f3bc47d-0dc9-4845-b679-489044cc6321'::uuid)
, ('c8757714-fa49-4c9f-bfbb-d3bfdd11aefa'::uuid)
, ('41658602-e313-4b68-9374-260c47181aee'::uuid)
, ('93cb5baa-1e73-4ed8-9b69-f74f66c13d50'::uuid)
, ('aa819af1-b3cb-47ae-b2c3-1386f89a2b75'::uuid)
, ('df530323-d477-4e50-a82c-a2bb3cff7f86'::uuid)
, ('9652aba2-8d56-44df-aad4-93578f06742c'::uuid)
, ('48c1ed50-cdd2-413c-9f38-d4f83c7cf2f3'::uuid)
, ('1edf6ea3-5b7c-4434-b44f-0f9a76dcb510'::uuid)
, ('20b5c5aa-41f9-460a-89c4-305ea1eb9be7'::uuid)
, ('c8b1a03d-5d91-4a57-9aee-b99dfacaa285'::uuid)
, ('e7e881b1-4e9e-4bb2-9461-36cad2902f9f'::uuid)
, ('7e90b4f5-b707-42fd-9bcc-267ed55f1941'::uuid)
, ('2801507a-91d0-4244-b752-c5fe9eaf89d9'::uuid)
, ('b4a7a9c6-ab76-4202-b820-c22474c8e424'::uuid)
, ('a3438e3b-366b-49c5-8a80-411e76ec4886'::uuid)
, ('7cb3da37-23ae-47f1-9bba-564c527b9250'::uuid)
, ('b6a7bae2-4bab-442a-b15e-790c389b3f2b'::uuid)
, ('d49ead3c-1253-4561-8c64-3e91275d91bc'::uuid)
, ('a19f31d3-439c-4ad2-bdbf-202ac13e6064'::uuid)
, ('5a54567a-cd28-4e02-a9cb-a5d897885b55'::uuid)
, ('25aab422-b69e-4428-8bce-8827ce9cba71'::uuid)
, ('da669fd4-d705-47f6-be4f-dd5d8cf4d02f'::uuid)
, ('6d61abb5-f585-4da1-9158-ea5473c0d251'::uuid)
, ('cfb5d8db-7279-40a9-ab17-4f63ae7954ad'::uuid)
, ('31626215-4f81-4ea3-b3b0-ac9747c83317'::uuid)
, ('ce618e75-feed-4c97-a243-c570bb456ef5'::uuid)
, ('66d25a75-8681-49d2-9e40-75ea5de59b53'::uuid)
, ('b7b30f3b-1974-46fb-ac0c-e476e6f4b460'::uuid)
, ('2ca286db-6c5a-4a00-a0d1-e4957456fb48'::uuid)
, ('910e10e8-95cc-4aff-8efb-698dd5aceba1'::uuid)
, ('b21c9634-cbc7-45d4-b238-ea3a864a4055'::uuid)
, ('a919af65-fa8e-4652-9695-9e7293ad0a1b'::uuid)
, ('b9008854-eb92-41f5-a541-9a2a2033a69f'::uuid)
, ('a081335a-2012-4d62-8933-bc9c81ac0893'::uuid)
, ('54c1a56d-9240-4bbd-873a-696b135f0340'::uuid)
, ('7e486b8f-8f23-4202-b280-79a705d924f1'::uuid)
, ('8d6a31a5-4976-4f9e-8c11-c8e5aa4e6438'::uuid)
, ('bc8a5260-dd08-4f2d-bb36-be7823514f64'::uuid)
, ('d2deab3d-3410-4ed3-9989-468628d1b92b'::uuid)
, ('cdeb1ddb-d211-47d4-bec7-ac1956fb8778'::uuid)
, ('c1fbb01f-67e6-4845-a92e-621bcc7efa32'::uuid)
, ('a0f54edd-d3ea-477a-a25e-407279909626'::uuid)
, ('c40287d4-e602-4a90-b498-8fb5a4a48612'::uuid)
, ('8a6901e6-4406-4a05-851c-3033127d3930'::uuid)
, ('d2e9c6fb-9479-4ad5-89c4-23a3e5f026f5'::uuid)
, ('711a2111-fa2d-4f13-9012-fe60216ed525'::uuid)
, ('0d590a5c-7fb5-4c9d-93ef-ec0a5cea69fb'::uuid)
, ('80b5ed2d-c73f-4217-b47f-30baace61aac'::uuid)
, ('4447c2dd-ca27-489c-88ef-6603fb561a5c'::uuid)
, ('4118cf13-69c3-4d30-9a00-c4427612100b'::uuid)
, ('6dbfd173-9b78-41f0-8266-29ba2990b0d3'::uuid)
, ('d590244e-af8d-4892-97fd-a9b88bc3622c'::uuid)
, ('cea41e1f-82ef-4941-b0e2-0757625e6a0e'::uuid)
, ('06586185-d231-462c-990f-c453e4d068de'::uuid)
, ('efbac25e-837d-4bb2-8a38-a3fcd1be4d17'::uuid)
, ('b3bf5a73-23f3-4ca8-ac31-c86d329cab73'::uuid)
, ('3eb8632c-f8f6-4cbf-ba7f-c4460c9037a5'::uuid)
, ('10c36bd4-c56e-43a9-984c-41ff5b152b1f'::uuid)
, ('0d992c44-36df-4cf1-a290-14e2db6c9e13'::uuid)
, ('310ce18d-1efc-4498-b311-e061fea1365a'::uuid)
, ('c3db7521-3a04-4ef1-8cfb-13d7a92b9067'::uuid)
, ('54a846fe-ee1f-4143-9f78-fe83b98f91a9'::uuid)
, ('56e48ee7-b56c-434a-a4a7-0fca9f402549'::uuid)
, ('616ac62b-0c47-44ec-9212-5ae6128c8d04'::uuid)
, ('fc3ce8c1-723e-4eb7-b73c-5bcb30e8560a'::uuid)
, ('dfba381b-e2b6-4227-b521-b863d05294a1'::uuid)
, ('f5408c4c-5bcd-4010-88bc-cea549b49de7'::uuid)
, ('6f0be399-6df4-41fe-b89e-78e0116d4f8e'::uuid)
, ('efc22cd5-86b4-4f4b-8da1-677cb0050212'::uuid)
, ('c4af1386-d68c-4ed0-b4ee-2ce08eeb1bff'::uuid)
, ('4fffbdd5-f8de-4fe0-afd6-760a028996af'::uuid)
, ('04e42b7b-2449-4794-8ad6-df151ee30fb6'::uuid)
, ('000ce8f8-5e20-4448-8c08-5e72c31c27f0'::uuid)
, ('f46ac2ba-8726-4847-8ef3-2de97c146a87'::uuid)
, ('a80ecef1-75e7-497f-b1c7-7a87c019ebe6'::uuid)
, ('079a524f-f206-4b5b-90ab-0c3ea0889253'::uuid)
, ('f4647a16-5137-4a1e-b7d0-11ae4a62ae2c'::uuid)
, ('138664a0-3a7e-4949-a498-44600998a278'::uuid)
, ('e1878209-b502-4ab3-8d1a-6c278e7467e4'::uuid)
, ('14374434-1cf8-4e7a-893d-f261b2bed7e9'::uuid)
, ('c242424b-e34f-43b9-8c2f-cb39a21f3d30'::uuid)
, ('92755193-e4ce-4e86-aae1-5a24d067032e'::uuid)
, ('9b81e729-f4c0-4687-893f-bfbb62a60f7f'::uuid)
, ('517639d2-65af-48a9-a9b7-31c78c263941'::uuid)
, ('3034ee05-cb12-4d41-9e38-47dfbb1daf0d'::uuid)
, ('d0e1b88e-7ad0-401d-9444-bde1947f9c48'::uuid)
, ('538417ed-71bb-4ac1-9f0f-e528f93c5ea8'::uuid)
, ('e156e2e0-bb0f-48bb-bb2e-c43e421872c0'::uuid)
, ('d626dc31-a8eb-4494-a553-3571f4576ded'::uuid)
, ('63913a2c-fd42-42c1-b0b3-53d36029120b'::uuid)
, ('b373683f-f295-473b-b08c-8712ead29835'::uuid)
, ('0a1c7a79-56bf-4f5e-b947-7ee5f48858d7'::uuid)
, ('92409c8b-dc2a-4fec-a592-3b87cb4977ba'::uuid)
, ('e331a0bd-7cc1-434e-a1d5-83a5fcdc7100'::uuid)
, ('2f7a37a6-fab8-4467-b057-cfeb7988a138'::uuid)
, ('43f106ed-8580-4bd9-9233-c5a80a9b8937'::uuid)
, ('188ca94f-47a5-416c-ba66-54553ea62b26'::uuid)
, ('e59dafe3-a2eb-4018-8cf5-c5a92c088fca'::uuid)
, ('305a4254-5ca9-43f7-91be-54eacfc4a79f'::uuid)
, ('53cfefb4-1e8f-46be-87fd-62e2e3bf5eee'::uuid)
, ('5b38006a-8e3c-45ed-aabc-01d586ed08e2'::uuid)
, ('00a70337-31c4-40f8-88f3-2979667c2e06'::uuid)
, ('ade8d4e9-ea63-46c4-bee7-8e9541ec35cc'::uuid)
, ('0787f67b-a560-41b7-8bed-f78127f56f63'::uuid)
, ('a0c5e232-2a9d-4656-93d7-bb151ca13ba0'::uuid)
, ('71976848-bc0b-4773-801f-016a093d3479'::uuid)
, ('49802573-9aa1-446a-8531-324e2f7f299b'::uuid)
, ('effc37dd-9d7a-4c02-bbd9-ae3d44c501ff'::uuid)
, ('ac2f2d86-e466-49be-9e2e-33328bb17466'::uuid)
, ('a23fb93c-9603-4996-8b50-0dcc10956cd4'::uuid)
, ('64feeca9-1e8f-4a1a-bd8a-b4fe90f6b88c'::uuid)
, ('a8f291f1-c8a8-42df-a85a-235ea588fa07'::uuid)
, ('d7124db4-69d3-4143-9bfd-7f2bfeae6899'::uuid)
, ('23f83ab0-f729-4b20-aafe-33ce099489ab'::uuid)
, ('95344387-522e-4e65-904d-d2b971db0f27'::uuid)
, ('fc786129-9853-4940-99c7-9e0173446e41'::uuid)
, ('f0506704-3a25-4174-9bcf-0ef254b094b2'::uuid)
, ('c16cfc0e-3aab-4e0a-9e07-f4987cf3cf3d'::uuid)
, ('9cd23c49-b58c-4207-b74a-8c5e0cdc8de8'::uuid)
, ('c86c7267-5790-4069-a2ef-2d0bc6b997ea'::uuid)
, ('12a41324-d14a-4e50-a7d3-41abe6cdba10'::uuid)
, ('1fd03740-7d2f-4c85-ac00-b972e3cb3d92'::uuid)
, ('f370d779-393d-41b1-ba3f-c2d675677254'::uuid)
, ('b177764f-19d0-4033-b2be-edf560294dea'::uuid)
, ('c9c543f1-730e-4917-bb57-a185ff4126fa'::uuid)
, ('46572a59-f5e9-447d-a673-b6105cebd904'::uuid)
, ('fb7a3150-b758-403c-8a8d-b55acd24def0'::uuid)
, ('44485132-a65f-4585-b05c-725ec07ef784'::uuid)
, ('42495490-6982-4997-81a2-8c16c5ab96e5'::uuid)
, ('cd5f6085-149b-40c5-a5d4-9ae37b6e86b8'::uuid)
, ('52d3f83a-6e9d-425f-9954-db96e8c19c0e'::uuid)
, ('4fe17ef6-8e43-4d1c-8f73-062091796a36'::uuid)
, ('2f509586-6247-43a7-b073-fa09898769f9'::uuid)
, ('5bb998e1-20bb-4034-9b81-467f7ee3e1a2'::uuid)
, ('dea9729a-376d-4b8f-928a-7a2be5181409'::uuid)
, ('a6aab963-e6e0-4a59-a772-de84111a6398'::uuid)
, ('00b7ca51-01e1-4f63-bbe6-706c2109e397'::uuid)
, ('7b366828-d87d-4aa9-9377-d52ca095496a'::uuid)
, ('c3a3e56d-f91a-4a4c-9b9d-71c15aae7e20'::uuid)
, ('4972d9e8-3d6b-4172-a049-a0355be13379'::uuid)
, ('642e5130-bf71-4a6f-978b-cae8b080100a'::uuid)
, ('0fa6204f-e011-46fa-a3e9-cc4bd827bf7e'::uuid)
, ('9e308016-8018-43fe-8a10-30523775c9b5'::uuid)
, ('d72ae131-ee19-4430-99c5-89db5c54e39a'::uuid)
, ('15b17624-47e2-47bf-a011-876ebfcec503'::uuid)
, ('dae18041-483e-4e8d-9b63-648218ce9eb6'::uuid)
, ('6db312a2-6e22-4c44-ae9e-46543b224dc5'::uuid)
, ('44d5630b-2f9d-4cf3-8782-ecf6b08c6485'::uuid)
, ('d941127e-8b0b-455a-909f-581aaedb744f'::uuid)
, ('c17c1563-0b8e-4f35-98b9-6c8796af26b7'::uuid)
, ('f4ced275-6dde-477e-9f54-3b62f562fe84'::uuid)
, ('183897c9-d3a1-4566-adbd-358ec275a27d'::uuid)
, ('7658bf9b-d1f4-443a-bd8d-4a8b3ecfbc39'::uuid)
, ('1548a47d-6a22-46c7-9568-70ca2b1ceb7f'::uuid)
, ('6d31e9f8-f960-48ed-a857-d52d2ccb16f6'::uuid)
, ('b4126bdc-4d55-49d7-9a0a-bb89c6c7fe07'::uuid)
, ('fab36885-509f-46c8-905c-a7301fc6d818'::uuid)
, ('d58854e8-1b2d-4ee5-bb92-9cd3e9fcf257'::uuid)
, ('d74309eb-b674-4936-8611-af7fa000f67c'::uuid)
, ('2fd55485-6bb1-4b1a-90e9-216832b968bc'::uuid)
, ('72aaef3e-b2ce-4010-b571-4f4852a368f0'::uuid)
, ('9017e8a2-d8b2-47b8-8e94-bb90c8c9be97'::uuid)
, ('4e75f64e-912d-4212-b1ab-d8c903c9af42'::uuid)
, ('dcc136de-acde-41a9-bae4-8c4f0c37d430'::uuid)
, ('19e61a05-bae3-4eb6-9476-dab3a0eb8513'::uuid)
, ('f5594676-4bbc-4f15-b113-0770ce5a5dbf'::uuid)
, ('0569a014-2cbb-4959-a6ae-08cea1f60d47'::uuid)
, ('a167e79c-0c63-4893-ad31-35ae10b4127a'::uuid)
, ('4b395789-e0f3-43d1-afda-4de3cfee8a8a'::uuid)
, ('dec4a2e2-14b3-479b-9fd6-87c197906a69'::uuid)
, ('86496882-c311-4685-a8da-7b85fd53e1d8'::uuid)
, ('fd5a06cd-9e76-4706-9a47-46d82b72084f'::uuid)
, ('6b3ea495-249b-4513-9c15-bc1287ec8ab7'::uuid)
, ('7d2237cf-fe5c-44ba-968b-cba2bbad515a'::uuid)
, ('de95e168-0a18-4eb6-a735-d342a7e46caf'::uuid)
, ('7c50cdd0-dec1-47eb-bb48-d4f528e2a653'::uuid)
, ('0d4f4cc3-cb59-4791-a161-0163b3c8ebfa'::uuid)
, ('f8a4f52b-6723-48b2-9d9c-1dfd3dfb0e0d'::uuid)
, ('07a7cf9f-7eb6-45e5-8fcd-a215d92f76ba'::uuid)
, ('5d2a5b21-6633-4c60-aed4-06bc00e47478'::uuid)
, ('7b152208-2376-4bbc-9459-d264ac7619c6'::uuid)
, ('4c4be75d-dccf-4d9c-8f22-a3c8929f8c1f'::uuid)
, ('8b0e2120-bc66-4973-97ef-3f09affa46b0'::uuid)
, ('999711f4-c6bd-4e14-abfd-28f2261bf599'::uuid)
, ('3008a52f-6004-4f31-a295-3d6944b71a1b'::uuid)
, ('081c10d1-752e-4a28-ba6d-81fd6f5fe8c6'::uuid)
, ('602222a9-2b1d-4ad2-b844-ca01ac737371'::uuid)
, ('bc66dc04-e1a0-49bd-a971-6c0817f9e646'::uuid)
, ('25400f6d-6c66-4176-a650-fc1a1e1cf7e5'::uuid)
, ('965e69f5-56ac-45a0-81fd-473f5a1dfc23'::uuid)
, ('b56c5576-c3d1-48d3-988d-fc9b7accfae8'::uuid)
, ('9c706a9d-d252-4614-822e-4d2f23f4f2b2'::uuid)
, ('e48728a3-89f5-44c6-83fe-373a5c14c8ef'::uuid)
, ('275955db-501d-43e2-bc5b-161ae2631eb5'::uuid)
, ('c2bc355d-d7eb-4780-aa93-7ffdf2fca747'::uuid)
, ('63438e95-1196-4163-876a-64ee83e7c18f'::uuid)
, ('bcd022f5-5404-47e4-b4df-dac343163845'::uuid)
, ('249516ac-079b-4169-9cbb-a35645a40448'::uuid)
, ('3de8b079-cd0b-4a87-9237-1e0e3dca01c4'::uuid)
, ('e2c3cebc-5acb-4308-aa05-eee4a88c4223'::uuid)
, ('d3739029-4b8a-42b0-b846-54855be4d63f'::uuid)
, ('6800c3a1-b094-4e8e-854c-1b29a0e83a0b'::uuid)
, ('34e796ea-5cb3-481b-aef8-5f7b02f16bc2'::uuid)
, ('959f708d-7155-4728-8958-5ec2cbebdd32'::uuid)
, ('5ef8d619-d00e-4839-ae58-a56c2d356bb5'::uuid)
) v(qid))
group by t.title
order by min(t.order_index), t.title;

-- Инварианты: 0 строк — ни одного вопроса химии с module_id ≠ 3dfb946f-…;
-- 0 строк — у живых вопросов с темой пуст module_id; 0 строк — у 360 привязанных
-- тема не из 3dfb946f-….
select count(*)::int as foreign_module_rows
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and module_id is not null
  and module_id <> '3dfb946f-6b80-4b76-8755-7c858d6f7538';
select count(*)::int as live_topic_without_module
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and is_published and archived_at is null
  and topic_id is not null and module_id is null;

-- -----------------------------------------------------------------------------
-- 3. ФИНАЛ. По умолчанию — rollback (драфт не применён).
--    При утверждении: заменить `rollback;` на `commit;`.
-- -----------------------------------------------------------------------------
rollback;
