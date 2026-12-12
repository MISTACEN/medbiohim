-- Сколько закрытых (проверяемых) вопросов в каждой теме предмета.
--
-- Открытые вопросы (`type='open'`, `options = []`) в тренировку не идут: их
-- нечем проверить, и вердикта по ним не будет. Поэтому и «самая крупная тема»
-- для «Что дальше», и счётчик набора считаются по закрытым вопросам, а не по
-- всем опубликованным — иначе кнопка вела в тему, где тренировать нечего
-- (ровно так и случилось: тема ЦНС — 6 вопросов, все открытые).

create or replace function public.questions_topic_closed_counts(p_subject uuid)
returns table (topic_id uuid, closed integer)
language sql
stable
security definer
set search_path = public
as $$
  select q.topic_id, count(*)::int as closed
  from public.questions q
  where q.subject_id = p_subject
    and q.topic_id is not null
    and q.is_published = true
    and q.archived_at is null
    and q.type = 'mcq'
  group by q.topic_id
$$;

grant execute on function public.questions_topic_closed_counts(uuid) to service_role;
