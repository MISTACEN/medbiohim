-- Свои документы → тесты (14.12.2026).
--
-- Студент приносит свой конспект (текст/PDF, извлечённый текст) и получает
-- по нему набор вопросов с эталоном. Храним результат у себя: это личная
-- колода, как у card-packs, а не контент кафедры.
create table if not exists public.own_quizzes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  source_chars integer not null default 0,
  -- [{ text, options: [{label, correct}], explanation }]
  questions jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists own_quizzes_user_idx on public.own_quizzes (user_id, created_at desc);

alter table public.own_quizzes enable row level security;

drop policy if exists own_quizzes_own on public.own_quizzes;
create policy own_quizzes_own on public.own_quizzes
  for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());
