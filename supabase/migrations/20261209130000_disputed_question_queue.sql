-- У-503: очередь ручных проверок спорных вопросов (перепроверка арбитра против разбора).
--
-- Пишет её маршрут `POST /api/v1/ai/disputed` (workers/api/src/routes/ai/disputed.ts),
-- читает `GET /api/v1/ai/disputed` под клиентом пользователя — поэтому RLS ниже
-- обязательна: студент видит только свои записи, вставка только от себя.
--
-- Файл миграции НЕ применён (по регламенту репозитория прод-SQL выполняет
-- maintainer). До применения маршрут отвечает 503 DB_ERROR — это ожидаемо.

create table if not exists public.disputed_question_queue (
  id uuid primary key default gen_random_uuid(),
  question_id uuid not null references public.questions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  dispute_reason text not null check (char_length(dispute_reason) between 1 and 2000),
  ai_verdict jsonb not null default '{}'::jsonb,
  breakdown_verdict jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'in_review', 'resolved', 'rejected')),
  resolution_note text,
  resolved_by uuid references auth.users(id) on delete set null,
  resolved_at timestamptz,
  created_at timestamptz not null default now()
);

-- один и тот же студент не плодит дубли по одному вопросу, пока запись не закрыта
create unique index if not exists disputed_question_queue_open_uniq
  on public.disputed_question_queue (question_id, user_id)
  where status in ('pending', 'in_review');

create index if not exists disputed_question_queue_status_idx
  on public.disputed_question_queue (status, created_at desc);

create index if not exists disputed_question_queue_user_idx
  on public.disputed_question_queue (user_id, created_at desc);

alter table public.disputed_question_queue enable row level security;

drop policy if exists disputed_queue_select_own on public.disputed_question_queue;
create policy disputed_queue_select_own on public.disputed_question_queue
  for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists disputed_queue_insert_own on public.disputed_question_queue;
create policy disputed_queue_insert_own on public.disputed_question_queue
  for insert to authenticated
  with check (user_id = (select auth.uid()) and status = 'pending');

-- разбор очереди — только кафедра/админ (роли из public.roles)
drop policy if exists disputed_queue_select_staff on public.disputed_question_queue;
create policy disputed_queue_select_staff on public.disputed_question_queue
  for select to authenticated
  using (
    exists (
      select 1
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = (select auth.uid())
        and r.code in ('admin', 'teacher')
    )
  );

drop policy if exists disputed_queue_update_staff on public.disputed_question_queue;
create policy disputed_queue_update_staff on public.disputed_question_queue
  for update to authenticated
  using (
    exists (
      select 1
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = (select auth.uid())
        and r.code in ('admin', 'teacher')
    )
  )
  with check (status in ('in_review', 'resolved', 'rejected'));

grant select, insert on public.disputed_question_queue to authenticated;
grant update on public.disputed_question_queue to authenticated;

-- Defense-in-depth (ledger-reconcile 27.12.2026): Supabase default privileges
-- выдают таблицы anon; RLS уже отсекает (0 anon-политик), но убираем и гранты.
revoke all on table public.disputed_question_queue from public, anon;
