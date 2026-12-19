-- У-768: feature flags в БД — включать новое постепенно, без деплоя.
--
-- Одна строка — один флаг: enabled — главный выключатель, rollout_pct — доля
-- пользователей 0..100 (клиент считает бакет по хэшу user_id: fnv1a % 100 < pct).
-- Чтение — любому вошедшему (RLS); запись идёт только из админ-маршрута
-- служебным клиентом, поэтому политик INSERT/UPDATE/DELETE здесь нет.
-- updated_at проставляет маршрут при каждом изменении.

create table if not exists public.app_flags (
  key         text primary key,
  enabled     boolean not null default false,
  rollout_pct int not null default 100 check (rollout_pct between 0 and 100),
  description text,
  updated_at  timestamptz not null default now()
);

alter table public.app_flags enable row level security;

drop policy if exists app_flags_read on public.app_flags;
create policy app_flags_read on public.app_flags
  for select to authenticated using (true);

grant select on public.app_flags to authenticated;

comment on table public.app_flags is
  'У-768: feature flags платформы. Читают все вошедшие (GET /api/v1/flags), меняет только администратор (PATCH /api/v1/admin/flags/:key) служебным клиентом. rollout_pct — доля пользователей 0..100 по хэшу user_id.';
