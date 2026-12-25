-- =============================================================================
-- RETEST-RPC-DRAFT-GUARD / pack-351 (волна 49, 25.12.2026):
-- RPC public.medbiohim_start_retest_attempt не копирует в снимок повтора
-- черновые и архивные вопросы.
--
-- ЧЕРНОВИК. НЕ ПРИМЕНЁН. Применяет координатор после ревью и сверки
-- preflight/postflight. Файл обёрнут в begin … rollback; (при применении
-- заменить последний rollback на commit). Прод-БД в рамках pack-351 не
-- менялась: к БД не подключались, миграция не выполнялась.
--
-- Источник дефекта: docs/DRAFT-READS-AUDIT-2026-12-25.md §3 (pack-340), строка
-- про `database/migrations/20261205120000_test_retest.sql:81-91`, вердикт
-- NEEDS-CODE: копирующий запрос `weak`-вопросов берёт элементы
-- v_source.question_snapshot в новый снимок без проверки is_published /
-- archived_at текущей строки public.questions. В прод-БД есть 2 незавершённые
-- попытки, в снимке которых по 2 черновых вопроса (вопрос был опубликован на
-- старте попытки и снят с публикации позже). Повтор такой попытки создаст
-- снимок с черновиком и включит его в max_score.
--
-- База — последнее определение функции, применённое в прод 23.12.2026:
--   database/migrations/20261223draft_b109_retest_self_check.sql:16-177
--   (B-109 / pack-296: weak-вопрос без эталона, answer_status IN
--   ('missing', 'self_check'), в повтор не попадает). Оно, в свою очередь, —
--   дословное тело 20261205120000_test_retest.sql:32-182 плюс одно условие
--   отбора. Сигнатура, RETURNS jsonb, LANGUAGE plpgsql, SECURITY DEFINER,
--   SET search_path = pg_catalog, public, pg_temp — как в b109, без изменений.
--
-- Что меняется (ровно одно место — WHERE копирующего запроса слабых вопросов):
--   + добавлено   AND EXISTS (SELECT 1 FROM public.questions qx
--                    WHERE qx.id::text = q.value ->> 'id'
--                      AND qx.is_published = true
--                      AND qx.archived_at IS NULL)
--   Всё остальное тело — дословно из b109. Алиас внутреннего подзапроса —
--   `qx`, а не `q`: `q` уже занят алиасом jsonb_array_elements(...) WITH
--   ORDINALITY AS q(value, ord) во внешнем FROM, и одноимённый внутренний
--   алиас затенил бы `q.value ->> 'id'` (PostgreSQL: column q.value does not
--   exist). Выражение `q.value ->> 'id'` и сравнение `id::text` взяты ровно из
--   уже существующего подзапроса b109 (строка :83) и не выдуманы.
--
-- Следствия (ожидаемые, в этой миграции не правим):
--   * если все weak-вопросы снимка оказались черновиками/архивом, v_snapshot
--     пуст → RPC отвечает 422 NO_MISTAKES (тот же код, что «нет слабых»);
--   * строки, у которых в public.questions нет строки вопроса вовсе, теперь
--     тоже не попадают в повтор (EXISTS требует совпадения) — это осознанно:
--     черновик без строки вопроса оценивать нечем, тот же принцип, что у B-109;
--   * снимок исходной попытки, test_attempts, public.questions, test_answers не
--     меняются; DELETE/UPDATE/DROP в файле нет — только замена функции.
--
-- Гранты: CREATE OR REPLACE сохраняет права, выданные в
-- 20261205120000_test_retest.sql:184-185 (REVOKE ALL ON FUNCTION … FROM PUBLIC,
-- anon, authenticated; GRANT EXECUTE ON FUNCTION … TO authenticated). Оба
-- оператора повторены ниже ровно как в исходнике (идемпотентно) — чтобы файл
-- был самодостаточен; b109 их не повторял, только комментировал.
--
-- Откат: повторный create or replace текстом b109 — функция вернётся ровно к
-- состоянию 23.12.2026. Полный текст приложен в конце файла под
-- `-- ROLLBACK:` (там же — готовые REVOKE/GRANT и проверка).
--
-- «Бэкап» тела функции: function не удаляется, а заменяется; снимок — это
-- файл b109 и его sha256 (вычислен 25.12.2026, до правки):
--   aff8e39bb84cabd22c6078d84e60e51871996ae3f0343d71831d8632d6597062  database/migrations/20261223draft_b109_retest_self_check.sql
--   e2af7c591c8114392b7f3a81aad57f7e110c22a7dbfbe5256f169414531706ce  database/migrations/20261205120000_test_retest.sql
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 0. PREFLIGHT (только чтение, выполняется ДО замены): в БД лежит именно
--    версия b109 (self_check-условие) и фильтра черновиков ещё нет.
--    Ожидается 1 строка: has_b109_self_check = true,
--    has_security_definer = true, has_draft_guard = false.
--    Если has_b109_self_check = false — остановиться: в проде другое тело
--    функции, снимать определение заново (select pg_get_functiondef(oid)) и
--    разбирать, а не применять этот файл.
-- -----------------------------------------------------------------------------
select (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%''missing'', ''self_check''%') as has_b109_self_check,
       (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%SECURITY DEFINER%')         as has_security_definer,
       (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%qx.is_published = true%')  as has_draft_guard;

-- -----------------------------------------------------------------------------
-- 1. CREATE OR REPLACE: тело — дословно из b109 (16-177), добавлено ровно
--    одно условие — EXISTS по public.questions (is_published, archived_at).
--    Сигнатура, возвращаемый тип, SECURITY DEFINER, search_path — как в b109.
-- -----------------------------------------------------------------------------
create or replace function public.medbiohim_start_retest_attempt(
  p_source_attempt_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $function$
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
        ) NOT IN ('missing', 'self_check')
  -- RETEST-RPC-DRAFT-GUARD / pack-351: черновик и архив в повтор не попадают.
  -- Снимок исходной попытки — jsonb-массив, поэтому живость вопроса проверяется
  -- скалярным EXISTS по public.questions (как в b109 для answer_status).
  -- Строка вопроса обязана существовать, быть опубликованной и неархивной:
  -- черновик/архив не оценивается, в новый снимок и max_score не идёт.
    AND EXISTS (
          SELECT 1
            FROM public.questions qx
           WHERE qx.id::text = q.value ->> 'id'
             AND qx.is_published = true
             AND qx.archived_at IS NULL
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

-- -----------------------------------------------------------------------------
-- 2. Гранты — ровно как в 20261205120000_test_retest.sql:184-185.
--    CREATE OR REPLACE их сохраняет; повтор идемпотентен и держит файл
--    самодостаточным (та же пара, что уже стоит на функции в проде).
-- -----------------------------------------------------------------------------
revoke all on function public.medbiohim_start_retest_attempt(uuid) from public, anon, authenticated;
grant execute on function public.medbiohim_start_retest_attempt(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 3. POSTFLIGHT (после замены, внутри той же транзакции): новое определение
--    содержит фильтр черновиков, условие B-109 и SECURITY DEFINER.
--    Ожидается 1 строка: has_draft_guard = true, has_b109_self_check = true,
--    has_security_definer = true, draft_guard_occurrences = 1.
--    (pg_get_functiondef говорит по-русски: одно вхождение условия
--    `qx.is_published = true` и одно `'missing', 'self_check'`.)
-- -----------------------------------------------------------------------------
select (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%qx.is_published = true%')                                as has_draft_guard,
       (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%qx.archived_at IS NULL%')                               as has_archived_guard,
       (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%''missing'', ''self_check''%')                           as has_b109_self_check,
       (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure) like '%SECURITY DEFINER%')                                     as has_security_definer,
       (length(pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure))
        - length(replace(pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure), 'qx.is_published = true', '')))
        / length('qx.is_published = true')                                                                                                              as draft_guard_occurrences;

-- -----------------------------------------------------------------------------
-- 4. Тело-обёртка: файл-черновик заканчивается rollback (ничего не применено).
-- -----------------------------------------------------------------------------
rollback;

-- =============================================================================
-- ROLLBACK: как вернуть функцию к состоянию до pack-351 (версия b109,
-- 23.12.2026). В этом файле НЕ выполняется. Удалять ничего не нужно:
-- повторный create or replace тем же текстом перезапишет тело, гранты
-- сохранятся. Текст ниже — дословно
-- database/migrations/20261223draft_b109_retest_self_check.sql:16-177
-- (sha256 aff8e39bb84cabd22c6078d84e60e51871996ae3f0343d71831d8632d6597062).
-- =============================================================================
--
-- create or replace function public.medbiohim_start_retest_attempt(
--   p_source_attempt_id uuid
-- )
-- returns jsonb
-- language plpgsql
-- security definer
-- set search_path = pg_catalog, public, pg_temp
-- as $function$
-- DECLARE
--   v_user_id uuid := auth.uid();
--   v_source public.test_attempts%ROWTYPE;
--   v_attempt public.test_attempts%ROWTYPE;
--   v_snapshot jsonb := '[]'::jsonb;
-- BEGIN
--   IF v_user_id IS NULL THEN
--     RETURN jsonb_build_object('ok', false, 'status', 401, 'code', 'UNAUTHORIZED', 'message', 'Требуется войти в систему');
--   END IF;
--   IF p_source_attempt_id IS NULL THEN
--     RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'VALIDATION_ERROR', 'message', 'Нужен корректный ID попытки');
--   END IF;
--
--   SELECT *
--     INTO v_source
--     FROM public.test_attempts a
--    WHERE a.id = p_source_attempt_id
--      AND a.user_id = v_user_id
--    LIMIT 1
--    FOR UPDATE;
--
--   IF NOT FOUND THEN
--     RETURN jsonb_build_object('ok', false, 'status', 404, 'code', 'NOT_FOUND', 'message', 'Попытка не найдена');
--   END IF;
--   IF v_source.status <> 'submitted' THEN
--     RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'RETEST_SOURCE_NOT_FINISHED', 'message', 'Сначала завершите исходный тест');
--   END IF;
--
--   IF v_source.group_id IS NOT NULL AND NOT EXISTS (
--     SELECT 1
--       FROM public.group_memberships gm
--      WHERE gm.user_id = v_user_id
--        AND gm.group_id = v_source.group_id
--        AND gm.is_active = true
--   ) THEN
--     RETURN jsonb_build_object('ok', false, 'status', 403, 'code', 'GROUP_ACCESS_DENIED', 'message', 'Учебная группа попытки больше вам не назначена');
--   END IF;
--
--   -- Слабый вопрос — тот, у которого нет явно зачтённого ответа (ошибка,
--   -- частичный ответ, pending/error или пропуск). Порядок исходного снимка
--   -- сохраняется, чтобы нумерация в повторе совпадала с «до».
--   SELECT coalesce(jsonb_agg(q.value ORDER BY q.ord), '[]'::jsonb)
--     INTO v_snapshot
--     FROM jsonb_array_elements(coalesce(v_source.question_snapshot, '[]'::jsonb))
--          WITH ORDINALITY AS q(value, ord)
--    WHERE NOT EXISTS (
--      SELECT 1
--        FROM public.test_answers ta
--       WHERE ta.attempt_id = v_source.id
--         AND ta.question_id::text = q.value ->> 'id'
--         AND ta.is_correct IS TRUE
--    )
--   -- B-109 / pack-296: вопрос без эталона (`missing`, `self_check`) не «слабый»:
--   -- оценивать его нечем, поэтому в снимок повтора он не попадает и знаменатель
--   -- «до» не раздувает. Статус берём из `questions` (источник правды — в снимке
--   -- попытки поля `answer_status` нет), а если строки вопроса нет — из снимка.
--     AND coalesce(
--           (SELECT qa.answer_status
--              FROM public.questions qa
--             WHERE qa.id::text = q.value ->> 'id'),
--           q.value ->> 'answer_status',
--           ''
--         ) NOT IN ('missing', 'self_check');
--
--   IF jsonb_array_length(v_snapshot) = 0 THEN
--     RETURN jsonb_build_object('ok', false, 'status', 422, 'code', 'NO_MISTAKES', 'message', 'В этой попытке нет слабых вопросов для повтора');
--   END IF;
--
--   SELECT *
--     INTO v_attempt
--     FROM public.test_attempts a
--    WHERE a.test_id = v_source.test_id
--      AND a.user_id = v_user_id
--      AND a.status = 'in_progress'
--    ORDER BY a.started_at DESC
--    LIMIT 1
--    FOR UPDATE;
--
--   IF FOUND THEN
--     IF v_attempt.attempt_kind = 'retest' AND v_attempt.parent_attempt_id = v_source.id THEN
--       RETURN jsonb_build_object(
--         'ok', true,
--         'data', jsonb_build_object(
--           'attempt', jsonb_build_object(
--             'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
--             'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
--             'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
--             'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
--             'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
--             'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
--           ),
--           'resumed', true,
--           'source', 'supabase'
--         )
--       );
--     END IF;
--     RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_IN_PROGRESS', 'message', 'Сначала завершите текущую попытку теста');
--   END IF;
--
--   BEGIN
--     INSERT INTO public.test_attempts (
--       test_id, user_id, status, group_id, session_id, context_version, question_snapshot,
--       parent_attempt_id, attempt_kind
--     ) VALUES (
--       v_source.test_id, v_user_id, 'in_progress', v_source.group_id, v_source.session_id,
--       v_source.context_version, v_snapshot, v_source.id, 'retest'
--     )
--     RETURNING * INTO v_attempt;
--   EXCEPTION WHEN unique_violation THEN
--     SELECT *
--       INTO v_attempt
--       FROM public.test_attempts a
--      WHERE a.test_id = v_source.test_id
--        AND a.user_id = v_user_id
--        AND a.status = 'in_progress'
--      ORDER BY a.started_at DESC
--      LIMIT 1;
--     IF NOT FOUND OR v_attempt.parent_attempt_id IS DISTINCT FROM v_source.id THEN
--       RETURN jsonb_build_object('ok', false, 'status', 409, 'code', 'ATTEMPT_IN_PROGRESS', 'message', 'Сначала завершите текущую попытку теста');
--     END IF;
--     RETURN jsonb_build_object(
--       'ok', true,
--       'data', jsonb_build_object(
--         'attempt', jsonb_build_object(
--           'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
--           'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
--           'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
--           'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
--           'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
--           'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
--         ),
--         'resumed', true,
--         'source', 'supabase'
--       )
--     );
--   END;
--
--   RETURN jsonb_build_object(
--     'ok', true,
--     'data', jsonb_build_object(
--       'attempt', jsonb_build_object(
--         'id', v_attempt.id, 'test_id', v_attempt.test_id, 'user_id', v_attempt.user_id,
--         'status', v_attempt.status::text, 'score', v_attempt.score, 'max_score', v_attempt.max_score,
--         'percent', v_attempt.percent, 'started_at', v_attempt.started_at, 'finished_at', v_attempt.finished_at,
--         'group_id', v_attempt.group_id, 'session_id', v_attempt.session_id,
--         'context_version', v_attempt.context_version, 'parent_attempt_id', v_attempt.parent_attempt_id,
--         'attempt_kind', v_attempt.attempt_kind, 'source', 'db'
--       ),
--       'resumed', false,
--       'source', 'supabase'
--     )
--   );
-- END;
-- $function$;
--
-- Гранты после отката не меняются (CREATE OR REPLACE их сохраняет); для
-- полноты — та же пара, что стоит в проде с 20261205120000_test_retest.sql:
--   revoke all on function public.medbiohim_start_retest_attempt(uuid) from public, anon, authenticated;
--   grant execute on function public.medbiohim_start_retest_attempt(uuid) to authenticated;
--
-- Проверка отката (после commit):
--   select (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure)
--           like '%qx.is_published = true%') as has_draft_guard;   -- ожидается false
--   select (pg_get_functiondef('public.medbiohim_start_retest_attempt(uuid)'::regprocedure)
--           like '%''missing'', ''self_check''%') as has_b109;     -- ожидается true
-- =============================================================================
