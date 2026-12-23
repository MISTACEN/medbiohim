-- B-109: self_check — вопрос-самопроверка без эталона; не переводить в missing.
-- Скрипт разовый (tools/chem): update ниже помечает `missing` только те
-- вопросы, у которых статуса нет вовсе, и не переписывает `self_check`.
select source_key, type, coalesce(answer_status, '(null)') as answer_status, is_published,
       left(coalesce(text,''), 80) as text_head
  from questions
 where is_published and coalesce(trim(answer),'') = ''
   and coalesce(answer_status,'') <> 'missing';

update questions
   set answer_status = 'missing'
 where is_published and coalesce(trim(answer),'') = ''
   and coalesce(answer_status,'') not in ('missing','self_check');

select 'опубликованы без эталона' as check, count(*) as fact,
       count(*) filter (where answer_status = 'missing') as marked
  from questions where is_published and coalesce(trim(answer),'') = '';
