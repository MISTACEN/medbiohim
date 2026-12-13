-- «Задача до объяснения» (механика 3.7 из матрицы: Brilliant).
--
-- Вопрос-крючок показывается до материала темы: студент сначала думает над
-- задачей, потом читает объяснение и возвращается к ней. Флаг, а не отдельная
-- таблица: это тот же вопрос банка, просто помеченный для показа заранее.
alter table public.questions
  add column if not exists is_hook boolean not null default false;

create index if not exists questions_hook_topic_idx
  on public.questions (topic_id) where is_hook and is_published;
