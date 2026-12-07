-- Ф3-02: координаты подписей на снимках диагностикума.
--
-- Раньше подпись была просто строкой к карточке: «что это», но не «где на
-- снимке». Автоматически координаты взять неоткуда — их ставит человек в
-- админском инструменте /admin/hotspots (клик по снимку + перетаскивание).
--
-- Поэтому точка = текст подписи + доля ширины/высоты изображения (0–1).
-- Диапазон и уникальность держит БД: серверный маршрут валидирует то же самое,
-- но constraint остаётся последней линией защиты.
--
-- Миграция аддитивная и идемпотентная: DDL через IF NOT EXISTS, политики через
-- DROP ... IF EXISTS. Существующие строки не меняются и не удаляются.
BEGIN;

create table if not exists public.caption_points (
  id           uuid primary key default gen_random_uuid(),
  card_key     text not null,
  caption_text text not null,
  x            numeric(6,5) not null,
  y            numeric(6,5) not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  -- Пустая подпись бессмысленна: точку всё равно нечем назвать в списке.
  constraint caption_points_caption_text_check
    check (length(btrim(caption_text)) between 1 and 200),
  -- Координаты — доли изображения, а не пиксели: снимок масштабируется в UI.
  constraint caption_points_xy_check
    check (x >= 0 and x <= 1 and y >= 0 and y <= 1),
  -- У одной карточки не может быть двух точек с одинаковым текстом.
  constraint caption_points_card_caption_key
    unique (card_key, caption_text)
);

comment on table public.caption_points is
  'Ф3-02: подписи с координатами на снимке диагностикума. x/y — доли 0–1 от ширины/высоты изображения.';
comment on column public.caption_points.card_key is
  'Карточка-владелец снимка: trainer_feed_cards.id или trainer_card_images.id. FK намеренно нет — ключ может указывать на оба вида снимков.';

create index if not exists caption_points_card_idx
  on public.caption_points (card_key, created_at);

-- updated_at меняет сама БД: клиент присылает только координаты и текст.
create or replace function public.caption_points_touch()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists caption_points_set_updated_at on public.caption_points;
create trigger caption_points_set_updated_at
  before update on public.caption_points
  for each row execute function public.caption_points_touch();

alter table public.caption_points enable row level security;

-- Чтение — всем: подписи на снимке видны и гостю, как и сам снимок в атласе.
drop policy if exists caption_points_read on public.caption_points;
create policy caption_points_read on public.caption_points
  for select to anon, authenticated
  using (true);

-- Запись — только admin/teacher. Тот же набор ролей проверяет серверный
-- маршрут PUT /diagnosticum/captions/:cardKey/points; политика нужна, чтобы
-- даже прямая запись в PostgREST не обошла проверку.
drop policy if exists caption_points_write_admin_teacher on public.caption_points;
create policy caption_points_write_admin_teacher on public.caption_points
  for all to authenticated
  using (
    exists (
      select 1 from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = auth.uid() and r.code in ('admin', 'teacher')
    )
  )
  with check (
    exists (
      select 1 from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = auth.uid() and r.code in ('admin', 'teacher')
    )
  );

grant select on public.caption_points to anon, authenticated;
grant insert, update, delete on public.caption_points to authenticated;

COMMIT;
