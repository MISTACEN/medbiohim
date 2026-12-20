-- =============================================================================
-- Проверка правила курс-гейта RPC public.medbiohim_start_test_attempt
-- (У-032-BLOCKER, pack-192, 2026-12-21). ТОЛЬКО ЧТЕНИЕ: ни одной записи,
-- в конце rollback. Запускать на проде можно как есть:
--   psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/20261220draft_fix_start_test_attempt.verify.sql
-- Ожидается: блок A — 8/8 ok = true; блок B — 14 строк new_decision = 'allow',
--            old_decision = '403 INVALID_SUBJECT_CONTEXT' ровно у 12 строк.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- A. Сценарии (student right course / wrong course / no schedule entry).
--    Предикат повторён как в теле функции: 403, когда оба курса заданы,
--    subject_course > group_course (новое правило; старое — <>) и у группы
--    нет активной пары по предмету.
-- -----------------------------------------------------------------------------
with scenarios(name, subject_course, group_course, has_schedule_entry, expected_new) as (
  values
    ('right course: 2 = 2, no entry',                2, 2, false, 'allow'),
    ('past course: 1 < 2, no entry (5 банков курса 1)', 1, 2, false, 'allow'),
    ('past course: 2 < 4, no entry',                 2, 4, false, 'allow'),
    ('wrong course: 3 > 2, no entry',                3, 2, false, '403 INVALID_SUBJECT_CONTEXT'),
    ('wrong course: 5 > 4, no entry',                5, 4, false, '403 INVALID_SUBJECT_CONTEXT'),
    ('wrong course: 3 > 2, with schedule entry',     3, 2, true,  'allow'),
    ('subject course unknown (NULL)',                null, 2, false, 'allow'),
    ('group course unknown (NULL)',                  1, null, false, 'allow')
),
decisions as (
  select name, subject_course, group_course, has_schedule_entry, expected_new,
         case when subject_course is not null and group_course is not null
                   and subject_course <> group_course and not has_schedule_entry
              then '403 INVALID_SUBJECT_CONTEXT' else 'allow' end as old_rule,
         case when subject_course is not null and group_course is not null
                   and subject_course > group_course and not has_schedule_entry
              then '403 INVALID_SUBJECT_CONTEXT' else 'allow' end as new_rule
    from scenarios
)
select name, subject_course, group_course, has_schedule_entry,
       old_rule, new_rule, expected_new,
       (new_rule = expected_new) as ok
  from decisions
 order by name;

-- -----------------------------------------------------------------------------
-- B. Прод-данные: 7 банков посева × активные группы, старое и новое правило.
-- -----------------------------------------------------------------------------
with pairs as (
  select t.source_key,
         s.slug as subject_slug,
         s.course_number as subject_course,
         g.code as group_code,
         g.course_number as group_course,
         exists (
           select 1
             from public.schedules sch
             join public.schedule_entries se on se.schedule_id = sch.id
            where sch.group_id = g.id
              and sch.is_active = true
              and se.subject_id = s.id
              and coalesce(se.is_cancelled, false) = false
         ) as has_active_entry
    from public.tests t
    join public.subjects s on s.id = t.subject_id
   cross join public.groups g
   where t.source_key like 'full:%'
     and t.is_published = true
     and t.archived_at is null
     and g.is_active = true
)
select source_key, subject_slug, subject_course, group_code, group_course, has_active_entry,
       case when subject_course is not null and group_course is not null
                 and subject_course <> group_course and not has_active_entry
            then '403 INVALID_SUBJECT_CONTEXT' else 'allow' end as old_decision,
       case when subject_course is not null and group_course is not null
                 and subject_course > group_course and not has_active_entry
            then '403 INVALID_SUBJECT_CONTEXT' else 'allow' end as new_decision
  from pairs
 order by subject_course nulls last, source_key, group_code;

-- Итог по правилу: сколько пар было бы 403 и сколько станет.
with pairs as (
  select s.course_number as subject_course,
         g.course_number as group_course,
         exists (
           select 1
             from public.schedules sch
             join public.schedule_entries se on se.schedule_id = sch.id
            where sch.group_id = g.id
              and sch.is_active = true
              and se.subject_id = s.id
              and coalesce(se.is_cancelled, false) = false
         ) as has_active_entry
    from public.tests t
    join public.subjects s on s.id = t.subject_id
   cross join public.groups g
   where t.source_key like 'full:%'
     and t.is_published = true
     and t.archived_at is null
     and g.is_active = true
)
select count(*)::int as pairs_total,
       count(*) filter (where subject_course is not null and group_course is not null
                          and subject_course <> group_course and not has_active_entry)::int as old_blocked_403,
       count(*) filter (where subject_course is not null and group_course is not null
                          and subject_course > group_course and not has_active_entry)::int as new_blocked_403
  from pairs;

rollback;
