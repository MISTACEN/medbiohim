-- Терпимое сравнение открытых ответов (применено на проде 2026-11-30).
--
-- Было: medbiohim_save_test_answer засчитывал открытый ответ только при полном
-- совпадении нормализованных строк, и верный по смыслу ответ получал отказ.
--
-- Стало: совпадение по вариантам эталона (сам эталон, текст без скобок,
-- содержимое скобок и его элементы), по слитной записи без пробелов и дефисов,
-- с допуском на 1-2 опечатки. Расширений fuzzystrmatch/pg_trgm в базе нет,
-- поэтому дистанция Левенштейна своя.
--
-- Две ловушки, на которых это падало при первом применении:
--   1) CASE нельзя ставить прямо в условие IF без скобок — только через переменную;
--   2) в SQL-regex скобка экранируется одним бэкслешем: \( .

CREATE OR REPLACE FUNCTION public.medbiohim_levenshtein(a text, b text)
 RETURNS integer
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  la integer := length(coalesce(a, ''));
  lb integer := length(coalesce(b, ''));
  prev integer[];
  cur integer[];
  i integer;
  j integer;
  cost integer;
begin
  if la = 0 then return lb; end if;
  if lb = 0 then return la; end if;
  if abs(la - lb) > 12 then
    return 13; -- заведомо далеко: не тратим время
  end if;

  prev := array(select generate_series(0, lb));
  for i in 1..la loop
    cur := array[i];
    for j in 1..lb loop
      cost := case when substr(a, i, 1) = substr(b, j, 1) then 0 else 1 end;
      cur := cur || least(prev[j + 1] + 1, cur[j] + 1, prev[j] + cost);
    end loop;
    prev := cur;
  end loop;
  return prev[lb + 1];
end;
$function$;

CREATE OR REPLACE FUNCTION public.medbiohim_answer_squash(p_value text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
  select translate(
    regexp_replace(lower(coalesce(p_value, '')), '[^[:alnum:]]+', '', 'g'),
    'ё', 'е'
  );
$function$;

CREATE OR REPLACE FUNCTION public.medbiohim_answer_variants(p_reference text)
 RETURNS SETOF text
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_text text := coalesce(p_reference, '');
  v_without text;
  v_group text;
  v_part text;
begin
  if btrim(v_text) = '' then
    return;
  end if;
  return next v_text;
  v_without := btrim(regexp_replace(v_text, '\([^)]*\)', ' ', 'g'));
  if v_without <> '' and v_without <> v_text then
    return next v_without;
  end if;
  for v_group in select unnest(regexp_matches(v_text, '\(([^)]*)\)', 'g')) loop
    if btrim(v_group) <> '' then
      return next btrim(v_group);
      for v_part in select unnest(string_to_array(v_group, ',')) loop
        if btrim(v_part) <> '' then
          return next btrim(v_part);
        end if;
      end loop;
    end if;
  end loop;
end;
$function$;

CREATE OR REPLACE FUNCTION public.medbiohim_answer_matches(p_given text, p_reference text)
 RETURNS boolean
 LANGUAGE plpgsql
 IMMUTABLE
 SET search_path TO 'pg_catalog', 'public', 'pg_temp'
AS $function$
declare
  v_given text := public.medbiohim_answer_squash(p_given);
  v_variant text;
  v_ref text;
  v_distance integer;
  v_limit integer;
begin
  if v_given = '' or btrim(coalesce(p_reference, '')) = '' then
    return false;
  end if;
  -- CASE в условии IF требует скобок: иначе plpgsql падает на разборе.
  v_limit := case when length(v_given) >= 12 then 2 else 1 end;
  for v_variant in select public.medbiohim_answer_variants(p_reference) loop
    v_ref := public.medbiohim_answer_squash(v_variant);
    if v_ref = '' then
      continue;
    end if;
    if v_given = v_ref then
      return true;
    end if;
    if length(v_given) >= 5 and position(v_given in v_ref) = 1 then
      return true;
    end if;
    if length(v_ref) >= 5 and position(v_ref in v_given) = 1 and length(v_given) - length(v_ref) <= 15 then
      return true;
    end if;
    if length(v_given) >= 4 then
      v_distance := public.medbiohim_levenshtein(v_given, v_ref);
      if v_distance <= v_limit then
        return true;
      end if;
    end if;
  end loop;
  return false;
end;
$function$;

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
  ELSIF v_reference <> ''
        AND public.medbiohim_answer_matches(v_clean, v_reference) THEN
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
