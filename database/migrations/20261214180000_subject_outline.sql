-- Ф9-04: счётчики «сколько заданий в предмете и сколько уже решено».
--
-- Считаем по банку предмета (modules → topics → questions), а «решено» — это
-- РАЗНЫЕ вопросы, на которые у пользователя есть верный ответ в тренировке или
-- в попытке теста. Повторные верные ответы на тот же вопрос не добавляют +1:
-- иначе «решено» перегоняло бы «всего».
--
-- Важно: у части вопросов банка topic_id пуст (1 040 опубликованных), поэтому
-- тренировка попадает в счёт не только через тему, но и через слаг предмета
-- самой тренировки (trainings.subject_slug). Иначе студент отвечал 1 711 раз по
-- гистологии, а счётчик показывал «решено 0».
create or replace function public.medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)
returns table(total integer, solved integer)
language sql
stable
security definer
set search_path = public
as $$
  with subject_row as (
    select id, slug from public.subjects where id = p_subject_id
  ),
  bank as (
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
      -- Слаги не совпадают буквально: в предметах `histology_cytology`, а
      -- тренировки пишут короткий `histology`. Сравниваем по первому слову.
      join subject_row sr on sr.slug = tr.subject_slug or split_part(sr.slug, '_', 1) = tr.subject_slug
     where tr.user_id = p_user_id
       and ta.is_correct is true
  ),
  -- Практика (тренажёр по теме) пишет не ответы, а состояние вопроса:
  -- user_question_states.status = 'completed'. Без этого источникa шапка
  -- показывала «решено 4», хотя в теме «Кровь» уже был верный ответ.
  solved_states as (
    select distinct s.question_id::text as question_id
      from public.user_question_states s
     where s.user_id = p_user_id
       and s.status = 'completed'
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
    -- «Решено» — сколько РАЗНЫХ вопросов студент закрыл верно по этому
    -- предмету. Пересечение только с банком давало вечный ноль: у 1 040
    -- опубликованных вопросов topic_id пуст, и ответы тренировки в банк не
    -- попадали. Считаем по тренировкам предмета и по тестам, но не больше
    -- total — иначе строка «1 200 из 902» читалась бы как ошибка.
    least(
      (select count(*)::int from (
         select question_id from solved_training
         union
         select question_id from solved_states
         union
         select question_id from solved_tests
       ) solved_all),
      (select count(*)::int from bank)
    ) as solved;
$$;

comment on function public.medbiohim_subject_outline(uuid, uuid) is
  'Ф9-04: всего заданий в банке предмета и сколько разных вопросов студент уже решил верно';

grant execute on function public.medbiohim_subject_outline(uuid, uuid) to authenticated, service_role;
