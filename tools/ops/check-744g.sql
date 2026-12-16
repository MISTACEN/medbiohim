select column_name, data_type from information_schema.columns
 where table_name = 'trainer_card_images' order by ordinal_position;

select count(*) as images_total,
       count(*) filter (where coalesce(storage_path,'') <> '') as with_path
  from trainer_card_images;

select c.source_id, i.id, i.card_id, i.storage_path
  from srs_cards c
  left join trainer_card_images i on i.id = c.source_id
 where c.source_type='trainer_card' limit 5;
