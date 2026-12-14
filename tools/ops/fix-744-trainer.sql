-- У-744, часть 2: 18 SRS-карточек «Определи препарат» (source_type='trainer_card',
-- source_id пуст) получают фото по названию препарата из back-текста:
-- back = «Гиалиновый хрящ · структуры: …» → trainer_feed_cards.preparation->>'name'
-- → фото из вопроса histology-mbh-card-<feed.id>.
-- Только точное совпадение названия (без регистра); никакого подбора «похожего».
with targets as (
  select c.id as card_id,
         trim(split_part(c.back, '·', 1)) as prep_name
    from srs_cards c
   where c.source_type = 'trainer_card'
     and coalesce(c.image_url, '') = ''
),
photos as (
  select trim(f.preparation->>'name') as prep_name,
         (q.media->0->>'url') as url,
         row_number() over (partition by trim(f.preparation->>'name') order by f.id) as rn
    from trainer_feed_cards f
    join questions q on q.source_key = 'histology-mbh-card-' || f.id
   where coalesce(q.media->0->>'url', '') <> ''
)
select t.card_id, t.prep_name, p.url
  from targets t
  join photos p on lower(p.prep_name) = lower(t.prep_name) and p.rn = 1
 order by t.prep_name;

update srs_cards c
   set image_url = p.url,
       updated_at = now()
  from (
    select c2.id as card_id,
           trim(split_part(c2.back, '·', 1)) as prep_name
      from srs_cards c2
     where c2.source_type = 'trainer_card'
       and coalesce(c2.image_url, '') = ''
  ) t
  join (
    select trim(f.preparation->>'name') as prep_name,
           (q.media->0->>'url') as url,
           row_number() over (partition by trim(f.preparation->>'name') order by f.id) as rn
      from trainer_feed_cards f
      join questions q on q.source_key = 'histology-mbh-card-' || f.id
     where coalesce(q.media->0->>'url', '') <> ''
  ) p on p.rn = 1 and lower(p.prep_name) = lower(t.prep_name)
 where c.id = t.card_id;

select 'итог' as check,
       count(*) as cards,
       count(*) filter (where coalesce(image_url,'') <> '') as with_image
  from srs_cards;
