-- =============================================================================
-- DRAFT 2026-12-24 — Этап 1: диагностика дублей предметов и ссылок расписания
-- на выключенную строку subjects (причина «тем не найдено» у зачёта химии).
--
-- ТОЛЬКО ЧТЕНИЕ. Файл обёрнут в begin/rollback и ничего не меняет.
-- Применение remap-обновления — отдельное решение владельца после сверки
-- отчёта (см. шаг 4, закомментированный UPDATE).
-- =============================================================================

begin;

-- 1. Дубли предметов с одинаковым названием (активен обычно только один).
select name,
       count(*)::int as n,
       array_agg(id) as ids,
       array_agg(coalesce(slug, '∅')) as slugs,
       array_agg(is_active) as actives
from public.subjects
group by name
having count(*) > 1
order by n desc;

-- 2. Будущие события расписания, ссылающиеся на выключенный предмет.
select se.id as event_id,
       se.date,
       se.event_kind,
       se.subject_id,
       se.subject_name,
       s.slug,
       s.is_active
from public.schedule_entries se
join public.subjects s on s.id = se.subject_id
where se.date >= current_date
  and s.is_active = false
order by se.date;

-- 3. Предлагаемое сопоставление: активный предмет с тем же названием и slug.
select se.id as event_id,
       se.subject_id as old_subject_id,
       a.id as active_subject_id,
       a.slug as active_slug,
       se.date,
       se.event_kind
from public.schedule_entries se
join public.subjects old on old.id = se.subject_id and old.is_active = false
join lateral (
  select s2.id, s2.slug
  from public.subjects s2
  where s2.name = old.name
    and s2.is_active = true
    and s2.slug is not null
  order by s2.id
  limit 1
) a on true
where se.date >= current_date
order by se.date;

-- 4. Применение (ТОЛЬКО после ревью отчёта и решения владельца; пока закомментировано):
-- update public.schedule_entries se
--    set subject_id = a.active_subject_id
--   from (
--     select se2.id as event_id, a2.id as active_subject_id
--     from public.schedule_entries se2
--     join public.subjects old on old.id = se2.subject_id and old.is_active = false
--     join lateral (
--       select s2.id from public.subjects s2
--       where s2.name = old.name and s2.is_active = true and s2.slug is not null
--       order by s2.id limit 1
--     ) a2 on true
--     where se2.date >= current_date
--   ) a
--  where se.id = a.event_id;
--
-- Код уже умеет обходить такие дубли без правки данных:
-- workers/api/src/routes/study-prep/planning/readiness.ts (subjectAlias).

rollback;
