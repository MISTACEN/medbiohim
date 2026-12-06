-- Ф4-05: происхождение контента — источник, версия, статус проверки.
--
-- Правило проекта: вопрос без происхождения в банк не попадает. До этой
-- миграции у вопросов химии не было ни поля источника, ни версии, ни статуса
-- сверки (в аудите — 0 из 946), поэтому «откуда вопрос» восстанавливалось
-- только глазами по source_key.
--
-- Колонка `source` уже занята узким enum канала импорта
-- (manual/workshop/master/import), поэтому происхождение хранится отдельным
-- набором `provenance_*`:
--   provenance_source       — библиографическое происхождение
--                             («Часть I (ДВГМУ, 2016)», «OCR chem2-12-17»);
--   provenance_version      — целое ≥ 0, 0 = версия не присвоена;
--   provenance_status       — checked | draft | unknown;
--   provenance_checked_at   — дата сверки.
--
-- Трактовка статусов общая с src/lib/chemistry/provenance.ts и
-- tools/chem/validate_provenance.mjs: source есть + версия > 0 + дата → checked;
-- source есть, но сверка не сделана → draft; источника нет → unknown.
-- Статус `checked` без источника или без версии не принимается.
--
-- Существующие строки получают `unknown`: source_key и канал импорта не
-- доказывают библиографический источник. Заполнение — отдельной сверкой (или
-- повторным импортом tools/chem/import_chemistry_to_db.mjs, который теперь
-- пишет provenance_* из сборника).

ALTER TABLE public.questions
  ADD COLUMN IF NOT EXISTS provenance_source text,
  ADD COLUMN IF NOT EXISTS provenance_version integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS provenance_status text NOT NULL DEFAULT 'unknown',
  ADD COLUMN IF NOT EXISTS provenance_checked_at date;

DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'questions_provenance_status_check'
       AND conrelid = 'public.questions'::regclass
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_provenance_status_check
      CHECK (provenance_status IN ('checked', 'draft', 'unknown'));
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'questions_provenance_version_check'
       AND conrelid = 'public.questions'::regclass
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_provenance_version_check
      CHECK (provenance_version >= 0);
  END IF;
END
$do$;

-- Статус «проверено» обязан опираться на источник, версию и дату — иначе это
-- флаг, которому нельзя верить. Правило проверяется в БД, а не в интерфейсе.
DO $do$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
     WHERE conname = 'questions_provenance_checked_complete'
       AND conrelid = 'public.questions'::regclass
  ) THEN
    ALTER TABLE public.questions
      ADD CONSTRAINT questions_provenance_checked_complete
      CHECK (
        provenance_status <> 'checked'
        OR (
          nullif(btrim(coalesce(provenance_source, '')), '') IS NOT NULL
          AND provenance_version > 0
          AND provenance_checked_at IS NOT NULL
        )
      ) NOT VALID;
  END IF;
END
$do$;

COMMENT ON COLUMN public.questions.provenance_source IS
  'Ф4-05: библиографическое происхождение вопроса (сборник, скан, файл). Пусто = unknown.';
COMMENT ON COLUMN public.questions.provenance_version IS
  'Ф4-05: версия единицы контента, 0 = версия не присвоена.';
COMMENT ON COLUMN public.questions.provenance_status IS
  'Ф4-05: checked | draft | unknown — статус сверки происхождения.';
COMMENT ON COLUMN public.questions.provenance_checked_at IS
  'Ф4-05: дата, когда происхождение сверено с источником.';

CREATE INDEX IF NOT EXISTS questions_provenance_status_idx
  ON public.questions (provenance_status)
  WHERE provenance_status <> 'checked';

-- Счётчики для гейта фазы: сколько всего, с источником, unknown.
CREATE OR REPLACE FUNCTION public.medbiohim_question_provenance_counts(
  p_subject_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE sql
SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $function$
  SELECT jsonb_build_object(
    'total', count(*),
    'with_source', count(*) FILTER (
      WHERE nullif(btrim(coalesce(q.provenance_source, '')), '') IS NOT NULL
    ),
    'unknown', count(*) FILTER (WHERE q.provenance_status = 'unknown'),
    'draft', count(*) FILTER (WHERE q.provenance_status = 'draft'),
    'checked', count(*) FILTER (WHERE q.provenance_status = 'checked')
  )
  FROM public.questions q
  WHERE q.archived_at IS NULL
    AND (p_subject_id IS NULL OR q.subject_id = p_subject_id);
$function$;

REVOKE ALL ON FUNCTION public.medbiohim_question_provenance_counts(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.medbiohim_question_provenance_counts(uuid) TO authenticated;
