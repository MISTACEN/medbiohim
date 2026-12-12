-- Короткий ответ строкой (Ф9-05): «13» и «31» верны при any_order,
-- «312» неверен при порядке, «321» верен.
--
-- Тип вопроса живёт в enum question_type; добавляем short_answer и колонку
-- answer_pattern, где хранится правило сравнения (any_order) — без неё
-- пришлось бы угадывать по содержимому и ломать чужие вопросы.

alter type public.question_type add value if not exists 'short_answer';

alter table public.questions
  add column if not exists answer_pattern jsonb;

comment on column public.questions.answer_pattern is
  'Правило сравнения короткого ответа: {"any_order":true} — порядок цифр не важен; пусто/нет — строгое совпадение строки.';
