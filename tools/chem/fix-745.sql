select source_key, type, coalesce(answer_status, '(null)') as answer_status, is_published,
       left(coalesce(text,''), 80) as text_head
  from questions
 where is_published and coalesce(trim(answer),'') = ''
   and coalesce(answer_status,'') <> 'missing';

update questions
   set answer_status = 'missing'
 where is_published and coalesce(trim(answer),'') = ''
   and coalesce(answer_status,'') <> 'missing';

select 'опубликованы без эталона' as check, count(*) as fact,
       count(*) filter (where answer_status = 'missing') as marked
  from questions where is_published and coalesce(trim(answer),'') = '';
