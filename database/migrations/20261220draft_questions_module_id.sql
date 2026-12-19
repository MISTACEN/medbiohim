-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-82 / волна 9, 2026-12-20)
-- Аудит: docs/AUDIT-MODULE-ID-2026-12-20.md
-- Прод-БД: снимок 2026-12-19 (только select на этапе аудита).
--
-- Цель:
--   У-083: 5 вопросов spaceweb:orgchem-chem-kinetics:* — в прод-БД УЖЕ имеют
--          module_id = 3dfb946f-… и topic_id = 8d5fc4a3-… (already-done).
--          Блок 1 ниже — идемпотентная страховка: ожидается 0 строк.
--   У-084: 1147 и 1152 по прод-БД не воспроизводятся (см. док §3).
--          Реально без module_id, но С ТЕМОЙ: 5 живых published (block 2) +
--          100 прочих (1 живой unpublished + 99 archived) — опционально block 3.
--   Вопросы без темы и модуля (738 живых химии, portal_mc:*) этим файлом
--          НЕ чинятся — нужен маппинг «вопрос → тема» (отдельная задача).
--
-- Единственный модуль активной химии:
--   modules.id = 3dfb946f-6b80-4b76-8755-7c858d6f7538
--   «План занятий 2026/2027 — органическая и физическая химия»
--   subjects.id (активная химия) = 67f64120-ceac-45bf-a0cf-55d07b5379cc
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции; в конце
-- файла стоит `rollback;` — заменить на `commit;` только если postflight-числа
-- совпали с ожидаемыми.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (select)
-- -----------------------------------------------------------------------------
-- Ожидается: всего 3293; живых 2091; живых с module_id 1348;
--            живых без module_id 743 = 5 (с темой) + 738 (без темы и модуля).
select
  count(*)::int                                                        as chem_all,
  count(*) filter (where is_published and archived_at is null)::int     as chem_live,
  count(*) filter (where is_published and archived_at is null
                     and module_id is not null)::int                    as live_with_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null)::int                        as live_without_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is not null)::int as live_no_module_with_topic,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is null)::int   as live_no_module_no_topic
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc';

-- Ожидается: 0 строк (все 5 уже привязаны: module_id = 3dfb946f-…, topic_id = 8d5fc4a3-…).
select id, source_key, module_id, topic_id, is_published
from public.questions
where source_key like 'spaceweb:orgchem-chem-kinetics:ck%'
  and (module_id is null or module_id <> '3dfb946f-6b80-4b76-8755-7c858d6f7538');

-- -----------------------------------------------------------------------------
-- 1. У-083 — 5 вопросов кинетики. Идемпотентная страховка, ОЖИДАЕТСЯ 0 СТРОК.
--    Если в БД когда-то окажется сбой привязки — вернёт module_id из темы.
-- -----------------------------------------------------------------------------
update public.questions q
set module_id = '3dfb946f-6b80-4b76-8755-7c858d6f7538'
from public.topics t
where q.topic_id = t.id
  and q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and q.source_key like 'spaceweb:orgchem-chem-kinetics:ck%'
  and q.module_id is null
  and t.module_id = '3dfb946f-6b80-4b76-8755-7c858d6f7538';
-- Ожидается: UPDATE 0

-- -----------------------------------------------------------------------------
-- 2. 5 живых published-вопросов химии с темой, но без module_id
--    (импорт methodichka:*, created_at 2026-12-13; topic_id 1.4/3.4/3.10/3.11 →
--     module 3dfb946f-…; тема совпадает с темой вопроса, маппинг однозначный).
--    Ожидается: UPDATE 5
-- -----------------------------------------------------------------------------
update public.questions
set module_id = '3dfb946f-6b80-4b76-8755-7c858d6f7538'
where id in (
  '01f4ecbd-dff5-4174-a940-277dbb09e442',  -- methodichka:3.11:7   · 3.11 · Пятичленные гетероциклы
  '052653a3-a58c-460f-b7ba-613a59e91142',  -- methodichka:3.4:34   · 3.4  · Галогенуглеводороды
  '7654f65b-6f54-40f3-94de-fa4a262a354b',  -- methodichka:3.10:44  · 3.10 · Гетерофункциональные кислоты
  'fd16d80f-397e-41f0-85fb-2242ad361916',  -- methodichka:3.10:65  · 3.10 · Гетерофункциональные кислоты
  'cedab639-7d68-4c4c-9246-1add6636a009'   -- methodichka:3.11:8   · 3.11 · Пятичленные гетероциклы
)
  and subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and module_id is null
  and topic_id is not null;

-- -----------------------------------------------------------------------------
-- 3. ОПЦИОНАЛЬНО (решение ревьюера): все вопросы химии с темой, но без module_id
--    — доберёт 1 живой unpublished (dvgmu-orgchem-2016:1.4-22) и 99 архивных.
--    module_id выводится из topics.module_id (у всех тем химии это 3dfb946f-…).
--    Ожидается: UPDATE 100 (после блока 2; без блока 2 — 105).
--    Если не нужно — оставить закомментированным.
-- -----------------------------------------------------------------------------
-- update public.questions q
-- set module_id = t.module_id
-- from public.topics t
-- where q.topic_id = t.id
--   and q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
--   and q.module_id is null
--   and t.module_id is not null;

-- -----------------------------------------------------------------------------
-- 4. POSTFLIGHT (select)
-- -----------------------------------------------------------------------------
-- Ожидается ПОСЛЕ блока 2 (без блока 3): module_filled = 2388,
--   live_without_module = 738, live_no_module_with_topic = 0,
--   no_module_with_topic_all = 100 (1 живой unpublished + 99 архивных).
-- Ожидается ПОСЛЕ блоков 2 и 3: module_filled = 2488,
--   no_module_with_topic_all = 0, остаются только 805 без темы и модуля
--   (738 живых + 67 неопубликованных/архивных).
select
  count(*) filter (where module_id is not null)::int                     as module_filled,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null)::int                         as live_without_module,
  count(*) filter (where is_published and archived_at is null
                     and module_id is null and topic_id is not null)::int as live_no_module_with_topic,
  count(*) filter (where module_id is null and topic_id is not null)::int as no_module_with_topic_all
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc';

-- Ожидается 5 строк с module_id = 3dfb946f-…, topic_id = 8d5fc4a3-…
select id, source_key, module_id, topic_id, is_published
from public.questions
where source_key like 'spaceweb:orgchem-chem-kinetics:ck%'
order by source_key;

-- Ожидается 0 строк: ни одного вопроса химии с module_id, чей модуль не 3dfb946f-…
select count(*)::int as foreign_module_rows
from public.questions
where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
  and module_id is not null
  and module_id <> '3dfb946f-6b80-4b76-8755-7c858d6f7538';

-- -----------------------------------------------------------------------------
-- 5. ФИНАЛ. По умолчанию — rollback (драфт не применён).
--    При утверждении: заменить `rollback;` на `commit;`.
-- -----------------------------------------------------------------------------
rollback;
