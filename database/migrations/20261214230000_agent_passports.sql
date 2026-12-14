-- «Паспорт агента» (Том IV): явная договорённость студента со своим ИИ-агентом.
-- Паспорт описывает, что агенту разрешено читать (allowed_data) и что — делать
-- (allowed_actions) в рамках профиля владельца. Строго личные данные: RLS по owner_id.
create table if not exists public.agent_passports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  purpose text not null,
  model text,
  allowed_data jsonb not null default '[]'::jsonb,
  allowed_actions jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);
create index if not exists agent_passports_owner_idx on public.agent_passports (owner_id);
alter table public.agent_passports enable row level security;
create policy "agent_passports_own_select" on public.agent_passports for select to authenticated using (owner_id = (select auth.uid()));
create policy "agent_passports_own_insert" on public.agent_passports for insert to authenticated with check (owner_id = (select auth.uid()));
create policy "agent_passports_own_update" on public.agent_passports for update to authenticated using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "agent_passports_own_delete" on public.agent_passports for delete to authenticated using (owner_id = (select auth.uid()));
