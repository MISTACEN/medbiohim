-- B-109: вопросы без эталона помечаются явно, а не считаются неверными.
--
-- Ситуация: 37 строк в `questions` и 526 в `exam_questions` не имеют эталона
-- (`answer` пустой или пробелы). Сейчас такой вопрос попадает в проверку и
-- засчитывается как ошибка, то есть студент теряет балл за дефект данных.
-- Источника эталонов у владельца нет (кафедральный бланк закрыт), поэтому до
-- его появления вопрос помечается как `missing` и исключается из проверки.
--
-- Миграция аддитивная и идемпотентная: колонка с дефолтом, затем отметка
-- пустых. Смысл статусов:
--   known   — эталон есть, вопрос проверяется;
--   missing — эталона нет, вопрос показывается, но не оценивается.
-- Когда эталон появится, достаточно выставить `known` — проверка вернётся.

alter table public.questions
  add column if not exists answer_status text not null default 'known';

alter table public.exam_questions
  add column if not exists answer_status text not null default 'known';

comment on column public.questions.answer_status is
  'B-109: known — эталон есть; missing — эталона нет, вопрос не оценивается.';
comment on column public.exam_questions.answer_status is
  'B-109: known — эталон есть; missing — эталона нет, вопрос не оценивается.';

update public.questions
   set answer_status = 'missing'
 where coalesce(btrim(answer), '') = ''
   and answer_status <> 'missing';

update public.exam_questions
   set answer_status = 'missing'
 where coalesce(btrim(answer), '') = ''
   and answer_status <> 'missing';

-- Обратная операция: если эталон вписали руками, статус возвращается сам.
update public.questions
   set answer_status = 'known'
 where coalesce(btrim(answer), '') <> ''
   and answer_status = 'missing';

update public.exam_questions
   set answer_status = 'known'
 where coalesce(btrim(answer), '') <> ''
   and answer_status = 'missing';

create index if not exists questions_answer_missing_idx
  on public.questions (subject_id) where answer_status = 'missing';

create index if not exists exam_questions_answer_missing_idx
  on public.exam_questions (subject_id) where answer_status = 'missing';
