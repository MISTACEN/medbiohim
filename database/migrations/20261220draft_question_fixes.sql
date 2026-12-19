-- =============================================================================
-- DRAFT — НЕ ПРИМЕНЯТЬ без ревью (pack-92 / волна 11, 2026-12-20)
-- У-773: «Предложить исправление» из вопроса (текст / вариант / ответ / объяснение).
--
-- Черновик: файл лежит в database/migrations/, но НЕ применён. Применять после
-- ревью координатором (обычный порядок миграций репозитория).
--
-- Что делает:
--   1) создаёт таблицу public.question_fixes — предложения студентов починить
--      вопрос: какое поле, что предложено, необязательный комментарий;
--   2) включает RLS: вставить может только сам автор (user_id = auth.uid()),
--      читать — автор свои строки или администратор (user_roles → roles.code = 'admin');
--   3) выдаёт authenticated только SELECT/INSERT (UPDATE/DELETE — у сервисного
--      клиента и будущего админ-маршрута; сейчас их нет намеренно).
--
-- Контракт API (workers/api/src/routes/questions.ts, POST /questions/:id/suggest-fix):
--   field ∈ ('text','option','answer','explanation');
--   option_index — обязателен для field='option' (номер варианта с 0), иначе NULL;
--   proposed — непустой текст (маршрут режет до 4000 символов);
--   comment — необязательный, до 2000 символов;
--   status — 'open' по умолчанию (модерация предложения — отдельная задача).
-- =============================================================================

create table if not exists public.question_fixes (
  id           uuid primary key default gen_random_uuid(),
  question_id  uuid not null references public.questions(id) on delete cascade,
  user_id      uuid not null references auth.users(id) on delete cascade,
  field        text not null check (field in ('text', 'option', 'answer', 'explanation')),
  option_index integer check (option_index is null or option_index >= 0),
  proposed     text not null check (char_length(btrim(proposed)) between 1 and 4000),
  comment      text check (comment is null or char_length(comment) <= 2000),
  status       text not null default 'open' check (status in ('open', 'accepted', 'rejected', 'duplicate')),
  created_at   timestamptz not null default now()
);

comment on table public.question_fixes is
  'У-773: предложения исправлений вопросов из банка (поле + значение + комментарий). Пишет студент, читает автор и администратор.';
comment on column public.question_fixes.option_index is
  'Для field=''option'': номер варианта ответа с 0 (как в options); для остальных полей NULL.';

create index if not exists question_fixes_question_created_idx
  on public.question_fixes (question_id, created_at desc);

create index if not exists question_fixes_user_created_idx
  on public.question_fixes (user_id, created_at desc);

create index if not exists question_fixes_open_idx
  on public.question_fixes (created_at desc)
  where status = 'open';

alter table public.question_fixes enable row level security;

drop policy if exists question_fixes_insert_own on public.question_fixes;
create policy question_fixes_insert_own on public.question_fixes
  for insert to authenticated
  with check (user_id = auth.uid() and status = 'open');

drop policy if exists question_fixes_select_own_or_admin on public.question_fixes;
create policy question_fixes_select_own_or_admin on public.question_fixes
  for select to authenticated
  using (
    user_id = auth.uid()
    or exists (
      select 1
        from public.user_roles ur
        join public.roles r on r.id = ur.role_id
       where ur.user_id = auth.uid()
         and r.code = 'admin'
    )
  );

-- Обновлять/закрывать предложение может только сервисный клиент (админ-маршрут
-- модерации появится отдельно): политик UPDATE/DELETE для authenticated нет.
grant select, insert on public.question_fixes to authenticated;
revoke update, delete on public.question_fixes from authenticated;
