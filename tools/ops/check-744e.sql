select column_name, data_type from information_schema.columns
 where table_name = 'srs_cards' and column_name in ('source_id','source_type','image_url');

select c.source_type, count(*) as cards,
       count(*) filter (where coalesce(q.media::text,'[]') <> '[]') as media_found
  from srs_cards c
  left join questions q on c.source_type = 'question' and c.source_id::text = q.id::text
 group by 1;

select c.source_id, f.id as feed_id, f.source_key,
       (q.media->0->>'url') as media_url
  from srs_cards c
  left join trainer_feed_cards f on f.id = c.source_id::text
  left join questions q on q.source_key = 'histology-mbh-card-' || f.id
 where c.source_type = 'trainer_card'
 limit 5;
