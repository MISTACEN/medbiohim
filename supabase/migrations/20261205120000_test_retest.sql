-- Проверочный прогон по слабым вопросам завершённой попытки.
--
-- Первый результат не перезаписывается: повтор — отдельная попытка того же
-- теста, чей снимок содержит только вопросы, не зачтённые в исходной попытке.
-- parent_attempt_id связывает повтор с источником, attempt_kind отделяет его
-- от обычных проходов. Создание — только через owner-checked функцию;
-- прямых INSERT в test_attempts у браузерной роли по-прежнему нет.

ALTER TABLE public.test_attempts
  ADD COLUMN IF NOT EXISTS parent_attempt_id uuid REFERENCES public.test_attempts(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS attempt_kind text NOT NULL DEFAULT 'regular';

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'test_attempts_attempt_kind_check'
  ) THEN
    ALTER TABLE public.test_attempts
      ADD CONSTRAINT test_attempts_attempt_kind_check
      CHECK (attempt_kind IN ('regular', 'retest'));
  END IF;
END
$do$;

CREATE INDEX IF NOT EXISTS test_attempts_parent_attempt_idx
  ON public.test_attempts (parent_attempt_id)
  WHERE parent_attempt_id IS NOT NULL;

GRANT SELECT (parent_attempt_id, attempt_kind)
  ON TABLE public.test_attempts TO authenticated;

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
   );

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

REVOKE ALL ON FUNCTION public.medbiohim_start_retest_attempt(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.medbiohim_start_retest_attempt(uuid) TO authenticated;
