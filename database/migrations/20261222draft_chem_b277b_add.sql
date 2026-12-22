-- =============================================================================
-- B-277b / pack-254 (волна 26): химия 3.4, 3.10–3.13 — добрать в черновик
-- chem-part1 задания сборника, которых в нём нет (16 mcq/open).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ. В конце файла rollback; — заменить на commit; только
-- после ревью и сверки preflight/postflight.
--
-- Что и откуда:
--   * источник задания: data/chemistry/part1-collection-2026-11.json (темы
--     3.4, 3.10–3.13), ключи — docs/methodichki/metodichka-1-zadaniya/otvety.md;
--   * тексты/варианты/эталоны 1:1 совпадают с боевой копией того же задания
--     в public.questions (dvgmu-2016-p1-<тема>:<номер>, 14 опубликованы,
--     3.13:27 и 3.13:59 заархивированы как дубли; 3.10:32/3.10:48/3.13:27 —
--     ответы, исправленные по химии и зафиксированные в
--     docs/CHEM-SITE-ANSWERS-2026-12-12.md);
--   * те 13 прочих mcq/open, что «пропали» из chem-part1, в БД есть —
--     они заархивированы (archived_at 2026-12-13) и не трогаются;
--   * 67 заданий «Установите соответствие» (kind=match) в chem-part1 не
--     импортировались (manifest.json skippedMatch=207), но все 67 уже есть
--     в БД как type=matching (dvgmu-2016-p1) — этот файл их не добавляет.
--
-- Идемпотентность: insert ... where not exists по (subject_id, source_key)
-- и по паре text+options среди живых строк chem-part1 + on conflict do nothing.
-- Колонки: information_schema.columns / образец chem-part1-t3_10-q001.
-- =============================================================================

begin;

create temp table _chem_b277b_add (
  source_key  text primary key,
  topic_id    uuid not null,
  qtype       text not null,
  text        text not null,
  options     jsonb not null,
  answer      text not null,
  explanation text,
  media       jsonb not null default '[]'::jsonb
) on commit drop;

insert into _chem_b277b_add (source_key, topic_id, qtype, text, options, answer, explanation, media) values
  ('chem-part1-t3_4-q051', 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid, 'mcq', 'В условиях взаимодействия веществ C₆H₅-CH₂-CH₃ + Br₂ (hν) реакция протекает по механизму', '[{"id":"a","label":"электрофильное замещение","correct":false},{"id":"b","label":"радикальное замещение","correct":false},{"id":"c","label":"радикальное присоединение","correct":true},{"id":"d","label":"электрофильное присоединение","correct":false},{"id":"e","label":"нуклеофильное замещение","correct":false}]'::jsonb, 'радикальное присоединение', null, '[]'::jsonb),
  ('chem-part1-t3_4-q052', 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid, 'mcq', 'В условиях взаимодействия исходных веществ преимущественно образуется продукт: (CH₃)₂CH-CHCl-CH₃ + NaOH(водн.)', '[{"id":"a","label":"2-метилбутен-2","correct":false},{"id":"b","label":"2-бутанол","correct":false},{"id":"c","label":"3-метилбутен-1","correct":true},{"id":"d","label":"2-метилбутен-1","correct":false},{"id":"e","label":"3- метилбутанол-2","correct":false}]'::jsonb, '3-метилбутен-1', null, '[]'::jsonb),
  ('chem-part1-t3_4-q053', 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid, 'mcq', 'Автор правила «В большинстве реакций дегидрогалогенирования атом водорода отщепляется от соседнего наименее гидрогенизированного атома углерода»', '[{"id":"a","label":"Марковников","correct":true},{"id":"b","label":"Гриньяр","correct":false},{"id":"c","label":"Коновалов","correct":false},{"id":"d","label":"Зайцев","correct":false},{"id":"e","label":"Зинин","correct":false}]'::jsonb, 'Марковников', null, '[]'::jsonb),
  ('chem-part1-t3_4-q054', 'e2cadc51-ec36-496e-be85-4393b46f2b84'::uuid, 'mcq', 'Этиленхлорид', '[{"id":"a","label":"CH₂=CH-Cl","correct":true},{"id":"b","label":"CH₃Cl","correct":false},{"id":"c","label":"Cl-CH=CH-CH₃","correct":false},{"id":"d","label":"CH₃-CH₂-Cl","correct":false},{"id":"e","label":"Cl-CH₂-CH₂-Cl","correct":false}]'::jsonb, 'CH₂=CH-Cl', null, '[]'::jsonb),
  ('chem-part1-t3_10-q037', '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid, 'mcq', 'Укажите ряд последовательности возрастания кислотных свойств соединений:', '[{"id":"a","label":"бензойная кислота","correct":true},{"id":"b","label":"салициловая кислота","correct":true},{"id":"c","label":"п-толуиловая кислота","correct":true}]'::jsonb, '312', 'pKa: п-толуиловая 4,37; бензойная 4,21; салициловая 2,98. Самая сильная — салициловая: внутримолекулярная водородная связь O–H…O=C стабилизирует анион. Итог: п-толуиловая → бензойная → салициловая (3 → 1 → 2).', '[]'::jsonb),
  ('chem-part1-t3_10-q038', '490efbef-b4d3-48e6-a111-f6c36173326d'::uuid, 'mcq', 'Название продукта гидролиза соединения CH₃COCH₂CN', '[{"id":"a","label":"3-гидроксибутановая кислота","correct":false},{"id":"b","label":"3-оксобутановая кислота","correct":true},{"id":"c","label":"оксобутандиовая кислота","correct":false},{"id":"d","label":"1-аминобутанон-2","correct":false},{"id":"e","label":"2-оксопропановая кислота","correct":false}]'::jsonb, '3-оксобутановая кислота', null, '[]'::jsonb),
  ('chem-part1-t3_11-q028', '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid, 'mcq', 'Ароматическое соединение', '[{"id":"a","label":"тетрагидрофуран","correct":false},{"id":"b","label":"тиофен","correct":false},{"id":"c","label":"дигидрофуран","correct":true},{"id":"d","label":"пирролин","correct":false},{"id":"e","label":"декалин","correct":false}]'::jsonb, 'дигидрофуран', null, '[]'::jsonb),
  ('chem-part1-t3_11-q029', '1e3393f2-ee24-4a8e-b840-2753b0f145f3'::uuid, 'open', 'Название гетероцикла, входящего в состав конденсированной ароматической системы — индол …', '[]'::jsonb, 'пиррол', 'Индол — бензпиррол: пятичленный азотистый цикл, конденсированный с бензольным кольцом. Гетероциклическая часть индола — пиррол. Ключ сборника (стр. 121, ответ 18 темы 3.11): «пиррол».', '[]'::jsonb),
  ('chem-part1-t3_12-q036', '944e810b-841a-466d-8153-ef1be1b17a02'::uuid, 'open', 'Фамилия учёного, осуществившего синтез барбитуровой кислоты из мочевины и малонового эфира …', '[]'::jsonb, 'Байер', 'Барбитуровую кислоту синтезировали конденсацией мочевины с малоновым эфиром (диэтилмалонатом) с отщеплением спирта; автором этого синтеза был Адольф фон Байер. Ключ сборника (стр. 121, ответ 27 темы 3.12): «Байер».', '[]'::jsonb),
  ('chem-part1-t3_13-q041', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Теофиллин, кофеин и теобромин содержат структуру', '[{"id":"a","label":"гипоксантина","correct":false},{"id":"b","label":"ксантина","correct":true},{"id":"c","label":"аденина","correct":false},{"id":"d","label":"гуанина","correct":false},{"id":"e","label":"формальдегида","correct":false}]'::jsonb, 'ксантина', null, '[]'::jsonb),
  ('chem-part1-t3_13-q042', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Для мочевой кислоты возможны таутомерии', '[{"id":"a","label":"амино-иминная","correct":false},{"id":"b","label":"лактам-лактимная","correct":true},{"id":"c","label":"кето-енольная","correct":false},{"id":"d","label":"азольная","correct":false},{"id":"e","label":"цикло-оксо","correct":false}]'::jsonb, 'лактам-лактимная', null, '[]'::jsonb),
  ('chem-part1-t3_13-q043', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Функциональный анализ в молекуле морфина можно провести с помощью', '[{"id":"a","label":"реакции Вагнера","correct":true},{"id":"b","label":"раствора K₂Cr₂O₇","correct":true},{"id":"c","label":"пикриновой кислоты","correct":true},{"id":"d","label":"раствора хлорида железа","correct":true},{"id":"e","label":"танина","correct":true}]'::jsonb, '1,2,3,4,5', null, '[]'::jsonb),
  ('chem-part1-t3_13-q044', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Алкалоид резерпин содержит (структура — на рисунке)', '[{"id":"a","label":"простые эфирные связи","correct":true},{"id":"b","label":"сложноэфирные связи","correct":true},{"id":"c","label":"остаток галловой кислоты","correct":true},{"id":"d","label":"бензимидазольный фрагмент","correct":true},{"id":"e","label":"ядро пиперидина","correct":false}]'::jsonb, '1,2,3,4', null, '[{"url":"library/chem-methodichka/m1-p110-t55.webp","kind":"figure","label":"Вопрос 55 (резерпин)"}]'::jsonb),
  ('chem-part1-t3_13-q045', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Группа алкалоидов, определяемая мурексидной пробой', '[{"id":"a","label":"тропановые алкалоиды","correct":false},{"id":"b","label":"алкалоиды пиридина","correct":false},{"id":"c","label":"алкалоиды ксантина","correct":true},{"id":"d","label":"алкалоиды изохинолина","correct":false},{"id":"e","label":"алкалоиды хинолина","correct":false}]'::jsonb, 'алкалоиды ксантина', null, '[]'::jsonb),
  ('chem-part1-t3_13-q046', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Алкалоид, определяемый таллейохинной пробой', '[{"id":"a","label":"атропин","correct":false},{"id":"b","label":"папаверин","correct":false},{"id":"c","label":"хинин","correct":true},{"id":"d","label":"кодеин","correct":false},{"id":"e","label":"кофеин","correct":false}]'::jsonb, 'хинин', null, '[]'::jsonb),
  ('chem-part1-t3_13-q047', '4f97a787-7534-4393-aab9-5dddd0923860'::uuid, 'mcq', 'Алкалоид, определяемый мурексидной пробой', '[{"id":"a","label":"атропин","correct":false},{"id":"b","label":"папаверин","correct":false},{"id":"c","label":"хинин","correct":false},{"id":"d","label":"кодеин","correct":false},{"id":"e","label":"кофеин","correct":true}]'::jsonb, 'кофеин', null, '[]'::jsonb);

-- -----------------------------------------------------------------------------
-- PREFLIGHT (только чтение): ожидается total=16; already_exists=0;
-- content_duplicates=0; bad_topic=0; bad_type=0.
-- (text_key не годится для дедупа: у 3.10:32 и 3.11:10 стем совпадает с
--  соседними заданиями-порядками, различаются только options — сравниваем
--  text + options.)
-- -----------------------------------------------------------------------------
select count(*)::int                                             as total,
       count(*) filter (where exists (
         select 1 from public.questions q
          where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
            and q.source_key = b.source_key))::int                as already_exists,
       count(*) filter (where exists (
         select 1 from public.questions q
          where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
            and q.source_key like 'chem-part1-%'
            and q.archived_at is null
            and q.text = b.text
            and q.options = b.options))::int                      as content_duplicates,
       count(*) filter (where not exists (
         select 1 from public.topics t
          where t.id = b.topic_id
            and t.module_id = '3dfb946f-6b80-4b76-8755-7c858d6f7538'::uuid))::int       as bad_topic,
       count(*) filter (where b.qtype not in ('mcq','open'))::int  as bad_type
  from _chem_b277b_add b;

-- INSERT: только новые source_key, без дублей text+options среди живых строк chem-part1
insert into public.questions
  (subject_id, module_id, topic_id, type, text, options, answer,
   is_published, source, source_key, answer_status, explanation, media, text_key)
select '67f64120-ceac-45bf-a0cf-55d07b5379cc'::uuid,
       '3dfb946f-6b80-4b76-8755-7c858d6f7538'::uuid,
       b.topic_id,
       b.qtype::public.question_type,
       b.text,
       b.options,
       b.answer,
       false,
       'import',
       b.source_key,
       'known',
       b.explanation,
       b.media,
       public.medbiohim_question_text_key(b.text)
  from _chem_b277b_add b
 where not exists (
         select 1 from public.questions q
          where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
            and q.source_key = b.source_key)
   and not exists (
         select 1 from public.questions q
          where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
            and q.source_key like 'chem-part1-%'
            and q.archived_at is null
            and q.text = b.text
            and q.options = b.options)
on conflict do nothing;

-- -----------------------------------------------------------------------------
-- POSTFLIGHT (в транзакции): ожидается present=16, live=16, is_published=0;
-- с непустым text_key=16; с непустым options у mcq=14.
-- -----------------------------------------------------------------------------
select count(*)::int                                                   as present,
       count(*) filter (where q.archived_at is null)::int              as live,
       count(*) filter (where q.is_published)::int                     as published,
       count(*) filter (where q.text_key is not null and btrim(q.text_key) <> '')::int as with_text_key,
       count(*) filter (where q.type::text = 'mcq' and jsonb_array_length(q.options) > 0)::int as mcq_with_options
  from _chem_b277b_add b
  join public.questions q
    on q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
   and q.source_key = b.source_key;

-- контрольный список (source_key | type | answer)
select q.source_key, q.type, q.answer
  from _chem_b277b_add b
  join public.questions q
    on q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
   and q.source_key = b.source_key
 order by q.source_key;

drop table _chem_b277b_add;

rollback;
