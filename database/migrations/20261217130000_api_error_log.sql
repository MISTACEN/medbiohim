-- 20261217 · Мониторинг ошибок API (пак 20, стр. 128).
--
-- ЧЕРНОВИК. Ничего не применять без ревью: миграция не проверялась на живой БД.
--
-- Назначение: таблица api_error_log для fire-and-forget записи ошибок воркера
-- (workers/api/src/lib/api-error-log.ts, точка подключения — app.onError в
-- workers/api/src/index.ts). Сегодня ошибки видны только в wrangler tail и
-- пропадают; с таблицей админ видит «какой маршрут ломается чаще всех».
--
-- Решения модели:
--  - PII не пишем: только маршрут (без query и id), метод, статус, код ошибки
--    и урезанное сообщение (300 символов);
--  - без FK на auth.users: это телеметрия сервиса, а не данные пользователя;
--  - retention — 30 дней (чистит cron по аналогии с activity_events 180 дней);
--  - чтение только через service_role/админа: RLS не отдаёт строки никому.

create table if not exists public.api_error_log (
  id uuid primary key default gen_random_uuid(),
  route text not null,
  method text not null,
  status integer not null,
  code text not null,
  request_id text,
  message text,
  created_at timestamp with time zone not null default now()
);

comment on table public.api_error_log is
  'Мониторинг ошибок API: маршрут, статус, код. Пишет воркер fire-and-forget, читает админ.';

create index if not exists api_error_log_created_idx
  on public.api_error_log (created_at desc);
create index if not exists api_error_log_route_idx
  on public.api_error_log (route, status, created_at desc);

-- RLS: таблица только для записи воркером под service_role и чтения админом.
alter table public.api_error_log enable row level security;
-- Специально без policy:_authenticated не видит ни одной строки;
-- service_role обходит RLS по умолчанию.

-- Retention 30 дней: функция для cron (аналог runActivityPrune).
create or replace function public.api_error_log_prune()
returns integer
language sql
security definer
set search_path = ''
as $$
  with deleted as (
    delete from public.api_error_log
    where created_at < now() - interval '30 days'
    returning 1
  )
  select count(*)::int from deleted
$$;

-- Ужесточение (ledger-reconcile 27.12.2026): SECURITY DEFINER prune не должен быть
-- доступен клиентам PostgREST; таблица — только service_role.
revoke all on table public.api_error_log from public, anon, authenticated;
revoke all on function public.api_error_log_prune() from public, anon, authenticated;
grant execute on function public.api_error_log_prune() to service_role;
grant select, insert on table public.api_error_log to service_role;
