-- =============================================================================
-- DRAFT 2026-12-21 — pack-270 (волна 29): OS-APP-CONSTRUCTOR-1 —
-- «мини-инструменты» (apps): os_app_definitions + os_app_runs.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью и решения владельца. Дизайн:
-- docs/OS-APP-CONSTRUCTOR-DESIGN-2026-12-21.md (§3, §5, §7), инкремент 1 —
-- docs/OS-APP-CONSTRUCTOR-INCREMENT1-2026-12-21.md.
--
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного запуска). После сверки preflight/postflight и ревью
-- заменить `rollback;` на `commit;`.
--
-- Модель (MVP, инкремент 1):
--   * os_app_definitions — «чертёж» мини-инструмента: вид (kind), название,
--     описание и schema-jsonb со списком блоков. Блоки и источники данных —
--     ТОЛЬКО из белого списка src/shared/apps/blocks.ts (реестр — источник
--     правды и на клиенте, и в воркере workers/api/src/routes/apps.ts);
--   * schema — jsonb-объект-обёртка { blocks: [...] } (см. инкремент-док),
--     от 1 до 24 блоков, канонический формат проверяет validateAppSchema;
--   * RLS: владелец видит и пишет своё; публичные (is_public = true) читает
--     любой authenticated; чужие приватные не видны (RLS + явный фильтр и
--     guard 404 в маршруте);
--   * os_app_runs — состояние выполнения инстанса (прогресс тренажёра,
--     ответы, фильтры), §3.2 дизайна; runs изолированы по user_id.
--   * version — ревизия схемы: 1 при создании, +1 при каждом PATCH.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Таблиц ещё нет (ожидается NULL и NULL).
select to_regclass('public.os_app_definitions') as os_app_definitions_before,
       to_regclass('public.os_app_runs') as os_app_runs_before;

-- 0.2. Опорные таблицы на месте: ожидается по 1 строке в каждой.
select to_regclass('auth.users') as auth_users,
       to_regclass('public.users') as users_table;

-- -----------------------------------------------------------------------------
-- 1. Таблицы
-- -----------------------------------------------------------------------------

create table if not exists public.os_app_definitions (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references auth.users(id) on delete cascade,
  kind        text not null check (kind in ('dashboard', 'trainer', 'tracker', 'resource_hub')),
  title       text not null check (char_length(btrim(title)) between 1 and 120),
  description text check (description is null or char_length(description) <= 1000),
  schema      jsonb not null check (
    jsonb_typeof(schema) = 'object'
    and jsonb_typeof(schema -> 'blocks') = 'array'
    and jsonb_array_length(schema -> 'blocks') between 1 and 24
  ),
  is_public   boolean not null default false,
  version     integer not null default 1 check (version >= 1),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

comment on table public.os_app_definitions is
  'OS-APP-CONSTRUCTOR: «чертёж» мини-инструмента — декларативная схема блоков (чистые данные, без JS/HTML; белый список в src/shared/apps/blocks.ts).';
comment on column public.os_app_definitions.kind is
  'Вид приложения §3.1 дизайна: dashboard | trainer | tracker | resource_hub.';
comment on column public.os_app_definitions.schema is
  'JSON-объект-обёртка { blocks: [...] }, 1..24 блоков; формат и проверка — validateAppSchema (src/shared/apps/blocks.ts), отрисовка только доверенными React-компонентами (§7).';
comment on column public.os_app_definitions.version is
  'Ревизия схемы: 1 при создании, +1 при каждом изменении (PATCH /apps/:id).';

create table if not exists public.os_app_runs (
  id         uuid primary key default gen_random_uuid(),
  app_id     uuid not null references public.os_app_definitions(id) on delete cascade,
  user_id    uuid not null references auth.users(id) on delete cascade,
  state      jsonb not null default '{}'::jsonb check (jsonb_typeof(state) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.os_app_runs is
  'OS-APP-CONSTRUCTOR §3.2: состояние выполнения инстанса (прогресс, ответы, фильтры). Изолировано по user_id (RLS).';

-- -----------------------------------------------------------------------------
-- 2. Индексы
-- -----------------------------------------------------------------------------

create index if not exists os_app_definitions_owner_idx
  on public.os_app_definitions (owner_id, created_at desc);
create index if not exists os_app_definitions_public_idx
  on public.os_app_definitions (is_public, created_at desc) where is_public;
create index if not exists os_app_definitions_kind_idx
  on public.os_app_definitions (kind);

create index if not exists os_app_runs_app_idx
  on public.os_app_runs (app_id);
create index if not exists os_app_runs_user_idx
  on public.os_app_runs (user_id, updated_at desc);

-- -----------------------------------------------------------------------------
-- 3. Триггер updated_at
-- -----------------------------------------------------------------------------

create or replace function public.medbiohim_os_app_touch()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  new.updated_at := now();
  return new;
end;
$function$;

drop trigger if exists os_app_definitions_touch on public.os_app_definitions;
create trigger os_app_definitions_touch
  before update on public.os_app_definitions
  for each row execute function public.medbiohim_os_app_touch();

drop trigger if exists os_app_runs_touch on public.os_app_runs;
create trigger os_app_runs_touch
  before update on public.os_app_runs
  for each row execute function public.medbiohim_os_app_touch();

-- -----------------------------------------------------------------------------
-- 4. RLS (дизайн §5: личное — владелец; каталог — публичное читают все)
-- -----------------------------------------------------------------------------

alter table public.os_app_definitions enable row level security;
alter table public.os_app_runs enable row level security;

drop policy if exists os_app_definitions_select on public.os_app_definitions;
create policy os_app_definitions_select
  on public.os_app_definitions for select to authenticated
  using (owner_id = (select auth.uid()) or is_public = true);

drop policy if exists os_app_definitions_insert on public.os_app_definitions;
create policy os_app_definitions_insert
  on public.os_app_definitions for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists os_app_definitions_update on public.os_app_definitions;
create policy os_app_definitions_update
  on public.os_app_definitions for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists os_app_definitions_delete on public.os_app_definitions;
create policy os_app_definitions_delete
  on public.os_app_definitions for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Прогоны изолированы по пользователю: каждый видит/пишет только свои.
drop policy if exists os_app_runs_select on public.os_app_runs;
create policy os_app_runs_select
  on public.os_app_runs for select to authenticated
  using (user_id = (select auth.uid()));

drop policy if exists os_app_runs_insert on public.os_app_runs;
create policy os_app_runs_insert
  on public.os_app_runs for insert to authenticated
  with check (user_id = (select auth.uid()));

drop policy if exists os_app_runs_update on public.os_app_runs;
create policy os_app_runs_update
  on public.os_app_runs for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists os_app_runs_delete on public.os_app_runs;
create policy os_app_runs_delete
  on public.os_app_runs for delete to authenticated
  using (user_id = (select auth.uid()));

grant select, insert, update, delete on public.os_app_definitions to authenticated;
grant select, insert, update, delete on public.os_app_runs to authenticated;
grant execute on function public.medbiohim_os_app_touch() to authenticated;

-- -----------------------------------------------------------------------------
-- 5. POSTFLIGHT (сверка ожидаемых чисел; всё в той же транзакции)
-- -----------------------------------------------------------------------------

-- 5.1. Таблицы созданы (ожидается по 1 строке).
select to_regclass('public.os_app_definitions') as os_app_definitions_after,
       to_regclass('public.os_app_runs') as os_app_runs_after;

-- 5.2. RLS включена у обеих таблиц (ожидается 2 строки, true, true).
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('os_app_definitions', 'os_app_runs')
order by c.relname;

-- 5.3. Политики: 4 + 4 = 8 (ожидается 8).
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('os_app_definitions', 'os_app_runs')
order by tablename, policyname;

-- 5.4. Индексы: 5 явных + 2 первичных ключа = 7 (ожидается 7).
select tablename, indexname
from pg_indexes
where schemaname = 'public'
  and tablename in ('os_app_definitions', 'os_app_runs')
order by tablename, indexname;

-- 5.5. Триггеры updated_at: 2 (ожидается 2).
select event_object_table as table_name, trigger_name
from information_schema.triggers
where trigger_schema = 'public'
  and trigger_name in ('os_app_definitions_touch', 'os_app_runs_touch')
order by trigger_name;

-- 5.6. Функция touch создана (ожидается 1 строка, not null).
select p.proname, pg_get_function_identity_arguments(p.oid) as args
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'medbiohim_os_app_touch';

-- 5.7. Строк в новых таблицах 0 (ожидается 0 и 0): миграция схему создаёт,
--      данные не переносит и существующие таблицы не трогает.
select (select count(*)::int from public.os_app_definitions) as os_app_definitions_rows,
       (select count(*)::int from public.os_app_runs) as os_app_runs_rows;

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на `commit;` только после ревью
-- и сверки чисел выше.
rollback;
