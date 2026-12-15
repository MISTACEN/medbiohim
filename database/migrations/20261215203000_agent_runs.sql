-- Исполнитель паспорта: аудит прогонов агента (Том IV).
--
-- Паспорт до сих пор был документом без последствий. Теперь роль «проверяющий»
-- решает, можно ли проверять ответы, а пределы (requests_per_day) считаются по
-- этой таблице. Строка — один прогон: кто, по какому паспорту, когда.

create table if not exists public.agent_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  passport_id uuid references public.agent_passports(id) on delete cascade,
  kind text not null default 'check' check (kind in ('check', 'explain', 'import')),
  question_id uuid,
  created_at timestamp with time zone not null default now()
);

comment on table public.agent_runs is
  'Прогоны агентов: по ним считаются пределы паспорта (requests_per_day) и видно, что агент делал';

-- Счётчик пределов — «сегодня у этого пользователя»: индекс по (user_id, created_at).
create index if not exists agent_runs_user_day_idx
  on public.agent_runs (user_id, created_at desc);

alter table public.agent_runs enable row level security;
