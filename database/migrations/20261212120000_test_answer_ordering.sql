-- Проверка заданий «укажите ряд возрастания» (порядок).
--
-- В методичках такие задания устроены так: три вещества пронумерованы 1, 2, 3,
-- а ответ — порядок, например «213». До этой миграции вопросы сохранялись как
-- обычный выбор варианта, и сервер сравнивал набор подписей: любой порядок
-- засчитывался, а верный ряд без перестановки в вариантах ответить было нельзя.
--
-- Здесь два изменения:
--   1) `medbiohim_grade_order` — чистая функция проверки ряда: получает варианты,
--      эталон («213») и ответ студента («2;1;3» или ["2","1","3"]), возвращает
--      разбор. Её можно вызывать в тестах без попытки и без пользователя.
--   2) `medbiohim_save_test_answer` — новая ветка: если ответ вопроса — ряд,
--      оценка ставится по порядку, а не по набору.
--
-- Применение: psql "$DB_URL" -f supabase/migrations/20261212120000_test_answer_ordering.sql

-- Разбор ряда: «213» → ожидаемые подписи в этом порядке.
CREATE OR REPLACE FUNCTION public.medbiohim_grade_order(
  p_options jsonb,
  p_order text,
  p_given text
) RETURNS jsonb
LANGUAGE plpgsql
IMMUTABLE
SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
DECLARE
  v_options jsonb := coalesce(p_options, '[]'::jsonb);
  v_count integer := coalesce(jsonb_array_length(v_options), 0);
  v_digits text := regexp_replace(coalesce(p_order, ''), '[^0-9]', '', 'g');
  v_expected text[] := ARRAY[]::text[];
  v_given text[] := ARRAY[]::text[];
  v_tokens text[];
  v_json jsonb;
  v_raw text := btrim(coalesce(p_given, ''));
  v_token text;
  v_digit integer;
  v_pos integer;
  v_hit boolean;
  v_matches integer := 0;
BEGIN
  -- Ряд — минимум два элемента, и цифр столько же, сколько вариантов.
  IF v_count < 2 OR length(v_digits) < 2 OR length(v_digits) <> v_count THEN
    RETURN jsonb_build_object('supported', false);
  END IF;

  FOREACH v_token IN ARRAY regexp_split_to_array(v_digits, '') LOOP
    v_digit := v_token::integer;
    IF v_digit < 1 OR v_digit > v_count THEN
      RETURN jsonb_build_object('supported', false);
    END IF;
    v_expected := v_expected
      || public.medbiohim_normalize_answer(coalesce(v_options -> (v_digit - 1) ->> 'label', ''));
  END LOOP;

  -- Ответ: JSON-массив, строка через «;», запятую или стрелку.
  IF left(v_raw, 1) = '[' THEN
    BEGIN
      v_json := v_raw::jsonb;
    EXCEPTION WHEN others THEN
      v_json := NULL;
    END;
  END IF;
  IF v_json IS NOT NULL AND jsonb_typeof(v_json) = 'array' THEN
    SELECT coalesce(array_agg(value), ARRAY[]::text[])
      INTO v_tokens
      FROM jsonb_array_elements_text(v_json) AS t(value);
  ELSE
    v_tokens := regexp_split_to_array(replace(replace(v_raw, '→', ';'), '->', ';'), '\s*[;,\n]\s*');
  END IF;

  FOREACH v_token IN ARRAY coalesce(v_tokens, ARRAY[]::text[]) LOOP
    CONTINUE WHEN btrim(v_token) = '';
    v_hit := false;
    FOR v_pos IN 1..v_count LOOP
      IF public.medbiohim_normalize_answer(coalesce(v_options -> (v_pos - 1) ->> 'label', ''))
           = public.medbiohim_normalize_answer(v_token)
         OR public.medbiohim_normalize_answer(coalesce(v_options -> (v_pos - 1) ->> 'key', v_pos::text))
           = public.medbiohim_normalize_answer(v_token)
         OR btrim(v_token) = v_pos::text THEN
        v_given := v_given
          || public.medbiohim_normalize_answer(coalesce(v_options -> (v_pos - 1) ->> 'label', ''));
        v_hit := true;
        EXIT;
      END IF;
    END LOOP;
    -- Незнакомый фрагмент оставляем как есть: он не совпадёт с эталоном и
    -- покажет студенту, что именно не распознано.
    IF NOT v_hit THEN
      v_given := v_given || public.medbiohim_normalize_answer(v_token);
    END IF;
  END LOOP;

  IF coalesce(array_length(v_given, 1), 0) <> v_count THEN
    RETURN jsonb_build_object(
      'supported', true,
      'is_correct', false,
      'score', 0,
      'feedback', 'Нужно расставить все варианты по порядку.',
      'expected', v_expected
    );
  END IF;

  SELECT count(*)::integer
    INTO v_matches
    FROM generate_subscripts(v_expected, 1) AS s(i)
   WHERE v_given[s.i] = v_expected[s.i];

  RETURN jsonb_build_object(
    'supported', true,
    'is_correct', v_matches = v_count,
    'score', round(v_matches::numeric / v_count, 3),
    'feedback', CASE
      WHEN v_matches = v_count THEN 'Порядок верный.'
      ELSE format('На своих местах %s из %s.', v_matches, v_count)
    END,
    'expected', v_expected
  );
END;
$function$;

COMMENT ON FUNCTION public.medbiohim_grade_order(jsonb, text, text) IS
  'Проверка задания «расставьте по порядку»: эталон «213», ответ «2;1;3».';

-- Та же функция сохранения ответа, плюс ветка порядка перед обычным mcq.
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
  IF v_type = 'mcq' THEN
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
