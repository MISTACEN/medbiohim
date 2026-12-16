select source_type, count(*) as cards, count(*) filter (where coalesce(image_url,'') <> '') as with_image
  from srs_cards group by 1 order by 2 desc;

select column_name, data_type from information_schema.columns
 where table_name = 'trainer_feed_cards' order by ordinal_position;
