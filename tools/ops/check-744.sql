select 'trainer_feed_cards' as t, count(*) as total,
       count(*) filter (where media is not null and media::text <> '[]') as with_media
  from trainer_feed_cards
union all
select 'histology questions (feed-prep)', count(*), count(*) filter (where media is not null and media::text <> '[]')
  from questions where source_key like 'histology-mbh-card-%';

select table_name from information_schema.tables
 where table_schema = 'public' and table_name like 'srs%' order by 1;
