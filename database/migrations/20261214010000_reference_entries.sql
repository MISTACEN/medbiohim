-- Справочник предмета (Ф9-17): термины с определениями, к которым студент
-- открывает панель из карточки задания.
--
-- Текст определения — дословный фрагмент лекции кафедры (source_title,
-- source_file), а не пересказ модели: справочник не должен спорить с лекцией.
create table if not exists public.reference_entries (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,
  term text not null,
  -- Для поиска: нижний регистр, ё→е, без кавычек и лишних пробелов.
  term_norm text generated always as (lower(regexp_replace(replace(term, 'ё', 'е'), '\s+', ' ', 'g'))) stored,
  definition text not null,
  section text,
  source_title text,
  source_file text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (subject_id, term)
);

create index if not exists reference_entries_term_norm_idx on public.reference_entries (term_norm);
create index if not exists reference_entries_subject_idx on public.reference_entries (subject_id);

alter table public.reference_entries enable row level security;

-- Читают все вошедшие: справочник открыт, как и учебник.
drop policy if exists reference_entries_read on public.reference_entries;
create policy reference_entries_read on public.reference_entries
  for select to authenticated using (true);

-- Пишут только администраторы/модераторы контента.
drop policy if exists reference_entries_write on public.reference_entries;
create policy reference_entries_write on public.reference_entries
  for all to authenticated
  using (private.has_app_role(auth.uid(), 'admin')
     or private.has_app_role(auth.uid(), 'moderator'))
  with check (private.has_app_role(auth.uid(), 'admin')
     or private.has_app_role(auth.uid(), 'moderator'));
