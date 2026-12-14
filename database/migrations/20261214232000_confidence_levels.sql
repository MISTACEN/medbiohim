-- Уровни уверенности (Том II, п.4.1): не одна универсальная оценка, а три ступени.
--
-- Считаем по фактам, которые уже есть в базе, и ничего не досочиняем:
--   узнавание      — верно закрытый вопрос (mcq), без провалов по нему ранее;
--   воспроизведение — верно вопрос, где нужно было ответить самому (short/long/matching);
--   применение     — вопрос закрыт после предыдущей ошибки (значит, разобрался).
-- Функция только читает; запись уровней и влияние на выдачу — следующий шаг.

create or replace function public.medbiohim_confidence_levels(p_user uuid, p_topic uuid)
returns table (
  recognition bigint,
  reproduction bigint,
  application bigint,
  solved bigint,
  total bigint
)
language sql
stable
security definer
set search_path = public
as $$
  with solved as (
    select q.id,
           q.type,
           exists (
             select 1
             from public.test_answers ta
             join public.test_attempts a on a.id = ta.attempt_id
             where a.user_id = p_user
               and ta.question_id = q.id
               and ta.is_correct = false
           ) as had_wrong
    from public.user_question_states s
    join public.questions q on q.id = s.question_id
    where s.user_id = p_user
      and s.status = 'completed'
      and q.topic_id = p_topic
  )
  select
    count(*) filter (where type = 'mcq' and not had_wrong)::bigint,
    count(*) filter (where type in ('short_answer', 'long_answer', 'matching'))::bigint,
    count(*) filter (where had_wrong)::bigint,
    count(*)::bigint,
    (select count(*)::bigint from public.questions q2
      where q2.topic_id = p_topic and q2.is_published)
  from solved
$$;

revoke all on function public.medbiohim_confidence_levels(uuid, uuid) from public;
grant execute on function public.medbiohim_confidence_levels(uuid, uuid) to authenticated, service_role;
