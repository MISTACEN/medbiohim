-- P-72 (Ф5-05): схема коллоквиума хранится на сервере, а не только в localStorage.
--
-- Раньше рисунок лежал в ключе `physiology-colloquium:draw:<id>`: после
-- перезагрузки на другом устройстве студент не видел свою схему, а очистка
-- кеша браузера уничтожала работу. Теперь data URL синхронизируется в эту
-- таблицу; локальная копия остаётся мгновенным черновиком и страховкой
-- офлайна.
--
-- Миграция аддитивная: только новая таблица. Запись — сервисной ролью
-- (insert/update/delete у authenticated отозваны), чтение — RLS по user_id.
-- Один черновик на (пользователь, вопрос, вид): повторное сохранение
-- обновляет строку, а не плодит копии.

begin;

create table if not exists public.colloquium_drawings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  question_id integer not null check (question_id > 0),
  kind text not null default 'question' check (kind in ('question','task')),
  data_url text not null check (length(data_url) between 32 and 2000000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, question_id, kind)
);

create index if not exists colloquium_drawings_user_idx
  on public.colloquium_drawings (user_id, updated_at desc);

alter table public.colloquium_drawings enable row level security;

-- Читать свою схему можно токеном пользователя, писать — только сервер.
drop policy if exists "colloquium_drawings_own_select" on public.colloquium_drawings;
create policy "colloquium_drawings_own_select"
  on public.colloquium_drawings for select to authenticated
  using (user_id = auth.uid());

revoke all on public.colloquium_drawings from anon;
revoke insert, update, delete on public.colloquium_drawings from authenticated;
grant select on public.colloquium_drawings to authenticated;

commit;
