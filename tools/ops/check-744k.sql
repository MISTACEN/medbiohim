select c.id, trim(split_part(c.back, '·', 1)) as prep_name, left(c.front, 60) as front
  from srs_cards c
 where c.source_type='trainer_card' and coalesce(c.image_url,'')=''
 order by prep_name;

-- что есть в фиде с фото (имена), чтобы увидеть расхождение написаний
select trim(f.preparation->>'name') as feed_name,
       (q.media->0->>'url') is not null as has_photo
  from trainer_feed_cards f
  left join questions q on q.source_key = 'histology-mbh-card-' || f.id
 where coalesce(q.media->0->>'url','') <> ''
 order by feed_name
 limit 200;
