-- Дневная норма и XP (Ф9-19, Ф9-20).
--
-- Норма не блокирует учёбу: это только счётчик «сегодня N из 12». XP пишется
-- за ответы, зачтённые лабораторные и письменные ответы; повторный ответ по
-- тому же вопросу XP не даёт — за это отвечает уникальный индекс по ref_id.
--
-- Почему отдельная таблица, а не счётчик в users: нужен журнал (когда, за что,
-- сколько) — без него «+30 XP» нельзя ни проверить, ни откатить, ни показать
-- историю.

alter table public.users
  add column if not exists daily_target integer not null default 12
  check (daily_target between 0 and 200);

create table if not exists public.xp_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null check (kind in ('answer', 'correct', 'lab', 'long')),
  points integer not null check (points between 0 and 1000),
  -- Вопрос, попытка лабораторной или письменный ответ — то, за что начислено.
  ref_id text null,
  day date not null default current_date,
  created_at timestamptz not null default now()
);

-- Один и тот же факт начисления — один раз навсегда: повторный ответ на тот же
-- вопрос не фармит XP, а перезапуск лабораторной не даёт второй раз.
create unique index if not exists xp_events_ref_once
  on public.xp_events (user_id, kind, ref_id)
  where ref_id is not null;

create index if not exists xp_events_user_day
  on public.xp_events (user_id, day);

alter table public.xp_events enable row level security;

drop policy if exists xp_events_own on public.xp_events;
create policy xp_events_own on public.xp_events
  for select using (auth.uid() = user_id);

grant select on public.xp_events to authenticated;
grant all on public.xp_events to service_role;

-- Сводка «сегодня» за один запрос: сколько вопросов закрыто верно за сегодня,
-- сколько всего отвечено и сколько XP набежало (за всё время и за сегодня).
create or replace function public.me_today(p_user uuid)
returns table (answered_today integer, correct_today integer, xp_today integer, xp_total integer)
language sql
stable
security definer
set search_path = public
as $$
  select
    coalesce((select count(*)::int from public.user_question_states s
              where s.user_id = p_user and s.last_seen_at >= current_date), 0) as answered_today,
    coalesce((select count(*)::int from public.user_question_states s
              where s.user_id = p_user and s.status = 'completed'
                and s.last_seen_at >= current_date), 0) as correct_today,
    coalesce((select sum(points)::int from public.xp_events e
              where e.user_id = p_user and e.day = current_date), 0) as xp_today,
    coalesce((select sum(points)::int from public.xp_events e
              where e.user_id = p_user), 0) as xp_total
$$;

grant execute on function public.me_today(uuid) to service_role;
