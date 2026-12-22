-- =============================================================================
-- ПРИМЕНЕНО 2026-12-22 координатором (pack-275 / волна 29): dry-run rollback → postflight fixed=1 (questions), fixed=1 (master, items=816); commit → те же числа.
-- CHEM-q027-REIMPORT: переимпорт неопубликованной строки chem-part1-t3_8-q027
-- по эталону data/chemistry/part1-collection-2026-11.json (тема 3.8 «Альдегиды
-- и кетоны», number = 53: 5 вариантов, ключ «2 5», answerIndexes [2,5]) и правка
-- мастер-документа chemistry_master_documents (версия 2026-11-24-v3-textlayer,
-- item_key = dvgmu-2016-p1-3.8-53): в answer/answer_index был только вариант 2,
-- без второго верного (5).
--
-- Почему это не «правка answer», а переимпорт: у строки
-- chem-part1-t3_8-q027 текст задания уже от 3.8:53 («Продукты реакции
-- альдольного присоединения»), а options/answer остались от 3.8:27 (ИК-области
-- «1000-1300 … 3100-3600», answer = '1600-1800'). См.
-- docs/CHEM-3.8-53-AUDIT-2026-12-21.md §3 (последний пункт) и §6 п.1–2.
-- Отчёт по этой правке: docs/CHEM-q027-REIMPORT-2026-12-22.md
--
-- Что делает файл:
--   1) public.questions (chem-part1-t3_8-q027, is_published = false):
--      options приводятся к формату семейства chem-part1 — {id: a..e, label,
--      correct} (так их пишет tools/chem/import_chemistry_to_db.mjs:120-129),
--      correct = true у вариантов 2 и 5; answer — тексты верных вариантов через
--      «, » — ровно как у опубликованного близнеца dvgmu-2016-p1-3.8:53
--      (тот же вопрос, эталон тот же, строка уже сверена со сканом).
--      Отдельной колонки correct в public.questions нет — флаг живёт внутри
--      options[].correct, а resolveCorrectIndexes (integrations/cloudflare-api/
--      src/question-format.js:235-242) читает именно эти флаги, поэтому answer
--      остаётся только текстом для показа.
--   2) chemistry_master_documents, позиция dvgmu-2016-p1-3.8-53:
--      answer = оба верных (те же два текста), answer_indexes = [2,5],
--      answer_index = null — как у многовариантных 3.8-50 / 3.8-51 в том же
--      документе (у них answer_index пустой, индексы в answer_indexes).
--      Клиент каталога (/tests → «Химия») берёт answer_indexes и подсвечивает
--      варианты с номерами из массива (src/components/tests-hub/catalog/
--      ChemistryBank.tsx:110-116).
--
-- Guards:
--   * строка questions обновится, только если она всё ещё НЕ опубликована,
--     с текстом 3.8:53 и СТАРЫМИ options/answer (old_answer/old_options ниже,
--     снимок SELECT 2026-12-22). Если её успели поправить иначе — не трогаем,
--     расхождение видно в PREFLIGHT/POSTFLIGHT (конфликт/other);
--   * позиция мастер-документа ищется по item_key (не по индексу), а UPDATE
--     срабатывает, только пока answer = 'CH₃CH₂CH(OH)CH₂COCH₃',
--     answer_indexes = null и answer_index = 2.
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции.
-- В конце стоит `rollback;` — заменить на `commit;` только если POSTFLIGHT
-- совпал с ожидаемым (числа в комментариях к каждому SELECT).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. Эталон: old (снимок SELECT 2026-12-22) -> new (JSON 3.8:53 + близнец БД)
-- -----------------------------------------------------------------------------
create temp table _chem_q027_fix (
  source_key  text primary key,
  old_text    text not null,
  old_answer  text not null,
  old_options jsonb not null,
  new_answer  text not null,
  new_options jsonb not null
);

insert into _chem_q027_fix (source_key, old_text, old_answer, old_options, new_answer, new_options) values (
  'chem-part1-t3_8-q027',
  'Продукты реакции альдольного присоединения',
  '1600-1800',
  $old$[{"key": "1", "label": "1000-1300"}, {"key": "2", "label": "1600-1800"}, {"key": "3", "label": "2000-2200"}, {"key": "4", "label": "2700-3100"}, {"key": "5", "label": "3100-3600"}]$old$::jsonb,
  'CH₃CH₂CH(OH)CH₂COCH₃, CH₃CH(OH)CH(CH₃)CH=O',
  $new$[{"id": "a", "label": "HOCH₂CH(OH)CH₂OH", "correct": false}, {"id": "b", "label": "CH₃CH₂CH(OH)CH₂COCH₃", "correct": true}, {"id": "c", "label": "CH₃CH(OH)CH₂CH₂CH=O", "correct": false}, {"id": "d", "label": "CH₃CH(CH₃)CH(OH)CH=O", "correct": false}, {"id": "e", "label": "CH₃CH(OH)CH(CH₃)CH=O", "correct": true}]$new$::jsonb
);

-- -----------------------------------------------------------------------------
-- 1. PREFLIGHT (select) — до UPDATE
-- -----------------------------------------------------------------------------
-- Ожидается: total=1, to_fix=1, already_new=0, missing=0,
--            published_conflict=0, conflicts=0.
select
  count(*) as total,
  count(*) filter (where q.id is not null
                     and q.is_published = false
                     and q.text = b.old_text
                     and q.answer = b.old_answer
                     and q.options = b.old_options) as to_fix,
  count(*) filter (where q.id is not null
                     and q.answer = b.new_answer
                     and q.options = b.new_options) as already_new,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null and q.is_published = true) as published_conflict,
  count(*) filter (where q.id is not null
                     and not (q.is_published = false
                              and q.text = b.old_text
                              and q.answer = b.old_answer
                              and q.options = b.old_options)
                     and not (q.answer = b.new_answer and q.options = b.new_options)) as conflicts
from _chem_q027_fix b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается: found=1, to_fix=1, already_new=0, conflicts=0, docs=1.
with target as (
  select d.id as doc_id,
         (e.ord - 1) as idx,
         e.item->>'answer' as answer,
         coalesce(e.item->'answer_indexes', 'null'::jsonb) as answer_indexes,
         e.item->>'answer_index' as answer_index
    from public.chemistry_master_documents d,
         lateral jsonb_array_elements(d.content) with ordinality as e(item, ord)
   where d.id = 'f3667ba3-517a-4226-a27a-038910eff74f'::uuid
     and d.version = '2026-11-24-v3-textlayer'
     and e.item->>'item_key' = 'dvgmu-2016-p1-3.8-53'
)
select
  count(*) as found,
  count(*) filter (where answer = 'CH₃CH₂CH(OH)CH₂COCH₃'
                     and answer_indexes = 'null'::jsonb
                     and answer_index = '2') as to_fix,
  count(*) filter (where answer_indexes = '[2, 5]'::jsonb) as already_new,
  count(*) filter (where not (answer = 'CH₃CH₂CH(OH)CH₂COCH₃'
                                and answer_indexes = 'null'::jsonb
                                and answer_index = '2')
                     and not (answer_indexes = '[2, 5]'::jsonb)) as conflicts,
  count(distinct doc_id) as docs
from target;

-- -----------------------------------------------------------------------------
-- 2a. APPLY: строка chem-part1 (options + answer из эталона 3.8:53)
-- -----------------------------------------------------------------------------
update public.questions q
   set options = b.new_options,
       answer  = b.new_answer
  from _chem_q027_fix b
 where q.source_key = b.source_key
   and q.is_published = false
   and q.text = b.old_text
   and q.answer = b.old_answer
   and q.options = b.old_options
   and (q.options is distinct from b.new_options or q.answer is distinct from b.new_answer);

-- -----------------------------------------------------------------------------
-- 2b. APPLY: мастер-документ, позиция dvgmu-2016-p1-3.8-53
--     (индекс ищется по item_key; правятся три поля одной позиции)
-- -----------------------------------------------------------------------------
update public.chemistry_master_documents d
   set content = jsonb_set(
                   jsonb_set(
                     jsonb_set(
                       d.content,
                       array[t.idx::text, 'answer'],
                       to_jsonb('CH₃CH₂CH(OH)CH₂COCH₃, CH₃CH(OH)CH(CH₃)CH=O'::text),
                       false
                     ),
                     array[t.idx::text, 'answer_indexes'],
                     '[2, 5]'::jsonb,
                     false
                   ),
                   array[t.idx::text, 'answer_index'],
                   'null'::jsonb,
                   false
                 ),
       updated_at = now()
  from (
    select d2.id as doc_id, (e.ord - 1) as idx
      from public.chemistry_master_documents d2,
           lateral jsonb_array_elements(d2.content) with ordinality as e(item, ord)
     where d2.id = 'f3667ba3-517a-4226-a27a-038910eff74f'::uuid
       and d2.version = '2026-11-24-v3-textlayer'
       and e.item->>'item_key' = 'dvgmu-2016-p1-3.8-53'
       and e.item->>'answer' = 'CH₃CH₂CH(OH)CH₂COCH₃'
       and coalesce(e.item->'answer_indexes', 'null'::jsonb) = 'null'::jsonb
       and e.item->>'answer_index' = '2'
  ) t
 where d.id = t.doc_id;

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (select) — сверить с ожидаемым до commit
-- -----------------------------------------------------------------------------
-- Ожидается: total=1, fixed=1, still_old=0, missing=0, other=0,
--            correct_flags=2.
select
  count(*) as total,
  count(*) filter (where q.id is not null
                     and q.answer = b.new_answer
                     and q.options = b.new_options) as fixed,
  count(*) filter (where q.id is not null
                     and q.answer = b.old_answer
                     and q.options = b.old_options) as still_old,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.answer = b.new_answer and q.options = b.new_options)
                     and not (q.answer = b.old_answer and q.options = b.old_options)) as other,
  max((select count(*) from jsonb_array_elements(q.options) o where o->>'correct' = 'true')) as correct_flags
from _chem_q027_fix b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается: found=1, fixed=1, still_old=0, other=0, docs=1, items=816.
with target as (
  select d.id as doc_id,
         jsonb_array_length(d.content) as items,
         e.item->>'answer' as answer,
         e.item->'answer_indexes' as answer_indexes,
         e.item->'answer_index' as answer_index
    from public.chemistry_master_documents d,
         lateral jsonb_array_elements(d.content) with ordinality as e(item, ord)
   where d.id = 'f3667ba3-517a-4226-a27a-038910eff74f'::uuid
     and e.item->>'item_key' = 'dvgmu-2016-p1-3.8-53'
)
select
  count(*) as found,
  count(*) filter (where answer = 'CH₃CH₂CH(OH)CH₂COCH₃, CH₃CH(OH)CH(CH₃)CH=O'
                     and answer_indexes = '[2, 5]'::jsonb
                     and answer_index = 'null') as fixed,
  count(*) filter (where answer = 'CH₃CH₂CH(OH)CH₂COCH₃'
                     and answer_index = '2') as still_old,
  count(*) filter (where not (answer_indexes = '[2, 5]'::jsonb)) as other,
  count(distinct doc_id) as docs,
  max(items) as items
from target;

drop table _chem_q027_fix;

rollback;
