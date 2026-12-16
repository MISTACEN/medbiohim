select trim(f.preparation->>'name') as feed_name,
       (q.media->0->>'url') is not null as has_photo,
       q.source_key
  from trainer_feed_cards f
  left join questions q on q.source_key = 'histology-mbh-card-' || f.id
 where trim(f.preparation->>'name') in (
   'Мазок крови','Мерцательный эпителий трахеи','Миелиновое нервное волокно',
   'Неороговевающий эпителий роговицы','Переходный эпителий мочевого пузыря',
   'Поперечнополосатая мускулатура','Сперматозоид','Трубчатая кость (диафиз)',
   'Цилиндрический эпителий тонкой кишки','Эластический хрящ')
 order by 1;
