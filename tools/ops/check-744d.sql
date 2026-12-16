select c.source_type, count(*) as cards,
       count(*) filter (where coalesce(q.media::text,'[]') <> '[]') as question_has_media
  from srs_cards c
  left join questions q on c.source_type = 'question' and q.id::text = c.source_id
 group by 1;

select c.id, c.source_type, left(c.front, 50) as front, q.source_key,
       (q.media->0->>'url') as media_url
  from srs_cards c
  left join questions q on q.source_key = 'histology-mbh-card-' || c.source_id
 where c.source_type = 'trainer_card'
 limit 5;
