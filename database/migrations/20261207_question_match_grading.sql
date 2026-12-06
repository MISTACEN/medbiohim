-- Hide per-question correctness while an attempt is in progress.
-- Results become readable only after the authoritative finish RPC changes status to submitted.
DROP POLICY IF EXISTS test_answers_own ON public.test_answers;
DROP POLICY IF EXISTS test_answers_owner_after_submit ON public.test_answers;
CREATE POLICY test_answers_owner_after_submit
  ON public.test_answers
  FOR SELECT
  TO authenticated
  USING (
    EXISTS (
      SELECT 1
        FROM public.test_attempts a
       WHERE a.id = test_answers.attempt_id
         AND a.user_id = (SELECT auth.uid())
         AND a.status = 'submitted'
    )
  );

-- Ф4-02: серверная проверка вопросов-соответствий (match / matching).
--
-- До этой миграции ответ на соответствие сохранялся, но `is_correct` оставался
-- NULL: `medbiohim_save_test_answer` знал только `mcq` и текстовый эталон.
--
-- Что здесь есть:
--   1. `medbiohim_match_parts(text)` — разбор частей пары (JSON-массив клиента,
--      строка через «|», перевод строки) с нормализацией как у
--      `medbiohim_normalize_answer`.
--   2. `medbiohim_grade_match(reference, given)` — правило проверки.
--   3. Ветка `match` в `medbiohim_save_test_answer`.
--   4. `medbiohim_apply_match_grades(attempt, grades)` — запись вердиктов,
--      которые посчитал воркер на финише попытки.
--   5. Досчёт «зависших» соответствий в `medbiohim_finish_test_attempt` —
--      страховка, если вердикты не успели прийти до сдачи.
--
-- ПОЛИТИКА ЗАЧЁТА (одинаково здесь и в workers/api/src/lib/match-grading.ts):
-- частичный ответ считается НЕВЕРНЫМ. Доля верных пар пишется в `score` (0..1)
-- для разбора, но `is_correct = true` только когда верны все пары: иначе одна
-- угаданная пара из пяти давала бы балл, которого в шкале теста нет. В сумму
-- попытки `score` не входит — финиш считает верные вопросы, а не доли.

CREATE OR REPLACE FUNCTION public.medbiohim_match_parts(p_value text)
RETURNS text[]
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_text text := btrim(coalesce(p_value, ''));
  v_json jsonb;
  v_parts text[];
BEGIN
  IF v_text = '' THEN
    RETURN ARRAY[]::text[];
  END IF;

  IF left(v_text, 1) = '[' THEN
    BEGIN
      v_json := v_text::jsonb;
    EXCEPTION WHEN others THEN
      v_json := NULL;
    END;
    IF v_json IS NOT NULL AND jsonb_typeof(v_json) = 'array' THEN
      SELECT coalesce(
               array_agg(public.medbiohim_normalize_answer(x.value) ORDER BY x.ord),
               ARRAY[]::text[]
             )
        INTO v_parts
        FROM jsonb_array_elements_text(v_json) WITH ORDINALITY AS x(value, ord);
      RETURN v_parts;
    END IF;
  END IF;

  SELECT coalesce(
           array_agg(public.medbiohim_normalize_answer(t.part) ORDER BY t.ord),
           ARRAY[]::text[]
         )
    INTO v_parts
    FROM unnest(
           string_to_array(replace(replace(v_text, chr(13), ''), chr(10), '|'), '|')
         ) WITH ORDINALITY AS t(part, ord);

  RETURN coalesce(v_parts, ARRAY[]::text[]);
END;
$function$;

REVOKE ALL ON FUNCTION public.medbiohim_match_parts(text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.medbiohim_grade_match(p_reference text, p_given text)
RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_expected text[];
  v_given text[];
  v_total integer := 0;
  v_correct integer := 0;
  v_answered integer := 0;
  v_index integer;
  v_is_correct boolean;
  v_score numeric;
  v_feedback text;
BEGIN
  v_expected := public.medbiohim_match_parts(p_reference);

  IF cardinality(v_expected) = 0 THEN
    RETURN jsonb_build_object(
      'supported', false, 'is_correct', NULL, 'score', 0,
      'correct_pairs', 0, 'total_pairs', 0,
      'feedback', 'Для вопроса не задан эталон соответствий.'
    );
  END IF;

  v_given := public.medbiohim_match_parts(p_given);

  FOR v_index IN 1..cardinality(v_expected) LOOP
    IF coalesce(v_expected[v_index], '') <> '' THEN
      v_total := v_total + 1;
      IF v_index <= cardinality(v_given)
         AND coalesce(v_given[v_index], '') = v_expected[v_index] THEN
        v_correct := v_correct + 1;
      END IF;
    END IF;
  END LOOP;

  IF v_total = 0 THEN
    RETURN jsonb_build_object(
      'supported', false, 'is_correct', NULL, 'score', 0,
      'correct_pairs', 0, 'total_pairs', 0,
      'feedback', 'Для вопроса не задан эталон соответствий.'
    );
  END IF;

  SELECT count(*)::integer
    INTO v_answered
    FROM unnest(v_given) AS g(part)
   WHERE coalesce(g.part, '') <> '';

  IF v_answered = 0 THEN
    RETURN jsonb_build_object(
      'supported', true, 'is_correct', false, 'score', 0,
      'correct_pairs', 0, 'total_pairs', v_total,
      'feedback', 'Ответ не указан.'
    );
  END IF;

  v_is_correct := v_total > 0 AND v_correct = v_total;
  v_score := round(v_correct::numeric / v_total::numeric, 3);
  v_feedback := CASE
    WHEN v_is_correct THEN 'Все пары сопоставлены верно.'
    WHEN v_correct = 0 THEN 'Ни одна пара не сопоставлена верно.'
    ELSE format('Верно %s из %s пар; частичный ответ засчитывается как неверный.', v_correct, v_total)
  END;

  RETURN jsonb_build_object(
    'supported', true, 'is_correct', v_is_correct, 'score', v_score,
    'correct_pairs', v_correct, 'total_pairs', v_total, 'feedback', v_feedback
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.medbiohim_grade_match(text, text) FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.medbiohim_save_test_answer(
  p_attempt_id uuid,
  p_question_id uuid,
  p_answer_text text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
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

  IF v_clean = '' THEN
    v_is_correct := false;
    v_score := 0;
    v_grading_status := 'deterministic';
    v_grading_source := 'deterministic';
    v_confidence := 1;
    v_feedback := 'Ответ не указан.';
  ELSIF v_type = 'mcq' THEN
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
$function$;

CREATE OR REPLACE FUNCTION public.medbiohim_finish_test_attempt(p_attempt_id uuid)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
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

  v_max_score := jsonb_array_length(coalesce(v_attempt.question_snapshot, '[]'::jsonb));
  SELECT coalesce(sum(CASE WHEN a.is_correct THEN 1 ELSE 0 END), 0)
    INTO v_score
    FROM public.test_answers a
   WHERE a.attempt_id = p_attempt_id;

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
$function$;

REVOKE ALL ON FUNCTION public.medbiohim_save_test_answer(uuid, uuid, text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.medbiohim_save_test_answer(uuid, uuid, text) TO authenticated;
REVOKE ALL ON FUNCTION public.medbiohim_finish_test_attempt(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.medbiohim_finish_test_attempt(uuid) TO authenticated;

-- Вердикты воркера на финише попытки: одним вызовом, без N+1. Меняются только
-- вопросы-соответствия этой попытки и только те, у которых вердикта ещё нет:
-- переписать детерминированную оценку нельзя.
CREATE OR REPLACE FUNCTION public.medbiohim_apply_match_grades(
  p_attempt_id uuid,
  p_grades jsonb
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_attempt public.test_attempts%ROWTYPE;
  v_item jsonb;
  v_question_id uuid;
  v_updated integer := 0;
  v_received integer := 0;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
  END IF;
  IF p_attempt_id IS NULL OR p_grades IS NULL OR jsonb_typeof(p_grades) <> 'array' THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID попытки и список оценок');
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

  FOR v_item IN SELECT value FROM jsonb_array_elements(p_grades) AS value LOOP
    CONTINUE WHEN jsonb_typeof(v_item) <> 'object';
    CONTINUE WHEN (v_item ->> 'question_id') IS NULL OR (v_item ->> 'is_correct') IS NULL;
    BEGIN
      v_question_id := (v_item ->> 'question_id')::uuid;
    EXCEPTION WHEN others THEN
      CONTINUE;
    END;

    IF NOT EXISTS (
      SELECT 1
        FROM jsonb_array_elements(coalesce(v_attempt.question_snapshot, '[]'::jsonb)) AS q(value)
       WHERE q.value ->> 'id' = v_question_id::text
         AND lower(coalesce(q.value ->> 'type', '')) IN ('match', 'matching')
    ) THEN
      CONTINUE;
    END IF;

    v_received := v_received + 1;
    UPDATE public.test_answers a
       SET is_correct = (v_item ->> 'is_correct')::boolean,
           score = coalesce((v_item ->> 'score')::numeric, 0),
           grading_status = 'deterministic',
           grading_source = 'deterministic',
           grading_confidence = 1,
           grading_feedback = coalesce(
             nullif(btrim(coalesce(v_item ->> 'feedback', '')), ''),
             'Ответ проверен сервером.'
           ),
           graded_at = now()
     WHERE a.attempt_id = p_attempt_id
       AND a.question_id = v_question_id
       AND (a.is_correct IS NULL OR a.grading_status <> 'deterministic');
    IF FOUND THEN
      v_updated := v_updated + 1;
    END IF;
  END LOOP;

  RETURN jsonb_build_object(
    'ok', true,
    'data', jsonb_build_object('updated', v_updated, 'received', v_received, 'source', 'supabase')
  );
END;
$function$;

REVOKE ALL ON FUNCTION public.medbiohim_apply_match_grades(uuid, jsonb) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.medbiohim_apply_match_grades(uuid, jsonb) TO authenticated;
