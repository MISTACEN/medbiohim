-- B-109 / pack-296: ретест не берёт вопросы без эталона (`missing`, `self_check`)
-- в «слабые».
--
-- Тело — дословно из `20261205120000_test_retest.sql` (строки 32–182), изменено
-- только одно условие отбора слабых вопросов в `medbiohim_start_retest_attempt`:
-- добавлено `coalesce(<questions.answer_status>, <снимок.answer_status>, '')
-- NOT IN (…)` по списку статусов без эталона. Отдельного соединения с
-- `questions` в функции нет (снимок — jsonb-массив), поэтому статус читается
-- скалярным подзапросом по `q.value ->> 'id'`.
--
-- CREATE OR REPLACE сохраняет гранты, выданные в `20261205120000_test_retest.sql`
-- (REVOKE ALL ... FROM PUBLIC, anon, authenticated; GRANT EXECUTE ... TO authenticated).
-- Черновик, НЕ применён; применяет координатор. 23.12.2026.
-- Проверка: одно вхождение условия со списком статусов, баланс доллар-тега функции = 2.

CREATE OR REPLACE FUNCTION public.medbiohim_start_retest_attempt(
  p_source_attempt_id uuid
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
DECLARE
  v_user_id uuid := auth.uid();
  v_source public.test_attempts%ROWTYPE;
  v_attempt public.test_attempts%ROWTYPE;
  v_snapshot jsonb := '[]'::jsonb;
BEGIN
  IF v_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
  END IF;
  IF p_source_attempt_id IS NULL THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID попытки');
  END IF;

  SELECT *
    INTO v_source
    FROM public.test_attempts a
   WHERE a.id = p_source_attempt_id
     AND a.user_id = v_user_id
   LIMIT 1
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Попытка не найдена');
  END IF;
  IF v_source.status <> 'submitted' THEN
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'RETEST_SOURCE_NOT_FINISHED', 'message', 'Сначала завершите исходный тест');
  END IF;

  IF v_source.group_id IS NOT NULL AND NOT EXISTS (
    SELECT 1
      FROM public.group_memberships gm
     WHERE gm.user_id = v_user_id
       AND gm.group_id = v_source.group_id
       AND gm.is_active = true
  ) THEN
    RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'GROUP_ACCESS_DENIED', 'message', 'Учебная группа попытки больше вам не назначена');
  END IF;

  -- Слабый вопрос — тот, у которого нет явно зачтённого ответа (ошибка,
  -- частичный ответ, pending/error или пропуск). Порядок исходного снимка
  -- сохраняется, чтобы нумерация в повторе совпадала с «до».
  SELECT coalesce(jsonb_agg(q.value ORDER BY q.ord), '[]'::jsonb)
    INTO v_snapshot
    FROM jsonb_array_elements(coalesce(v_source.question_snapshot, '[]'::jsonb))
         WITH ORDINALITY AS q(value, ord)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.test_answers ta
      WHERE ta.attempt_id = v_source.id
        AND ta.question_id::text = q.value ->> 'id'
        AND ta.is_correct IS TRUE
   )
  -- B-109 / pack-296: вопрос без эталона (`missing`, `self_check`) не «слабый»:
  -- оценивать его нечем, поэтому в снимок повтора он не попадает и знаменатель
  -- «до» не раздувает. Статус берём из `questions` (источник правды — в снимке
  -- попытки поля `answer_status` нет), а если строки вопроса нет — из снимка.
    AND coalesce(
          (SELECT qa.answer_status
             FROM public.questions qa
            WHERE qa.id::text = q.value ->> 'id'),
          q.value ->> 'answer_status',
          ''
        ) NOT IN ('missing', 'self_check');

  IF jsonb_array_length(v_snapshot) = 0 THEN
    RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'NO_MISTAKES', 'message', 'В этой попытке нет слабых вопросов для повтора');
  END IF;

  SELECT *
    INTO v_attempt
    FROM public.test_attempts a
   WHERE a.test_id = v_source.test_id
     AND a.user_id = v_user_id
     AND a.status = 'in_progress'
   ORDER BY a.started_at DESC
   LIMIT 1
   FOR UPDATE;

  IF FOUND THEN
    IF v_attempt.attempt_kind = 'retest' AND v_attempt.parent_attempt_id = v_source.id THEN
      RETURN jsonb_build_object(
        'ok', true,
        'data', jsonb_build_object(
          'attempt', jsonb_build_object(
            'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
            'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
            'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
            'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
            'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
            'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
          ),
          'resumed', true,
          'source', 'supabase'
        )
      );
    END IF;
    RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_IN_PROGRESS', 'message', 'Сначала завершите текущую попытку теста');
  END IF;

  BEGIN
    INSERT INTO public.test_attempts (
      test_id, user_id, status, group_id, session_id, context_version, question_snapshot,
      parent_attempt_id, attempt_kind
    ) VALUES (
      v_source.test_id, v_user_id, 'in_progress', v_source.group_id, v_source.session_id,
      v_source.context_version, v_snapshot, v_source.id, 'retest'
    )
    RETURNING * INTO v_attempt;
  EXCEPTION WHEN unique_violation THEN
    SELECT *
      INTO v_attempt
      FROM public.test_attempts a
     WHERE a.test_id = v_source.test_id
       AND a.user_id = v_user_id
       AND a.status = 'in_progress'
     ORDER BY a.started_at DESC
     LIMIT 1;
    IF NOT FOUND OR v_attempt.parent_attempt_id IS DISTINCT FROM v_source.id THEN
      RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_IN_PROGRESS', 'message', 'Сначала завершите текущую попытку теста');
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'data', jsonb_build_object(
        'attempt', jsonb_build_object(
          'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
          'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
          'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
          'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
          'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
          'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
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
        'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
        'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
      ),
      'resumed', false,
      'source', 'supabase'
    )
  );
END;
$function$;
