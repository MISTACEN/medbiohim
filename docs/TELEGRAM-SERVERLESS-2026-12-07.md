# Serverless Telegram: как должен работать вебхук на Cloudflare Workers

Снимок на 2026-12-07. Base commit: `20ab9940adf7e04b7ed5a9f609e78086973ebee9`.
Документ описывает текущий приём сообщений (`workers/api`), его риски и три
варианта доведения до продакшн-надёжности. Код в рамках этой задачи не менялся.

---

## 1. Схема сегодня

```
Telegram (группа/супергруппа)
  │  POST https://medbiohim-telegram.../api/webhook   ← внешний бот-воркер
  │  (allowed_updates: message, edited_message; header X-Telegram-Bot-Api-Secret-Token)
  ▼
medbiohim-telegram (вне этого репозитория)
  │  пересылает Update в API-воркер, добавляя свой секрет
  ▼
Cloudflare Worker medbiohim-api  ──  POST /api/v1/telegram/ingest
  │  1. verifyIngestRequest            (shared.ts:42-70)
  │  2. upsert telegram_bot_chats      (02-ingest.ts:83-104)
  │  3. dedupe + insert telegram_messages (02-ingest.ts:118-155)
  │  4. status = processing            (02-ingest.ts:167)
  │  5. classifyMessage → Workers AI (до 25 с)  (02-ingest.ts:168, workers-ai.ts:20)
  │  6. updateMessageClassification    (02-ingest.ts:173)
  │  7. createHomeworkDraft → telegram_homework_drafts (02-ingest.ts:196)
  ▼
Supabase  ──  черновик pending
  ▼
/admin/telegram  →  подтверждение преподавателем/старостой  →  homeworks
```

Ответ Telegram отдаётся **после** шагов 1-7: бот получает JSON с полем `reply`,
которое затем отправляет в группу сам. То есть задержка ответа вебхука = задержка
ИИ-классификации плюс 6-8 последовательных запросов к Supabase.

---

## 2. Где сейчас риски

| # | Риск | Место | Что происходит |
|---|------|-------|----------------|
| R1 | ИИ в горячем пути вебхука | `workers/api/src/routes/telegram-ingest/02-ingest.ts:168`, таймаут `workers/api/src/lib/workers-ai.ts:20` (`25_000` мс) | Ответ Telegram ждёт до 25 с. Telegram не публикует таймаут доставки, но при обрыве/не-2xx повторяет запрос «a reasonable number of attempts». Пока ИИ думает, соединение может быть разорвано → повторная доставка того же `update_id`. |
| R2 | Нет дедупа по `update_id` | `02-ingest.ts:67` (`update_id` кладётся только в `raw_payload`), `02-ingest.ts:118-125` | Дедуп идёт по бизнес-ключу `(telegram_chat_id, telegram_message_id)`. Повторная доставка после таймаута находит уже вставленную строку и возвращает `duplicate` на строке 125 — **не доводя классификацию**. Сообщение остаётся `processing` (строка 167) навсегда: ни черновика, ни ретрая. Тот же путь молча съедает `edited_message` — правка текста задания не доедет. В БД нет колонки `update_id` вообще (проверено по `database/migrations/`). |
| R3 | Секрет и его fallback | `workers/api/src/routes/telegram-ingest/shared.ts:18`, `:42`, `:63` | Цепочка `TELEGRAM_INGEST_SECRET → TELEGRAM_WEBHOOK_SECRET → TELEGRAM_INTERNAL_SECRET` смешивает три разных по смыслу секрета: общий внутренний секрет (API↔бот) становится пропуском в вебхук. Второй заголовок `x-medbiohim-internal` принимается на равных. Если локальной копии секрета нет, каждый вебхук делает внешний HTTP-хоп к боту с таймаутом 5 с (`:63`) — ещё одна сетевая задержка до ack и лишняя точка отказа. Rate-limit `verifyAttempts` (`:25`) живёт в памяти изолята и не переживает холодный старт. |
| R4 | URL вебхука по умолчанию не совпадает с маршрутом | `workers/api/src/routes/admin/telegram.ts:236` vs `workers/api/src/routes/telegram-ingest/02-ingest.ts:12` | `setWebhook` без `TELEGRAM_WEBHOOK_URL` собирает `/api/v1/telegram/webhook`, а реальный маршрут — `/api/v1/telegram/ingest` (`workers/api/src/index.ts:276`). При таком дефолте Telegram получает 404 и ретраит до отказа; в худшем случае вебхук «настроен», а сообщения не приходят. |

Дополнительно (не критично, но стоит знать):

- `media_group_id` обрабатывается поштучно → один альбом из 10 фото даёт до 10 черновиков.
- `console.error("[telegram-ingest]", error)` (`02-ingest.ts:230`) логирует объект ошибки Supabase, в который может попасть `raw_payload`/текст сообщения — персональные данные в логах.
- Лимит тела 256 КБ проверяется и по `content-length`, и после чтения (`02-ingest.ts:35-45`) — это правильно, оставить.

---

## 3. Как «правильно» на Workers

Целевая схема для serverless-бота:

```
Telegram → webhook-воркер: verify → нормализация → INSERT ... ON CONFLICT (update_id) DO NOTHING
                                   → QUEUE.send(update) → 200 OK   (цель: < 100 мс CPU-light)
                                                    │
                                                    ▼
                              Queue consumer: classify → draft → (retry с backoff, DLQ)
                                                    │
                              /admin/telegram: черновик pending → подтверждение → homeworks
```

Три инварианта:

1. **Ack не зависит от ИИ.** Тело вебхука только проверяется и ставится в очередь.
2. **Идемпотентность по `update_id`.** Уникальный индекс, а не «посмотри-вставь».
3. **Один секрет — один вход.** `X-Telegram-Bot-Api-Secret-Token` сверяется с одним
   `TELEGRAM_WEBHOOK_SECRET`; никаких `x-medbiohim-internal` в этом маршруте.

---

## 4. Три варианта улучшения и их цена

### Вариант A — быстрый ack + Cloudflare Queues (рекомендуется)

Webhook: проверить секрет → записать `update_id` в таблицу дедупа → `QUEUE.send()` →
`200`. Consumer повторяет текущий код шагов 3-7 почти без изменений, получая
бесплатно ретраи, backoff и DLQ.

- **Плюсы.** Ack ~десятки миллисекунд; ИИ-задержка и падения Supabase больше не
  влияют на доставку; ретрай становится штатным механизмом; появляется естественное
  место для батчинга и для «дожать зависшие processing».
- **Минусы/цена.** Нужен второй handler (`queue`) в том же Worker — правка
  `export default` в `workers/api/src/index.ts`; новый биндинг `[[queues.producer]]` +
  `[[queues.consumers]]`; новая таблица дедупа (или колонка `update_id` + unique).
  Один-два дня работы, риск — в изменении точки входа воркера.
- **Деньги.** Workers Free: 10 000 операций очереди в день, ~3 операции на сообщение
  → ≈3 300 сообщений/день бесплатно. Дальше — Workers Paid $5/мес, $0.40 за миллион
  операций. Для учебных групп это шум.

### Вариант B — Durable Object на чат

`idFromName(chat_id)` → DO сериализует сообщения одного чата, хранит
`last_update_id` и очередь внутри SQLite, сама себя ретраит через `alarm()`.

- **Плюсы.** Жёсткий порядок в рамках чата (важно для «дополнить задание» и
  `reply_to_message`); дедуп и «застрявшие» сообщения решаются локально, без
  внешней таблицы; есть состояние, которого нет у stateless-воркера.
- **Минусы/цена.** Самое дорогое по сложности: биндинг DO, миграции класса,
  отдельная модель ошибок, отладка. Аcka это само по себе не ускоряет — всё равно
  нужен `waitUntil()`/ранний 200, иначе Telegram ждёт ИИ так же, как сейчас.
  Локальность DO не гарантирует, что запрос попадёт в тот же colo, что и вебхук.
- **Деньги.** На Free: 100 классов, 5 ГБ storage; CPU внутри DO — 30 с по умолчанию.
  0 $ сверх плана, но время разработки — самое высокое из трёх.

### Вариант C — оставить синхронно + жёсткий таймаут

Ничего не менять архитектурно: обернуть `classifyMessage` в бюджет ~5 с (уже
поддерживается `timeoutMs` в `workers-ai.ts:76`), при неудаче отдавать `200` и
помечать сообщение `failed`/`rules`, а зависшие `processing` добирать кроном.

- **Плюсы.** Полдня, несколько строк, не трогает точки входа и инфраструктуру.
- **Минусы.** Ack всё равно привязан к ИИ и к Supabase; при деградации ИИ каждое
  сообщение — это 5 с висящего соединения и риск повтора; ретраи остаются
  «ручными» (cron), а не системными; R2 (повторная доставка → `duplicate` без
  классификации) не лечится, только маскируется.
- **Деньги.** 0 $, но операционная цена — инциденты «бот молчит».

### Рекомендация

**Вариант A.** Он единственный, который одновременно убирает R1 и R2 и не требует
новой модели состояния. Текущий код шагов 3-7 переносится в consumer почти как есть,
дедуп по `update_id` добавляется одним уникальным индексом, а `setWebhook`
(`admin/telegram.ts:236`) правится на явный `TELEGRAM_WEBHOOK_URL` — это обязательная
мелочь при любом варианте.

Порядок внедрения (без деплоя в рамках этой задачи):

1. Колонка `update_id bigint UNIQUE` (или таблица `telegram_updates`) + миграция.
2. Consumer-ветка + `queue` handler, фича-флаг `TELEGRAM_INGEST_MODE=queue|sync`.
3. `setWebhook` с явным URL `/api/v1/telegram/ingest` и `secret_token`.
4. Убрать `x-medbiohim-internal` из вебхука, оставить один секрет.
5. Крон-сверка `processing` старше 10 минут.

---

## 5. Что важно знать при переносе бота на Cloudflare

### 5.1 Ack и повторы Telegram

Bot API документирует только правило: при ответе с кодом вне 2xx «we will repeat the
request and give up after a reasonable number of attempts» (`setWebhook`). Точный
таймаут клиента не публикуется, поэтому «3 секунды» — это инженерный бюджет, а не
константа Telegram: он выбран так, чтобы уложиться и в клиент Telegram, и в
промежуточные прокси. Практическое правило: **ack < 1 с, всё остальное — в очередь**.
Повторная доставка — норма, а не сбой: считать её штатной и проектировать под неё.

### 5.2 `secret_token`

`setWebhook` принимает `secret_token` (1-256 символов, `A-Z a-z 0-9 _ -`), Telegram
шлёт его в заголовке `X-Telegram-Bot-Api-Secret-Token` в каждом запросе. Это
единственный нормальный способ отличить Telegram от постороннего POST. Сравнение —
только `constantTimeEqual` (уже есть в `shared.ts`), секрет — только из `env`,
никогда не в URL и не в логах. `x-medbiohim-internal` как альтернативу в вебхуке
держать не нужно: разные по смыслу секреты не должны быть взаимозаменяемы.

### 5.3 Идемпотентность по `update_id`

`update_id` уникален и монотонно растёт — это ключ доставки. `message_id` — ключ
сообщения, он не меняется при `edited_message`, поэтому дедуп по
`(chat_id, message_id)` смешивает «повтор» и «правку». Правильно: уникальный индекс
по `update_id` + отдельная обработка `edited_message`, которая обновляет текст и
помечает черновик к пересмотру, а не отбрасывается как дубль.

### 5.4 `offset` больше не нужен

`offset` существует только для `getUpdates`: подтверждением считается вызов со
следующим `offset`. С вебхуком `getUpdates` несовместим («not possible to get
updates via long polling while an outgoing Webhook is set»), хранить `offset` не
нужно — достаточно `update_id` для дедупа. Если бот когда-нибудь переедет обратно
на polling, `offset` придётся завести заново; в KV/DO его класть не нужно «на всякий
случай».

### 5.5 Состояние: KV, D1 или DO

- **KV** — не для очередей: запись в один ключ ~1/с, eventual consistency, нет
  атомарного «вставить, если нет». Годится для флагов и конфигурации.
- **D1** — норм для дедупа и для журнала доставок: `INSERT ... ON CONFLICT DO NOTHING`
  атомарен, SQL и индексы привычные. Free: 500 МБ, 50 запросов на инвокацию.
- **DO** — когда нужен порядок в рамках чата и собственные таймеры (`alarm()`).

Текущий Supabase остаётся источником истины для домена (черновики, ДЗ); D1/KV
имеют смысл только как инфраструктурный слой доставки, чтобы не гонять лишние
запросы в Supabase на каждом вебхуке.

### 5.6 CPU 10 мс и как это обойти

Workers Free: **10 мс CPU на HTTP-запрос**, 50 субзапросов, 100 000 запросов/день.
Workers Paid: 5 минут CPU (по умолчанию 30 с). Важно: время ожидания сети (`fetch`,
Supabase, Workers AI) в CPU **не** входит. Поэтому текущий синхронный путь не
падает по CPU — он падает по времени ответа. 10 мс реально тратятся на:

- `JSON.parse` тела до 256 КБ и регулярки классификатора — держать тело маленьким;
- сериализацию больших `raw_payload` — не хранить `chat`/`from` целиком без нужды;
- любой тяжёлый разбор перед ack.

Обход: в вебхуке оставить только проверку и `send()` (единицы миллисекунд CPU),
а разбор и ИИ вынести в Queue consumer — у него собственный бюджет CPU
(конфигурируется до 5 минут) и 15 минут wall time. `ctx.waitUntil()` — не замена
очереди: он продлевает жизнь максимум на 30 с после ответа и работает в том же
инвокации с тем же CPU-лимитом.

### 5.7 Логирование без персональных данных

Не логировать: текст сообщения, `caption`, `username`, `first_name`, `file_id`,
`chat.title`. Логировать: `request_id`, `update_id`, `chat_id` в виде хэша (или
только `telegram_chat_id` без привязки к людям — он и так в БД), `category`,
`confidence`, `provider`, `latency_ms`, код ошибки. Сейчас
`console.error("[telegram-ingest]", error)` (`02-ingest.ts:230`) может вынести в
логи ответ Supabase с телом сообщения — заменить на код + `request_id`. Плюс
проверить, что `ai_usage`/`ai_reason` не хранят исходный текст.

---

## 6. Что читать в первую очередь

1. Bot API, `setWebhook` — `secret_token`, `allowed_updates`, `drop_pending_updates`,
   `max_connections`: <https://core.telegram.org/bots/api#setwebhook>
2. Bots FAQ — почему `getUpdates` и вебхук несовместимы, `offset`, лимиты отправки
   (1/с в чат, 20/мин в группу, ~30/с на рассылку):
   <https://core.telegram.org/bots/faq>
3. Workers limits — CPU 10 мс / 30 с, отсутствие лимита wall time у HTTP, `waitUntil`
   30 с: <https://developers.cloudflare.com/workers/platform/limits/>

Дополнительно: Queues limits и цены
(<https://developers.cloudflare.com/queues/platform/limits/>,
<https://developers.cloudflare.com/queues/platform/pricing/>), Durable Objects limits
(<https://developers.cloudflare.com/durable-objects/platform/limits/>), D1 limits
(<https://developers.cloudflare.com/d1/platform/limits/>), KV limits
(<https://developers.cloudflare.com/kv/platform/limits/>).
