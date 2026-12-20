-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-216 / волна 22, 2026-12-21)
-- KEY-SHIFT-MCQ: у 18 mcq-строк черновика chem-part1 набор options был от
-- другого задания (у части — вместе с answer), плюс 4 сдвинутые строки
-- боевой семьи dvgmu-2016-p1 (open).
-- Аудит и доказательства: docs/CHEM-KEY-SHIFT-MCQ-2026-12-21.md
-- Источник эталона: data/chemistry/part1-collection-2026-11.json (18 mcq:
-- options + answerIndexes) и docs/methodichki/metodichka-1-zadaniya/otvety.md
-- (ключи; стр. 115–117, 121). Для 4 dvgmu-строк цель совпадает с answer
-- соответствующих заданий в JSON-исходнике.
--
-- Что правится:
--   1) 18 строк chem-part1-t* (type=mcq): options (метки вариантов заново из
--      JSON, id=a..e, correct=true у правильного) + answer (текст правильного
--      варианта). Отдельной колонки correct в public.questions нет — флаг
--      живёт внутри options[].correct, поэтому UPDATE options обновляет и его.
--   2) 4 строки dvgmu-2016-p1 (type=open): только answer (options пустой).
--
-- Guard: UPDATE трогает строку только если q.answer и q.options всё ещё
-- совпадают со снимком SELECT 2026-12-21 (old_answer/old_options). Если
-- строку уже поправили иначе — она не перезаписывается; конфликт показывает
-- PREFLIGHT/POSTFLIGHT (колонка conflicts/other).
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции; в конце
-- файла стоит `rollback;` — заменить на `commit;` только если POSTFLIGHT
-- совпал с ожидаемым (см. блоки PREFLIGHT/POSTFLIGHT).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0a. 18 mcq chem-part1: старые значения (SELECT 2026-12-21) -> новые из JSON
-- -----------------------------------------------------------------------------
create temp table _chem_mcq_options_fix (
  source_key text primary key,
  old_answer text not null,
  old_options jsonb not null,
  new_answer text not null,
  new_options jsonb not null
);

insert into _chem_mcq_options_fix (source_key, old_answer, old_options, new_answer, new_options) values
    ('chem-part1-t3_1-q024', 'Вюрца', $json$[{"key": "1","label": "Вюрца"},{"key": "2","label": "Коновалова"},{"key": "3","label": "Вагнера"},{"key": "4","label": "Зайцева"},{"key": "5","label": "Марковникова"}]$json$::jsonb, 'CₙH₂ₙ₊₂', $json$[{"id": "a","label": "CₙH₂ₙ","correct": false},{"id": "b","label": "CₙH₂ₙ₊₂","correct": true},{"id": "c","label": "CₙHₙ","correct": false},{"id": "d","label": "CₙH₂ₙ₋₂","correct": false},{"id": "e","label": "CₙH₂ₙ₋₁","correct": false}]$json$::jsonb),
    ('chem-part1-t3_1-q025', 'Вюрца', $json$[{"key": "1","label": "Вюрца"},{"key": "2","label": "Коновалова"},{"key": "3","label": "Вагнера"},{"key": "4","label": "Зайцева"},{"key": "5","label": "Марковникова"}]$json$::jsonb, 'CₙH₂ₙ', $json$[{"id": "a","label": "CₙH₂ₙ","correct": true},{"id": "b","label": "CₙH₂ₙ₊₂","correct": false},{"id": "c","label": "CₙHₙ","correct": false},{"id": "d","label": "CₙH₂ₙ₋₂","correct": false},{"id": "e","label": "CₙH₂ₙ₋₁","correct": false}]$json$::jsonb),
    ('chem-part1-t3_2-q023', 'CH₂=CH-OCH₃', $json$[{"key": "1","label": "CH₂=CH-COCH₃"},{"key": "2","label": "CH₂=CH-SO₃H"},{"key": "3","label": "CH₂=CH-CN"},{"key": "4","label": "CH₂=CH-COOCH₃"},{"key": "5","label": "CH₂=CH-OCH₃"}]$json$::jsonb, 'алкандиолы', $json$[{"id": "a","label": "ациларены","correct": false},{"id": "b","label": "алкандиолы","correct": true},{"id": "c","label": "алканолы","correct": false},{"id": "d","label": "полибутадиены","correct": false},{"id": "e","label": "алканы","correct": false}]$json$::jsonb),
    ('chem-part1-t3_2-q024', 'CH₂=CH-COCH₃', $json$[{"key": "1","label": "CH₂=CH-CH₃"},{"key": "2","label": "CH₂=CH-OCH₃"},{"key": "3","label": "CH₂=CH-NH₂"},{"key": "4","label": "CH₂=CH-COCH₃"},{"key": "5","label": "CH₂=CH-Br"}]$json$::jsonb, 'Зайцев', $json$[{"id": "a","label": "Вагнер","correct": false},{"id": "b","label": "Вюрц","correct": false},{"id": "c","label": "Марковников","correct": false},{"id": "d","label": "Зайцев","correct": true},{"id": "e","label": "Лебедев","correct": false}]$json$::jsonb),
    ('chem-part1-t3_2-q025', 'CH₂=CH-NO₂', $json$[{"key": "1","label": "CH₂=CH-OCH₃"},{"key": "2","label": "CH₂=CH-O-COCH₃"},{"key": "3","label": "CH₂=CH-NO₂"},{"key": "4","label": "CH₂=CH-CH₃"},{"key": "5","label": "CH₂=CH-NHCH₃"}]$json$::jsonb, 'Марковников', $json$[{"id": "a","label": "Вагнер","correct": false},{"id": "b","label": "Вюрц","correct": false},{"id": "c","label": "Марковников","correct": true},{"id": "d","label": "Зайцев","correct": false},{"id": "e","label": "Лебедев","correct": false}]$json$::jsonb),
    ('chem-part1-t3_4-q017', 'CH₂=CH-CH=CH-CH₃', $json$[{"id": "a","label": "CH₂=CH-CH=CH-CH₃","correct": true},{"id": "b","label": "CH₃-CH=C=CH-CH₃","correct": false},{"id": "c","label": "CH₂=CH-CH₂-CH=CH₂","correct": false},{"id": "d","label": "CH₂=CH- CH₂CH₂-CH₃","correct": false}]$json$::jsonb, 'CH₂=CH-CH=CH-CH₃', $json$[{"id": "a","label": "CH₂=CH-CH=CH-CH₃","correct": true},{"id": "b","label": "CH₃-CH=C=CH-CH₃","correct": false},{"id": "c","label": "CH₂=CH-CH₂-CH=CH₂","correct": false},{"id": "d","label": "CH₂=CH- CH₂CH₂-CH₃","correct": false},{"id": "e","label": "CH₂=CH-CH₂-CH=CH₂","correct": false}]$json$::jsonb),
    ('chem-part1-t3_4-q030', '3-хлорпропаналь', $json$[{"key": "1","label": "2-хлорпропаналь","correct": false},{"key": "2","label": "2,3-дихлорпропаналь","correct": false},{"key": "3","label": "3-хлорпропаналь","correct": true},{"key": "4","label": "1,2-дихлорпропаналь","correct": false},{"key": "5","label": "1-хлорпропаналь","correct": false}]$json$::jsonb, '2-метилбутен-2', $json$[{"id": "a","label": "3-метилбутен-1","correct": false},{"id": "b","label": "бутен-1","correct": false},{"id": "c","label": "2-метилбутен-2","correct": true},{"id": "d","label": "2-метилбутан","correct": false},{"id": "e","label": "бутадиен-1,3","correct": false}]$json$::jsonb),
    ('chem-part1-t3_4-q032', '2-хлорбутан', $json$[{"key": "1","label": "2-хлорбутан"},{"key": "2","label": "2,3-дихлорбутан"},{"key": "3","label": "1-хлорбутан"},{"key": "4","label": "1,2-дихлорбутан"},{"key": "5","label": "3-хлорбутан"}]$json$::jsonb, 'CF₂Cl₂', $json$[{"id": "a","label": "CHCl₃","correct": false},{"id": "b","label": "CF₂Cl₂","correct": true},{"id": "c","label": "CH₂=CCl-CH=CH₂","correct": false},{"id": "d","label": "C₆H₅Cl","correct": false},{"id": "e","label": "CF₂=CF₂","correct": false}]$json$::jsonb),
    ('chem-part1-t3_4-q050', 'CF2Cl2', $json$[{"key": "1","label": "CHCl3","correct": false},{"key": "2","label": "CF2Cl2","correct": true},{"key": "3","label": "CH2 = CCl - CH = CH2","correct": false},{"key": "4","label": "C6H5Cl","correct": false},{"key": "5","label": "CF2 = CF2","correct": false}]$json$::jsonb, 'CH₂=CHCl', $json$[{"id": "a","label": "CH₂=CCl-CH=CH₂","correct": false},{"id": "b","label": "CH₃Cl","correct": false},{"id": "c","label": "CH₂=CHCl","correct": true},{"id": "d","label": "CHCl₃","correct": false},{"id": "e","label": "HCOH","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q014', 'CH₃J + CH₃-CH₂-CH₂-OH', $json$[{"id": "a","label": "CH₃-CH₂-CH₂-OH + CH₃-OH","correct": false},{"id": "b","label": "CH₃J + CH₃-CH₂-CH₂-OH","correct": true},{"id": "c","label": "2CH₃J","correct": false},{"id": "d","label": "CH₃-CH₂-CH₂-J + CH₃OH","correct": false},{"id": "e","label": "2CH₃-CH₂-CH₂-J","correct": false}]$json$::jsonb, 'CH₃J + CH₃-CH₂-CH₂-OH', $json$[{"id": "a","label": "CH₃-CH₂-CH₂-OH + CH₃-OH","correct": false},{"id": "b","label": "CH₃J + CH₃-CH₂-CH₂-OH","correct": true},{"id": "c","label": "2CH₃J","correct": false},{"id": "d","label": "CH₃-CH₂-CH₂-I + CH₃OH","correct": false},{"id": "e","label": "2CH₃-CH₂-CH₂-I","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q017', 'пропан', $json$[{"key": "1","label": "пропан"},{"key": "2","label": "октан"},{"key": "3","label": "пентан"},{"key": "4","label": "гексан"},{"key": "5","label": "гептан"}]$json$::jsonb, 'CH₂(OH)-CH₂(OH)', $json$[{"id": "a","label": "HOC-CH₃","correct": false},{"id": "b","label": "CHCl₃","correct": false},{"id": "c","label": "CH₃COOH","correct": false},{"id": "d","label": "CH₂(OH)-CH₂(OH)","correct": true},{"id": "e","label": "HOCH₃","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q026', 'CH₃-CH(CH₃)-O-CH(CH₃)-CH₃', $json$[{"key": "1","label": "(CH₃)CH"},{"key": "2","label": "CH₃-CH=CH-CH₃"},{"key": "3","label": "CH₃-CH=CH₂"},{"key": "4","label": "CH₂-CH₂-CH=CH₂"},{"key": "5","label": "CH₃-CH(CH₃)-O-CH(CH₃)-CH₃"}]$json$::jsonb, 'HOC₂H₅', $json$[{"id": "a","label": "ClCOCH₃","correct": false},{"id": "b","label": "C₆H₆","correct": false},{"id": "c","label": "CH₃OCH₃","correct": false},{"id": "d","label": "HOC₂H₅","correct": true},{"id": "e","label": "HCOH","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q027', 'CH₃-CH(CH₃)-O-OC-CH₂-CH₃', $json$[{"key": "1","label": "(CH₃)COH"},{"key": "2","label": "CH₃-CH=CH-CH₃"},{"key": "3","label": "CH₃-COOH"},{"key": "4","label": "CH₃-CH₂-O-CH₃"},{"key": "5","label": "CH₃-CH(CH₃)-O-OC-CH₂-CH₃"}]$json$::jsonb, 'CH₃ONa + ClC₂H₅', $json$[{"id": "a","label": "CH₃ONa + ClC₂H₅","correct": true},{"id": "b","label": "C₆H₅ONa + (CH₃O)₂SO₂","correct": false},{"id": "c","label": "CH₃OCH₃ + HJ","correct": false},{"id": "d","label": "CH₃OH + HCOOH","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q028', 'пропанол-1 и метилпропановая кислота', $json$[{"key": "1","label": "пропанол-1 и метилпропановая кислота"},{"key": "2","label": "этанол и бутанол-1"},{"key": "3","label": "этаналь и диметилкетон"},{"key": "4","label": "бутановая кислота и метиловый спирт"},{"key": "5","label": "метоксиэтан и вода"}]$json$::jsonb, 'CH₃OH + HCOOH', $json$[{"id": "a","label": "CH₃ONa + ClC₂H₅","correct": false},{"id": "b","label": "C₆H₅ONa + (CH₃O)₂SO₂","correct": false},{"id": "c","label": "CH₃OCH₃ + HJ","correct": false},{"id": "d","label": "CH₃OH + HCOOH","correct": true}]$json$::jsonb),
    ('chem-part1-t3_5-q029', 'бутановая кислота и метиловый спирт', $json$[{"key": "1","label": "пропанол-1 и метилпропановая кислота"},{"key": "2","label": "этанол и бутанол-1"},{"key": "3","label": "этаналь и диметилкетон"},{"key": "4","label": "бутановая кислота и метиловый спирт"},{"key": "5","label": "метоксиэтан и вода"}]$json$::jsonb, 'C₆H₅ONa + (CH₃O)₂SO₂', $json$[{"id": "a","label": "CH₃ONa + ClC₂H₅","correct": false},{"id": "b","label": "C₆H₅ONa + (CH₃O)₂SO₂","correct": true},{"id": "c","label": "CH₃OCH₃ + HJ","correct": false},{"id": "d","label": "CH₃OH + HCOOH","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q038', '(H₃C-CO)₂O', $json$[{"key": "1","label": "(CH₃O)(OH)SO₂"},{"key": "2","label": "CH₃Cl"},{"key": "3","label": "C₆H₅OH"},{"key": "4","label": "C₆H₄(OH)(NO₂)"},{"key": "5","label": "(H₃C-CO)₂O"}]$json$::jsonb, 'метилэтаноат', $json$[{"id": "a","label": "метилэтаноат","correct": true},{"id": "b","label": "бутанон","correct": false},{"id": "c","label": "бутаналь","correct": false},{"id": "d","label": "этин","correct": false},{"id": "e","label": "пропилацетилен","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q039', 'CH₃CH(CH₃)CH₂OH', $json$[{"key": "1","label": "CH₃CH(CH₃)CH₂OH"},{"key": "2","label": "CH₃Cl"},{"key": "3","label": "C₆H₅OH"},{"key": "4","label": "C₆H₄(OH)(SO₃H)"},{"key": "5","label": "HCOOH"}]$json$::jsonb, 'этилпропаноат', $json$[{"id": "a","label": "этилпропаноат","correct": true},{"id": "b","label": "бутанон","correct": false},{"id": "c","label": "метоксиэтан","correct": false},{"id": "d","label": "этин","correct": false},{"id": "e","label": "пропилацетилен","correct": false}]$json$::jsonb),
    ('chem-part1-t3_5-q041', '1-пропоксипропан', $json$[{"id": "a","label": "этилпропаноат","correct": false},{"id": "b","label": "бутен-2","correct": false},{"id": "c","label": "этин","correct": false},{"id": "d","label": "1-пропоксипропан","correct": true}]$json$::jsonb, '1-пропоксипропан', $json$[{"id": "a","label": "этилпропаноат","correct": false},{"id": "b","label": "бутен-2","correct": false},{"id": "c","label": "этин","correct": false},{"id": "d","label": "1-пропоксипропан","correct": true},{"id": "e","label": "бутен-2","correct": false}]$json$::jsonb);

-- -----------------------------------------------------------------------------
-- 0b. 4 open-строки dvgmu-2016-p1: старый ответ -> новый (из JSON/ключа)
-- -----------------------------------------------------------------------------
create temp table _chem_dvgmu_key_shift (
  source_key text primary key,
  old_answer text not null,
  new_answer text not null
);

insert into _chem_dvgmu_key_shift (source_key, old_answer, new_answer) values
    ('dvgmu-2016-p1-3.4:49', 'A<sub>E</sub>', 'фосген и хлороводород'),
    ('dvgmu-2016-p1-3.5:18', '2-этоксиметилпропан', 'бутантриол-1,2,3 (в ключе напечатана цифра «4»)'),
    ('dvgmu-2016-p1-3.5:23', 'Пентанпентол-1,2,3,4,5', '2-этокси-2-метилпропан (в ключе: «2-этоксиметилпропан»)'),
    ('dvgmu-2016-p1-3.12:43', 'пиридин', 'изоникотиновая');

-- -----------------------------------------------------------------------------
-- 1. PREFLIGHT (select) — до UPDATE
-- -----------------------------------------------------------------------------
-- Ожидается по mcq: total=18, to_fix=18, already_new=0, missing=0, conflicts=0.
select
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'mcq'
                     and q.answer = b.old_answer and q.options = b.old_options) as to_fix,
  count(*) filter (where q.id is not null and q.type::text = 'mcq'
                     and q.answer = b.new_answer and q.options = b.new_options) as already_new,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'mcq' and q.answer = b.old_answer and q.options = b.old_options)
                     and not (q.type::text = 'mcq' and q.answer = b.new_answer and q.options = b.new_options)) as conflicts
from _chem_mcq_options_fix b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается по dvgmu: total=4, to_fix=4, already_new=0, missing=0, conflicts=0.
select
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'open'
                     and q.answer = b.old_answer) as to_fix,
  count(*) filter (where q.id is not null and q.type::text = 'open'
                     and q.answer = b.new_answer) as already_new,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.old_answer)
                     and not (q.type::text = 'open' and q.answer = b.new_answer)) as conflicts
from _chem_dvgmu_key_shift b
left join public.questions q on q.source_key = b.source_key;

-- -----------------------------------------------------------------------------
-- 2a. APPLY: 18 mcq chem-part1 — options (+ correct внутри) и answer из JSON
-- -----------------------------------------------------------------------------
update public.questions q
   set options = b.new_options,
       answer  = b.new_answer
  from _chem_mcq_options_fix b
 where q.source_key = b.source_key
   and q.type::text = 'mcq'
   and q.answer = b.old_answer
   and q.options = b.old_options
   and (q.options is distinct from b.new_options or q.answer is distinct from b.new_answer);

-- -----------------------------------------------------------------------------
-- 2b. APPLY: 4 open-строки dvgmu-2016-p1 — только answer
-- -----------------------------------------------------------------------------
update public.questions q
   set answer = b.new_answer
  from _chem_dvgmu_key_shift b
 where q.source_key = b.source_key
   and q.type::text = 'open'
   and q.answer = b.old_answer
   and q.answer is distinct from b.new_answer;

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (select) — сверить с ожидаемым до commit
-- -----------------------------------------------------------------------------
-- Ожидается по mcq: total=18, fixed=18, still_old=0, missing=0, other=0.
select
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'mcq'
                     and q.answer = b.new_answer and q.options = b.new_options) as fixed,
  count(*) filter (where q.id is not null and q.type::text = 'mcq'
                     and q.answer = b.old_answer and q.options = b.old_options) as still_old,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'mcq' and q.answer = b.new_answer and q.options = b.new_options)
                     and not (q.type::text = 'mcq' and q.answer = b.old_answer and q.options = b.old_options)) as other
from _chem_mcq_options_fix b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается по dvgmu: total=4, fixed=4, still_old=0, missing=0, other=0.
select
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'open'
                     and q.answer = b.new_answer) as fixed,
  count(*) filter (where q.id is not null and q.type::text = 'open'
                     and q.answer = b.old_answer) as still_old,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.new_answer)
                     and not (q.type::text = 'open' and q.answer = b.old_answer)) as other
from _chem_dvgmu_key_shift b
left join public.questions q on q.source_key = b.source_key;

drop table _chem_mcq_options_fix;
drop table _chem_dvgmu_key_shift;

rollback;
