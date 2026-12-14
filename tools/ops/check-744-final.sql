-- Итог У-744: откуда взялись фото и почему у части карточек их нет
select c.source_type,
       count(*) as cards,
       count(*) filter (where coalesce(c.image_url,'') <> '') as with_image,
       count(*) filter (where coalesce(c.image_url,'') = '') as without_image
  from srs_cards c group by 1 order by 2 desc;

-- 18 карточек-вопросов без фото: у самого вопроса media пуст?
select count(*) as question_cards_no_photo,
       count(*) filter (where coalesce(q.media::text,'[]') in ('[]','','null')) as source_question_has_no_media
  from srs_cards c
  left join questions q on c.source_type='question' and c.source_id::text = q.id::text
 where c.source_type='question' and coalesce(c.image_url,'')='';
