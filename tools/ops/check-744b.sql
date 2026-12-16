select column_name, data_type from information_schema.columns
 where table_name in ('srs_cards','trainer_feed_cards') and column_name ~ 'media|image|photo|picture|img'
 order by table_name, column_name;

select 'questions histology feed-prep' as what, count(*) as total,
       count(*) filter (where media is not null and media::text <> '[]') as with_media
  from questions where source_key like 'histology-mbh-card-%';
