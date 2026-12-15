-- У-816: тип `ordering` доведён до базы.
--
-- Клиент умеет задания «расположите в порядке» (question-types/registry: ordering,
-- grading.ts: gradeOrdering), а база — нет: значения в enum не было, и задания жили
-- на short_answer с эталоном «1 3 2». Здесь: значение enum и серверная оценка —
-- порядок проверяется той же функцией medbiohim_grade_order, что и ряд у mcq.

alter type question_type add value if not exists 'ordering';

CREATE OR REPLACE FUNCTION public.medbiohim_save_test_answer(p_attempt_id uuid, p_question_id uuid, p_answer_text text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.test_attempts%ROWTYPE;
  v_question jsonb;
  v_type text;
  v_reference text;
  v_clean text;
  v_correct_labels text[] := ARRAY[]::text[];
  v_given_labels text[] := ARRAY[]::text[];
  v_given_json jsonb;
  v_match jsonb;
  v_order jsonb;
  v_is_correct boolean := NULL;
  v_score numeric := 0;
  v_grading_status text := 'pending';
  v_grading_source text := 'pending';
  v_confidence numeric := NULL;
  v_feedback text := 'Ответ сохранён; требуется семантическая проверка.';
  v_answer public.test_answers%ROWTYPE;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
  END IF;
  IF p_attempt_id IS NULL OR p_question_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID попытки и вопроса');
  END IF;
  IF p_answer_text IS NOT NULL AND length(p_answer_text) > 20000 THEN
    RETURN jsonb_build_object('ok', false, 'status', 413, 'code', 'PAYLOAD_TOO_LARGE', 'message', 'Ответ слишком длинный');
  END IF;

  SELECT *
    INTO v_attempt
    FROM public.test_attempts a
   WHERE a.id = p_attempt_id
     AND a.user_id = v_user_id
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'ATTEMPT_NOT_FOUND', 'message', 'Попытка не найдена');
  END IF;
  IF v_attempt.status <> 'in_progress' THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_NOT_IN_PROGRESS', 'message', 'Попытка уже завершена');
  END IF;

  SELECT q.value
    INTO v_question
    FROM jsonb_array_elements(v_attempt.question_snapshot) AS q(value)
   WHERE q.value ->> 'id' = p_question_id::text
   LIMIT 1;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'QUESTION_NOT_IN_ATTEMPT', 'message', 'Вопрос не входит в эту попытку');
  END IF;

  v_type := lower(coalesce(v_question ->> 'type', 'open'));
  v_reference := coalesce(v_question ->> 'answer', '');
  v_clean := btrim(coalesce(p_answer_text, ''));

  -- Ряд: эталон — последовательность цифр, по цифре на вариант.
  IF v_type IN ('mcq', 'ordering') THEN
    v_order := public.medbiohim_grade_order(
      coalesce(v_question -> 'options', '[]'::jsonb),
      v_reference,
      p_answer_text
    );
  END IF;

  IF v_clean = '' THEN
    v_is_correct := false;
    v_score := 0;
    v_grading_status := 'deterministic';
    v_grading_source := 'deterministic';
    v_confidence := 1;
    v_feedback := 'Ответ не указан.';
  ELSIF coalesce((v_order ->> 'supported')::boolean, false) THEN
    v_is_correct := coalesce((v_order ->> 'is_correct')::boolean, false);
    v_score := coalesce((v_order ->> 'score')::numeric, 0);
    v_grading_status := 'deterministic';
    v_grading_source := 'deterministic';
    v_confidence := 1;
    v_feedback := coalesce(v_order ->> 'feedback', 'Порядок проверен.');
  ELSIF v_type IN ('mcq', 'ordering') THEN
    SELECT coalesce(array_agg(s.label ORDER BY s.label), ARRAY[]::text[])
      INTO v_correct_labels
      FROM (
        SELECT DISTINCT public.medbiohim_normalize_answer(opt.value ->> 'label') AS label
          FROM jsonb_array_elements(coalesce(v_question -> 'options', '[]'::jsonb)) AS opt(value)
         WHERE coalesce((opt.value ->> 'correct')::boolean, false) = true
           AND public.medbiohim_normalize_answer(opt.value ->> 'label') <> ''
      ) s;

    BEGIN
      IF left(v_clean, 1) = '[' THEN
        v_given_json := p_answer_text::jsonb;
      ELSE
        v_given_json := to_jsonb(p_answer_text);
      END IF;
    EXCEPTION WHEN others THEN
      v_given_json := to_jsonb(p_answer_text);
    END;

    IF jsonb_typeof(v_given_json) = 'array' THEN
      SELECT coalesce(array_agg(s.label ORDER BY s.label), ARRAY[]::text[])
        INTO v_given_labels
        FROM (
          SELECT DISTINCT public.medbiohim_normalize_answer(g.value) AS label
            FROM jsonb_array_elements_text(v_given_json) AS g(value)
           WHERE public.medbiohim_normalize_answer(g.value) <> ''
        ) s;
    ELSE
      IF public.medbiohim_normalize_answer(p_answer_text) <> '' THEN
        v_given_labels := ARRAY[public.medbiohim_normalize_answer(p_answer_text)];
      END IF;
    END IF;

    v_is_correct := cardinality(v_correct_labels) > 0
                    AND cardinality(v_given_labels) > 0
                    AND v_given_labels = v_correct_labels;
    v_score := CASE WHEN v_is_correct THEN 1 ELSE 0 END;
    v_grading_status := 'deterministic';
    v_grading_source := 'deterministic';
    v_confidence := 1;
    v_feedback := CASE WHEN v_is_correct THEN 'Ответ верный.' ELSE 'Ответ не совпадает с эталоном.' END;
  ELSIF v_type IN ('match', 'matching') THEN
    -- Ответ — правые части по порядку левых; эталон — те же части через «|».
    v_match := public.medbiohim_grade_match(v_reference, p_answer_text);
    IF coalesce((v_match ->> 'supported')::boolean, false) THEN
      v_is_correct := (v_match ->> 'is_correct')::boolean;
      v_score := coalesce((v_match ->> 'score')::numeric, 0);
      v_grading_status := 'deterministic';
      v_grading_source := 'deterministic';
      v_confidence := 1;
      v_feedback := coalesce(v_match ->> 'feedback', 'Ответ проверен.');
    ELSE
      v_is_correct := NULL;
      v_score := 0;
      v_grading_status := 'pending';
      v_grading_source := 'pending';
      v_confidence := NULL;
      v_feedback := 'Для вопроса не задан эталон соответствий.';
    END IF;
  ELSIF v_reference <> ''
        AND public.medbiohim_normalize_answer(v_clean) = public.medbiohim_normalize_answer(v_reference) THEN
    v_is_correct := true;
    v_score := 1;
    v_grading_status := 'deterministic';
    v_grading_source := 'deterministic';
    v_confidence := 1;
    v_feedback := 'Ответ совпадает с эталоном.';
  ELSIF v_reference = '' THEN
    v_is_correct := NULL;
    v_score := 0;
    v_grading_status := 'pending';
    v_grading_source := 'pending';
    v_confidence := NULL;
    v_feedback := 'Для вопроса пока не задан эталонный ответ.';
  ELSE
    v_is_correct := NULL;
    v_score := 0;
    v_grading_status := 'error';
    v_grading_source := 'ai';
    v_confidence := NULL;
    v_feedback := 'Автоматическая проверка ответа временно недоступна. Ответ сохранён и будет проверен повторно.';
  END IF;

  INSERT INTO public.test_answers (
    attempt_id, question_id, answer_text, is_correct, score, grading_status,
    grading_source, grading_confidence, grading_feedback, grading_model, graded_at
  ) VALUES (
    p_attempt_id, p_question_id, p_answer_text, v_is_correct, v_score, v_grading_status,
    v_grading_source, v_confidence, v_feedback, NULL,
    CASE WHEN v_grading_status = 'deterministic' THEN now() ELSE NULL END
  )
  ON CONFLICT (attempt_id, question_id) DO UPDATE
     SET answer_text = EXCLUDED.answer_text,
         is_correct = EXCLUDED.is_correct,
         score = EXCLUDED.score,
         grading_status = EXCLUDED.grading_status,
         grading_source = EXCLUDED.grading_source,
         grading_confidence = EXCLUDED.grading_confidence,
         grading_feedback = EXCLUDED.grading_feedback,
         grading_model = EXCLUDED.grading_model,
         graded_at = EXCLUDED.graded_at
  RETURNING * INTO v_answer;

  -- Do not reveal correctness or feedback until the attempt is submitted.
  RETURN jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object(
      'answer', jsonb_build_object(
        'id', v_answer.id,
        'attempt_id', v_answer.attempt_id,
        'question_id', v_answer.question_id,
        'answer_text', v_answer.answer_text,
        'saved', true
      )
    )
  );
END;
$function$
