-- =============================================================================
-- DRAFT 2026-12-24 — Этап 1 подготовки к зачётам: серверный прогресс аттестаций
-- (attestation_progress) вместо localStorage браузера.
--
-- ПРИМЕНЕНА 2026-12-25 (транзакционно; preflight/postflight сверены). Исторический файл-черновик сохранён как есть.
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется.
-- После сверки preflight/postflight заменить `rollback;` на `commit;`.
--
-- Модель: одна строка на пользователя + предмет + аттестацию; состояние —
-- jsonb-объект с ключами read/correct/tasks/checked/answers/drafts
-- (тот же формат, что serializeAttestationProgress в
-- src/lib/attestation-storage.ts). RLS owner-only: чужой прогресс не виден.
-- =============================================================================

begin;

-- 0. PREFLIGHT
select to_regclass('public.attestation_progress') as attestation_progress_before;

-- 1. Таблица
create table if not exists public.attestation_progress (
  id               uuid primary key default gen_random_uuid(),
  user_id          uuid not null references auth.users(id) on delete cascade,
  subject_slug     text not null check (char_length(subject_slug) between 1 and 100),
  attestation_slug text not null check (char_length(attestation_slug) between 1 and 120),
  state            jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (user_id, subject_slug, attestation_slug)
);

comment on table public.attestation_progress is
  'Этап 1: серверный прогресс прохождения аттестации (read/correct/tasks/checked/answers/drafts), замена localStorage.';
comment on column public.attestation_progress.state is
  'jsonb-объект: read[], correct[], tasks[], checked[], answers{topicKey: number[]}, drafts{topicKey: string}.';

create index if not exists attestation_progress_owner_idx
  on public.attestation_progress (user_id, updated_at desc);

-- 2. updated_at
create or replace function public.medbiohim_attestation_progress_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists attestation_progress_touch on public.attestation_progress;
create trigger attestation_progress_touch
  before update on public.attestation_progress
  for each row execute function public.medbiohim_attestation_progress_touch();

-- 3. RLS
alter table public.attestation_progress enable row level security;

drop policy if exists attestation_progress_select on public.attestation_progress;
create policy attestation_progress_select
  on public.attestation_progress for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists attestation_progress_insert on public.attestation_progress;
create policy attestation_progress_insert
  on public.attestation_progress for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists attestation_progress_update on public.attestation_progress;
create policy attestation_progress_update
  on public.attestation_progress for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists attestation_progress_delete on public.attestation_progress;
create policy attestation_progress_delete
  on public.attestation_progress for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.attestation_progress to authenticated;
revoke all on public.attestation_progress from anon;
grant execute on function public.medbiohim_attestation_progress_touch() to authenticated;

-- 4. POSTFLIGHT (ожидается: таблица есть, RLS true, 4 политики, 0 строк)
select to_regclass('public.attestation_progress') as attestation_progress_after;

select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relname = 'attestation_progress';

select policyname, cmd
from pg_policies
where schemaname = 'public' and tablename = 'attestation_progress'
order by policyname;

select (select count(*)::int from public.attestation_progress) as rows_after;

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на commit; только после ревью.
rollback;

-- Откат (после применения):
-- drop table if exists public.attestation_progress;
-- drop function if exists public.medbiohim_attestation_progress_touch();
