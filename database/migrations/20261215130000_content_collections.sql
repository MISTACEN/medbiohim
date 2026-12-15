-- Вспомогательные учебные наборы, у которых нет отдельной предметной таблицы:
-- ХОБА, химия-SDF, латинские рецепты, коллоквиумы, дайджесты, планы и т. п.
-- Лекции и тесты остаются в histology_lectures / tests / questions / test_questions.
-- Таблица хранит нормализованные элементы, а не один JSON-блоб в site_content.

create table if not exists public.content_collections (
  key          text primary key,
  subject_slug text,
  kind         text not null default 'reference',
  title        text not null,
  description  text,
  source_path  text not null,
  source_sha256 text,
  version      integer not null default 1,
  metadata     jsonb not null default '{}'::jsonb,
  is_published boolean not null default true,
  updated_at   timestamptz not null default now()
);

create table if not exists public.content_collection_items (
  collection_key text not null references public.content_collections(key) on delete cascade,
  item_key       text not null,
  order_index    integer not null default 0,
  data           jsonb not null,
  updated_at     timestamptz not null default now(),
  primary key (collection_key, item_key)
);

create index if not exists content_collections_subject_idx
  on public.content_collections (subject_slug, kind)
  where is_published = true;

create index if not exists content_collection_items_order_idx
  on public.content_collection_items (collection_key, order_index);

alter table public.content_collections enable row level security;
alter table public.content_collection_items enable row level security;

-- Читать опубликованные наборы может только вошедший студент.
-- Запись идёт сервисной ролью импортёра, для authenticated write-политик нет.
drop policy if exists content_collections_read on public.content_collections;
create policy content_collections_read on public.content_collections
  for select to authenticated using (is_published = true);

drop policy if exists content_collection_items_read on public.content_collection_items;
create policy content_collection_items_read on public.content_collection_items
  for select to authenticated using (
    exists (
      select 1 from public.content_collections c
      where c.key = content_collection_items.collection_key
        and c.is_published = true
    )
  );

grant select on public.content_collections to authenticated;
grant select on public.content_collection_items to authenticated;

comment on table public.content_collections is
  'Нормализованные вспомогательные учебные наборы (ХОБА, рецепты, коллоквиумы, планы). Не заменяет таблицы лекций и тестов.';
comment on table public.content_collection_items is
  'Элементы набора content_collections; порядок задаёт order_index.';
