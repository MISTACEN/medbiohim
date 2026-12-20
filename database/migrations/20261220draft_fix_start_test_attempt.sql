-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без решения владельца (pack-192 / волна 20, 2026-12-21)
-- У-032-BLOCKER: RPC public.medbiohim_start_test_attempt блокирует старт тестов
-- по дисциплинам пройденных курсов при отсутствии активной записи расписания.
--
-- СОСТОЯНИЕ ПРОДА (только SELECT, снимок 2026-12-21; см. отчёт pack-192):
--   * RPC совпадает с database/migrations/20261216070000_question_snapshot_criteria.sql
--     (prosrc 8995 символов, md5 4df37f8dafeda3dbaa6ed22030136351, normalized equal).
--   * Блок 403 INVALID_SUBJECT_CONTEXT (строки 105-118):
--       IF subject.course_number IS NOT NULL
--          AND group.course_number IS NOT NULL
--          AND subject.course_number <> group.course_number
--          AND NOT EXISTS (<активная schedule_entry группы по предмету>)
--       THEN 403 'Предмет не относится к курсу выбранной группы'.
--   * 5 банков курса 1 (Биология ×2, История России, Мат. анализ, Неорг. химия)
--     у всех имеют subjects.course_number = 1, semester 1/2, specialty_slug NULL,
--     is_active = true. Активных групп курса 1 в БД НЕТ вообще: активны
--     «МБХ-201» (course_number = 2, 10 участников, 1 активное расписание,
--     346 занятий — но ни одного по этим 5 предметам) и «МБ-301»
--     (course_number = 4, 0 участников, расписаний 0). Две неактивные группы
--     (course_number NULL) в выборку RPC не попадают (g.is_active = true).
--     Назначений test_assignments на все 7 банков — 0.
--     → у единственной живой группы МБХ-201 subject.course_number (1) <>
--       group.course_number (2), активной schedule_entry по этим предметам нет
--       → 403 INVALID_SUBJECT_CONTEXT. Ошибка не из-за NULL: оба курса заданы,
--       а группы 1 курса среди активных не существует.
--
-- ЧТО МЕНЯЕТ ФИКС (одна строка предиката, тело функции больше не трогаем):
--   было:  subject.course_number <> group.course_number → 403 без schedule_entry
--   стало: subject.course_number >  group.course_number → 403 без schedule_entry
--   Дисциплина своего курса (равенство) и пройденных курсов (меньше) проходит;
--   дисциплина будущего курса (больше) по-прежнему требует активной пары
--   группы в расписании. NULL с любой стороны по-прежнему пропускает — это
--   встроенная семантика «предмет вне курсовой сетки».
--   Почему не «<>»: равенство курсов — ложное условие. Студент 2 курса
--   повторяет биологию/химию/мат.анализ/историю 1 курса (и сдаёт задолженности),
--   это его собственный учебный план, а не чужая дисциплина. Защита от чужого
--   будущего курса (3-й курс у 2-го и т.п.) сохранена.
--
-- ЧТО СТАНЕТ ПОСЛЕ ПРИМЕНЕНИЯ (postflight SELECT ниже):
--   все 7 банков × 2 активные группы (14 пар) → allow; 0 строк 403.
--   Ученики МБХ-201 (10 чел.) смогут стартовать 5 банков курса 1, физика и
--   математика стартовали и раньше (курс 2 = курс 2).
--   МБ-301 (курс 4) получит доступ и к дисциплинам 1-4 курсов (участников 0).
--
-- ОГРАНИЧЕНИЯ / НЕ ВХОДИТ:
--   * specialty-фильтр (выше в функции) не менялся; у предметов посева
--     specialty_slug NULL → проходит.
--   * assignment-гейт (workers/api/src/routes/tests/assignment-gate.ts) не
--     трогается: назначений на банки 0, тест открыт как подготовка.
--   * зеркало tools/subject-tests/lib/audience.mjs и его тест всё ещё
--     описывают старое «<>» — обновить отдельным патом при применении
--     (см. отчёт pack-192, «осталось»).
--   * легаси-воркер integrations/cloudflare-api (shadow, НЕ прод) имеет свою
--     JS-копию гейта verifySubjectForGroup (строки 206-225, «!==») — прод-путь
--     workers/api вызывает RPC, поэтому блокер снимается этой миграцией.
--
-- КАК ПРИМЕНЯТЬ (после решения владельца): выполнить целиком одной транзакцией;
-- в конце стоит `rollback;` — заменить на `commit;` ТОЛЬКО если preflight guard
-- прошёл, а postflight SELECT показал ровно как в комментариях выше.
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT: сигнатура, владелец, ACL, версия тела (только чтение).
-- -----------------------------------------------------------------------------
select p.oid::regprocedure                          as function,
       pg_get_function_identity_arguments(p.oid)    as identity_args,
       pg_get_userbyid(p.proowner)                  as owner,
       p.prosecdef                                  as security_definer,
       p.proacl::text                               as acl,
       length(p.prosrc)                             as body_len,
       position('v_subject.course_number <> v_group.course_number' in p.prosrc) > 0 as has_old_rule,
       position('v_subject.course_number > v_group.course_number'  in p.prosrc) > 0 as has_new_rule
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'medbiohim_start_test_attempt';
-- ожидается: 1 строка, identity_args = 'p_test_id uuid, p_group_id uuid',
-- owner postgres, security_definer true, has_old_rule true, has_new_rule false.

-- -----------------------------------------------------------------------------
-- 1. GUARD: не перезаписываем функцию, если её уже успели изменить в обход
--    этого черновика (другая версия тела / уже применён фикс).
-- -----------------------------------------------------------------------------
do $guard$
declare
  v_src text;
begin
  select p.prosrc
    into v_src
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'medbiohim_start_test_attempt'
     and pg_get_function_identity_arguments(p.oid) = 'p_test_id uuid, p_group_id uuid';

  if v_src is null then
    raise exception 'GUARD: public.medbiohim_start_test_attempt(uuid, uuid) не найдена';
  end if;
  if position('answer_pattern' in v_src) = 0 then
    raise exception 'GUARD: тело функции старее 20261216070000 (нет answer_pattern) — перечитайте прод и пересоберите черновик';
  end if;
  if position('v_subject.course_number <> v_group.course_number' in v_src) = 0 then
    raise exception 'GUARD: в теле нет ожидаемого условия <> — функция уже изменена, черновик устарел';
  end if;
  if position('v_subject.course_number > v_group.course_number' in v_src) > 0 then
    raise exception 'GUARD: направленное условие > уже стоит — фикс уже применён';
  end if;
end $guard$;

-- -----------------------------------------------------------------------------
-- 2. САМ ФИКС: та же функция 20261216070000, изменена только строка курс-гейта
--    (<> → >) и добавлен комментарий. Возврат, коды, снимок вопроса, ACL —
--    без изменений; CREATE OR REPLACE сохраняет OID и гранты.
-- -----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.medbiohim_start_test_attempt(
  p_test_id uuid,
  p_group_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_group record;
  v_group_count integer := 0;
  v_test record;
  v_subject record;
  v_session record;
  v_snapshot jsonb := '[]'::jsonb;
  v_attempt public.test_attempts%ROWTYPE;
  v_subject_semester smallint;
  v_context_version text;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
  END IF;
  IF p_test_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID теста');
  END IF;

  SELECT count(*)::integer
    INTO v_group_count
    FROM public.group_memberships gm
    JOIN public.groups g ON g.id = gm.group_id
   WHERE gm.user_id = v_user_id
     AND gm.is_active = true
     AND g.is_active = true
     AND (p_group_id IS NULL OR gm.group_id = p_group_id);

  IF v_group_count = 0 THEN
    IF p_group_id IS NOT NULL THEN
      RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'GROUP_ACCESS_DENIED', 'message', 'Эта учебная группа вам не назначена');
    END IF;
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'NO_GROUP', 'message', 'Назначьте активную учебную группу, чтобы проходить тесты');
  END IF;

  IF p_group_id IS NULL AND v_group_count > 1 THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'GROUP_REQUIRED', 'message', 'Выберите учебную группу перед началом теста');
  END IF;

  SELECT g.id, g.name, g.code, g.course_number, g.specialty_slug
    INTO v_group
    FROM public.group_memberships gm
    JOIN public.groups g ON g.id = gm.group_id
   WHERE gm.user_id = v_user_id
     AND gm.is_active = true
     AND g.is_active = true
     AND (p_group_id IS NULL OR gm.group_id = p_group_id)
   ORDER BY gm.joined_at DESC
   LIMIT 1;

  SELECT t.id, t.title, t.subject_id, t.module_id, t.topic_id, t.time_limit_sec, t.max_attempts
    INTO v_test
    FROM public.tests t
   WHERE t.id = p_test_id
     AND t.is_published = true
     AND t.archived_at IS NULL
   LIMIT 1;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Тест не найден или не опубликован');
  END IF;

  v_subject_semester := NULL;
  IF v_test.subject_id IS NOT NULL THEN
    SELECT s.id, s.name, s.specialty_slug, s.course_number, s.semester, s.is_active
      INTO v_subject
      FROM public.subjects s
     WHERE s.id = v_test.subject_id
     LIMIT 1;

    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'SUBJECT_NOT_FOUND', 'message', 'Предмет не найден или недоступен');
    END IF;
    IF v_subject.is_active = false THEN
      RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'SUBJECT_NOT_FOUND', 'message', 'Предмет не найден или недоступен');
    END IF;

    v_subject_semester := v_subject.semester;

    IF coalesce(v_subject.specialty_slug, '') <> ''
       AND coalesce(v_group.specialty_slug, '') <> ''
       AND lower(v_subject.specialty_slug) <> lower(v_group.specialty_slug)
       AND NOT (lower(v_group.specialty_slug) = 'mbh' AND lower(v_subject.specialty_slug) = 'histology') THEN
      RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'FORBIDDEN', 'message', 'Этот тест недоступен для вашей специальности');
    END IF;

    -- У-032-BLOCKER: дисциплина своего или уже пройденного курса не блокирует
    -- старт. Студент курса N легитимно повторяет/готовится по дисциплинам
    -- курсов <= N (биология, химия, мат. анализ, история 1 курса у группы 2
    -- курса). 403 только для дисциплины будущего курса (subject.course_number >
    -- group.course_number), если у группы нет активной пары по этому предмету.
    IF v_subject.course_number IS NOT NULL
       AND v_group.course_number IS NOT NULL
       AND v_subject.course_number > v_group.course_number
       AND NOT EXISTS (
         SELECT 1
           FROM public.schedules sch
           JOIN public.schedule_entries se ON se.schedule_id = sch.id
          WHERE sch.group_id = v_group.id
            AND sch.is_active = true
            AND se.subject_id = v_subject.id
            AND coalesce(se.is_cancelled, false) = false
       ) THEN
      RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'INVALID_SUBJECT_CONTEXT', 'message', 'Предмет не относится к курсу выбранной группы');
    END IF;
  END IF;

  SELECT *
    INTO v_attempt
    FROM public.test_attempts a
   WHERE a.test_id = p_test_id
     AND a.user_id = v_user_id
     AND a.status = 'in_progress'
   ORDER BY a.started_at DESC
   LIMIT 1
   FOR UPDATE;

  IF FOUND THEN
    IF v_attempt.group_id IS DISTINCT FROM v_group.id THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'CONTEXT_CHANGED', 'message', 'Активная попытка относится к другой учебной группе');
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'attempt', jsonb_build_object(
          'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
          'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
          'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
          'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
          'context_version', v_attempt.context_version, 'source', 'db'
        ),
        'resumed', true,
        'source', 'supabase'
      )
    );
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', q.id::text,
               'subject_id', q.subject_id,
               'module_id', q.module_id,
               'topic_id', q.topic_id,
               'type', q.type::text,
               'text', coalesce(q.text, ''),
               'answer', q.answer,
               'options', coalesce(q.options, '[]'::jsonb),
               'answer_pattern', q.answer_pattern,
               'solution_steps', q.solution_steps,
               'difficulty', q.difficulty
             )
             ORDER BY tq.order_index ASC, q.id ASC
           ),
           '[]'::jsonb
         )
    INTO v_snapshot
    FROM public.test_questions tq
    JOIN public.questions q ON q.id = tq.question_id
   WHERE tq.test_id = p_test_id
     AND q.is_published = true
     AND q.archived_at IS NULL;

  IF jsonb_array_length(v_snapshot) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'NO_QUESTIONS', 'message', 'В тесте нет опубликованных вопросов');
  END IF;

  SELECT s.id, s.semester
    INTO v_session
    FROM public.academic_sessions s
   WHERE s.is_current = true
     AND (v_group.course_number IS NULL OR s.course_number IS NULL OR s.course_number = v_group.course_number)
     AND (v_subject_semester IS NULL OR s.semester IS NULL OR s.semester = v_subject_semester)
   ORDER BY s.start_date DESC NULLS LAST, s.created_at DESC
   LIMIT 1;

  v_context_version := concat_ws(
    ':',
    coalesce(v_session.id::text, '-'),
    '-',
    '-',
    coalesce(v_subject_semester::text, '-')
  );

  BEGIN
    INSERT INTO public.test_attempts (
      test_id, user_id, status, group_id, session_id, context_version, question_snapshot
    ) VALUES (
      p_test_id, v_user_id, 'in_progress', v_group.id, v_session.id, v_context_version, v_snapshot
    )
    RETURNING * INTO v_attempt;
  EXCEPTION WHEN unique_violation THEN
    SELECT *
      INTO v_attempt
      FROM public.test_attempts a
     WHERE a.test_id = p_test_id
       AND a.user_id = v_user_id
       AND a.status = 'in_progress'
     ORDER BY a.started_at DESC
     LIMIT 1;
    IF NOT FOUND THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_CONFLICT', 'message', 'Не удалось создать попытку из-за параллельного запроса');
    END IF;
    IF v_attempt.group_id IS DISTINCT FROM v_group.id THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'CONTEXT_CHANGED', 'message', 'Активная попытка относится к другой учебной группе');
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'attempt', jsonb_build_object(
          'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
          'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
          'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
          'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
          'context_version', v_attempt.context_version, 'source', 'db'
        ),
        'resumed', true,
        'source', 'supabase'
      )
    );
  END;

  RETURN jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'attempt', jsonb_build_object(
        'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
        'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
        'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
        'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
        'context_version', v_attempt.context_version, 'source', 'db'
      ),
      'resumed', false,
      'source', 'supabase'
    )
  );
END;
$function$;

-- ACL как в 20261012_secure_test_attempt_rpc.sql (повторно, идемпотентно).
revoke all on function public.medbiohim_start_test_attempt(uuid, uuid) from public, anon, authenticated;
grant execute on function public.medbiohim_start_test_attempt(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT GUARD: в БД ровно новая версия, старая не осталась.
-- -----------------------------------------------------------------------------
do $post$
declare
  v_src text;
begin
  select p.prosrc
    into v_src
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'medbiohim_start_test_attempt'
     and pg_get_function_identity_arguments(p.oid) = 'p_test_id uuid, p_group_id uuid';
  if v_src is null then
    raise exception 'POSTFLIGHT: функция пропала';
  end if;
  if position('v_subject.course_number > v_group.course_number' in v_src) = 0 then
    raise exception 'POSTFLIGHT: новое условие > не применилось';
  end if;
  if position('v_subject.course_number <> v_group.course_number' in v_src) > 0 then
    raise exception 'POSTFLIGHT: старое условие <> осталось в теле';
  end if;
  if position('''answer_pattern'', q.answer_pattern' in v_src) = 0
     or position('''solution_steps'', q.solution_steps' in v_src) = 0
     or position('''difficulty'', q.difficulty' in v_src) = 0 then
    raise exception 'POSTFLIGHT: потеряны ключи снимка вопроса (answer_pattern/solution_steps/difficulty)';
  end if;
  if not exists (
    select 1
      from pg_proc p
      join pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public'
       and p.proname = 'medbiohim_start_test_attempt'
       and p.prosecdef = true
       and has_function_privilege('authenticated', p.oid, 'execute')
       and not has_function_privilege('anon', p.oid, 'execute')
  ) then
    raise exception 'POSTFLIGHT: нарушены SECURITY DEFINER / ACL (authenticated=EXECUTE, anon=false)';
  end if;
end $post$;

-- -----------------------------------------------------------------------------
-- 4. POSTFLIGHT SELECT: матрица 7 банков × активные группы по НОВОМУ правилу.
--    Ожидается 14 строк, у всех new_decision = 'allow'; строк с 403 — 0.
--    (old_decision — что было при <>; для сравнения.)
-- -----------------------------------------------------------------------------
with pairs as (
  select t.source_key,
         t.id as test_id,
         s.slug as subject_slug,
         s.course_number as subject_course,
         g.id as group_id, g.code as group_code, g.course_number as group_course,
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

rollback;
