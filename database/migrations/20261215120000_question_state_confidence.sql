-- Том II, уровни уверенности: «узнаю / воспроизвожу / применяю».
--
-- До этого уровень считался на лету по истории ответов в разборе попытки.
-- Теперь он хранится рядом с состоянием вопроса: банк и тренажёр показывают
-- его без пересчёта истории по 4000 строк на каждый экран.
--
-- Правило записи — `workers/api/src/lib/confidence.ts` (`nextConfidenceFrom`),
-- начальное значение `new` = «не пробовал».

alter table public.user_question_states
  add column if not exists confidence text not null default 'new'
    check (confidence in ('new', 'recognize', 'reproduce', 'apply'));

alter table public.user_question_states
  add column if not exists confidence_updated_at timestamp with time zone;

comment on column public.user_question_states.confidence is
  'Уровень уверенности по вопросу (Том II): new / recognize / reproduce / apply';

-- Банк и тренажёр спрашивают «что я уже применяю» — индекс по уровню на юзера.
create index if not exists user_question_states_confidence_idx
  on public.user_question_states (user_id, confidence);
