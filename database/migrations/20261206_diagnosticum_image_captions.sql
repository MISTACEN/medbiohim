-- Ф3-02: подписи к снимкам препаратов из учебного архива.
--
-- Сгенерировано: node scripts/diagnosticum/build-image-captions.mjs
-- Источник: 01_Гистология/Фотографии препаратов (178 снимков), методички — src/data/histology-preparations.json.
--
-- Миграция аддитивная и идемпотентная: подпись ставится только туда, где её
-- ещё нет (`imageCaption` пуст), ручная правка не перетирается, ничего не
-- удаляется. Совпадение — по `preparation->>'imagePath'` (полный путь или
-- хвост вида «папка/файл»); `right(...)` вместо LIKE, потому что в именах
-- файлов есть `_` и `%`, а LIKE считал бы их шаблоном.
--
-- Снимков: 178; проверенных имён: 58;
-- требуют сверки: 120; с окраской: 32;
-- с увеличением: 30.
--
-- «Требуют сверки» — имена файлов с сокращениями, склейками, обрезанным
-- хвостом или копией: подпись повторяет имя файла дословно и не считается
-- эталоном. Список — в docs/DIAGNOSTICUM-CAPTIONS-2026-12-06.md.
BEGIN;

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Клетка и ее пр. Межклет. вещ'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/1. Клетка и ее пр. Межклет. вещ..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1. Клетка и ее пр. Межклет. вещ..jpg'
        or right(preparation->>'imagePath', 36) = '1. Клетка и ее пр. Межклет. вещ..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Клетка и ее пр. Животная кл'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/1.Клетка и ее пр. Животная кл..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Клетка и ее пр. Животная кл..jpg'
        or right(preparation->>'imagePath', 34) = '1.Клетка и ее пр. Животная кл..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Клетка и ее пр. Симпласт'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/1.Клетка и ее пр. Симпласт.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Клетка и ее пр. Симпласт.jpg'
        or right(preparation->>'imagePath', 30) = '1.Клетка и ее пр. Симпласт.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология. Аппарат Гольджи'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология. Аппарат Гольджи.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология. Аппарат Гольджи.jpg'
        or right(preparation->>'imagePath', 32) = '2.Цитология. Аппарат Гольджи.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология. Включения гликогена'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология. Включения гликогена..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология. Включения гликогена..jpg'
        or right(preparation->>'imagePath', 37) = '2.Цитология. Включения гликогена..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология. Липидные включения'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология. Липидные включения..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология. Липидные включения..jpg'
        or right(preparation->>'imagePath', 36) = '2.Цитология. Липидные включения..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология. Митоз. Метафаза · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология. Митоз. Метафаза..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология. Митоз. Метафаза..jpg'
        or right(preparation->>'imagePath', 33) = '2.Цитология. Митоз. Метафаза..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология. Митоз. Профазы · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология. Митоз. Профазы..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология. Митоз. Профазы..jpg'
        or right(preparation->>'imagePath', 32) = '2.Цитология. Митоз. Профазы..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Цитология.Фазы митоза · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/2.Цитология.Фазы митоза..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Цитология.Фазы митоза..jpg'
        or right(preparation->>'imagePath', 28) = '2.Цитология.Фазы митоза..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриология. Сперматозоиды · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/3. Эмбриология. Сперматозоиды..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3. Эмбриология. Сперматозоиды..jpg'
        or right(preparation->>'imagePath', 34) = '3. Эмбриология. Сперматозоиды..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриология. Яйцеклетка · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/3. Эмбриология. Яйцеклетка..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3. Эмбриология. Яйцеклетка..jpg'
        or right(preparation->>'imagePath', 31) = '3. Эмбриология. Яйцеклетка..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриология. Первичная полоска'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/3.Эмбриология. Первичная полоска..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Эмбриология. Первичная полоска..jpg'
        or right(preparation->>'imagePath', 37) = '3.Эмбриология. Первичная полоска..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриология.Осевые органы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/3.Эмбриология.Осевые органы..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Эмбриология.Осевые органы..jpg'
        or right(preparation->>'imagePath', 32) = '3.Эмбриология.Осевые органы..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий. Многорядный эпителий · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий. Многорядный эпителий.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий. Многорядный эпителий.jpg'
        or right(preparation->>'imagePath', 36) = '4.Эпителий. Многорядный эпителий.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий. Многрядный эпителий · большое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий. Многрядный эпителий б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий. Многрядный эпителий б.ув..jpg'
        or right(preparation->>'imagePath', 41) = '4.Эпителий. Многрядный эпителий б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Многосл. неорог.эпит · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Многосл. неорог.эпит..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Многосл. неорог.эпит..jpg'
        or right(preparation->>'imagePath', 36) = '4.Эпителий.Многосл. неорог.эпит..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Многосл. неорог.эпит · большое увеличение · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Многосл. неорог.эпит.б. ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Многосл. неорог.эпит.б. ув..jpg'
        or right(preparation->>'imagePath', 42) = '4.Эпителий.Многосл. неорог.эпит.б. ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Переходный эпителий'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Переходный эпителий..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Переходный эпителий..jpg'
        or right(preparation->>'imagePath', 35) = '4.Эпителий.Переходный эпителий..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Цилиндрический эпителий'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Цилиндрический эпителий..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Цилиндрический эпителий..jpg'
        or right(preparation->>'imagePath', 39) = '4.Эпителий.Цилиндрический эпителий..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Цилиндрический эпителий · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Цилиндрический эпителий.б. ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Цилиндрический эпителий.б. ув..jpg'
        or right(preparation->>'imagePath', 45) = '4.Эпителий.Цилиндрический эпителий.б. ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эпителий.Эпителий губы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/4.Эпителий.Эпителий губы..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Эпителий.Эпителий губы..jpg'
        or right(preparation->>'imagePath', 29) = '4.Эпителий.Эпителий губы..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь. Нейтр. и эозиноф'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь. Нейтр. и эозиноф..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь. Нейтр. и эозиноф..jpg'
        or right(preparation->>'imagePath', 39) = '5.Соед.тк. Кровь. Нейтр. и эозиноф..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь. Нейтрофил'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь. Нейтрофил..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь. Нейтрофил..jpg'
        or right(preparation->>'imagePath', 32) = '5.Соед.тк. Кровь. Нейтрофил..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь. Эозинофил и нейтр'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь. Эозинофил и нейтр..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь. Эозинофил и нейтр..jpg'
        or right(preparation->>'imagePath', 40) = '5.Соед.тк. Кровь. Эозинофил и нейтр..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь.Лимфоцит и моноцит'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь.Лимфоцит и моноцит..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь.Лимфоцит и моноцит..jpg'
        or right(preparation->>'imagePath', 40) = '5.Соед.тк. Кровь.Лимфоцит и моноцит..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь.Лимфоцит'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь.Лимфоцит..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь.Лимфоцит..jpg'
        or right(preparation->>'imagePath', 30) = '5.Соед.тк. Кровь.Лимфоцит..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь.Лимфоциты'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь.Лимфоциты..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь.Лимфоциты..jpg'
        or right(preparation->>'imagePath', 31) = '5.Соед.тк. Кровь.Лимфоциты..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь.Моноцит'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь.Моноцит..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь.Моноцит..jpg'
        or right(preparation->>'imagePath', 29) = '5.Соед.тк. Кровь.Моноцит..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Кровь.Тромбоциты'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Кровь.Тромбоциты..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Кровь.Тромбоциты..jpg'
        or right(preparation->>'imagePath', 32) = '5.Соед.тк. Кровь.Тромбоциты..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Ретикулярная ткань'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Ретикулярная ткань..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Ретикулярная ткань..jpg'
        or right(preparation->>'imagePath', 34) = '5.Соед.тк. Ретикулярная ткань..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Фибробласты'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Фибробласты..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Фибробласты..jpg'
        or right(preparation->>'imagePath', 27) = '5.Соед.тк. Фибробласты..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк. Эласт. волокна и туч.кл'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк. Эласт. волокна и туч.кл..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк. Эласт. волокна и туч.кл..jpg'
        or right(preparation->>'imagePath', 39) = '5.Соед.тк. Эласт. волокна и туч.кл..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк.Жировая ткань · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк.Жировая ткань б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк.Жировая ткань б.ув..jpg'
        or right(preparation->>'imagePath', 33) = '5.Соед.тк.Жировая ткань б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк.Жировая ткань'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк.Жировая ткань..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк.Жировая ткань..jpg'
        or right(preparation->>'imagePath', 28) = '5.Соед.тк.Жировая ткань..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Соед.тк.Сухожилие · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/5.Соед.тк.Сухожилие..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Соед.тк.Сухожилие..jpg'
        or right(preparation->>'imagePath', 24) = '5.Соед.тк.Сухожилие..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Хрящ.тк. Эласт. хрящ · окраска: Орсеин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/6.Хрящ.тк. Эласт. хрящ..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Хрящ.тк. Эласт. хрящ..jpg'
        or right(preparation->>'imagePath', 27) = '6.Хрящ.тк. Эласт. хрящ..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Хрящ.тк. Эласт. хрящ · большое увеличение · окраска: Орсеин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/6.Хрящ.тк. Эласт. хрящ.б. ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Хрящ.тк. Эласт. хрящ.б. ув..jpg'
        or right(preparation->>'imagePath', 33) = '6.Хрящ.тк. Эласт. хрящ.б. ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Хрящ.тк.Волокн. хрящ'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/6.Хрящ.тк.Волокн. хрящ..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Хрящ.тк.Волокн. хрящ..jpg'
        or right(preparation->>'imagePath', 27) = '6.Хрящ.тк.Волокн. хрящ..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Хрящ.тк.Гиалиновый хрящ · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/6.Хрящ.тк.Гиалиновый хрящ.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Хрящ.тк.Гиалиновый хрящ.jpg'
        or right(preparation->>'imagePath', 29) = '6.Хрящ.тк.Гиалиновый хрящ.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк. Диафиз наруж.общ.пл'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк. Диафиз наруж.общ.пл..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк. Диафиз наруж.общ.пл..jpg'
        or right(preparation->>'imagePath', 38) = '7.Костная тк. Диафиз наруж.общ.пл..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк. Остеон'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк. Остеон..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк. Остеон..jpg'
        or right(preparation->>'imagePath', 25) = '7.Костная тк. Остеон..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк.Диафиз внутр. общ. пласт'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк.Диафиз  внутр. общ. пласт..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк.Диафиз  внутр. общ. пласт..jpg'
        or right(preparation->>'imagePath', 43) = '7.Костная тк.Диафиз  внутр. общ. пласт..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк.Диафиз остеоны'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк.Диафиз остеоны..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк.Диафиз остеоны..jpg'
        or right(preparation->>'imagePath', 32) = '7.Костная тк.Диафиз остеоны..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк.Непрямой остеогенез'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк.Непрямой остеогенез..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк.Непрямой остеогенез..jpg'
        or right(preparation->>'imagePath', 37) = '7.Костная тк.Непрямой остеогенез..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк.Прямой остеогенез'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк.Прямой остеогенез..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк.Прямой остеогенез..jpg'
        or right(preparation->>'imagePath', 35) = '7.Костная тк.Прямой остеогенез..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Костная тк.Прямой остеогенез · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/7.Костная тк.Прямой остеогенез.б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Костная тк.Прямой остеогенез.б.ув..jpg'
        or right(preparation->>'imagePath', 40) = '7.Костная тк.Прямой остеогенез.б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Мышечная тк.Гл. мыш. ткань'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/8.Мышечная тк.Гл. мыш. ткань..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Мышечная тк.Гл. мыш. ткань..jpg'
        or right(preparation->>'imagePath', 33) = '8.Мышечная тк.Гл. мыш. ткань..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Мышечная тк.Серд. мыш. тк · окраска: гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/8.Мышечная тк.Серд. мыш. тк. г-э..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Мышечная тк.Серд. мыш. тк. г-э..jpg'
        or right(preparation->>'imagePath', 37) = '8.Мышечная тк.Серд. мыш. тк. г-э..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Мышечная тк.Серд. мыш. тк. жел.гем'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/8.Мышечная тк.Серд. мыш. тк. жел.гем..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Мышечная тк.Серд. мыш. тк. жел.гем..jpg'
        or right(preparation->>'imagePath', 41) = '8.Мышечная тк.Серд. мыш. тк. жел.гем..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Мышечная тк.Скел. мыш. тк · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/8.Мышечная тк.Скел. мыш. тк..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Мышечная тк.Скел. мыш. тк..jpg'
        or right(preparation->>'imagePath', 32) = '8.Мышечная тк.Скел. мыш. тк..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Мышечная тк.Скел. мыш. ткань · большое увеличение · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/8.Мышечная тк.Скел. мыш. ткань.б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Мышечная тк.Скел. мыш. ткань.б.ув..jpg'
        or right(preparation->>'imagePath', 40) = '8.Мышечная тк.Скел. мыш. ткань.б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная тк. Нейроны. Хроматофильная субстанция'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/9.Нервная тк. Нейроны. Хроматофильная субстанция..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Нервная тк. Нейроны. Хроматофильная субстанция..jpg'
        or right(preparation->>'imagePath', 53) = '9.Нервная тк. Нейроны. Хроматофильная субстанция..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная тк.Астроцитарная глия · окраска: Иммуноцитохимия'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/9.Нервная тк.Астроцитарная глия..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Нервная тк.Астроцитарная глия..jpg'
        or right(preparation->>'imagePath', 36) = '9.Нервная тк.Астроцитарная глия..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная тк.Миел. нервн. вол · окраска: Осмиевая кислота'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/9.Нервная тк.Миел. нервн. вол..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Нервная тк.Миел. нервн. вол..jpg'
        or right(preparation->>'imagePath', 34) = '9.Нервная тк.Миел. нервн. вол..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная тк.Пластинчатое тельце · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'цитология-эмбриология/9.Нервная тк.Пластинчатое тельце..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Нервная тк.Пластинчатое тельце..jpg'
        or right(preparation->>'imagePath', 37) = '9.Нервная тк.Пластинчатое тельце..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Спинальный ганглий'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/1. Нервная система.  Спинальный ганглий.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1. Нервная система.  Спинальный ганглий.jpg'
        or right(preparation->>'imagePath', 43) = '1. Нервная система.  Спинальный ганглий.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Спинальный ганглий, ложноуниполярныенейр'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/1. Нервная система. Спинальный ганглий, ложноуниполярныенейр.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1. Нервная система. Спинальный ганглий, ложноуниполярныенейр.jpg'
        or right(preparation->>'imagePath', 64) = '1. Нервная система. Спинальный ганглий, ложноуниполярныенейр.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Периферический нерв · окраска: гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/1.Нервная система. Периферический нерв, окр.гем.эоз..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система. Периферический нерв, окр.гем.эоз..jpg'
        or right(preparation->>'imagePath', 56) = '1.Нервная система. Периферический нерв, окр.гем.эоз..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Периферический нерв · малое увеличение · окраска: осмиевая кислота (OsO₄)'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/1.Нервная система. Периферический нерв,окр.OsO4,м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система. Периферический нерв,окр.OsO4,м.ув..jpg'
        or right(preparation->>'imagePath', 57) = '1.Нервная система. Периферический нерв,окр.OsO4,м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Периферический нерв · окраска: осмиевая кислота (OsO₄)'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/1.Нервная система. Периферический нерв,окр.OsO4.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система. Периферический нерв,окр.OsO4.jpg'
        or right(preparation->>'imagePath', 51) = '1.Нервная система. Периферический нерв,окр.OsO4.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система. Периферический нерв,периневрий · окраска: осмиевая кислота (OsO₄)'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/1.Нервная система. Периферический нерв,периневрий,окр.OsO4, .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система. Периферический нерв,периневрий,окр.OsO4, .jpg'
        or right(preparation->>'imagePath', 64) = '1.Нервная система. Периферический нерв,периневрий,окр.OsO4, .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система.Кора мозжечка , ия AgNOз · окраска: импрегнация серебром'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/1.Нервная система.Кора мозжечка , импрегнация AgNOз.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система.Кора мозжечка , импрегнация AgNOз.jpg'
        or right(preparation->>'imagePath', 55) = '1.Нервная система.Кора мозжечка , импрегнация AgNOз.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система.Кора мозжечка, г.-э'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/1.Нервная система.Кора мозжечка, г.-э..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система.Кора мозжечка, г.-э..jpg'
        or right(preparation->>'imagePath', 42) = '1.Нервная система.Кора мозжечка, г.-э..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нервная система.Кора полшарий.Ганглиозный слой'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/1.Нервная система.Кора полшарий.Ганглиозный слой.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Нервная система.Кора полшарий.Ганглиозный слой.jpg'
        or right(preparation->>'imagePath', 52) = '1.Нервная система.Кора полшарий.Ганглиозный слой.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Анализаторы. Задняя стенка глаза, сетчатка'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/2.Анализаторы. Задняя стенка глаза, сетчатка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Анализаторы. Задняя стенка глаза, сетчатка.jpg'
        or right(preparation->>'imagePath', 48) = '2.Анализаторы. Задняя стенка глаза, сетчатка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Анализаторы. Развитие глаза'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/2.Анализаторы. Развитие глаза.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Анализаторы. Развитие глаза.jpg'
        or right(preparation->>'imagePath', 33) = '2.Анализаторы. Развитие глаза.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Анализаторы.Вкусовые почки в листовидных сосочках языка'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/2.Анализаторы.Вкусовые почки в листовидных сосочках языка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Анализаторы.Вкусовые почки в листовидных сосочках языка.jpg'
        or right(preparation->>'imagePath', 61) = '2.Анализаторы.Вкусовые почки в листовидных сосочках языка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Анализаторы.Кортиев орган, строение одного завитка улитки'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/2.Анализаторы.Кортиев орган,  строение одного завитка улитки.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Анализаторы.Кортиев орган,  строение одного завитка улитки.jpg'
        or right(preparation->>'imagePath', 64) = '2.Анализаторы.Кортиев орган,  строение одного завитка улитки.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Анализаторы.Кортиев орган · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/2.Анализаторы.Кортиев орган, б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Анализаторы.Кортиев орган, б.ув..jpg'
        or right(preparation->>'imagePath', 38) = '2.Анализаторы.Кортиев орган, б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система. Стенка сердца'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система. Стенка сердца.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система. Стенка сердца.jpg'
        or right(preparation->>'imagePath', 48) = '3.Сердечно-сосудистая система. Стенка сердца.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Аорта'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Аорта.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Аорта.jpg'
        or right(preparation->>'imagePath', 39) = '3.Сердечно-сосудистая система.Аорта.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Артерия мышечного типа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Артерия мышечного типа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Артерия мышечного типа.jpg'
        or right(preparation->>'imagePath', 56) = '3.Сердечно-сосудистая система.Артерия мышечного типа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Вена мышечного типа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Вена мышечного типа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Вена мышечного типа.jpg'
        or right(preparation->>'imagePath', 53) = '3.Сердечно-сосудистая система.Вена мышечного типа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Мелкие сосуды · малое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Мелкие сосуды м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Мелкие сосуды м.ув..jpg'
        or right(preparation->>'imagePath', 53) = '3.Сердечно-сосудистая система.Мелкие сосуды м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Мелкие сосуды, артериола и вен'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Мелкие сосуды, артериола и вен.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Мелкие сосуды, артериола и вен.jpg'
        or right(preparation->>'imagePath', 64) = '3.Сердечно-сосудистая система.Мелкие сосуды, артериола и вен.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Мелкие сосуды, венулы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Мелкие сосуды, венулы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Мелкие сосуды, венулы.jpg'
        or right(preparation->>'imagePath', 55) = '3.Сердечно-сосудистая система.Мелкие сосуды, венулы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Сердечно-сосудистая система.Мелкие сосуды, капилляр и вену'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/3.Сердечно-сосудистая система.Мелкие сосуды, капилляр и вену.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Сердечно-сосудистая система.Мелкие сосуды, капилляр и вену.jpg'
        or right(preparation->>'imagePath', 64) = '3.Сердечно-сосудистая система.Мелкие сосуды, капилляр и вену.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Костный мозг'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4. Кроветворение.Костный мозг.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4. Кроветворение.Костный мозг.jpg'
        or right(preparation->>'imagePath', 33) = '4. Кроветворение.Костный мозг.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение. Костный мозг, мегакариоцит'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/4.Кроветворение. Костный мозг, мегакариоцит.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение. Костный мозг, мегакариоцит.jpg'
        or right(preparation->>'imagePath', 47) = '4.Кроветворение. Костный мозг, мегакариоцит.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение. Тимус'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/4.Кроветворение. Тимус..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение. Тимус..jpg'
        or right(preparation->>'imagePath', 27) = '4.Кроветворение. Тимус..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Долька тимуса'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Долька тимуса.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Долька тимуса.jpg'
        or right(preparation->>'imagePath', 33) = '4.Кроветворение.Долька тимуса.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Лимфоузел, корковое вещество'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Лимфоузел, корковое вещество.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Лимфоузел, корковое вещество.jpg'
        or right(preparation->>'imagePath', 48) = '4.Кроветворение.Лимфоузел, корковое вещество.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Лимфоузел, мозговое вещество'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Лимфоузел, мозговое вещество.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Лимфоузел, мозговое вещество.jpg'
        or right(preparation->>'imagePath', 48) = '4.Кроветворение.Лимфоузел, мозговое вещество.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Миндалина'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Миндалина.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Миндалина.jpg'
        or right(preparation->>'imagePath', 29) = '4.Кроветворение.Миндалина.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Селезенка, фолликул'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Селезенка, фолликул.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Селезенка, фолликул.jpg'
        or right(preparation->>'imagePath', 39) = '4.Кроветворение.Селезенка, фолликул.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кроветворение.Селезёнка · малое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/4.Кроветворение.Селезёнка, м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Кроветворение.Селезёнка, м.ув..jpg'
        or right(preparation->>'imagePath', 36) = '4.Кроветворение.Селезёнка, м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система. Гипофиз'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/5. Эндокринная система. Гипофиз.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5. Эндокринная система. Гипофиз.jpg'
        or right(preparation->>'imagePath', 35) = '5. Эндокринная система. Гипофиз.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система. Аденогипофиз'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/5.Эндокринная система. Аденогипофиз.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система. Аденогипофиз.jpg'
        or right(preparation->>'imagePath', 39) = '5.Эндокринная система. Аденогипофиз.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Аденогипофиз, клетки'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Аденогипофиз, клетки.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Аденогипофиз, клетки.jpg'
        or right(preparation->>'imagePath', 46) = '5.Эндокринная система.Аденогипофиз, клетки.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Клетки аденогипофиза'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Клетки аденогипофиза.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Клетки аденогипофиза.jpg'
        or right(preparation->>'imagePath', 46) = '5.Эндокринная система.Клетки аденогипофиза.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Надпочечник,клубочковая и пучковая зон'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Надпочечник,клубочковая и пучковая зон.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Надпочечник,клубочковая и пучковая зон.jpg'
        or right(preparation->>'imagePath', 64) = '5.Эндокринная система.Надпочечник,клубочковая и пучковая зон.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Надпочечник,сетчатая зона и мозгов'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Надпочечник,сетчатая зона и мозгов (1).jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Надпочечник,сетчатая зона и мозгов (1).jpg'
        or right(preparation->>'imagePath', 64) = '5.Эндокринная система.Надпочечник,сетчатая зона и мозгов (1).jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Надпочечник,сетчатая зона и мозговое в'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Надпочечник,сетчатая зона и мозговое в.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Надпочечник,сетчатая зона и мозговое в.jpg'
        or right(preparation->>'imagePath', 64) = '5.Эндокринная система.Надпочечник,сетчатая зона и мозговое в.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Околощитовидная железа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Околощитовидная железа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Околощитовидная железа.jpg'
        or right(preparation->>'imagePath', 48) = '5.Эндокринная система.Околощитовидная железа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эндокринная система.Щитовидная железа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/5.Эндокринная система.Щитовидная железа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Эндокринная система.Щитовидная железа.jpg'
        or right(preparation->>'imagePath', 43) = '5.Эндокринная система.Щитовидная железа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость. Образование дентина и эмали'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/6. Ротовая полость. Образование дентина и эмали.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6. Ротовая полость. Образование дентина и эмали.jpg'
        or right(preparation->>'imagePath', 51) = '6. Ротовая полость. Образование дентина и эмали.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Образование дентина и эмали · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6. Ротовая полость.Образование дентина и эмали б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6. Ротовая полость.Образование дентина и эмали б.ув..jpg'
        or right(preparation->>'imagePath', 56) = '6. Ротовая полость.Образование дентина и эмали б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость. Язык.Листовидные сосочки'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость. Язык.Листовидные сосочки .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость. Язык.Листовидные сосочки .jpg'
        or right(preparation->>'imagePath', 48) = '6.Ротовая полость. Язык.Листовидные сосочки .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость. Язык.Листовидные сосочки · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость. Язык.Листовидные сосочки,б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость. Язык.Листовидные сосочки,б.ув..jpg'
        or right(preparation->>'imagePath', 53) = '6.Ротовая полость. Язык.Листовидные сосочки,б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость. Язык.Нитевидный сосочек · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость. Язык.Нитевидный сосочек б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость. Язык.Нитевидный сосочек б.ув..jpg'
        or right(preparation->>'imagePath', 52) = '6.Ротовая полость. Язык.Нитевидный сосочек б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость. Язык.Нитевидный сосочек'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость. Язык.Нитевидный сосочек.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость. Язык.Нитевидный сосочек.jpg'
        or right(preparation->>'imagePath', 46) = '6.Ротовая полость. Язык.Нитевидный сосочек.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Околоушная железа · малое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Околоушная железа м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Околоушная железа м.ув..jpg'
        or right(preparation->>'imagePath', 45) = '6.Ротовая полость.Околоушная железа м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Околоушная железа · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Околоушная железа, б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Околоушная железа, б.ув..jpg'
        or right(preparation->>'imagePath', 46) = '6.Ротовая полость.Околоушная железа, б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Околоушная железа.Исчерченный проток'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Околоушная железа.Исчерченный проток.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Околоушная железа.Исчерченный проток.jpg'
        or right(preparation->>'imagePath', 58) = '6.Ротовая полость.Околоушная железа.Исчерченный проток.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Подчелюстная железа ,белковые полулун · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Подчелюстная железа,б.ув.,белковые полулун.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Подчелюстная железа,б.ув.,белковые полулун.jpg'
        or right(preparation->>'imagePath', 64) = '6.Ротовая полость.Подчелюстная железа,б.ув.,белковые полулун.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Подчелюстная железа. Белковые и смешанные'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Подчелюстная железа. Белковые и смешанные .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Подчелюстная железа. Белковые и смешанные .jpg'
        or right(preparation->>'imagePath', 64) = '6.Ротовая полость.Подчелюстная железа. Белковые и смешанные .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Ротовая полость.Подчелюстная железа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/6.Ротовая полость.Подчелюстная железа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Ротовая полость.Подчелюстная железа.jpg'
        or right(preparation->>'imagePath', 41) = '6.Ротовая полость.Подчелюстная железа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Пищевод · малое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7. Пищеварительный канал.  Пищевод м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7. Пищеварительный канал.  Пищевод м.ув..jpg'
        or right(preparation->>'imagePath', 44) = '7. Пищеварительный канал.  Пищевод м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Пищевод'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7. Пищеварительный канал. Пищевод.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7. Пищеварительный канал. Пищевод.jpg'
        or right(preparation->>'imagePath', 37) = '7. Пищеварительный канал. Пищевод.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал.Пищевод, слизистая оболочка,собстве'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/7. Пищеварительный канал.Пищевод, слизистая оболочка,собстве.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7. Пищеварительный канал.Пищевод, слизистая оболочка,собстве.jpg'
        or right(preparation->>'imagePath', 64) = '7. Пищеварительный канал.Пищевод, слизистая оболочка,собстве.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительная система. Пищевод · большое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительная система. Пищевод б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительная система. Пищевод б.ув..jpg'
        or right(preparation->>'imagePath', 44) = '7.Пищеварительная система. Пищевод б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Дно желудка'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительный канал.  Дно желудка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал.  Дно желудка.jpg'
        or right(preparation->>'imagePath', 41) = '7.Пищеварительный канал.  Дно желудка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Дно желудка,слизистая желудка'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительный канал. Дно желудка,слизистая желудка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал. Дно желудка,слизистая желудка.jpg'
        or right(preparation->>'imagePath', 58) = '7.Пищеварительный канал. Дно желудка,слизистая желудка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Дно желудка,слизистая оболочка,желу'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительный канал. Дно желудка,слизистая оболочка,желу.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал. Дно желудка,слизистая оболочка,желу.jpg'
        or right(preparation->>'imagePath', 64) = '7.Пищеварительный канал. Дно желудка,слизистая оболочка,желу.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Межмышечное нервное сплетение Ауэрб'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительный канал. Межмышечное нервное сплетение Ауэрб.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал. Межмышечное нервное сплетение Ауэрб.jpg'
        or right(preparation->>'imagePath', 64) = '7.Пищеварительный канал. Межмышечное нервное сплетение Ауэрб.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал. Тонкая кишка · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/7.Пищеварительный канал. Тонкая кишка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал. Тонкая кишка.jpg'
        or right(preparation->>'imagePath', 41) = '7.Пищеварительный канал. Тонкая кишка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал.Аппендикс'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/7.Пищеварительный канал.Аппендикс.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал.Аппендикс.jpg'
        or right(preparation->>'imagePath', 37) = '7.Пищеварительный канал.Аппендикс.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал.Толстая кишка'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/7.Пищеварительный канал.Толстая кишка..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал.Толстая кишка..jpg'
        or right(preparation->>'imagePath', 42) = '7.Пищеварительный канал.Толстая кишка..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Пищеварительный канал.Толстая кишка.Бокаловидные клетки в'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/7.Пищеварительный канал.Толстая кишка.Бокаловидные клетки в .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '7.Пищеварительный канал.Толстая кишка.Бокаловидные клетки в .jpg'
        or right(preparation->>'imagePath', 64) = '7.Пищеварительный канал.Толстая кишка.Бокаловидные клетки в .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Печень и поджелудочная железа.Печеночная долька'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/8. Печень и поджелудочная железа.Печеночная долька.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8. Печень и поджелудочная железа.Печеночная долька.jpg'
        or right(preparation->>'imagePath', 54) = '8. Печень и поджелудочная железа.Печеночная долька.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Печень и поджелудочная железа.Триада'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/8. Печень и поджелудочная железа.Триада.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8. Печень и поджелудочная железа.Триада.jpg'
        or right(preparation->>'imagePath', 43) = '8. Печень и поджелудочная железа.Триада.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Печень и поджелудочная железа.Долька поджелудочной железы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/8.Печень и поджелудочная железа.Долька поджелудочной железы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '8.Печень и поджелудочная железа.Долька поджелудочной железы.jpg'
        or right(preparation->>'imagePath', 63) = '8.Печень и поджелудочная железа.Долька поджелудочной железы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система. Трахея · малое увеличение · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/9. Дыхательная система.  Трахея м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9. Дыхательная система.  Трахея м.ув..jpg'
        or right(preparation->>'imagePath', 41) = '9. Дыхательная система.  Трахея м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система.Трахея · большое увеличение · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9. Дыхательная система.Трахея, б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9. Дыхательная система.Трахея, б.ув..jpg'
        or right(preparation->>'imagePath', 40) = '9. Дыхательная система.Трахея, б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система.Трахея · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9. Дыхательная система.Трахея.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9. Дыхательная система.Трахея.jpg'
        or right(preparation->>'imagePath', 33) = '9. Дыхательная система.Трахея.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система. Трахея, железы · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/9.Дыхательная система.  Трахея, железы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Дыхательная система.  Трахея, железы.jpg'
        or right(preparation->>'imagePath', 42) = '9.Дыхательная система.  Трахея, железы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система. Легкое, средний бронх'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/9.Дыхательная система. Легкое, средний бронх.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Дыхательная система. Легкое, средний бронх.jpg'
        or right(preparation->>'imagePath', 48) = '9.Дыхательная система. Легкое, средний бронх.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дыхательная система.Легкое, мелкий бронх, альвеолы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Дыхательная система.Легкое, мелкий бронх, альвеолы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Дыхательная система.Легкое, мелкий бронх, альвеолы.jpg'
        or right(preparation->>'imagePath', 56) = '9.Дыхательная система.Легкое, мелкий бронх, альвеолы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа пальца. Эпидермис и дерма'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа пальца.  Эпидермис и дерма.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа пальца.  Эпидермис и дерма.jpg'
        or right(preparation->>'imagePath', 42) = '9.Кожа.Кожа пальца.  Эпидермис и дерма.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа пальца. Эпидермис · большое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа пальца. Эпидермис б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа пальца. Эпидермис б.ув..jpg'
        or right(preparation->>'imagePath', 39) = '9.Кожа.Кожа пальца. Эпидермис б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа пальца.Глубокие слои дермы'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа пальца.Глубокие слои дермы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа пальца.Глубокие слои дермы.jpg'
        or right(preparation->>'imagePath', 42) = '9.Кожа.Кожа пальца.Глубокие слои дермы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа с волосом. Волосяной фолликул'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа с волосом. Волосяной фолликул.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа с волосом. Волосяной фолликул.jpg'
        or right(preparation->>'imagePath', 45) = '9.Кожа.Кожа с волосом. Волосяной фолликул.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа с волосом.Волосяная луковица'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа с волосом.Волосяная луковица.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа с волосом.Волосяная луковица.jpg'
        or right(preparation->>'imagePath', 44) = '9.Кожа.Кожа с волосом.Волосяная луковица.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Кожа.Кожа с волосом.Сальная железа'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/9.Кожа.Кожа с волосом.Сальная железа.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '9.Кожа.Кожа с волосом.Сальная железа.jpg'
        or right(preparation->>'imagePath', 40) = '9.Кожа.Кожа с волосом.Сальная железа.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Мочевой пузырь · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Мочевой пузырь.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Мочевой пузырь.jpg'
        or right(preparation->>'imagePath', 40) = 'Выделительная система.Мочевой пузырь.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка, корковое вещество, мозговые луч'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка, корковое вещество, мозговые луч.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка, корковое вещество, мозговые луч.jpg'
        or right(preparation->>'imagePath', 64) = 'Выделительная система.Почка, корковое вещество, мозговые луч.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка, мозговое вещество'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка, мозговое вещество.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка, мозговое вещество.jpg'
        or right(preparation->>'imagePath', 50) = 'Выделительная система.Почка, мозговое вещество.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка, мозговые лучи'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка, мозговые лучи.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка, мозговые лучи.jpg'
        or right(preparation->>'imagePath', 46) = 'Выделительная система.Почка, мозговые лучи.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка,дистальный и проксимальные канал'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка,дистальный и проксимальные канал.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка,дистальный и проксимальные канал.jpg'
        or right(preparation->>'imagePath', 64) = 'Выделительная система.Почка,дистальный и проксимальные канал.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка,корковое вещество'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка,корковое вещество.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка,корковое вещество.jpg'
        or right(preparation->>'imagePath', 49) = 'Выделительная система.Почка,корковое вещество.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Выделительная система.Почка,почечное тельце'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Выделительная система.Почка,почечное тельце.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Выделительная система.Почка,почечное тельце.jpg'
        or right(preparation->>'imagePath', 47) = 'Выделительная система.Почка,почечное тельце.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система. Семенник · малое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/Половая система.  Семенник, м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.  Семенник, м.ув..jpg'
        or right(preparation->>'imagePath', 37) = 'Половая система.  Семенник, м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система. Семенник'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/Половая система.  Семенник..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.  Семенник..jpg'
        or right(preparation->>'imagePath', 31) = 'Половая система.  Семенник..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система. Семенник, интерстициальные клетки Лейдига'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/Половая система. Семенник, интерстициальные клетки Лейдига.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система. Семенник, интерстициальные клетки Лейдига.jpg'
        or right(preparation->>'imagePath', 62) = 'Половая система. Семенник, интерстициальные клетки Лейдига.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система. Семенник,канальцы · большое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/Половая система. Семенник,канальцы, б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система. Семенник,канальцы, б.ув..jpg'
        or right(preparation->>'imagePath', 45) = 'Половая система. Семенник,канальцы, б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Матка, постменструальный период'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Матка, постменструальный период.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Матка, постменструальный период.jpg'
        or right(preparation->>'imagePath', 51) = 'Половая система.Матка, постменструальный период.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Матка, предменструальный период'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Матка, предменструальный период.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Матка, предменструальный период.jpg'
        or right(preparation->>'imagePath', 51) = 'Половая система.Матка, предменструальный период.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Матка, функциональный слой эндометрия'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Матка, функциональный слой эндометрия.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Матка, функциональный слой эндометрия.jpg'
        or right(preparation->>'imagePath', 57) = 'Половая система.Матка, функциональный слой эндометрия.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Яичник · малое увеличение'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Яичник, м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Яичник, м.ув..jpg'
        or right(preparation->>'imagePath', 33) = 'Половая система.Яичник, м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Яичник, третичный фолликул'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Яичник, третичный фолликул.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Яичник, третичный фолликул.jpg'
        or right(preparation->>'imagePath', 46) = 'Половая система.Яичник, третичный фолликул.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Половая система.Яичник,корковое вещество'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Половая система.Яичник,корковое вещество.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Половая система.Яичник,корковое вещество.jpg'
        or right(preparation->>'imagePath', 44) = 'Половая система.Яичник,корковое вещество.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриогенез. Молочная железа · малое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'частная/Эмбриогенез. Молочная железа, м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Эмбриогенез. Молочная железа, м.ув..jpg'
        or right(preparation->>'imagePath', 39) = 'Эмбриогенез. Молочная железа, м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриогенез. Молочная железа,внутридольковые млечные ходы и'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Эмбриогенез. Молочная железа,внутридольковые млечные ходы и .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Эмбриогенез. Молочная железа,внутридольковые млечные ходы и .jpg'
        or right(preparation->>'imagePath', 64) = 'Эмбриогенез. Молочная железа,внутридольковые млечные ходы и .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриогенез.Плацента, плодная часть'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Эмбриогенез.Плацента, плодная часть..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Эмбриогенез.Плацента, плодная часть..jpg'
        or right(preparation->>'imagePath', 40) = 'Эмбриогенез.Плацента, плодная часть..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмбриогенез.Плацента,материнская часть'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'частная/Эмбриогенез.Плацента,материнская часть.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = 'Эмбриогенез.Плацента,материнская часть.jpg'
        or right(preparation->>'imagePath', 42) = 'Эмбриогенез.Плацента,материнская часть.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Дентин и цемент'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/1.Дентин и цемент.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '1.Дентин и цемент.jpg'
        or right(preparation->>'imagePath', 21) = '1.Дентин и цемент.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Зубная пластинка'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/2 Зубная пластинка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2 Зубная пластинка.jpg'
        or right(preparation->>'imagePath', 22) = '2 Зубная пластинка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Эмалевый орган'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/2. Эмалевый орган.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2. Эмалевый орган.jpg'
        or right(preparation->>'imagePath', 21) = '2. Эмалевый орган.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Образование дентина и эмали'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/2.Образование дентина и  эмали.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Образование дентина и  эмали.jpg'
        or right(preparation->>'imagePath', 34) = '2.Образование дентина и  эмали.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Шеечная петля'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/2.Шеечная петля.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '2.Шеечная петля.jpg'
        or right(preparation->>'imagePath', 19) = '2.Шеечная петля.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Тройничный ганглий, ложноуниполярныенейр'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'стоматологическая/3. Тройничный ганглий, ложноуниполярныенейр.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3. Тройничный ганглий, ложноуниполярныенейр.jpg'
        or right(preparation->>'imagePath', 47) = '3. Тройничный ганглий, ложноуниполярныенейр.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Губа, промежуточный отдел'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/3.Губа, промежуточный  отдел.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Губа, промежуточный  отдел.jpg'
        or right(preparation->>'imagePath', 32) = '3.Губа, промежуточный  отдел.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Небная миндалина'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/3.Небная миндалина.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Небная миндалина.jpg'
        or right(preparation->>'imagePath', 22) = '3.Небная миндалина.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Слизистая часть губы · малое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/3.Слизистая часть губы м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Слизистая часть губы м.ув..jpg'
        or right(preparation->>'imagePath', 32) = '3.Слизистая часть губы м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Слизистая часть губы'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/3.Слизистая часть губы.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Слизистая часть губы.jpg'
        or right(preparation->>'imagePath', 26) = '3.Слизистая часть губы.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Твердое небо'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/3.Твердое небо.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '3.Твердое небо.jpg'
        or right(preparation->>'imagePath', 18) = '3.Твердое небо.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нитевидный сосочек'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/4. Нитевидный сосочек.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4. Нитевидный сосочек.jpg'
        or right(preparation->>'imagePath', 25) = '4. Нитевидный сосочек.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Грибовидные сосочки'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/4.Грибовидные сосочки.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Грибовидные сосочки.jpg'
        or right(preparation->>'imagePath', 25) = '4.Грибовидные сосочки.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Листовидные сосочки,вкусовые почки'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/4.Листовидные сосочки,вкусовые почки.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Листовидные сосочки,вкусовые почки.jpg'
        or right(preparation->>'imagePath', 40) = '4.Листовидные сосочки,вкусовые почки.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Нижняя поверхность языка'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/4.Нижняя поверхность языка.jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '4.Нижняя поверхность языка.jpg'
        or right(preparation->>'imagePath', 30) = '4.Нижняя поверхность языка.jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Околоушная железа · малое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/5.Околоушная железа м.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Околоушная железа м.ув..jpg'
        or right(preparation->>'imagePath', 29) = '5.Околоушная железа м.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Околоушная железа · большое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/5.Околоушная железа, б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Околоушная железа, б.ув..jpg'
        or right(preparation->>'imagePath', 30) = '5.Околоушная железа, б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Подчелюстная железа. Белковые и смешанные'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/5.Подчелюстная железа. Белковые и смешанные .jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '5.Подчелюстная железа. Белковые и смешанные .jpg'
        or right(preparation->>'imagePath', 48) = '5.Подчелюстная железа. Белковые и смешанные .jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Прямой остеогенез · большое увеличение'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/6.Прямой остеогенез.б.ув..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Прямой остеогенез.б.ув..jpg'
        or right(preparation->>'imagePath', 29) = '6.Прямой остеогенез.б.ув..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Трубчатая кость. Диафиз наруж.общ.пл · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'стоматологическая/6.Трубчатая кость. Диафиз наруж.общ.пл..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Трубчатая кость. Диафиз наруж.общ.пл..jpg'
        or right(preparation->>'imagePath', 43) = '6.Трубчатая кость. Диафиз наруж.общ.пл..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Трубчатая кость. Остеон'::text,
         'imageCaptionStatus', 'verified'::text,
         'imageSource', 'стоматологическая/6.Трубчатая кость. Остеон..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Трубчатая кость. Остеон..jpg'
        or right(preparation->>'imagePath', 30) = '6.Трубчатая кость. Остеон..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Трубчатая кость.Диафиз внутр. общ. пласт · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'стоматологическая/6.Трубчатая кость.Диафиз  внутр. общ. пласт..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Трубчатая кость.Диафиз  внутр. общ. пласт..jpg'
        or right(preparation->>'imagePath', 48) = '6.Трубчатая кость.Диафиз  внутр. общ. пласт..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

update public.trainer_feed_cards
   set preparation = preparation || jsonb_build_object(
         'imageCaption', 'Трубчатая кость.Диафиз остеоны · окраска: Гематоксилин-эозин'::text,
         'imageCaptionStatus', 'needs_review'::text,
         'imageSource', 'стоматологическая/6.Трубчатая кость.Диафиз остеоны..jpg'::text)
 where preparation->>'imagePath' is not null
   and (preparation->>'imagePath' = '6.Трубчатая кость.Диафиз остеоны..jpg'
        or right(preparation->>'imagePath', 37) = '6.Трубчатая кость.Диафиз остеоны..jpg')
   and coalesce(preparation->>'imageCaption', '') = '';

COMMIT;
