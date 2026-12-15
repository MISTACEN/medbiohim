-- Паспорт агента: роль и пределы (Том IV).
--
-- Паспорт был «просто JSON»: имя, назначение и два массива строк. Роль в нём
-- фактически жила в `purpose` («проверяющий» текстом), а пределы — нигде, хотя
-- паспорт по смыслу это договор: что агент знает, что делает и сколько ему можно.
--
-- `role` — из четырёх ролей плана; `limits` — потолки, которые считает воркер,
-- а не UI. Значения проверяет `workers/api/src/lib/agent-passport.ts`.

alter table public.agent_passports
  add column if not exists role text not null default 'mentor'
    check (role in ('mentor', 'methodist', 'importer', 'verifier'));

alter table public.agent_passports
  add column if not exists limits jsonb not null
    default '{"requests_per_day": 50, "questions_per_run": 20}'::jsonb;

comment on column public.agent_passports.role is
  'Роль агента (Том IV): наставник / методист / импортёр / проверяющий';
comment on column public.agent_passports.limits is
  'Пределы действий: requests_per_day, questions_per_run (границы проверяет приложение)';

-- Список паспортов фильтруется по владельцу — индекс по роли нужен для будущих
-- админских срезов «сколько проверяющих включено».
create index if not exists agent_passports_role_idx
  on public.agent_passports (role)
  where is_active;
