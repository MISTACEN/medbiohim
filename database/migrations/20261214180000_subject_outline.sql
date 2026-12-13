-- Ф9-04: счётчики «сколько заданий в предмете и сколько уже решено».
--
-- Считаем по банку предмета (modules → topics → questions), а «решено» — это
-- РАЗНЫЕ вопросы, на которые у пользователя есть верный ответ в тренировке или
-- в попытке теста. Повторные верные ответы на тот же вопрос не добавляют +1:
-- иначе «решено» перегоняло бы «всего».
create or replace function public.medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)
returns table(total integer, solved integer)
language sql
stable
security definer
set search_path = public
as $$
  with bank as (
    select q.id
      from public.questions q
      join public.topics t on t.id = q.topic_id
      join public.modules m on m.id = t.module_id
     where m.subject_id = p_subject_id
       and q.is_published
       and q.archived_at is null
  ),
  solved_training as (
    select distinct ta.question_id::text as question_id
      from public.training_answers ta
      join public.trainings tr on tr.id = ta.training_id
     where tr.user_id = p_user_id
       and ta.is_correct is true
  ),
  solved_tests as (
    select distinct tans.question_id::text as question_id
      from public.test_answers tans
      join public.test_attempts att on att.id = tans.attempt_id
     where att.user_id = p_user_id
       and tans.is_correct is true
  )
  select
    (select count(*)::int from bank) as total,
    (select count(*)::int from bank b
       where b.id::text in (select question_id from solved_training
                      union
                      select question_id from solved_tests)) as solved;
$$;

comment on function public.medbiohim_subject_outline(uuid, uuid) is
  'Ф9-04: всего заданий в банке предмета и сколько разных вопросов студент уже решил верно';

grant execute on function public.medbiohim_subject_outline(uuid, uuid) to authenticated, service_role;
