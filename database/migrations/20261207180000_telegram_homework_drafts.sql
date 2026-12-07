-- 2026-12-07 · Ф6-05: черновики ДЗ из Telegram-бота.
--
-- Цикл: сообщение группы → бот разбирает его (telegram_messages) → здесь
-- появляется черновик (status = 'pending') → преподаватель группы, староста
-- или админ подтверждает → черновик становится заданием группы (homeworks),
-- confirmed_by/confirmed_at фиксируют, кто и когда подтвердил.
-- Отклонённые черновики остаются в истории и не попадают в ДЗ.
--
-- Миграция применяется отдельным шагом деплоя; воркер до её применения
-- работает без черновиков (createHomeworkDraft вернёт ошибку таблицы).

CREATE TABLE IF NOT EXISTS public.telegram_homework_drafts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Одно сообщение — один черновик: повторный вебхук обновляет черновик,
  -- а не плодит копии.
  telegram_message_id uuid UNIQUE REFERENCES public.telegram_messages(id) ON DELETE SET NULL,
  telegram_chat_id bigint NOT NULL,
  group_id uuid REFERENCES public.groups(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'confirmed', 'rejected')),
  title text NOT NULL,
  description text,
  subject_id uuid REFERENCES public.subjects(id) ON DELETE SET NULL,
  subject_name text,
  due_at timestamptz,
  -- Пункты задания и разбор по уровням «пирамиды знаний».
  tasks jsonb NOT NULL DEFAULT '[]'::jsonb,
  levels jsonb,
  -- Полный разбор классификатора (provider, reason, model) для аудита.
  classification jsonb,
  confidence numeric(5,4),
  -- Чего боту не хватило: 'subject' | 'due' | 'tasks'.
  missing jsonb NOT NULL DEFAULT '[]'::jsonb,
  -- Заполняется при подтверждении; повторное подтверждение возвращает его же.
  homework_id uuid REFERENCES public.homeworks(id) ON DELETE SET NULL,
  confirmed_by uuid REFERENCES public.users(id) ON DELETE SET NULL,
  confirmed_at timestamptz,
  rejected_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS telegram_homework_drafts_group_status_idx
  ON public.telegram_homework_drafts(group_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS telegram_homework_drafts_chat_idx
  ON public.telegram_homework_drafts(telegram_chat_id);

ALTER TABLE public.telegram_homework_drafts ENABLE ROW LEVEL SECURITY;

-- Читают и пишут: админ, преподаватель, привязанный к группе через
-- group_memberships, и староста группы. Сервисный ключ воркера обходит RLS
-- (тот же принцип, что у telegram_messages и telegram_bot_chats).
DROP POLICY IF EXISTS telegram_homework_drafts_all ON public.telegram_homework_drafts;
CREATE POLICY telegram_homework_drafts_all
  ON public.telegram_homework_drafts FOR ALL TO authenticated
  USING (
    private.has_app_role((SELECT auth.uid()), 'admin')
    OR (
      private.has_app_role((SELECT auth.uid()), 'teacher')
      AND group_id IS NOT NULL
      AND private.is_member_of_group(group_id)
    )
    OR (
      group_id IS NOT NULL
      AND private.is_starosta_of_group(group_id)
    )
  )
  WITH CHECK (
    private.has_app_role((SELECT auth.uid()), 'admin')
    OR (
      private.has_app_role((SELECT auth.uid()), 'teacher')
      AND group_id IS NOT NULL
      AND private.is_member_of_group(group_id)
    )
    OR (
      group_id IS NOT NULL
      AND private.is_starosta_of_group(group_id)
    )
  );

GRANT SELECT, INSERT, UPDATE, DELETE ON public.telegram_homework_drafts TO authenticated;
