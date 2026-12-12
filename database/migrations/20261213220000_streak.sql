-- Серия дней подряд (стрик).
--
-- Считаем по дням, в которые студент хоть раз ответил (user_question_states
-- .last_seen_at), а не по XP: повторный ответ XP не платит, но день занятий —
-- реальный.
--
-- Метод «островов»: у подряд идущих дней разность `d - row_number()` одна и та
-- же, поэтому группировка по ней даёт непрерывные серии. Текущая серия — та,
-- что заканчивается сегодня или вчера (день ещё не закончился, серия не рвётся).

create or replace function public.me_streak(p_user uuid)
returns table (current_streak integer, best_streak integer)
language sql
stable
security definer
set search_path = public
as $$
  with days as (
    select distinct (s.last_seen_at at time zone 'Asia/Vladivostok')::date as d
    from public.user_question_states s
    where s.user_id = p_user
  ),
  ranked as (
    select d, d - (row_number() over (order by d))::int as grp
    from days
  ),
  islands as (
    select grp, count(*)::int as len, max(d) as last_day
    from ranked
    group by grp
  )
  select
    coalesce((select len from islands where last_day >= current_date - 1 order by last_day desc limit 1), 0) as current_streak,
    coalesce((select max(len) from islands), 0) as best_streak
$$;

grant execute on function public.me_streak(uuid) to service_role;
