-- ЧЕРНОВИК (п. 33 «Устранить дубли карточек»). НЕ ПРИМЕНЯТЬ без явного разрешения!
-- Источник: tools/ops/diagnosticum-card-duplicates.mjs, прод-база на 2026-12-16.
-- Что делает: снимает с публикации карточки-дубли (тот же файл снимка, что у канона)
-- и удаляет строки trainer_card_images, повторяющие основной снимок своей карточки.
-- Ничего не удаляется из карточек: дубль уходит в архив, история попыток цела.
-- Канон выбран правилом pickCanonical: обычная карточка важнее feed-admin-*, затем ранняя.

begin;

-- 1. Карточки-дубли → архив (снимаем с публикации, не удаляем).
update public.trainer_feed_cards
   set is_archived = true, is_published = false, archived_at = now(), updated_at = now()
 where id in (
   'feed-admin-3e09528693ef',
   'feed-admin-31151baf0a79',
   'feed-admin-32df4cf6f036',
   'feed-admin-a58d2d47091c',
   'feed-admin-6cf7a6169d9f'
 )
   and is_archived = false;

-- 2. Строки доп. снимков, которые дублируют основной кадр своей же карточки.
delete from public.trainer_card_images
 where id in (
   'fe5a350c-47f6-4141-be62-854703e8e309'::uuid,
   'ef352eca-07b4-4850-891c-abba6e1a1c8d'::uuid,
   '41a1e5bc-1d3f-4606-a07f-eb3bc2eade0f'::uuid,
   '0d9def82-aab1-4790-a344-f3b292c35526'::uuid,
   '6be9198f-d89c-418c-a758-6f0fa0a850d0'::uuid
 );

-- 3. Проверка после применения: 0 строк в выборках ниже.
-- select card_id, id from public.trainer_card_images i
--  where card_id in ('feed-admin-3e09528693ef', 'feed-admin-31151baf0a79', 'feed-admin-32df4cf6f036', 'feed-admin-a58d2d47091c', 'feed-admin-6cf7a6169d9f');
-- select id from public.trainer_feed_cards where is_archived and id in ('feed-admin-3e09528693ef', 'feed-admin-31151baf0a79', 'feed-admin-32df4cf6f036', 'feed-admin-a58d2d47091c', 'feed-admin-6cf7a6169d9f');

commit;

-- Откат: update public.trainer_feed_cards set is_archived = false, is_published = true,
--   archived_at = null where id in ('feed-admin-3e09528693ef', 'feed-admin-31151baf0a79', 'feed-admin-32df4cf6f036', 'feed-admin-a58d2d47091c', 'feed-admin-6cf7a6169d9f');
-- Удалённые строки trainer_card_images восстанавливаются из JSON-отчёта
--   data/diagnosticum/card-duplicates-2026-12-16.json (image_row_id, card_id).
