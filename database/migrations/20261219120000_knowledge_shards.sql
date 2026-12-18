-- MIGRATE-3 (pack-35): индекс знаний (public/content/knowledge/**) → таблица.
-- Один шард — одна строка: payload jsonb целиком (10k+ чанков на 40 строк).
-- manifest.json — тоже строка (subject/section = '_manifest'), итого 41 строка.
-- Чтение — только вошедшим (как content_collections); запись — сервисная роль импортёра.

create table if not exists public.knowledge_shards (
  subject    text not null,
  section    text not null,
  shard      text not null,
  payload    jsonb not null,
  sha256     text,
  updated_at timestamptz not null default now(),
  primary key (subject, section, shard)
);

create index if not exists knowledge_shards_subject_idx
  on public.knowledge_shards (subject, section);

alter table public.knowledge_shards enable row level security;

drop policy if exists knowledge_shards_read on public.knowledge_shards;
create policy knowledge_shards_read on public.knowledge_shards
  for select to authenticated using (true);

grant select on public.knowledge_shards to authenticated;

comment on table public.knowledge_shards is
  'Индекс знаний по материалам: по одному шарду (или манифесту) на строку. Источник правды — public/content/knowledge/**, таблицу наполняет импортёр, читает GET /api/v1/knowledge.';
