-- Разметка тем для вопросов химии, у которых topic_id пуст.
-- Основание: docs/CHEM-TOPIC-BACKFILL-2026-12-02.md (аудит 1078 вопросов без темы).
-- Идемпотентно: трогает только строки с topic_id is null.
-- Запуск: psql $DB_URL -f tools/chem/backfill_topics.sql   (или через node/pg)

begin;

with chem_module as (
  select id from modules where id = '3dfb946f-6b80-4b76-8755-7c858d6f7538'
), theme as (
  select t.id, substring(t.title from '^([0-9]+\.[0-9]+)') as code
  from topics t join chem_module m on m.id = t.module_id
  where t.title ~ '^[0-9]+\.[0-9]+'
), parsed as (
  select q.id,
         coalesce(
           substring(q.source_key from 'chem-part1-t([0-9]+_[0-9]+)-q'),
           substring(q.source_key from 'dvgmu-2016-p1-([0-9]+\.[0-9]+)'),
           substring(q.source_key from 't-orgchem-([0-9]+\.[0-9]+)'),
           substring(q.source_key from 'local:[a-z-]*?([0-9]+\.[0-9]+)'),
           case when q.source_key like 'manual:chemistry-alcohols-phenols-ethers:%' then '3.5' end
         ) as raw_code
  from questions q
  where q.subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
    and q.is_published
    and q.archived_at is null
    and q.topic_id is null
), norm as (
  select id, replace(raw_code, '_', '.') as code from parsed where raw_code is not null
)
update questions q
   set topic_id = th.id
  from norm n
  join theme th on th.code = n.code
 where q.id = n.id;

-- Что осталось без темы (ожидается: несколько строк с нестандартным source_key)
select count(*) as still_untagged
  from questions
 where subject_id = '67f64120-ceac-45bf-a0cf-55d07b5379cc'
   and is_published and archived_at is null and topic_id is null;

commit;
