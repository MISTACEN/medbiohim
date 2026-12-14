-- P0-3 (У-068): снять media у четырёх серых нарезок (пустые/серые страницы 17–18).
-- Вопрос ссылается на файл, которого нет как «читаемой схемы» → UI показывает MissingFigureNotice.
update questions
   set media = '[]'::jsonb
 where source_key in (
        'dvgmu-2016-p1-1.3:24', 'dvgmu-2016-p1-1.3:25',
        'dvgmu-2016-p1-3.1:20', 'dvgmu-2016-p1-3.1:21',
        'chem-part1-t1_3-q025', 'chem-part1-t3_1-q020', 'chem-part1-t3_1-q021');

-- P0-2 (У-067), часть 1: у 3.8:52 ключ восстановлен (три верных варианта b,d,e) —
-- в answer лежала OCR-склейка текста; ставим номера верных вариантов.
update questions
   set answer = '2,4,5'
 where source_key = 'dvgmu-2016-p1-3.8:52'
   and answer <> '2,4,5';

-- P0-5 (У-069), типографика: в вариантах и ответах 1.2:23…1.2:30 знак эффекта записан
-- разными дефисами («–J» и «-J»), поэтому answer не совпадает с label. Приводим к ASCII «-».
update questions
   set options = (
         select jsonb_agg(
                  case
                    when o->>'side' = 'right'
                      then jsonb_set(o, '{label}', to_jsonb(replace(o->>'label', '–', '-')))
                    else o
                  end
                  order by idx)
           from jsonb_array_elements(options) with ordinality as t(o, idx))
 where source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and options::text like '%–%';

update questions
   set answer = replace(answer, '–', '-')
 where source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and answer like '%–%';
