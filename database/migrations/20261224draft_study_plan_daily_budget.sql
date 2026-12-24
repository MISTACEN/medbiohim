-- =============================================================================
-- DRAFT 2026-12-24 — Этап 1 подготовки к зачётам: дневной бюджет времени плана.
--
-- ПРИМЕНЕНА 2026-12-25 (транзакционно; preflight/postflight сверены). Исторический файл-черновик сохранён как есть.
-- Файл обёрнут в begin/rollback: при запуске целиком НИЧЕГО не сохраняется.
--
-- daily_minutes — сколько минут в день студент готов тратить на план события
-- (15/30/60/…); планировщик buildPlanDays ограничивает число шагов в день и
-- переносит остаток на следующие учебные дни. Значение по умолчанию 30.
-- =============================================================================

begin;

-- 0. PREFLIGHT: колонки ещё нет (ожидается 0)
select count(*)::int as daily_minutes_before
from information_schema.columns
where table_schema = 'public'
  and table_name = 'study_plans'
  and column_name = 'daily_minutes';

-- 1. Колонка + ограничение
alter table public.study_plans
  add column if not exists daily_minutes integer not null default 30;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'study_plans_daily_minutes_check'
      and conrelid = 'public.study_plans'::regclass
  ) then
    alter table public.study_plans
      add constraint study_plans_daily_minutes_check
      check (daily_minutes between 5 and 240);
  end if;
end
$$;

comment on column public.study_plans.daily_minutes is
  'Этап 1: дневной бюджет времени на подготовку к событию (минуты, 5..240).';

-- 2. POSTFLIGHT: колонка есть, default 30, ограничение на месте
select column_name, data_type, column_default, is_nullable
from information_schema.columns
where table_schema = 'public'
  and table_name = 'study_plans'
  and column_name = 'daily_minutes';

select conname
from pg_constraint
where conname = 'study_plans_daily_minutes_check';

-- ЗАЩИТА ОТ СЛУЧАЙНОГО ПРИМЕНЕНИЯ: заменить на commit; только после ревью.
rollback;

-- Откат (после применения):
-- alter table public.study_plans drop constraint if exists study_plans_daily_minutes_check;
-- alter table public.study_plans drop column if exists daily_minutes;
