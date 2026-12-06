-- P-72 (Ф5-01): попытка коллоквиума живёт на сервере, а не только в localStorage.
--
-- Раньше POST /grade только считал вердикт и отвечал; попытка не писалась,
-- а прогресс хранился в localStorage. После перезагрузки или на втором
-- устройстве история терялась, а повторный клик мог создать дубль.
--
-- Теперь каждое подтверждение записи: user, вопрос/билет, ответ, вердикт,
-- время. Повторный вызов с тем же ключом идемпотентности не создаёт дубль
-- (уникальный индекс (user_id, idempotency_key)); чтение — RLS по user_id.
--
-- Миграция аддитивная: только новая таблица. Запись — только service-ролью
-- (гранты insert/update/delete отозваны у authenticated), чтение — RLS.

begin;

create table if not exists public.colloquium_attempts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id integer not null check (question_id > 0),
  kind text not null check (kind in ('question','task')),
  transcript text not null default '',
  verdict text not null check (verdict in ('pass','partial','fail')),
  score numeric check (score is null or (score >= 0 and score <= 1)),
  provider text not null default 'rules',
  idempotency_key text not null,
  created_at timestamptz not null default now()
);

-- История по пользователю: новые попытки сверху.
create index if not exists colloquium_attempts_user_idx
  on public.colloquium_attempts (user_id, created_at desc);
-- Защита от дублей при повторной доставке того же ответа.
create unique index if not exists colloquium_attempts_idempotency_idx
  on public.colloquium_attempts (user_id, idempotency_key);

alter table public.colloquium_attempts enable row level security;

-- Читать свою историю можно токеном пользователя, писать — только сервер.
drop policy if exists "colloquium_attempts_own_select" on public.colloquium_attempts;
create policy "colloquium_attempts_own_select"
  on public.colloquium_attempts for select to authenticated
  using (user_id = auth.uid());

revoke all on public.colloquium_attempts from anon;
revoke insert, update, delete on public.colloquium_attempts from authenticated;
grant select on public.colloquium_attempts to authenticated;

commit;
