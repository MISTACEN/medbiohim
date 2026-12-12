-- MEDBIOHIM · лабораторные: таблицы в public
-- Дата: 2026-12-13
-- Зачем: код воркера (workers/api/src/routes/labs/*) уже отдаёт /api/v1/labs,
-- но ни схемы `labs`, ни public-таблиц в прод-базе не было — каталог приходил
-- с available:false и подписью «раздел готовится». Миграция 001_interactive_labs_module.sql
-- создавала схему `labs` и содержала ошибку (pg_namespace.nname), поэтому никогда не применялась.
-- Здесь — public-таблицы ровно под то, что читает и пишет код.

create table if not exists public.lab_templates (
  id uuid primary key default gen_random_uuid(),
  slug text unique,
  title text not null,
  description text,
  subject_area text not null check (subject_area in ('physiology','biochemistry','histology','anatomy','pharmacology')),
  difficulty_level text not null default 'beginner' check (difficulty_level in ('beginner','intermediate','advanced')),
  estimated_duration_min integer check (estimated_duration_min is null or estimated_duration_min between 1 and 600),
  content_body jsonb not null default '{}'::jsonb,     -- шаги сценария: {"goal","equipment","steps":[{order,type,title,prompt,...,correct|answer}]}
  is_published boolean not null default false,
  prerequisite_lab_id uuid references public.lab_templates(id) on delete set null,
  published_by uuid references auth.users(id) on delete set null,
  published_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.lab_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  template_id uuid references public.lab_templates(id) on delete set null,
  lab_type text not null check (lab_type in ('physiology','biochemistry','histology','anatomy','pharmacology')),
  lab_name text not null,
  status text not null default 'in_progress' check (status in ('not_started','in_progress','completed','archived')),
  progress_pct integer not null default 0 check (progress_pct between 0 and 100),
  started_at timestamptz not null default now(),
  last_updated_at timestamptz not null default now(),
  completed_at timestamptz,
  metadata jsonb not null default '{}'::jsonb
);

create index if not exists lab_sessions_user_idx on public.lab_sessions (user_id, started_at desc);
create index if not exists lab_sessions_template_idx on public.lab_sessions (template_id);

create table if not exists public.laboratory_checkpoints (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.lab_sessions(id) on delete cascade,
  checkpoint_order integer not null check (checkpoint_order >= 0),
  checkpoint_type text not null check (checkpoint_type in ('identification','dissection','simulation','quiz','calculation')),
  title text not null,
  description text,
  question_snapshot jsonb,
  expected_answer_schema jsonb,
  max_points numeric(5,2) not null default 10 check (max_points >= 0),
  is_mandatory boolean not null default true,
  created_at timestamptz not null default now(),
  unique (session_id, checkpoint_order)
);

create index if not exists laboratory_checkpoints_session_idx on public.laboratory_checkpoints (session_id, checkpoint_order);

create table if not exists public.laboratory_results (
  id uuid primary key default gen_random_uuid(),
  checkpoint_id uuid not null references public.laboratory_checkpoints(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  submitted_at timestamptz not null default now(),
  user_answers jsonb,
  score numeric(6,4) check (score is null or score >= 0),
  max_score numeric(6,4) check (max_score is null or max_score >= 0),
  percent_correct numeric(5,2) check (percent_correct is null or percent_correct between 0 and 100),
  is_correct boolean not null default false,
  feedback text,
  grading_status text not null default 'pending' check (grading_status in ('pending','auto_graded','manual_review','graded')),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (checkpoint_id, user_id)                    -- код делает maybeSingle + update по этой паре
);

create index if not exists laboratory_results_user_idx on public.laboratory_results (user_id, submitted_at desc);

-- RLS: студент видит только свои сессии и результаты; шаблоны — только опубликованные.
alter table public.lab_templates enable row level security;
alter table public.lab_sessions enable row level security;
alter table public.laboratory_checkpoints enable row level security;
alter table public.laboratory_results enable row level security;

drop policy if exists lab_templates_read on public.lab_templates;
create policy lab_templates_read on public.lab_templates
  for select to authenticated using (is_published);

drop policy if exists lab_templates_admin_write on public.lab_templates;
create policy lab_templates_admin_write on public.lab_templates
  for all to authenticated
  using (exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.code = 'admin'
  ))
  with check (exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid() and r.code = 'admin'
  ));

drop policy if exists lab_sessions_own on public.lab_sessions;
create policy lab_sessions_own on public.lab_sessions
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

drop policy if exists laboratory_checkpoints_own on public.laboratory_checkpoints;
create policy laboratory_checkpoints_own on public.laboratory_checkpoints
  for select to authenticated
  using (exists (select 1 from public.lab_sessions s where s.id = session_id and s.user_id = auth.uid()));

drop policy if exists laboratory_results_own on public.laboratory_results;
create policy laboratory_results_own on public.laboratory_results
  for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());

grant select on public.lab_templates to authenticated;
grant select, insert, update on public.lab_sessions to authenticated;
grant select on public.laboratory_checkpoints to authenticated;
grant select, insert, update on public.laboratory_results to authenticated;

comment on table public.lab_templates is 'Шаблоны лабораторных: сценарий в content_body (шаги, приборы, эталоны)';
comment on table public.lab_sessions is 'Попытка студента: шапка сессии лабораторной';
comment on table public.laboratory_checkpoints is 'Шаги внутри сессии: проверки, вопросы, расчёты';
comment on table public.laboratory_results is 'Ответы по шагам и баллы. Уникально по (checkpoint_id, user_id)';
