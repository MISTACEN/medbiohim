-- Развёрнутый ответ по шагам (Ф9-06): три уровня балла — 1,0 / 0,5 / 0.
--
-- solution_steps — эталон шагов: [{id, text, keywords[]}]. Ответ покрывает шаг,
-- если в нём есть хоть один признак шага; «чего не хватает» берётся из тех же
-- данных, поэтому объяснение всегда совпадает с баллом.

alter type public.question_type add value if not exists 'long_answer';

alter table public.questions
  add column if not exists solution_steps jsonb;

comment on column public.questions.solution_steps is
  'Эталон развёрнутого ответа по шагам: [{"text":"…","keywords":["…"]}]. Пусто — ответ на ручную проверку.';
