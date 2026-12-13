-- Кейсы: одно условие — несколько вопросов (механика №5 из матрицы «Решу ЕГЭ»).
--
-- Зачем отдельные таблицы, а не поле в questions: вопрос переиспользуется
-- между тестами и тренировкой, а кейс — это связка «условие + набор вопросов»,
-- которая может меняться независимо. Связь many-to-many через case_questions.
--
-- Что видит студент: условие показывается один раз над вопросом, свернутое,
-- и остаётся доступным при переходе к следующему вопросу того же кейса.

create table if not exists public.cases (
  id uuid primary key default gen_random_uuid(),
  subject_id uuid references public.subjects(id) on delete cascade,
  title text not null,
  -- Условие кейса: текст/разметка, общая для всех его вопросов.
  stem text not null,
  media jsonb not null default '[]'::jsonb,
  is_published boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists public.case_questions (
  case_id uuid not null references public.cases(id) on delete cascade,
  question_id uuid not null references public.questions(id) on delete cascade,
  position integer not null default 0,
  primary key (case_id, question_id)
);

create index if not exists case_questions_question_idx on public.case_questions (question_id);
create index if not exists case_questions_case_idx on public.case_questions (case_id, position);
create index if not exists cases_subject_idx on public.cases (subject_id) where is_published;

-- Условия для набора вопросов одним запросом: практика и попытка берут
-- по 10–190 вопросов, по одному ходить в базу нельзя.
create or replace function public.medbiohim_cases_for_questions(p_question_ids uuid[])
returns table (question_id uuid, case_id uuid, title text, stem text, media jsonb)
language sql
stable
security definer
set search_path = public
as $$
  select cq.question_id, c.id, c.title, c.stem, c.media
  from public.case_questions cq
  join public.cases c on c.id = cq.case_id
  where cq.question_id = any(p_question_ids)
    and c.is_published
$$;

revoke all on function public.medbiohim_cases_for_questions(uuid[]) from public;
grant execute on function public.medbiohim_cases_for_questions(uuid[]) to authenticated, service_role;
