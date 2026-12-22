-- =============================================================================
-- ПРИМЕНЕНО 2026-12-22 координатором (pack-267 / волна 29): dry-run rollback → postflight 19/19 и 17/17 fixed; commit → postflight 19/19 и 17/17 fixed (still_old=0, missing=0).
-- Файл оставлен с `rollback;` в конце как исторический черновик.
-- KEY-SHIFT-2: сдвинутые ответы открытых вопросов химии (текст ответа, не mcq).
-- Список задачи (отчёт pack-170): 3.6:22, 3.11:17, 3.10:75/79/35, 3.11:41/42,
--   3.12:43, 3.9:57–59, 3.6:36/40, 1.2:11 — плюс при сплошной сверке тех же
--   семейств найдено ещё 20 строк того же дефекта (bucket = 'extra').
-- Аудит и доказательства: docs/CHEM-KEY-SHIFT-2-2026-12-21.md
-- Ключи сборника: docs/methodichki/metodichka-1-zadaniya/otvety.md
--   стр. 113 (1.2), 115 (2.1), 118 (3.6), 119 (3.8), 120 (3.9, 3.10), 121 (3.11).
-- Эталон: data/chemistry/part1-collection-2026-11.json — его поле answer УЖЕ
--   верно (сверено с otvety.md и с химией задания) и НЕ менялось; new_answer =
--   ровно значение answer из JSON-исходника (включая OCR-пробелы и пометки).
--   Исключение-пометка: 3.9:57–59 — печатный ключ сборника (стр. 120) сдвинут
--   на +1 (ключ № n относится к заданию n+1, стр. 120: 56=R-COOK, 57=R-COONa,
--   58=(R-COO)₂Pb, 59=1); эталон — химия задания и JSON: 57 (жидкое мыло) =
--   R-COOK, 58 (твёрдое мыло) = R-COONa, 59 (твёрдое нерастворимое) = (R-COO)₂Pb.
--
-- Что правится: только поле answer у 19 открытых строк chem-part1-tX_Y-qNNN
--   и 17 открытых строк dvgmu-2016-p1-<тема>:<номер> (все type = 'open',
--   options пустой). mcq-строки (options) — не этот файл (их закрыл pack-216).
--
-- Guard: UPDATE трогает строку только если q.answer всё ещё равен сдвинутому
-- значению old_answer (снимок SELECT 2026-12-22) и q.type = 'open'. Если строку
-- уже поправили иначе — она не перезаписывается; расхождение покажет POSTFLIGHT.
--
-- КАК ПРИМЕНЯТЬ (после ревью): выполнить целиком в одной транзакции; в конце
-- файла стоит `rollback;` — заменить на `commit;` только если PREFLIGHT и
-- POSTFLIGHT совпали с ожидаемым (числа — в шапках блоков ниже).
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0a. 19 open-строк chem-part1: сдвинутый ответ (SELECT 2026-12-22) -> эталон JSON
--     bucket: list = id из списка задачи, extra = найдено сплошной сверкой
-- -----------------------------------------------------------------------------
create temp table _chem_key_shift2_cp (
  source_key text primary key,
  bucket text not null,
  old_answer text not null,
  new_answer text not null
);

insert into _chem_key_shift2_cp (source_key, bucket, old_answer, new_answer) values
    ('chem-part1-t2_1-q020', 'extra', 'ПМР', 'основные (важнейшие) хромофоры'),
    ('chem-part1-t2_1-q021', 'extra', 'масс-спектрометрия', 'химические сдвиги протонов'),
    ('chem-part1-t2_1-q022', 'extra', 'УФ-спектроскопия', 'направления фрагментации молекул'),
    ('chem-part1-t2_1-q023', 'extra', 'масс-спектрометрия', 'характеристические частоты колебаний'),
    ('chem-part1-t3_6-q011', 'list', 'A<sub>N</sub>-E', 'две'),
    ('chem-part1-t3_6-q012', 'extra', '3100-3500', 'A_N-E'),
    ('chem-part1-t3_6-q025', 'list', 'CH₃CH=NCH₃', 'запах'),
    ('chem-part1-t3_6-q027', 'extra', 'C₂H₅CH₂N≡C', 'запах'),
    ('chem-part1-t3_8-q022', 'extra', 'α-нафтиламин', 'A_N-E'),
    ('chem-part1-t3_8-q023', 'extra', 'п-аминобензойная кислота', 'этерификация'),
    ('chem-part1-t3_9-q024', 'list', 'гидроксамовая кислота', 'R-COOK'),
    ('chem-part1-t3_9-q025', 'list', 'CH₃CH(CH₃)CONHNH₂', 'R-COONa'),
    ('chem-part1-t3_9-q026', 'list', 'CH₃-CH(CH₃)-CH₂-C(O)NH-CO-NH₂', '(R-COO)₂Pb'),
    ('chem-part1-t3_10-q035', 'list', 'кротоновая кислота', 'пировиноградная'),
    ('chem-part1-t3_10-q036', 'extra', 'фенол', 'кето- и енольная'),
    ('chem-part1-t3_11-q009', 'extra', 'пиразол', 'диенофил'),
    ('chem-part1-t3_11-q010', 'list', 'дигидрофуран', 'Юрьев'),
    ('chem-part1-t3_11-q022', 'extra', 'имидазол', 'пиррол (пирролидин)'),
    ('chem-part1-t3_11-q023', 'extra', 'бензимидазол', 'пиррол (в составе индола)');

-- -----------------------------------------------------------------------------
-- 0b. 17 open-строк dvgmu-2016-p1: сдвинутый ответ -> эталон JSON
-- -----------------------------------------------------------------------------
create temp table _chem_key_shift2_dv (
  source_key text primary key,
  bucket text not null,
  old_answer text not null,
  new_answer text not null
);

insert into _chem_key_shift2_dv (source_key, bucket, old_answer, new_answer) values
    ('dvgmu-2016-p1-1.2:11', 'list', '+М', '-I'),
    ('dvgmu-2016-p1-2.1:24', 'extra', 'Характеристические частоты колебаний', 'основные (важнейшие) хромофоры'),
    ('dvgmu-2016-p1-2.1:25', 'extra', 'Направления фрагментации молекул', 'химические сдвиги протонов'),
    ('dvgmu-2016-p1-2.1:26', 'extra', 'Основные (важнейшие хромофоры', 'направления фрагментации молекул'),
    ('dvgmu-2016-p1-2.1:27', 'extra', 'Хим. сдвиги протонов', 'характеристические частоты колебаний'),
    ('dvgmu-2016-p1-3.6:36', 'list', 'осадок', 'запах'),
    ('dvgmu-2016-p1-3.6:40', 'list', 'запах', 'азот'),
    ('dvgmu-2016-p1-3.9:57', 'list', 'R-COONa', 'R-COOK'),
    ('dvgmu-2016-p1-3.9:58', 'list', '(R-COO)₂Pb', 'R-COONa'),
    ('dvgmu-2016-p1-3.10:74', 'extra', 'уксусный альдегид', 'этилгидрофумарат'),
    ('dvgmu-2016-p1-3.10:75', 'list', 'ацетондикарбоновая', '3- гидроксипропановая'),
    ('dvgmu-2016-p1-3.10:76', 'extra', 'уксусный альдегид', 'кето- и енольная'),
    ('dvgmu-2016-p1-3.10:77', 'extra', 'Хлорид железа III', 'бутанолид (по ключу; при нагревании β-гидроксикислота даёт кротоновую кислоту)'),
    ('dvgmu-2016-p1-3.10:78', 'extra', 'этилидрофумарат', 'ЩУК (щавелевоуксусная кислота)'),
    ('dvgmu-2016-p1-3.10:79', 'list', 'Сложные эфиры', 'пировиноградная'),
    ('dvgmu-2016-p1-3.11:41', 'list', 'Пиррольный', 'имидазол'),
    ('dvgmu-2016-p1-3.11:42', 'list', 'Имидазол', 'пиррол');

-- -----------------------------------------------------------------------------
-- 1. PREFLIGHT (select) — до UPDATE
-- -----------------------------------------------------------------------------
-- Ожидается по chem-part1: total=19, to_fix=19, already_new=0, missing=0, conflicts=0.
select 'cp_preflight' as stage,
  count(*) as total,
  count(*) filter (where b.bucket = 'list') as bucket_list,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.old_answer) as to_fix,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.new_answer) as already_new,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.old_answer)
                     and not (q.type::text = 'open' and q.answer = b.new_answer)) as conflicts
from _chem_key_shift2_cp b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается по dvgmu-2016-p1: total=17, to_fix=17, already_new=0, missing=0, conflicts=0.
select 'dv_preflight' as stage,
  count(*) as total,
  count(*) filter (where b.bucket = 'list') as bucket_list,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.old_answer) as to_fix,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.new_answer) as already_new,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.old_answer)
                     and not (q.type::text = 'open' and q.answer = b.new_answer)) as conflicts
from _chem_key_shift2_dv b
left join public.questions q on q.source_key = b.source_key;

-- -----------------------------------------------------------------------------
-- 2a. APPLY: 19 open-строк chem-part1 — только answer
-- -----------------------------------------------------------------------------
update public.questions q
   set answer = b.new_answer
  from _chem_key_shift2_cp b
 where q.source_key = b.source_key
   and q.type::text = 'open'
   and q.answer = b.old_answer
   and q.answer is distinct from b.new_answer;

-- -----------------------------------------------------------------------------
-- 2b. APPLY: 17 open-строк dvgmu-2016-p1 — только answer
-- -----------------------------------------------------------------------------
update public.questions q
   set answer = b.new_answer
  from _chem_key_shift2_dv b
 where q.source_key = b.source_key
   and q.type::text = 'open'
   and q.answer = b.old_answer
   and q.answer is distinct from b.new_answer;

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (select) — сверить с ожидаемым до commit
-- -----------------------------------------------------------------------------
-- Ожидается по chem-part1: total=19, fixed=19, still_old=0, missing=0, other=0.
select 'cp_postflight' as stage,
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.new_answer) as fixed,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.old_answer) as still_old,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.new_answer)
                     and not (q.type::text = 'open' and q.answer = b.old_answer)) as other
from _chem_key_shift2_cp b
left join public.questions q on q.source_key = b.source_key;

-- Ожидается по dvgmu-2016-p1: total=17, fixed=17, still_old=0, missing=0, other=0.
select 'dv_postflight' as stage,
  count(*) as total,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.new_answer) as fixed,
  count(*) filter (where q.id is not null and q.type::text = 'open' and q.answer = b.old_answer) as still_old,
  count(*) filter (where q.id is null) as missing,
  count(*) filter (where q.id is not null
                     and not (q.type::text = 'open' and q.answer = b.new_answer)
                     and not (q.type::text = 'open' and q.answer = b.old_answer)) as other
from _chem_key_shift2_dv b
left join public.questions q on q.source_key = b.source_key;

drop table _chem_key_shift2_cp;
drop table _chem_key_shift2_dv;

rollback;
