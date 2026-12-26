-- =============================================================================
-- SEC-004B (волна 61, 26.12.2026): сверка auth.uid() у 4 user-param RPC
--
-- Решение владельца (26.12): вариант А — «хелперы authenticated, user-param →
-- auth.uid(), data RPC → service-only». Часть A+B (revoke anon у 20, revoke
-- authenticated у 4 лишних) применена координатором 26.12
-- (database/migrations/20261226070000draft_sec004_revoke_grants.sql).
--
-- Здесь — additive, идемпотентная миграция: у 4 функций, принимающих id
-- пользователя параметром, в начало тела добавлена проверка
--   auth.uid() is not null and auth.uid() is distinct from <param_user>
-- → raise exception 'FORBIDDEN' using errcode = '42501'.
-- Сервисный вызов (service_role, auth.uid() is null) продолжает работать без
-- изменений; прямой PostgREST-вызов authenticated с чужим user_id — 42501.
--
-- Тела/returns/stable/security definer/set search_path сохранены как в
-- актуальных миграциях (единственное изменение — language sql → plpgsql ради
-- raise exception и обёртка исходного select в return query):
--   * me_streak(p_user uuid)                     — 20261213220000_streak.sql
--   * me_today(p_user uuid)                      — 20261213200000_daily_target_xp.sql
--   * medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)
--                                                — 20261214180000_subject_outline.sql
--   * questions_topic_progress(p_subject uuid, p_user uuid)
--                                                — 20261213160000_topic_progress.sql
-- Гранты не меняются: authenticated и service_role сохраняют EXECUTE (part A уже
-- снял public/anon). Guard в конце файла это проверяет.
--
-- Источник: docs/SEC-GRANTS-INVENTORY-2026-12-26.md §3.1, §5(б), §6.
-- =============================================================================

begin;

-- 1. me_streak(p_user uuid) — серия дней подряд (20261213220000_streak.sql)
create or replace function public.me_streak(p_user uuid)
returns table (current_streak integer, best_streak integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from p_user then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  with days as (
    select distinct (s.last_seen_at at time zone 'Asia/Vladivostok')::date as d
    from public.user_question_states s
    where s.user_id = p_user
  ),
  ranked as (
    select d, d - (row_number() over (order by d))::int as grp
    from days
  ),
  islands as (
    select grp, count(*)::int as len, max(d) as last_day
    from ranked
    group by grp
  )
  select
    coalesce((select len from islands where last_day >= current_date - 1 order by last_day desc limit 1), 0) as current_streak,
    coalesce((select max(len) from islands), 0) as best_streak;
end;
$$;

-- 2. me_today(p_user uuid) — дневная норма и XP (20261213200000_daily_target_xp.sql)
create or replace function public.me_today(p_user uuid)
returns table (answered_today integer, correct_today integer, xp_today integer, xp_total integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from p_user then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  select
    coalesce((select count(*)::int from public.user_question_states s
              where s.user_id = p_user and s.last_seen_at >= current_date), 0) as answered_today,
    coalesce((select count(*)::int from public.user_question_states s
              where s.user_id = p_user and s.status = 'completed'
                and s.last_seen_at >= current_date), 0) as correct_today,
    coalesce((select sum(points)::int from public.xp_events e
              where e.user_id = p_user and e.day = current_date), 0) as xp_today,
    coalesce((select sum(points)::int from public.xp_events e
              where e.user_id = p_user), 0) as xp_total;
end;
$$;

-- 3. medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)
--    (20261214180000_subject_outline.sql)
create or replace function public.medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)
returns table(total integer, solved integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from p_user_id then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  with subject_row as (
    select id, slug from public.subjects where id = p_subject_id
  ),
  bank as (
    select q.id
      from public.questions q
      join public.topics t on t.id = q.topic_id
      join public.modules m on m.id = t.module_id
     where m.subject_id = p_subject_id
       and q.is_published
       and q.archived_at is null
  ),
  solved_training as (
    select distinct ta.question_id::text as question_id
      from public.training_answers ta
      join public.trainings tr on tr.id = ta.training_id
      -- Слаги не совпадают буквально: в предметах `histology_cytology`, а
      -- тренировки пишут короткий `histology`. Сравниваем по первому слову.
      join subject_row sr on sr.slug = tr.subject_slug or split_part(sr.slug, '_', 1) = tr.subject_slug
     where tr.user_id = p_user_id
       and ta.is_correct is true
  ),
  -- Практика (тренажёр по теме) пишет не ответы, а состояние вопроса:
  -- user_question_states.status = 'completed'. Без этого источникa шапка
  -- показывала «решено 4», хотя в теме «Кровь» уже был верный ответ.
  solved_states as (
    select distinct s.question_id::text as question_id
      from public.user_question_states s
     where s.user_id = p_user_id
       and s.status = 'completed'
  ),
  solved_tests as (
    select distinct tans.question_id::text as question_id
      from public.test_answers tans
      join public.test_attempts att on att.id = tans.attempt_id
     where att.user_id = p_user_id
       and tans.is_correct is true
  )
  select
    (select count(*)::int from bank) as total,
    -- «Решено» — сколько РАЗНЫХ вопросов студент закрыл верно по этому
    -- предмету. Пересечение только с банком давало вечный ноль: у 1 040
    -- опубликованных вопросов topic_id пуст, и ответы тренировки в банк не
    -- попадали. Считаем по тренировкам предмета и по тестам, но не больше
    -- total — иначе строка «1 200 из 902» читалась бы как ошибка.
    least(
      (select count(*)::int from (
         select question_id from solved_training
         union
         select question_id from solved_states
         union
         select question_id from solved_tests
       ) solved_all),
      (select count(*)::int from bank)
    ) as solved;
end;
$$;

-- 4. questions_topic_progress(p_subject uuid, p_user uuid)
--    (20261213160000_topic_progress.sql)
create or replace function public.questions_topic_progress(p_subject uuid, p_user uuid)
returns table (topic_id uuid, solved integer)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and auth.uid() is distinct from p_user then
    raise exception 'FORBIDDEN' using errcode = '42501';
  end if;

  return query
  select q.topic_id, count(distinct q.id)::int as solved
  from public.user_question_states s
  join public.questions q on q.id = s.question_id
  where s.user_id = p_user
    and s.status = 'completed'
    and q.subject_id = p_subject
    and q.is_published = true
    and q.archived_at is null
    and q.topic_id is not null
  group by q.topic_id;
end;
$$;

-- guard: 4 функции на месте, security definer, тело содержит сверку auth.uid(),
-- authenticated и service_role сохранили EXECUTE (гранты не менялись).
do $$
declare
  v_sig text;
  v_bad text := '';
  r record;
begin
  foreach v_sig in array array[
    'public.me_streak(uuid)',
    'public.me_today(uuid)',
    'public.medbiohim_subject_outline(uuid, uuid)',
    'public.questions_topic_progress(uuid, uuid)'
  ] loop
    if to_regprocedure(v_sig) is null then
      v_bad := v_bad || v_sig || ' missing; ';
      continue;
    end if;
    select p.prosecdef as prosecdef, p.prosrc as prosrc, p.proconfig as proconfig
      into r
      from pg_proc p
     where p.oid = v_sig::regprocedure;
    if not coalesce(r.prosecdef, false) then
      v_bad := v_bad || v_sig || ' not security definer; ';
    end if;
    if position('auth.uid()' in coalesce(r.prosrc, '')) = 0 then
      v_bad := v_bad || v_sig || ' has no auth.uid() check; ';
    end if;
    if r.proconfig is null then
      v_bad := v_bad || v_sig || ' has no pinned search_path; ';
    end if;
    if not has_function_privilege('authenticated', v_sig::regprocedure, 'EXECUTE') then
      v_bad := v_bad || v_sig || ' authenticated lost EXECUTE; ';
    end if;
    if not has_function_privilege('service_role', v_sig::regprocedure, 'EXECUTE') then
      v_bad := v_bad || v_sig || ' service_role lost EXECUTE; ';
    end if;
  end loop;
  if v_bad <> '' then
    raise exception 'SEC-004B guard failed: %', v_bad;
  end if;
end $$;

commit;

-- Post-apply verification:
--   1) чужая сверка (authenticated): select ... из-под user-JWT с p_user = чужой uuid
--      → SQLSTATE 42501 / message 'FORBIDDEN';
--   2) сервисный путь (auth.uid() is null) → как раньше возвращает строки.
--
-- Откат (вернуть тела language sql без сверки — определения из миграций,
-- перечисленных в шапке файла): выполнить create or replace function ... language sql
-- из исходных файлов 20261213160000, 20261213200000, 20261213220000, 20261214180000.
