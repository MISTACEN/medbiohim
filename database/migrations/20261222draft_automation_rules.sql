-- =============================================================================
-- DRAFT 2026-12-22 — pack-273 (волна 29): OS-AUTOMATION-1 —
-- автоматизации пользователя: правила (automation_rules) и журнал срабатываний
-- (automation_runs). Схема + RLS + индексы.
--
-- ПРИМЕНЕНА 2026-12-25 (OS-AUTOMATION этап 2, docs/OS-AUTOMATION-INCREMENT2-2026-12-25.md):
-- раннер выполнил файл с заменой финального `rollback;` на `commit;`. Тело ниже
-- оставлено как история (rollback в конце — не признак неприменения).
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ без ревью и решения владельца.
-- Проект и границы модели: docs/OS-AUTOMATION-DESIGN-2026-12-21.md (§2).
--
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется
-- (защита от случайного запуска). После сверки preflight/postflight и ревью
-- заменить `rollback;` на `commit;`.
--
-- Модель (минимальная, словари — в коде lib/automation-rules.ts):
--   * правило личное: owner_id = владелец; trigger/conditions/actions/scope —
--     jsonb, форма которых проверяется грубыми CHECK, а словари (коды
--     триггеров/действий/полей/операторов) — чистой функцией validateRule;
--   * в БД только грубые ограничения: jsonb-объект/массив, 1–5 действий,
--     max_runs_per_day 1–200 (как §2.1 дизайна);
--   * automation_runs — журнал срабатываний, пишет только service-role из
--     движка (у authenticated нет insert/update/delete); уникальный индекс
--     (rule_id, dedupe_key) — идемпотентность «правило × объект × день»;
--   * rule_id у журнала — on delete set null: история переживает удаление
--     правила; owner_id продублирован и not null, БЕЗ FK на auth.users с
--     каскадом (иначе удаление аккаунта стирало бы историю до account-deletion;
--     решение о каскаде — за ревью, см. §2.2 дизайна);
--   * RLS: владелец видит/меняет свои правила; admin читает все правила и
--     журнал (аудит); журнал для authenticated — только select.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение)
-- -----------------------------------------------------------------------------

-- 0.1. Таблиц ещё нет (ожидается NULL и NULL).
select to_regclass('public.automation_rules') as automation_rules_before,
       to_regclass('public.automation_runs') as automation_runs_before;

-- 0.2. Опорные таблицы на месте (ожидается по 1 строке в каждой).
select to_regclass('auth.users') as auth_users,
       to_regclass('public.users') as public_users,
       to_regclass('public.notifications') as notifications_table,
       to_regclass('public.srs_cards') as srs_cards_table,
       to_regclass('public.activity_events') as activity_events_table;

-- 0.3. Существующие роли (для справки; миграция их не меняет).
select count(*)::int as roles_total from public.roles;

-- 0.4. Контрольные числа существующих таблиц (до миграции; после сверки
--      должны совпасть с postflight 5.7 — миграция их не меняет).
select
  (select count(*)::int from public.notifications) as notifications_rows,
  (select count(*)::int from public.srs_cards) as srs_cards_rows;

-- -----------------------------------------------------------------------------
-- 1. Таблицы
-- -----------------------------------------------------------------------------

create table if not exists public.automation_rules (
  id                uuid primary key default gen_random_uuid(),
  owner_id          uuid not null references auth.users(id) on delete cascade,
  title             text not null,
  trigger           jsonb not null
                    check (jsonb_typeof(trigger) = 'object'),
  conditions        jsonb not null default '[]'::jsonb
                    check (jsonb_typeof(conditions) = 'array'),
  actions           jsonb not null
                    check (
                      jsonb_typeof(actions) = 'array'
                      and jsonb_array_length(actions) between 1 and 5
                    ),
  scope             jsonb not null default '{"kind":"self"}'::jsonb
                    check (jsonb_typeof(scope) = 'object'),
  is_active         boolean not null default true,
  max_runs_per_day  integer not null default 20
                    check (max_runs_per_day between 1 and 200),
  disabled_reason   text
                    check (disabled_reason is null or disabled_reason in
                      ('unknown_action', 'limit_exceeded', 'owner_scope_lost')),
  last_run_at       timestamptz,
  version           integer not null default 1 check (version >= 1),
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);

comment on table public.automation_rules is
  'OS-AUTOMATION (этап 1): личное правило автоматизации — владелец → триггер → условия → действия. Словари кодов проверяет код (lib/automation-rules.ts), в БД только грубые CHECK формы jsonb.';
comment on column public.automation_rules.trigger is
  'jsonb-объект {"code":"time.daily_at","params":{...}}; код триггера — только из белого списка validateRule.';
comment on column public.automation_rules.conditions is
  'Массив предикатов [{"field":"percent","op":"lte","value":60}]; пустой массив — без условий.';
comment on column public.automation_rules.actions is
  'Массив действий [{"type":"notify.inapp","params":{...}}], 1–5 штук; коды — только из белого списка.';
comment on column public.automation_rules.scope is
  'Адресат действия: {"kind":"self"} | {"kind":"group:<uuid>"} | {"kind":"student:<uuid>"}; не self — только teacher/admin.';
comment on column public.automation_rules.max_runs_per_day is
  'Потолок срабатываний правила в сутки (по Владивостоку), 1–200; превышение — skipped: limit_exceeded, правило не выключается.';

create table if not exists public.automation_runs (
  id             uuid primary key default gen_random_uuid(),
  -- on delete set null: журнал переживает удаление правила (см. шапку файла)
  rule_id        uuid references public.automation_rules(id) on delete set null,
  -- дублируется, чтобы журнал читался без join и переживал удаление правила;
  -- FK на auth.users с каскадом намеренно НЕ объявлен (§2.2 дизайна)
  owner_id       uuid not null,
  rule_version   integer not null default 1,
  trigger_code   text not null,
  object_type    text,
  object_id      text,
  dedupe_key     text not null,
  status         text not null
                 check (status in ('done', 'partial', 'skipped', 'failed')),
  result         jsonb not null default '{}'::jsonb
                 check (jsonb_typeof(result) in ('object', 'array')),
  error          text,
  started_at     timestamptz,
  finished_at    timestamptz,
  created_at     timestamptz not null default now()
);

comment on table public.automation_runs is
  'OS-AUTOMATION (этап 1): журнал срабатываний правил. Пишет только service-role из jobs/automation-engine.ts; у authenticated нет insert/update/delete. Хранение 90 дней (чистка — этап 2).';
comment on column public.automation_runs.dedupe_key is
  'Ключ идемпотентности: rule <rule_id>:<trigger_code>:<object_id>:<день по Владивостоку>; уникальность (rule_id, dedupe_key).';
comment on column public.automation_runs.result is
  'Итог по каждому действию: [{"type":"notify.inapp","ok":true,"ref":"<notification id>"}].';

-- -----------------------------------------------------------------------------
-- 2. Индексы (включая уникальность «правило × ключ» — идемпотентность)
-- -----------------------------------------------------------------------------

create index if not exists automation_rules_owner_active_idx
  on public.automation_rules (owner_id, is_active);
create index if not exists automation_rules_active_idx
  on public.automation_rules (is_active);

-- Идемпотентность «правило × объект × день»: повторный тик не создаёт дубль.
create unique index if not exists automation_runs_rule_dedupe_uidx
  on public.automation_runs (rule_id, dedupe_key);
create index if not exists automation_runs_owner_created_idx
  on public.automation_runs (owner_id, created_at desc);
create index if not exists automation_runs_created_idx
  on public.automation_runs (created_at);

-- -----------------------------------------------------------------------------
-- 3. RLS
-- -----------------------------------------------------------------------------

alter table public.automation_rules enable row level security;
alter table public.automation_runs enable row level security;

-- 3.1. automation_rules: владелец читает и меняет только свои (образец agent_passports).
drop policy if exists automation_rules_own_select on public.automation_rules;
create policy automation_rules_own_select
  on public.automation_rules for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists automation_rules_own_insert on public.automation_rules;
create policy automation_rules_own_insert
  on public.automation_rules for insert to authenticated
  with check (owner_id = (select auth.uid()));

drop policy if exists automation_rules_own_update on public.automation_rules;
create policy automation_rules_own_update
  on public.automation_rules for update to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

drop policy if exists automation_rules_own_delete on public.automation_rules;
create policy automation_rules_own_delete
  on public.automation_rules for delete to authenticated
  using (owner_id = (select auth.uid()));

-- Admin-чтение для аудита (тот же вид, что workshop_settings_admin_write).
drop policy if exists automation_rules_admin_select on public.automation_rules;
create policy automation_rules_admin_select
  on public.automation_rules for select to authenticated
  using (private.has_app_role((select auth.uid()), 'admin'));

-- 3.2. automation_runs: только чтение своих строк владельцем и admin;
--      insert/update/delete для authenticated НЕТ — пишет только service-role.
drop policy if exists automation_runs_own_select on public.automation_runs;
create policy automation_runs_own_select
  on public.automation_runs for select to authenticated
  using (owner_id = (select auth.uid()));

drop policy if exists automation_runs_admin_select on public.automation_runs;
create policy automation_runs_admin_select
  on public.automation_runs for select to authenticated
  using (private.has_app_role((select auth.uid()), 'admin'));

-- -----------------------------------------------------------------------------
-- 4. Гранты
-- -----------------------------------------------------------------------------

grant select, insert, update, delete on public.automation_rules to authenticated;
grant select on public.automation_runs to authenticated;

-- -----------------------------------------------------------------------------
-- 5. POSTFLIGHT (сверка ожидаемых чисел; всё в той же транзакции)
-- -----------------------------------------------------------------------------

-- 5.1. Таблицы созданы (ожидается по 1 строке).
select to_regclass('public.automation_rules') as automation_rules_after,
       to_regclass('public.automation_runs') as automation_runs_after;

-- 5.2. RLS включена у обеих таблиц (ожидается 2 строки, true, true).
select c.relname as table_name, c.relrowsecurity as rls_enabled
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('automation_rules', 'automation_runs')
order by c.relname;

-- 5.3. Политики: 5 на automation_rules + 2 на automation_runs = 7 (ожидается 7).
select schemaname, tablename, policyname, cmd
from pg_policies
where schemaname = 'public'
  and tablename in ('automation_rules', 'automation_runs')
order by tablename, policyname;

-- 5.4. Индексы: 5 явных + 2 первичных ключа = 7 (ожидается 7).
select tablename, indexname
from pg_indexes
where schemaname = 'public'
  and tablename in ('automation_rules', 'automation_runs')
order by tablename, indexname;

-- 5.5. Уникальный индекс идемпотентности на месте (ожидается 1 строка).
select indexname, indexdef
from pg_indexes
where schemaname = 'public'
  and tablename = 'automation_runs'
  and indexname = 'automation_runs_rule_dedupe_uidx';

-- 5.6. Строк в новых таблицах 0 (ожидается 0 и 0): миграция схему создаёт,
--      данные не переносит.
select (select count(*)::int from public.automation_rules) as automation_rules_rows,
       (select count(*)::int from public.automation_runs) as automation_runs_rows;

-- 5.7. Существующие таблицы не затронуты (контрольные числа до/после равны:
--      notifications/srs_cards — счётчики для сверки с preflight 0.4).
select
  (select count(*)::int from public.notifications) as notifications_rows,
  (select count(*)::int from public.srs_cards) as srs_cards_rows;

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на `commit;` только после ревью
-- и сверки чисел выше.
rollback;
