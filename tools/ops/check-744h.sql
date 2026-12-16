select count(*) as images_total,
       count(*) filter (where coalesce(object_key,'') <> '' or coalesce(external_url,'') <> '') as with_source
  from trainer_card_images;

select c.source_id, i.card_id, left(coalesce(i.object_key, i.external_url), 60) as src
  from srs_cards c
  join trainer_card_images i on i.id = c.source_id
 where c.source_type='trainer_card' limit 5;

select count(*) as matched
  from srs_cards c join trainer_card_images i on i.id = c.source_id
 where c.source_type='trainer_card';
