-- B-109: вопросы без эталона не оцениваются — и `missing`, и `self_check`.
--
-- `missing` (`answer_status` ставится миграцией `20261207120000_b109_answer_status.sql`) —
-- дефект данных; `self_check` — вопрос-самопроверка физхимии, эталона у него нет и не будет
-- (пять тестов «Физическая химия · Самопроверка 1–5», 141 вопрос). Раньше функция
-- исключала из суммы и знаменателя только `missing`, и self_check-вопросы портили процент.
--
-- Тело — дословно из `20261207150000_b109_exclude_missing_from_score.sql`, изменены
-- только два условия (v_max_score и v_score). 23.12.2026.
-- Проверка: 2 вхождения `NOT IN ('missing', 'self_check')`.

CREATE OR REPLACE FUNCTION public.medbiohim_finish_test_attempt(p_attempt_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.test_attempts%ROWTYPE;
  v_score numeric := 0;
  v_max_score numeric := 0;
  v_percent numeric := 0;
  v_answer_results jsonb := '[]'::jsonb;
  v_rec record;
  v_match jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
  END IF;
  IF p_attempt_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID попытки');
  END IF;

  SELECT *
    INTO v_attempt
    FROM public.test_attempts a
   WHERE a.id = p_attempt_id
     AND a.user_id = v_user_id
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Попытка не найдена');
  END IF;

  IF v_attempt.status = 'submitted' THEN
  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', a.id,
               'attempt_id', a.attempt_id,
               'question_id', a.question_id,
               'answer_text', a.answer_text,
               'is_correct', a.is_correct,
               'score', a.score,
               'grading_status', a.grading_status,
               'grading_source', a.grading_source,
               'grading_confidence', a.grading_confidence,
               'grading_feedback', a.grading_feedback,
               'feedback', a.grading_feedback,
               'graded_at', a.graded_at
             ) ORDER BY a.question_id
           ),
           '[]'::jsonb
         )
    INTO v_answer_results
    FROM public.test_answers a
   WHERE a.attempt_id = p_attempt_id;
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
        'answers', v_answer_results,
        'source', 'supabase'
      )
    );
  END IF;

  IF v_attempt.status <> 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_ALREADY_FINISHED', 'message', 'Попытка уже завершена; изменять её результат нельзя');
  END IF;

  -- Ф4-02: соответствия, сохранённые до этой миграции (или без вердикта
  -- воркера), досчитываются здесь — до подсчёта очков.
  FOR v_rec IN
    SELECT a.question_id, a.answer_text, q.value ->> 'answer' AS reference
      FROM public.test_answers a
      JOIN LATERAL (
        SELECT snap.value
          FROM jsonb_array_elements(coalesce(v_attempt.question_snapshot, '[]'::jsonb)) AS snap(value)
         WHERE snap.value ->> 'id' = a.question_id::text
         LIMIT 1
      ) q ON true
     WHERE a.attempt_id = p_attempt_id
       AND a.is_correct IS NULL
       AND lower(coalesce(q.value ->> 'type', '')) IN ('match', 'matching')
  LOOP
    v_match := public.medbiohim_grade_match(v_rec.reference, v_rec.answer_text);
    IF coalesce((v_match ->> 'supported')::boolean, false) THEN
      UPDATE public.test_answers a
         SET is_correct = (v_match ->> 'is_correct')::boolean,
             score = coalesce((v_match ->> 'score')::numeric, 0),
             grading_status = 'deterministic',
             grading_source = 'deterministic',
             grading_confidence = 1,
             grading_feedback = coalesce(v_match ->> 'feedback', 'Ответ проверен.'),
             graded_at = now()
       WHERE a.attempt_id = p_attempt_id
         AND a.question_id = v_rec.question_id;
    END IF;
  END LOOP;

  -- B-109: вопрос без эталона (`answer_status = 'missing'`) не оценивается —
  -- иначе студент теряет балл за дефект данных. Из знаменателя он исключён.
  SELECT coalesce(count(*), 0)
    INTO v_max_score
    FROM public.test_answers a
    JOIN public.questions q ON q.id = a.question_id
   WHERE a.attempt_id = p_attempt_id
     AND q.answer_status NOT IN ('missing', 'self_check');
  SELECT coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)
    INTO v_score
    FROM public.test_answers a
    JOIN public.questions q ON q.id = a.question_id
   WHERE a.attempt_id = p_attempt_id
     AND q.answer_status NOT IN ('missing', 'self_check');

  v_percent := CASE WHEN v_max_score > 0 THEN round((v_score / v_max_score) * 100, 2) ELSE 0 END;

  UPDATE public.test_attempts a
     SET score = v_score,
         max_score = v_max_score,
         percent = v_percent,
         finished_at = now(),
         status = 'submitted'
   WHERE a.id = p_attempt_id
     AND a.user_id = v_user_id
     AND a.status = 'in_progress'
  RETURNING * INTO v_attempt;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_ALREADY_FINISHED', 'message', 'Попытка уже завершена; результат не изменён');
  END IF;

  SELECT coalesce(
           jsonb_agg(
             jsonb_build_object(
               'id', a.id,
               'attempt_id', a.attempt_id,
               'question_id', a.question_id,
               'answer_text', a.answer_text,
               'is_correct', a.is_correct,
               'score', a.score,
               'grading_status', a.grading_status,
               'grading_source', a.grading_source,
               'grading_confidence', a.grading_confidence,
               'grading_feedback', a.grading_feedback,
               'feedback', a.grading_feedback,
               'graded_at', a.graded_at
             ) ORDER BY a.question_id
           ),
           '[]'::jsonb
         )
    INTO v_answer_results
    FROM public.test_answers a
   WHERE a.attempt_id = p_attempt_id;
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
      'answers', v_answer_results,
        'source', 'supabase'
    )
  );
END;
$function$
;
