-- У-066 (P0-1): 1.4:25 — задание «ряд», а не выбор одного варианта.
-- В question_type нет 'ordering' (клиентский реестр его знает, воркер — нет), поэтому
-- переводим в short_answer: студент вводит три цифры, эталон «1 3 2»
-- (фенол 9,95 → п-нитрофенол 7,15 → пикриновая 0,38; в ключе сборника «1 2 3» — ошибка).
-- Варианты переносим в текст задания: у short_answer список опций не рисуется.
update questions
   set type = 'short_answer',
       text = 'Укажите ряд соединений в порядке увеличения кислотности. '
              'Ответьте тремя цифрами через пробел. '
              '1) фенол, 2) 2,4,6-тринитрофенол (пикриновая кислота), 3) п-нитрофенол',
       answer = '1 3 2',
       answer_pattern = '{"any_order": false}'::jsonb
 where source_key = 'dvgmu-2016-p1-1.4:25';

-- У-069 (P0-5), корень дефекта: в оцифровке сборника индуктивный эффект записан «-J»,
-- тогда как в разборе той же методички (07_Sources/chem-archive) — «−I»
-- («Отрицательный индуктивный эффект (−I)»). J — ошибка распознавания I.
-- Приводим метки правой колонки и ответы 1.2:23–30 к «I».
update questions q
   set options = (
         select jsonb_agg(
                  case
                    when o->>'side' = 'right'
                      then jsonb_set(o, '{label}', to_jsonb(
                             regexp_replace(o->>'label', '([+-])J', '\1I', 'g')))
                    else o
                  end
                  order by idx)
           from jsonb_array_elements(q.options) with ordinality as t(o, idx))
 where q.source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and q.options::text like '%J%';

update questions
   set answer = regexp_replace(answer, '([+-])J', '\1I', 'g')
 where source_key ~ '^dvgmu-2016-p1-1\.2:(23|24|25|26|27|28|29|30)$'
   and answer like '%J%';
