-- У-804: снимок вопроса на момент попытки хранит и критерии проверки.
--
-- `test_attempts.question_snapshot` (и `test_preparation_sessions`) собирается в
-- `medbiohim_start_test_attempt`: раньше там были только формулировка, варианты и
-- эталон. Для короткого ответа критерий — answer_pattern {any_order}, для
-- развёрнутого — solution_steps (шаги эталона), плюс сложность. Без них попытка
-- не воспроизводится после правки вопроса в банке. Здесь та же функция с тремя
-- дополнительными ключами снимка; поведение и возврат не меняются.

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

    IF v_subject.course_number IS NOT NULL
       AND v_group.course_number IS NOT NULL
       AND v_subject.course_number <> v_group.course_number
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
