-- Прогон агента может быть планом (Том IV): роль «методист» строит план недели.
--
-- Ограничение по виду прогона было узким: check / explain / import. План — отдельный
-- вид: у него своя точка входа (GET /agents/week-plan) и свой расход дневного предела.

alter table public.agent_runs
  drop constraint if exists agent_runs_kind_check;

alter table public.agent_runs
  add constraint agent_runs_kind_check
  check (kind in ('check', 'explain', 'import', 'plan'));
