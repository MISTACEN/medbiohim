select coalesce(answer_status, '(null)') as answer_status,
       count(*) filter (where is_published) as published,
       count(*) as total,
       count(*) filter (where is_published and coalesce(trim(answer),'') = '') as published_no_answer
  from questions
 group by 1
 order by 2 desc;

select 'без эталона, опубликованы' as check, count(*) as fact,
       count(*) filter (where coalesce(answer_status,'') = 'missing') as marked_missing,
       -- SELF-CHECK-GET-GUARD (pack-298): вопросы-самопроверки физхимии — не долг
       -- разметки, а второй статус без эталона (`NO_ANSWER_STATUSES`).
       count(*) filter (where coalesce(answer_status,'') = 'self_check') as marked_self_check
  from questions
 where is_published and coalesce(trim(answer),'') = '';

select type, count(*) as published_no_answer
  from questions
 where is_published and coalesce(trim(answer),'') = ''
 group by type order by 2 desc;
