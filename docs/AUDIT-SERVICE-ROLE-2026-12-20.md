# Аудит service-role обработчиков без видимого user_id — 2026-12-20 (У-610, wave8 pack-75)

Метод: `rg -ln "createServiceClient|SUPABASE_SERVICE" workers/api/src` → **120 файлов**.
Из них файлов, где ни разу не встречаются `getUser|requireAuth|userId|user_id|auth.uid` — **15**.
Дальше каждый файл проверен вручную (кто вызывает, есть ли auth выше по стеку).

Вывод: обработчиков, реально читающих/пишущих чужие данные без привязки к пользователю, **не обнаружено**.
Все 15 либо не работают с пользовательскими данными, либо стоят за auth/secret-гвардом выше по стеку.
Два файла-помощника (`labs/shared.ts`, `mine-publication.ts`) требуют контроля на стороне вызывающих — рекомендации ниже.

## Таблица

| файл:строка | маршрут | requireAuth | что делает | риск | рекомендация |
|---|---|---|---|---|---|
| workers/api/src/env.ts:27 | — | — | только типы Env (`SUPABASE_SERVICE_ROLE_KEY`), не обработчик | low | нет |
| workers/api/src/jobs/course-rollover.ts:35 | cron | нет (cron) | RPC-rollover курсов, service-role обязателен | low | нет |
| workers/api/src/jobs/activity-prune.ts:11 | cron | нет (cron) | удаление activity_events старше 180 дней | low | нет |
| workers/api/src/routes/content-changelog.ts:43 | GET /v1/content-changelog (index.ts:302) | нет | публичный read опубликованного контента (questions/tests/materials, is_published) | low | нет |
| workers/api/src/routes/auth/02-telegram.ts:50,122 | POST auth/telegram-* | нет (сам auth) | mint сессии только после проверки подписи Telegram initData | low | нет |
| workers/api/src/routes/health.ts:121 | GET /health | нет | head-count проверки таблиц, read-only | low | нет |
| workers/api/src/routes/labs/shared.ts:19 | /v1/labs/* (index.ts:342) | есть у маршрутов (02-start.ts:49, 05-finish.ts:9) | labsQuery() отдаёт service-клиент билдерам запросов | **medium** | убедиться, что каждый build в callers фильтрует по `user_id` (02-start пишет user.id; проверить остальные read-запросы) |
| workers/api/src/routes/materials/shared.ts:126 | хелпер resolveSourceMeta; вызывающие /materials/* requireAuth (02-file.ts:39,82) | есть у вызывающих | read content_sources по source_key | low | нет |
| workers/api/src/routes/search/collect.ts:18 | /v1/search (index.ts:288) | нет | read каталога subjects/публичного контента | low | нет |
| workers/api/src/routes/settings/profile.ts:166 | /v1/settings (index.ts:298) | есть (c.get("user")) | changePassword: service-role вызов Supabase Auth для смены пароля своего пользователя | low | нет |
| workers/api/src/routes/telegram-trainer/05-formula.ts:15 | GET /internal/trainer/formula | guardInternal (shared.ts:143, x-medbiohim-internal, constant-time) | read bot_formulas (is_active) | low | нет |
| workers/api/src/routes/trainers/03-image.ts:19,38,288 | GET /trainers/feed/:id/image, /feed/:id/images/:imageId | нет (публичные) | read is_published карточек и их файлов | **medium** | публичный доступ к бинарнику files по fileId из prep опубликованной карточки — осознанный дизайн; зафиксировать проверку, что imageId не выходит за пределы найденной карточки |
| workers/api/src/routes/trainers/mine-publication.ts:22,59,77 | хелперы; вызывающий /trainers/feed/mine requireAuth (04-mine.ts:78) | есть у вызывающего | update trainer_feed_cards / user_preparations | **medium** | syncPublishedCard/withdrawPublishedCard принимают cardId без внутренней проверки владельца — владелец фильтруется только в 04-mine; добавить проверку ownership внутрь хелпера |
| workers/api/src/routes/trainers/user-image.ts:22 | хелпер (03-image.ts:111) | нет (за публичным маршрутом) | read files (status=active) по fileId из prep опубликованной карточки | low | fileId не берётся из запроса, а из карточки — scoped |

## Итог

- Файлов с service-клиентом: **120**.
- Без упоминаний user_id/auth в файле: **15** (совпадает с брифом).
- Реально высокорисковых (high): **0**.
- Medium: **3** (labs/shared.ts, trainers/03-image.ts, trainers/mine-publication.ts) — всё read-only-аудит, код не менялся.
- Проверено вручную по вызывающим маршрутам: labs и materials — за requireAuth; telegram-trainer — за internal-secret; auth/telegram — за проверкой подписи.
