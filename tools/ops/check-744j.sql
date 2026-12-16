select id, left(front, 50) as front, left(back, 70) as back from srs_cards where source_type='trainer_card' order by back limit 6;

select jsonb_object_keys(preparation) from trainer_feed_cards limit 1;

select count(*) as feed_cards,
       count(*) filter (where (q.media->0->>'url') is not null) as with_photo,
       count(distinct coalesce(
         (select o->>'label' from jsonb_array_elements(f.question->'options') o where (o->>'correct')::boolean limit 1), '')) as correct_labels
  from trainer_feed_cards f
  left join questions q on q.source_key = 'histology-mbh-card-' || f.id;
