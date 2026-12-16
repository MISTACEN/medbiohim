-- ЧЕРНОВИК (п. 32 «Увеличить количество разных изображений каждого препарата»).
-- НЕ ПРИМЕНЯТЬ без явного разрешения!
-- Источник: tools/ops/diagnosticum-image-coverage.mjs, прод-база на 2026-12-16.
-- Что делает: карточке-канону препарата добавляются снимки одноимённых карточек
-- (другие кадры того же препарата). Это новые строки trainer_card_images;
-- основные снимки карточек и вопросы не меняются.
-- Повторный запуск безопасен: вставка идёт только при отсутствии такого источника у карточки.
--
-- ВНИМАНИЕ: object_key-строки (архив кафедры) отдаются тем же путём, что и основной
-- снимок карточки; пока п. 6 кампании (404 на части снимков) не закрыт, часть из них
-- может не открыться. external_url-строки (бонус-набор /library/...) проверены: 200.

begin;

-- 1. Статик сайта и готовые https-ссылки: 29 строк.
insert into public.trainer_card_images (card_id, external_url, caption, sort_order, hotspots)
select v.card_id, v.external_url, v.caption, v.sort_order, '[]'::jsonb
  from (values
   ('feed-prep-be5aa9a6f4', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-hyaline-cartilage/shot-01.jpg', 'Гиалиновый хрящ', 1),
   ('feed-prep-be5aa9a6f4', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-hyaline-cartilage/shot-02.jpg', 'Гиалиновый хрящ', 2),
   ('feed-prep-be5aa9a6f4', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-hyaline-cartilage/shot-03.jpg', 'Гиалиновый хрящ', 3),
   ('feed-prep-9d6443a5e3', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/cytology-fat-inclusions/shot-01.jpg', 'Жировые включения', 3),
   ('feed-prep-9d6443a5e3', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/cytology-fat-inclusions/shot-02.jpg', 'Жировые включения', 4),
   ('feed-prep-9d6443a5e3', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/cytology-fat-inclusions/shot-03.jpg', 'Жировые включения', 5),
   ('feed-prep-9d6443a5e3', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/cytology-fat-inclusions/shot-04.jpg', 'Жировые включения', 6),
   ('feed-prep-9f7dc534b5', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-01.jpg', 'Кровь мазок', 8),
   ('feed-prep-9f7dc534b5', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-blood-smear/shot-02.jpg', 'Кровь мазок', 9),
   ('feed-prep-cdc5f4b541', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-transitional-bladder/shot-01.jpg', 'Мочевой пузырь', 1),
   ('feed-prep-cdc5f4b541', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-transitional-bladder/shot-02.jpg', 'Мочевой пузырь', 2),
   ('feed-prep-bonus-epithelium-nonkeratinized-cornea-01', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-nonkeratinized-cornea/shot-02.jpg', 'Неороговевающий эпителий роговицы', 1),
   ('feed-prep-bonus-epithelium-nonkeratinized-cornea-01', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-nonkeratinized-cornea/shot-03.jpg', 'Неороговевающий эпителий роговицы', 2),
   ('feed-prep-bonus-epithelium-nonkeratinized-cornea-01', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-nonkeratinized-cornea/shot-04.jpg', 'Неороговевающий эпителий роговицы', 3),
   ('feed-prep-bonus-epithelium-nonkeratinized-cornea-01', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-nonkeratinized-cornea/shot-05.jpg', 'Неороговевающий эпителий роговицы', 4),
   ('feed-prep-388c4b315b', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/embryology-sperm/shot-01.jpg', 'Сперматозоиды', 1),
   ('feed-prep-388c4b315b', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/embryology-sperm/shot-02.jpg', 'Сперматозоиды', 2),
   ('feed-prep-388c4b315b', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/embryology-sperm/shot-03.jpg', 'Сперматозоиды', 3),
   ('feed-prep-670b99a5e5', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-tendon/shot-01.jpg', 'Сухожилие', 1),
   ('feed-prep-670b99a5e5', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-tendon/shot-02.jpg', 'Сухожилие', 2),
   ('feed-prep-82798c4d17', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-columnar-intestine/shot-01.jpg', 'Тонкая кишка', 1),
   ('feed-prep-82798c4d17', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-columnar-intestine/shot-02.jpg', 'Тонкая кишка', 2),
   ('feed-prep-82798c4d17', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-columnar-intestine/shot-03.jpg', 'Тонкая кишка', 3),
   ('feed-prep-77d7c69915', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-01.jpg', 'Трахея', 4),
   ('feed-prep-77d7c69915', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/epithelium-ciliated-trachea/shot-02.jpg', 'Трахея', 5),
   ('feed-prep-50e113e70b', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-01.jpg', 'Хрящ.тк. Эласт. хрящ', 1),
   ('feed-prep-50e113e70b', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/ct-elastic-cartilage/shot-02.jpg', 'Хрящ.тк. Эласт. хрящ', 2),
   ('feed-prep-113a1f2a71', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/embryology-egg/shot-01.jpg', 'Яйцеклетка', 1),
   ('feed-prep-113a1f2a71', 'https://medbiohim.vercel.app/library/lectures/gistologiya/preparaty-bonus/embryology-egg/shot-02.jpg', 'Яйцеклетка', 2)
  ) as v(card_id, external_url, caption, sort_order)
 where not exists (
   select 1 from public.trainer_card_images i
    where i.card_id = v.card_id and i.external_url = v.external_url
 )
   and (select count(*) from public.trainer_card_images i where i.card_id = v.card_id) < 8;

-- 2. Архив кафедры: ключи хранилища histology/... — 87 строк.
insert into public.trainer_card_images (card_id, object_key, caption, sort_order, hotspots)
select v.card_id, v.object_key, v.caption, v.sort_order, '[]'::jsonb
  from (values
   ('feed-prep-106de4040d', 'histology/5_Фотографии препаратов/частная гистология/5.Эндокринная система.Клетки аденогипофиза.jpg', 'Гипофиз', 1),
   ('feed-prep-106de4040d', 'histology/5_Фотографии препаратов/частная гистология/5.Эндокринная система. Аденогипофиз.jpg', 'Гипофиз', 2),
   ('feed-prep-106de4040d', 'histology/5_Фотографии препаратов/частная гистология/5. Эндокринная система. Гипофиз.jpg', 'Гипофиз', 3),
   ('feed-prep-1d52fc685f', 'histology/5_Фотографии препаратов/стом. гистология/3.Слизистая часть губы.jpg', 'Губа', 1),
   ('feed-prep-1d52fc685f', 'histology/5_Фотографии препаратов/стом. гистология/3.Губа, промежуточный  отдел.jpg', 'Губа', 2),
   ('feed-prep-1d52fc685f', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/4.Эпителий.Эпителий губы..jpg', 'Губа', 3),
   ('feed-prep-1d3b6c5257', 'histology/5_Фотографии препаратов/стом. гистология/2.Образование дентина и  эмали.jpg', 'Дентин и цемент', 1),
   ('feed-prep-1d3b6c5257', 'histology/5_Фотографии препаратов/частная гистология/6. Ротовая полость. Образование дентина и эмали.jpg', 'Дентин и цемент', 2),
   ('feed-prep-1d3b6c5257', 'histology/5_Фотографии препаратов/частная гистология/6. Ротовая полость.Образование дентина и эмали б.ув..jpg', 'Дентин и цемент', 3),
   ('feed-prep-b9f628a1fb', 'histology/5_Фотографии препаратов/частная гистология/8. Печень и поджелудочная железа.Триада.jpg', 'Дно желудка', 1),
   ('feed-prep-b9f628a1fb', 'histology/5_Фотографии препаратов/частная гистология/7.Пищеварительный канал. Дно желудка,слизистая желудка.jpg', 'Дно желудка', 2),
   ('feed-prep-b9f628a1fb', 'histology/5_Фотографии препаратов/частная гистология/7.Пищеварительный канал. Дно желудка,слизистая оболочка,желу.jpg', 'Дно желудка', 3),
   ('feed-prep-9d6443a5e3', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк.Жировая ткань..jpg', 'Жировые включения', 1),
   ('feed-prep-9d6443a5e3', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк.Жировая ткань б.ув..jpg', 'Жировые включения', 2),
   ('feed-prep-1289329714', 'histology/5_Фотографии препаратов/частная гистология/9.Кожа.Кожа пальца.  Эпидермис и дерма.jpg', 'Кожа пальца', 1),
   ('feed-prep-1289329714', 'histology/5_Фотографии препаратов/частная гистология/9.Кожа.Кожа пальца.Глубокие слои дермы.jpg', 'Кожа пальца', 2),
   ('feed-prep-8f029dd1b8', 'histology/5_Фотографии препаратов/частная гистология/9.Кожа.Кожа с волосом.Волосяная луковица.jpg', 'Кожа с волосом', 1),
   ('feed-prep-8f029dd1b8', 'histology/5_Фотографии препаратов/частная гистология/9.Кожа.Кожа с волосом. Волосяной фолликул.jpg', 'Кожа с волосом', 2),
   ('feed-prep-06e9fc4a90', 'histology/5_Фотографии препаратов/частная гистология/1.Нервная система.Кора мозжечка , импрегнация AgNOз.jpg', 'Кора мозжечка', 1),
   ('feed-prep-44d3102c32', 'histology/5_Фотографии препаратов/частная гистология/4.Кроветворение. Костный мозг, мегакариоцит.jpg', 'Красный костный мозг', 1),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь.Лимфоциты..jpg', 'Кровь мазок', 1),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь.Лимфоцит..jpg', 'Кровь мазок', 2),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь.Тромбоциты..jpg', 'Кровь мазок', 3),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь. Нейтрофил..jpg', 'Кровь мазок', 4),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь.Лимфоцит и моноцит..jpg', 'Кровь мазок', 5),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь. Эозинофил и нейтр..jpg', 'Кровь мазок', 6),
   ('feed-prep-9f7dc534b5', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/5.Соед.тк. Кровь.Моноцит..jpg', 'Кровь мазок', 7),
   ('feed-prep-90cbd613be', 'histology/5_Фотографии препаратов/частная гистология/9.Дыхательная система.Легкое, мелкий бронх, альвеолы.jpg', 'Легкое', 1),
   ('feed-prep-70049314aa', 'histology/5_Фотографии препаратов/частная гистология/Половая система.Матка, функциональный слой эндометрия.jpg', 'Матка', 1),
   ('feed-prep-70049314aa', 'histology/5_Фотографии препаратов/частная гистология/Половая система.Матка, постменструальный период.jpg', 'Матка', 2),
   ('feed-prep-867c9e401e', 'histology/5_Фотографии препаратов/частная гистология/3.Сердечно-сосудистая система.Мелкие сосуды, капилляр и вену.jpg', 'Мелкие сосуды', 1),
   ('feed-prep-867c9e401e', 'histology/5_Фотографии препаратов/частная гистология/3.Сердечно-сосудистая система.Мелкие сосуды, венулы.jpg', 'Мелкие сосуды', 2),
   ('feed-prep-7195a1cb6c', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/2.Цитология. Митоз. Профазы..jpg', 'Митоз', 1),
   ('feed-prep-7195a1cb6c', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/2.Цитология.Фазы митоза..jpg', 'Митоз', 2),
   ('feed-prep-42655b9ccc', 'histology/5_Фотографии препаратов/частная гистология/4.Кроветворение.Миндалина.jpg', 'Небная миндалина', 1),
   ('feed-prep-705c53e9be', 'histology/5_Фотографии препаратов/стом. гистология/5.Околоушная железа м.ув..jpg', 'Околоушная железа', 1),
   ('feed-prep-705c53e9be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Околоушная железа, б.ув..jpg', 'Околоушная железа', 2),
   ('feed-prep-705c53e9be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Околоушная железа м.ув..jpg', 'Околоушная железа', 3),
   ('feed-prep-705c53e9be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Околоушная железа.Исчерченный проток.jpg', 'Околоушная железа', 4),
   ('feed-prep-7bfe2cafed', 'histology/5_Фотографии препаратов/частная гистология/1.Нервная система. Периферический нерв,периневрий,окр.OsO4, .jpg', 'Периферический нерв', 1),
   ('feed-prep-7bfe2cafed', 'histology/5_Фотографии препаратов/частная гистология/1.Нервная система. Периферический нерв, окр.гем.эоз..jpg', 'Периферический нерв', 2),
   ('feed-prep-7bfe2cafed', 'histology/5_Фотографии препаратов/частная гистология/1.Нервная система. Периферический нерв,окр.OsO4.jpg', 'Периферический нерв', 3),
   ('feed-prep-233b2f7ce5', 'histology/5_Фотографии препаратов/частная гистология/7. Пищеварительный канал.  Пищевод м.ув..jpg', 'Пищевод', 1),
   ('feed-prep-233b2f7ce5', 'histology/5_Фотографии препаратов/частная гистология/7. Пищеварительный канал. Пищевод.jpg', 'Пищевод', 2),
   ('feed-prep-233b2f7ce5', 'histology/5_Фотографии препаратов/частная гистология/7.Пищеварительная система. Пищевод б.ув..jpg', 'Пищевод', 3),
   ('feed-prep-a72d7812be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Подчелюстная железа. Белковые и смешанные .jpg', 'Подчелюстная железа', 1),
   ('feed-prep-a72d7812be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Подчелюстная железа,б.ув.,белковые полулун.jpg', 'Подчелюстная железа', 2),
   ('feed-prep-a72d7812be', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость.Подчелюстная железа.jpg', 'Подчелюстная железа', 3),
   ('feed-prep-1ac8f915c5', 'histology/5_Фотографии препаратов/частная гистология/Выделительная система.Почка,почечное тельце.jpg', 'Почка', 1),
   ('feed-prep-1ac8f915c5', 'histology/5_Фотографии препаратов/частная гистология/Выделительная система.Почка,корковое вещество.jpg', 'Почка', 2),
   ('feed-prep-1ac8f915c5', 'histology/5_Фотографии препаратов/частная гистология/Выделительная система.Почка, мозговые лучи.jpg', 'Почка', 3),
   ('feed-prep-1ac8f915c5', 'histology/5_Фотографии препаратов/частная гистология/Выделительная система.Почка, мозговое вещество.jpg', 'Почка', 4),
   ('feed-prep-1ac8f915c5', 'histology/5_Фотографии препаратов/частная гистология/Выделительная система.Почка, корковое вещество, мозговые луч.jpg', 'Почка', 5),
   ('feed-prep-454ef282cb', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк.Прямой остеогенез.б.ув..jpg', 'Развитие кости на месте мезенхимы', 1),
   ('feed-prep-454ef282cb', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк.Непрямой остеогенез..jpg', 'Развитие кости на месте мезенхимы', 2),
   ('feed-prep-454ef282cb', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк.Прямой остеогенез..jpg', 'Развитие кости на месте мезенхимы', 3),
   ('feed-prep-3531d7f16c', 'histology/5_Фотографии препаратов/частная гистология/4.Кроветворение.Селезенка, фолликул.jpg', 'Селезенка', 1),
   ('feed-prep-a89f9017a3', 'histology/5_Фотографии препаратов/частная гистология/Половая система. Семенник, интерстициальные клетки Лейдига.jpg', 'Семенник', 1),
   ('feed-prep-a89f9017a3', 'histology/5_Фотографии препаратов/частная гистология/Половая система. Семенник,канальцы, б.ув..jpg', 'Семенник', 2),
   ('feed-prep-a89f9017a3', 'histology/5_Фотографии препаратов/частная гистология/Половая система.  Семенник..jpg', 'Семенник', 3),
   ('feed-prep-464d16b59f', 'histology/5_Фотографии препаратов/частная гистология/5.Эндокринная система.Надпочечник,сетчатая зона и мозгов (1).jpg', 'Сетчатка глаза', 1),
   ('feed-prep-464d16b59f', 'histology/5_Фотографии препаратов/частная гистология/5.Эндокринная система.Надпочечник,сетчатая зона и мозговое в.jpg', 'Сетчатка глаза', 2),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/стом. гистология/4.Грибовидные сосочки.jpg', 'Сосочки языка', 1),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/стом. гистология/4.Листовидные сосочки,вкусовые почки.jpg', 'Сосочки языка', 2),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/частная гистология/2.Анализаторы.Вкусовые почки в листовидных сосочках языка.jpg', 'Сосочки языка', 3),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость. Язык.Листовидные сосочки,б.ув..jpg', 'Сосочки языка', 4),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость. Язык.Нитевидный сосочек б.ув..jpg', 'Сосочки языка', 5),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость. Язык.Нитевидный сосочек.jpg', 'Сосочки языка', 6),
   ('feed-prep-5ad85c038c', 'histology/5_Фотографии препаратов/частная гистология/6.Ротовая полость. Язык.Листовидные сосочки .jpg', 'Сосочки языка', 7),
   ('feed-prep-4221d3a610', 'histology/5_Фотографии препаратов/частная гистология/1. Нервная система.  Спинальный ганглий.jpg', 'Спинальный ганглий', 1),
   ('feed-prep-4221d3a610', 'histology/5_Фотографии препаратов/частная гистология/1. Нервная система. Спинальный ганглий, ложноуниполярныенейр.jpg', 'Спинальный ганглий', 2),
   ('feed-prep-4eef4a2ea2', 'histology/5_Фотографии препаратов/частная гистология/4.Кроветворение.Долька тимуса.jpg', 'Тимус', 1),
   ('feed-prep-4ded48dc6f', 'histology/5_Фотографии препаратов/частная гистология/7.Пищеварительный канал.Толстая кишка..jpg', 'Толстая кишка', 1),
   ('feed-prep-77d7c69915', 'histology/5_Фотографии препаратов/частная гистология/9. Дыхательная система.  Трахея м.ув..jpg', 'Трахея', 1),
   ('feed-prep-77d7c69915', 'histology/5_Фотографии препаратов/частная гистология/9. Дыхательная система.Трахея.jpg', 'Трахея', 2),
   ('feed-prep-77d7c69915', 'histology/5_Фотографии препаратов/частная гистология/9.Дыхательная система.  Трахея, железы.jpg', 'Трахея', 3),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/стом. гистология/6.Трубчатая кость.Диафиз  внутр. общ. пласт..jpg', 'Трубчатая кость', 1),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/стом. гистология/6.Трубчатая кость. Диафиз наруж.общ.пл..jpg', 'Трубчатая кость', 2),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/стом. гистология/6.Трубчатая кость.Диафиз остеоны..jpg', 'Трубчатая кость', 3),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк.Диафиз  внутр. общ. пласт..jpg', 'Трубчатая кость', 4),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк. Остеон..jpg', 'Трубчатая кость', 5),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк.Диафиз остеоны..jpg', 'Трубчатая кость', 6),
   ('feed-prep-5e58f3ad22', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/7.Костная тк. Диафиз наруж.общ.пл..jpg', 'Трубчатая кость', 7),
   ('feed-prep-6b07de1df2', 'histology/5_Фотографии препаратов/цитология, эмбриология и общая гистология/4.Эпителий.Цилиндрический эпителий..jpg', 'Цилиндрический эпителий', 1),
   ('feed-prep-67f7217425', 'histology/5_Фотографии препаратов/частная гистология/5.Эндокринная система.Околощитовидная железа.jpg', 'Щитовидная железа', 1),
   ('feed-prep-94cb51524f', 'histology/5_Фотографии препаратов/частная гистология/Половая система.Яичник, м.ув..jpg', 'Яичник', 1),
   ('feed-prep-94cb51524f', 'histology/5_Фотографии препаратов/частная гистология/Половая система.Яичник,корковое вещество.jpg', 'Яичник', 2)
  ) as v(card_id, object_key, caption, sort_order)
 where not exists (
   select 1 from public.trainer_card_images i
    where i.card_id = v.card_id and i.object_key = v.object_key
 )
   and (select count(*) from public.trainer_card_images i where i.card_id = v.card_id) < 8;

-- Проверка после применения: trainer_card_images выросло на 116 или меньше
-- (если у карточки уже был этот снимок или она упёрлась в лимит 8).
-- select count(*) from public.trainer_card_images;
-- Откат: удалить строки, добавленные этим файлом (card_id + источник совпадают с values выше).

commit;
