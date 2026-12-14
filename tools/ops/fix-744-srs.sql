-- У-744, часть 1: SRS-карточки, созданные из вопросов гистологии, получают фото
-- из media самого вопроса (178 вопросов уже с картинкой, B-280). Детерминированно:
-- без подбора по названию, только связь source_id → questions.id.
update srs_cards c
   set image_url = q.media->0->>'url',
       updated_at = now()
  from questions q
 where c.source_type = 'question'
   and c.source_id::text = q.id::text
   and coalesce(c.image_url, '') = ''
   and coalesce(q.media::text, '[]') not in ('[]', '', 'null')
   and coalesce(q.media->0->>'url', '') <> '';

select 'после правки' as check,
       count(*) as cards,
       count(*) filter (where coalesce(image_url,'') <> '') as with_image
  from srs_cards;

-- диагностика 18 карточек trainer_card: куда указывает source_id
select c.source_id,
       (select count(*) from questions q where q.id = c.source_id) as in_questions,
       (select count(*) from trainer_feed_cards f where f.id = c.source_id::text) as in_feed,
       (select count(*) from trainer_card_images i where i.id = c.source_id) as in_images
  from srs_cards c where c.source_type = 'trainer_card' limit 6;
