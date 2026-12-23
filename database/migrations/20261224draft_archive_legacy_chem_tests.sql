-- =============================================================================
-- CATALOG-DUP-CARDS / pack-317 (волна 42, 24.12.2026):
-- архив 23 живых legacy-тестов химии `chem-archive:<X>` — старых копий
-- `portal_mc_test:chem-archive-<X>` (одинаковый title, тот же банк вопросов).
--
-- Зачем: в каталоге студента (GET /tests → findDuplicateTests) эти пары
-- конкурируют за одну карточку. По замеру прод-БД (24.12.2026, только SELECT):
--   * живых опубликованных tests: 248, связей test_questions с живыми
--     вопросами: 14 632;
--   * legacy `chem-archive:*` живых: 23, близнецов `portal_mc_test:chem-archive-*`
--     живых: 23. В брифе было «24 пары» — по БД ровно 23: всего строк с
--     source_key like 'chem-archive:%' — 23 (все живые опубликованные, снятых
--     с публикации или архивных среди них 0), и каждая имеет ровно одного
--     живого близнеца; живых тестов с title «Архив заданий…» вне этих двух
--     семейств нет (23 chem-archive + 23 portal_mc_test);
--   * все 46 тестов — один предмет 67f64120-ceac-45bf-a0cf-55d07b5379cc;
--     legacy созданы 2026-11-30, близнецы — 2026-12-15;
--   * ДО правки кода (правило 90% по testQuestionFingerprint):
--       - две карточки видел студент у 2 пар: l4 (27/32 = 84.4%) и l10 (7/8 = 87.5%);
--       - у 14 пар при равном размере в каталоге оставалась СТАРАЯ карточка
--         (новая скрывалась как её копия) — список в отчёте;
--       - у 7 пар старая скрывалась, новая была видна;
--   * ПОСЛЕ правки кода (правило по source_key, pack-317): все 23 старых скрыты,
--     видны только новые; данные не менялись.
--
-- Следы студентов у legacy-тестов (только SELECT):
--   * test_attempts: 4 строки, все — chem-archive:l1
--     (5b49b297-87ba-41bc-9e11-a6ad8f29729a), один user, 2026-12-06 03:28–05:13 UTC,
--     все submitted, score 0/68;
--   * test_assignments: 0 (ни один legacy-тест никому не назначался);
--   * test_preparation_results: 17 строк в 7 legacy-тестах (l2 6, t-dikarbonovye-kisloty 6,
--     t-uglevody 1, t-nukleinovye-kisloty-i-nukleotidy 1, l11 1, l3 1, t-terpeny-i-terpenoidy 1);
--   * test_preparation_sessions: 10 строк в 8 legacy-тестах.
-- Архивация НЕ удаляет ни строки tests, ни связи, ни попытки/подготовку: меняются
-- только tests.is_published=false и tests.archived_at=now(). История попыток
-- (GET /tests/attempts) читает test_attempts join tests без фильтра публикации —
-- попытки остаются видны; legacy исчезает из каталога (он и так скрыт кодом) и
-- перестаёт открываться как опубликованный тест.
--
-- ВАРИАНТ A (код, уже сделан в этом же pack-317: catalog-dedupe.ts +
-- test/catalog-dedupe-legacy.test.js) закрывает видимые дубли без изменения
-- данных. Этот файл — ВАРИАНТ B (данные): применяет координатор ТОЛЬКО после
-- слова владельца.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. Файл обёрнут в begin … rollback; — при применении
-- заменить последний rollback на commit. Прод-БД в рамках pack-317 не менялась.
-- Идемпотентность: guard допускает 23 (первый прогон) и 0 (уже применено);
-- update трогает только is_published=true и archived_at is null.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. БЭКАП (до любых изменений). Полный снимок 23 архивируемых строк tests —
--    основа точного отката (is_published, archived_at, order_index и пр.).
--    Ожидается: CREATE TABLE / SELECT 23. RLS + revoke как в
--    20261224draft_unlink_archived_test_questions.sql:82-83.
-- -----------------------------------------------------------------------------
create table if not exists public._backup_tests_legacy_chem_317 as
select t.*,
       now() as backed_up_at
  from public.tests t
 where t.source_key like 'chem-archive:%'
   and t.is_published
   and t.archived_at is null;

alter table public._backup_tests_legacy_chem_317 enable row level security;
revoke all on public._backup_tests_legacy_chem_317 from anon, authenticated;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 1 (только чтение): общие числа.
-- Ожидается: legacy_live = 23, twins_live = 23, legacy_missing_twin = 0,
-- legacy_not_live = 0, attempts_on_legacy = 4, prep_results = 17, prep_sessions = 10,
-- assignments_on_legacy = 0.
-- -----------------------------------------------------------------------------
select (select count(*)::int from public.tests where source_key like 'chem-archive:%' and is_published and archived_at is null) as legacy_live,
       (select count(*)::int from public.tests where source_key like 'portal_mc_test:chem-archive-%' and is_published and archived_at is null) as twins_live,
       (select count(*)::int from public.tests where source_key like 'chem-archive:%' and not is_published) as legacy_not_live,
       (select count(*)::int from public.test_attempts ta where ta.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as attempts_on_legacy,
       (select count(*)::int from public.test_preparation_results r where r.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as prep_results,
       (select count(*)::int from public.test_preparation_sessions s where s.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as prep_sessions,
       (select count(*)::int from public.test_assignments a where a.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as assignments_on_legacy;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 2 (только чтение): сверка по каждому из 23 legacy-тестов выгрузки.
-- Ожидается 23 строки, ok = true у всех: ключ и id на месте, is_published=true,
-- archived_at is null, и у каждого есть живой близнец portal_mc_test:chem-archive-<X>.
-- Строка с ok = false => БД разошлась с выгрузкой: остановиться (guard ниже тоже
-- остановит, если legacy_live <> 23).
-- -----------------------------------------------------------------------------
with expected(id, source_key, twin_key, title) as (values
  ('5b49b297-87ba-41bc-9e11-a6ad8f29729a'::uuid, 'chem-archive:l1', 'portal_mc_test:chem-archive-l1', 'Архив заданий · Занятие 1. Классификация, номенклатура и изомерия'),
  ('cf469659-4570-4af8-92ff-216ce0975cdc'::uuid, 'chem-archive:l10', 'portal_mc_test:chem-archive-l10', 'Архив заданий · Занятие 10. Галогенпроизводные'),
  ('e8b03ce0-ddcb-4148-be9b-b8d8a92df3f5'::uuid, 'chem-archive:l11', 'portal_mc_test:chem-archive-l11', 'Архив заданий · Занятие 11. Спирты, фенолы, простые эфиры'),
  ('80d02fd1-c50d-47c3-a352-8cbe86b3517a'::uuid, 'chem-archive:l14', 'portal_mc_test:chem-archive-l14', 'Архив заданий · Занятие 14. Альдегиды и кетоны'),
  ('1fe7559b-e8ea-4401-b6bd-693806a9d94d'::uuid, 'chem-archive:l15', 'portal_mc_test:chem-archive-l15', 'Архив заданий · Занятие 15. Карбоновые кислоты и их производные'),
  ('09b6a460-7b90-4f7e-b825-afbb7ee37a2b'::uuid, 'chem-archive:l2', 'portal_mc_test:chem-archive-l2', 'Архив заданий · Занятие 2. Пространственная изомерия'),
  ('e747ba6c-af78-4bc6-bc92-8524e87b0e5a'::uuid, 'chem-archive:l3', 'portal_mc_test:chem-archive-l3', 'Архив заданий · Занятие 3. Химическая связь и электронные эффекты'),
  ('d7071c26-9278-4234-b753-ea4c96bebf15'::uuid, 'chem-archive:l4', 'portal_mc_test:chem-archive-l4', 'Архив заданий · Занятие 4. Кислотные и основные свойства'),
  ('73fad202-1d2a-4c6e-a406-fc4fd47cb526'::uuid, 'chem-archive:l6', 'portal_mc_test:chem-archive-l6', 'Архив заданий · Занятие 6. Спектральные методы'),
  ('5ced054f-394c-40c2-a6a0-a500bda93be5'::uuid, 'chem-archive:l7', 'portal_mc_test:chem-archive-l7', 'Архив заданий · Занятие 7. Углеводороды'),
  ('39393303-0bda-458f-8a7d-a734ddfc77c6'::uuid, 'chem-archive:l8', 'portal_mc_test:chem-archive-l8', 'Архив заданий · Занятие 8. Арены'),
  ('1f7ee8a7-7796-4f10-bf3f-da7eee6678b2'::uuid, 'chem-archive:t-alkaloidy', 'portal_mc_test:chem-archive-t-alkaloidy', 'Архив заданий · Алкалоиды'),
  ('35497f1c-f440-48e9-bbfd-442c9c69a812'::uuid, 'chem-archive:t-aminy-i-azokrasiteli', 'portal_mc_test:chem-archive-t-aminy-i-azokrasiteli', 'Архив заданий · Амины и азокрасители'),
  ('e412d50a-b83b-4f86-99d3-a6739d273a2c'::uuid, 'chem-archive:t-dikarbonovye-kisloty', 'portal_mc_test:chem-archive-t-dikarbonovye-kisloty', 'Архив заданий · Дикарбоновые кислоты'),
  ('1532ac63-1ee9-456a-8c27-c6bb48101630'::uuid, 'chem-archive:t-geterotsikly', 'portal_mc_test:chem-archive-t-geterotsikly', 'Архив заданий · Гетероциклы'),
  ('4e44548d-2b10-4bbc-b4fa-e1608804b0b2'::uuid, 'chem-archive:t-kachestvennye-reaktsii', 'portal_mc_test:chem-archive-t-kachestvennye-reaktsii', 'Архив заданий · Качественные реакции'),
  ('06f2d474-614b-4ffd-82ee-dc654ec50c13'::uuid, 'chem-archive:t-lipidy', 'portal_mc_test:chem-archive-t-lipidy', 'Архив заданий · Липиды'),
  ('0640fa39-6beb-421c-93e1-f4aa36a4ff06'::uuid, 'chem-archive:t-nukleinovye-kisloty-i-nukleotidy', 'portal_mc_test:chem-archive-t-nukleinovye-kisloty-i-nukleotidy', 'Архив заданий · Нуклеиновые кислоты и нуклеотиды'),
  ('ebba0531-9231-4e6e-b777-364fa224296a'::uuid, 'chem-archive:t-prochie-razdely', 'portal_mc_test:chem-archive-t-prochie-razdely', 'Архив заданий · Прочие разделы'),
  ('3e0c05d6-54f8-47c1-b64e-2bc273b93e9e'::uuid, 'chem-archive:t-sintez-lekarstvennyh-veschestv', 'portal_mc_test:chem-archive-t-sintez-lekarstvennyh-veschestv', 'Архив заданий · Синтез лекарственных веществ'),
  ('54eec9f9-5345-4386-902f-f89ca091bb4d'::uuid, 'chem-archive:t-steroidy', 'portal_mc_test:chem-archive-t-steroidy', 'Архив заданий · Стероиды'),
  ('99120b0c-9f05-4097-8e41-dbef376c74fa'::uuid, 'chem-archive:t-terpeny-i-terpenoidy', 'portal_mc_test:chem-archive-t-terpeny-i-terpenoidy', 'Архив заданий · Терпены и терпеноиды'),
  ('595963a9-b11d-4fcb-945a-4ebc6dd0a8f8'::uuid, 'chem-archive:t-uglevody', 'portal_mc_test:chem-archive-t-uglevody', 'Архив заданий · Углеводы')
),
twin as (
  select e.id,
         (select count(*)::int from public.tests n
           where n.source_key = e.twin_key and n.is_published and n.archived_at is null) as twins_live
    from expected e
)
select e.source_key,
       e.id,
       t.title is not distinct from e.title                                   as title_ok,
       t.is_published                                                         as is_published,
       t.archived_at is null                                                  as not_archived,
       w.twins_live,
       coalesce(t.source_key = e.source_key and t.is_published and t.archived_at is null and w.twins_live = 1, false) as ok,
       t.created_at
  from expected e
  left join public.tests t on t.id = e.id
  left join twin w on w.id = e.id
 order by e.source_key;

-- -----------------------------------------------------------------------------
-- PREFLIGHT 3: guard. 23 — первый прогон; 0 — миграция уже применена (update
-- ниже обновит 0 строк). Любое другое число или legacy без близнеца — остановка
-- ДО update с точным сообщением.
-- -----------------------------------------------------------------------------
do $$
declare
  n_legacy int;
  n_twins int;
  n_missing int;
begin
  select count(*)::int into n_legacy
    from public.tests
   where source_key like 'chem-archive:%' and is_published and archived_at is null;
  select count(*)::int into n_twins
    from public.tests
   where source_key like 'portal_mc_test:chem-archive-%' and is_published and archived_at is null;
  select count(*)::int into n_missing
    from public.tests t
   where t.source_key like 'chem-archive:%' and t.is_published and t.archived_at is null
     and not exists (
       select 1 from public.tests n
        where n.source_key = 'portal_mc_test:chem-archive-' || substr(t.source_key, length('chem-archive:') + 1)
          and n.is_published and n.archived_at is null
     );

  if n_legacy = 0 then
    raise notice 'pack-317: живых legacy chem-archive:% нет — миграция уже применена или legacy уже архивированы';
  elsif n_legacy <> 23 or n_twins <> 23 or n_missing <> 0 then
    raise exception 'pack-317: ожидалось 23 живых legacy chem-archive:* и 23 близнеца portal_mc_test:chem-archive-* без пропусков; найдено legacy=%, twins=%, legacy без близнеца=% — остановка до UPDATE', n_legacy, n_twins, n_missing;
  end if;
end $$;

-- -----------------------------------------------------------------------------
-- 1. UPDATE: снять публикацию и пометить архивом 23 legacy-теста из бэкапа.
-- Ожидаемый rowCount: UPDATE 23 (при повторном прогоне — UPDATE 0).
-- Прочие поля (title, subject_id, order_index, source_key) не трогаем; строки
-- не удаляем — на них ссылаются test_attempts (4) и подготовка (17 + 10).
-- -----------------------------------------------------------------------------
update public.tests t
   set is_published = false,
       archived_at = now()
  from public._backup_tests_legacy_chem_317 b
 where b.id = t.id
   and t.is_published
   and t.archived_at is null;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 1: контрольные числа.
-- Ожидается: legacy_live = 0, legacy_not_live = 23, twins_live = 23,
-- attempts_on_legacy = 4, prep_results = 17, prep_sessions = 10,
-- links_legacy_total = 1322 (test_questions legacy + новых; связи не тронуты).
-- -----------------------------------------------------------------------------
select (select count(*)::int from public.tests where source_key like 'chem-archive:%' and is_published and archived_at is null) as legacy_live,
       (select count(*)::int from public.tests where source_key like 'chem-archive:%' and not is_published) as legacy_not_live,
       (select count(*)::int from public.tests where source_key like 'portal_mc_test:chem-archive-%' and is_published and archived_at is null) as twins_live,
       (select count(*)::int from public.test_attempts ta where ta.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as attempts_on_legacy,
       (select count(*)::int from public.test_preparation_results r where r.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as prep_results,
       (select count(*)::int from public.test_preparation_sessions s where s.test_id in (select id from public.tests where source_key like 'chem-archive:%')) as prep_sessions,
       (select count(*)::int from public.test_questions tq where tq.test_id in (select id from public.tests where source_key like 'chem-archive:%' or source_key like 'portal_mc_test:chem-archive-%')) as links_legacy_total;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 2: сверка по бэкапу — все 23 строки архивированы, новая карточка
-- каждого банка жива и опубликована.
-- Ожидается: archived_rows = 23, twins_live = 23, twin_links_live > 0 у всех.
-- -----------------------------------------------------------------------------
with archived as (
  select b.id, b.source_key, b.title, b.is_published as was_published, b.archived_at as was_archived_at
    from public._backup_tests_legacy_chem_317 b
)
select a.source_key,
       a.title,
       (select t.is_published from public.tests t where t.id = a.id) as now_published,
       (select t.archived_at is not null from public.tests t where t.id = a.id) as now_archived,
       (select count(*)::int from public.test_questions tq join public.questions q on q.id = tq.question_id
         where tq.test_id = a.id and q.is_published and q.archived_at is null) as legacy_links_live,
       (select count(*)::int from public.test_questions tq join public.questions q on q.id = tq.question_id
         where tq.test_id = n.id and q.is_published and q.archived_at is null) as twin_links_live
  from archived a
  join public.tests n on n.source_key = 'portal_mc_test:chem-archive-' || substr(a.source_key, length('chem-archive:') + 1)
 order by a.source_key;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT 3: связи, вопросы и попытки не тронуты.
-- Ожидается: questions_total/archived_questions — как до миграции,
-- attempts_legacy = 4 (единственный DML файла — update 23 строк tests).
-- -----------------------------------------------------------------------------
select (select count(*)::int from public.questions) as questions_total,
       (select count(*)::int from public.questions where archived_at is not null) as archived_questions,
       (select count(*)::int from public.test_questions) as total_links,
       (select count(*)::int from public.test_attempts) as total_attempts;

rollback;

-- =============================================================================
-- ROLLBACK (как вернуть; в этом файле не выполняется — файл заканчивается
-- rollback, прод-БД не менялась).
--
-- 1) Основной путь — точно из бэкап-таблицы (она остаётся в БД после commit):
--      begin;
--      update public.tests t
--         set is_published = b.is_published,
--             archived_at  = b.archived_at
--        from public._backup_tests_legacy_chem_317 b
--       where b.id = t.id
--         and (t.is_published <> b.is_published or t.archived_at is distinct from b.archived_at);
--      -- ожидается UPDATE 23 (у всех было is_published = true, archived_at is null)
--      select count(*) as legacy_live_restored from public.tests
--       where source_key like 'chem-archive:%' and is_published and archived_at is null; -- ожидается 23
--      commit;
--    После успешного отката бэкап-таблицу можно удалить
--    (drop table public._backup_tests_legacy_chem_317;) — отдельным шагом, не раньше сверки.
--
-- 2) Если бэкап-таблицы нет — откат по списку 23 id (он же в PREFLIGHT 2):
--      update public.tests
--         set is_published = true, archived_at = null
--       where source_key like 'chem-archive:%' and not is_published;
--      -- ожидается UPDATE 23; archived_at до миграции был null у всех 23.
--    Внимание: этот путь вернёт is_published=true и тем legacy-строкам, что
--    были сняты с публикации вручную после миграции, — поэтому основной путь 1.
--
-- 3) test_attempts, test_preparation_*, test_questions, questions не менялись —
--    откат их не требует.
-- 4) Откат варианта A (кода) — реверс коммита catalog-dedupe.ts: после него
--    legacy-карточки вернутся в каталог (2 пары дублей у l4/l10 и 14 пар со
--    старой карточкой вместо новой). Данные при этом не меняются.
-- =============================================================================
