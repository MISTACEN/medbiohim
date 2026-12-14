-- Наполнение графа связей по фактам, которые уже есть в базе (14.12).
-- Не выдумываем рёбра: только то, что связь реально задана внешним ключом.
--   тема → тест      (tests.topic_id)      kind = 'tests'
--   тема → материал  (materials.topic_id)  kind = 'uses'
--   тема → кейс      (cases.topic_id, если колонка есть) — пропускаем, у кейсов темы нет
-- Идемпотентно: ON CONFLICT DO NOTHING по уникальному ключу.

insert into public.content_links (from_type, from_id, to_type, to_id, kind)
select 'topic', t.topic_id, 'test', t.id, 'tests'
from public.tests t
where t.topic_id is not null and t.is_published
on conflict (from_type, from_id, to_type, to_id, kind) do nothing;

insert into public.content_links (from_type, from_id, to_type, to_id, kind)
select 'topic', m.topic_id, 'material', m.id, 'uses'
from public.materials m
where m.topic_id is not null and m.is_published
on conflict (from_type, from_id, to_type, to_id, kind) do nothing;
