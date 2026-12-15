-- События AI-контура (Том III): действия пишут событие, ночной воркер разбирает.
--
-- Зачем очередь: «этот вопрос провален дважды подряд» — факт по истории, а не по
-- одному ответу. Считать его внутри запроса студента нельзя (лишние чтения и
-- задержка), поэтому действие только пишет событие, а агрегат считает cron.

create table if not exists public.ai_events (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('answer_wrong', 'answer_right', 'explain_opened')),
  -- Ссылка на пользователя без FK на auth.users: события — телеметрия, и
  -- удаление аккаунта не должно упираться в очередь (очищает её cron).
  user_id uuid not null,
  question_id uuid,
  payload jsonb not null default '{}'::jsonb,
  created_at timestamp with time zone not null default now(),
  processed_at timestamp with time zone
);

comment on table public.ai_events is
  'События AI-контура: ответы и открытые разборы. Пишутся дёшево, разбираются cron.';

-- Разбор читает только необработанное: частичный индекс держит размер очереди в норме.
create index if not exists ai_events_pending_idx
  on public.ai_events (created_at)
  where processed_at is null;

create index if not exists ai_events_pair_idx
  on public.ai_events (user_id, question_id, created_at desc);

-- Подсказки для студента: «провалил этот вопрос N раз подряд».
create table if not exists public.user_question_hints (
  user_id uuid not null,
  question_id uuid not null,
  wrong_streak integer not null default 0,
  updated_at timestamp with time zone not null default now(),
  primary key (user_id, question_id)
);

comment on table public.user_question_hints is
  'Подсказки по вопросам: серия провалов подряд. Считает cron из ai_events.';

-- Доступ: только сервисная роль (RLS включён, политик нет = закрыто для anon).
alter table public.ai_events enable row level security;
alter table public.user_question_hints enable row level security;
