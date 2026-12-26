# ИИ: настройка провайдеров

Короткая инструкция по ИИ-провайдерам MEDBIOHIM: что уже включено, как это
проверить и как добавить недостающее. Относится к воркеру `medbiohim-api`
(канон API); фронтенд и прокси на Vercel ходят к нему через `/api/v1/*`.

## Провайдер — ключ — функции — модель

| Провайдер | Ключ (env) | Что даёт | Дефолтная модель |
| --- | --- | --- | --- |
| Workers AI | не нужен (биндинг `AI`) | последний фолбэк тьютора, проверка ответов | `@cf/meta/llama-3.1-8b-instruct-fp8` |
| Groq | `GROQ_API_KEY` | тьютор (основной), аудио→текст (Whisper) | `openai/gpt-oss-20b` |
| GigaChat | `GIGACHAT_CREDENTIALS` или `GIGACHAT_ACCESS_TOKEN` | тьютор в контуре РФ | `GigaChat` (в `/ai/providers` показывается `GigaChat-2-Max`) |
| Gemini | `GEMINI_API_KEY` (+ прокси в RU) | тьютор, фото→текст, проверка свободного ответа | `gemini-3.5-flash-lite` |
| OpenAI | `OPENAI_API_KEY` | тьютор, база для «своей модели» | `gpt-4.1-mini` |
| Mistral | `MISTRAL_API_KEY` | тьютор | `mistral-small-latest` |
| OpenRouter | `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` | тьютор через шлюз к сотням моделей | `openrouter/auto` |

Каталог моделей для выбора в тьюторе — `PROVIDER_MODELS` в
`workers/api/src/lib/legacy-ports/ai-chat.js`. Он **статический** и быстро
протухает, поэтому:

- живой список (`GET /models` провайдера, кэш Redis 6 часов) **подменяет**
  статический, когда провайдер ответил;
- модель из env провайдера тоже валидна, даже если её нет в каталоге;
- неизвестная/снятая модель из запроса не роняет ответ: `resolveProviderModel`
  возвращает `null`, и берётся env-дефолт провайдера.

Из каталога убраны имена, которые уже не отвечают (проверено живыми запросами,
декабрь 2026): `gemini-2.0-flash`, `gemini-2.5-flash`,
`anthropic/claude-3.5-haiku`, `llama-3.3-70b-versatile`, `llama-3.1-8b-instant`.

## Как включить провайдера

Проверка и включение — одним инструментом: `node tools/ai/check_providers.mjs`.
Он читает `.env.local`, затем `workers/api/.dev.vars` (перекрывает), затем
`process.env`; значения секретов не печатает. Матрица и причины недоступности
строятся той же функцией `getAiProviderStatus`, что отдаёт
`GET /api/v1/ai/providers`, поэтому совпадают с продакшеном дословно.

```bash
node tools/ai/check_providers.mjs            # матрица, живые пробы, команды
node tools/ai/check_providers.mjs --json     # машинный вывод
node tools/ai/check_providers.mjs --strict   # exit 1, если фича без провайдера
node tools/ai/check_providers.mjs --no-live  # без сетевых проб (офлайн/CI)
node tools/ai/check_providers.mjs --env-only # только process.env
node tools/ai/check_providers.mjs --provider=gigachat  # живой OAuth одного провайдера
```

Живая проверка идёт по модели, а не по ключу целиком:

- **Gemini** — `GET /v1beta/models` **и** пробный `generateContent` («2+2?», 1 токен).
  Каталог перечисляет и модели, которые этому ключу уже отдают 404
  «no longer available to new users», поэтому 404 → «модель недоступна этому ключу»,
  503 → «перегружена, попробуйте позже», 200 → «работает».
- **OpenRouter** — `GET /api/v1/models` и дешёвый `chat/completions`:
  `402 Payment Required` = на аккаунте нет средств, провайдер нерабочий.
- **Groq** — `GET /openai/v1/models`: сверка `GROQ_MODEL` с живым каталогом
  (Groq удаляет старые модели, статический список протухает).
- **GigaChat** — живой OAuth на `ngw.devices.sberbank.ru:9443/api/v2/oauth`
  (`Basic` = `GIGACHAT_CREDENTIALS`), при TLS/сетевой ошибке — повтор через
  прокси Layero (`/oauth`). Печатается только вердикт и срок токена; сам токен
  и секреты не выводятся никогда. Подробно — раздел «GigaChat через Layero».

### Фото → текст (vision/OCR)

Порядок фолбэка в `workers/api/src/routes/ai/helpers/media.ts`: **Gemini →
OpenRouter → OCR-шлюз**. Gemini читает картинку сам (проверено живым запросом),
поэтому он первый.

- `GEMINI_VISION_MODEL` — модель для фото, дефолт `gemini-3.5-flash-lite`.
  Снятая модель не блокирует распознавание: пробуются `gemini-3.5-flash-lite`,
  `gemini-3.6-flash`, `gemini-flash-latest`.
- `OPENROUTER_VISION_MODEL` — **необязательный** фолбэк: нужны и ключ, и
  кредиты. Без модели путь выключен; при `402` причина называется прямо
  («на аккаунте нет средств»), а не выдаётся за таймаут.
- Если не сработало ничего, ручка отвечает `503 VISION_FAILED` с русским
  текстом: какая модель и с каким HTTP-кодом отказала и какой env проверить.
  Раньше отказ провайдера тонул в общем таймауте.

### Порядок включения

1. Ключ — секретом воркера `medbiohim-api` (значение вводится в prompt wrangler,
   в истории команд и в репозитории его быть не должно):

   ```bash
   wrangler secret put GROQ_API_KEY --name medbiohim-api
   wrangler secret put MISTRAL_API_KEY --name medbiohim-api
   wrangler secret put OPENAI_API_KEY --name medbiohim-api
   wrangler secret put GIGACHAT_CREDENTIALS --name medbiohim-api
   wrangler secret put OPENROUTER_API_KEY --name medbiohim-api
   ```

2. Модель. Это не секрет, но воркер читает её тем же биндингом:

   ```bash
   wrangler secret put GEMINI_MODEL --name medbiohim-api
   wrangler secret put OPENROUTER_MODEL --name medbiohim-api
   wrangler secret put GROQ_MODEL --name medbiohim-api
   wrangler secret put GEMINI_VISION_MODEL --name medbiohim-api   # gemini-3.5-flash-lite
   ```

   **OpenRouter с нулевым балансом не работает вообще**: `402 Payment Required`
   = «нет средств», ни одна модель не ответит. После такого ответа провайдер
   помечается недоступным на час и уходит из цепочки тьютора; `available: false`
   с причиной видно в `/ai/providers`. Флаг `OPENROUTER_BILLING_BLOCKED=1`
   глушит провайдера сразу, `0` — снимает блокировку, не дожидаясь часа.

   **OpenRouter без `OPENROUTER_MODEL` не включается**: `getAiProviderStatus`
   требует ключ и модель одновременно, иначе `/ai/providers` провайдера не
   предложит (хотя генерация ушла бы с фолбэком `openrouter/auto`).

3. Gemini из региона RU — только через Vercel-прокси
   `src/app/api/ai/gemini/route.ts`. Прокси держит ключ на Vercel, воркер
   ходит к нему по общему секрету (заголовок Authorization: Bearer):

   ```bash
   vercel env add GEMINI_API_KEY production
   vercel env add GEMINI_VERCEL_PROXY_SECRET production

   wrangler secret put GEMINI_VERCEL_PROXY_SECRET --name medbiohim-api   # то же значение
   wrangler secret put GEMINI_VERCEL_PROXY_URL --name medbiohim-api      # https://medbiohim.vercel.app/api/ai/gemini
   ```

   Без пары `GEMINI_VERCEL_PROXY_URL` + `GEMINI_VERCEL_PROXY_SECRET` при
   `AI_BACKEND_REGION=ru` Gemini честно помечается недоступным с причиной
   «Gemini недоступен из региона backend (RU) без настроенного регионального прокси.»

   Оговорка по факту: пара включает Gemini в статусе и в `/ai/providers`, но
   сами вызовы воркера пока идут в Google напрямую — это известный дефект P-189
   (`docs/LOGS-PROBLEMS-2026-11-26.md`). В регионе, где Google не отвечает,
   тьютор уйдёт на другого провайдера, а маршрут прокси нужно доводить
   отдельной задачей.

4. Проверка после изменений: `node tools/ai/check_providers.mjs --strict` —
   exit 1, если хоть одна фича (тьютор, фото→текст, аудио→текст, OCR-шлюз)
   осталась без провайдера. Для продакшена то же видно в админском
   `GET /api/v1/ai/diagnostics`.

## GigaChat через Layero

Порядок включения — от кабинета Сбера до проверки одной командой. Прокси нужен
только если Cloudflare не видит Сбер напрямую (TLS/сеть); прямой канал остаётся
основным.

1. **Credentials в личном кабинете Сбера.** В кабинете GigaChat for Business
   создайте приложение и скопируйте готовое значение `Client Secret` (это уже
   base64 от `client_id:client_secret`). Ни client_id, ни secret по отдельности
   воркеру не нужны.

2. **Прокси на Layero.** Отдельное мини-приложение
   [`integrations/layero-gigachat`](../integrations/layero-gigachat/README.md)
   (маршруты `/oauth`, `/chat/completions`; контракт —
   [DEPLOY-LAYERO.md](DEPLOY-LAYERO.md), раздел C1). Прокси не хранит ключи:
   Basic-заголовок приходит от воркера. TLS проверяется по CA НУЦ Минцифры
   (`NODE_EXTRA_CA_CERTS=.../certs/russiantrustedca.pem`). Деплой и проверка —
   по чек-листу там же.

3. **Секреты воркера** (`medbiohim-api`). Значения вводятся в prompt wrangler и
   в репозиторий не попадают:

   ```bash
   wrangler secret put GIGACHAT_CREDENTIALS --name medbiohim-api      # base64 client_id:client_secret
   wrangler secret put GIGACHAT_FALLBACK_BASE_URL --name medbiohim-api # https://medbiohim-gigachat.layero.app/gigachat
   wrangler secret put GIGACHAT_RELAY_SECRET --name medbiohim-api      # общий секрет прокси
   wrangler secret put GIGACHAT_SCOPE --name medbiohim-api             # GIGACHAT_API_PERS
   ```

   **Порядок транспортов:** если `GIGACHAT_FALLBACK_BASE_URL` задан, воркер идёт
   сначала в прокси (`{BASE}/oauth`, `{BASE}/chat/completions`, заголовки
   `x-relay-secret` и `x-medbiohim-internal`), и только при недоступности прокси —
   напрямую в Сбер. Сам прокси на Layero ходит в Сбер с CA НУЦ Минцифры; воркер
   из Cloudflare напрямую к Сберу не проходит (цепочка недоверенная).

   `GIGACHAT_FALLBACK_BASE_URL` без `GIGACHAT_RELAY_SECRET` прокси не пустит,
   поэтому задаются парой. Базой годится и корень приложения
   (`https://<app>.layero.app`), и путь с суффиксом
   (`https://<app>.layero.app/gigachat`) — алиасы есть у обоих. Живость прокси
   проверяется без ключей: `curl -s https://<app>.layero.app/health` → `{"ok":true}`.
   Прокси ходит в Сбер с CA НУЦ Минцифры (`NODE_EXTRA_CA_CERTS`), иначе TLS
   сорвётся уже на Layero. `GIGACHAT_SCOPE` по умолчанию и так
   `GIGACHAT_API_PERS` — задавать явно стоит, если приложение выдано под другой
   scope (например, `GIGACHAT_API_B2B`).

4. **Проверка одной командой:**

   ```bash
   node tools/ai/check_providers.mjs --provider=gigachat
   ```

   Скрипт делает настоящий OAuth-запрос и печатает вердикт. Три типичных
   состояния:

   | Что видно | Что значит |
   | --- | --- |
   | `не настроен: ни один из GIGACHAT_CREDENTIALS … не задан` | ключа нет: шаг 3 не выполнен (или запускаете без env) |
   | `Сбер недоступен напрямую — TLS: SELF_SIGNED_CERT_IN_CHAIN; нужен прокси Layero` | ключ есть, но сеть/сертификаты Cloudflare не пускают к Сберу: нужны шаги 2–3 (`GIGACHAT_FALLBACK_BASE_URL` + `GIGACHAT_RELAY_SECRET`) |
   | `токен получен, срок 29 мин` или `токен получен через прокси Layero, срок 29 мин` | всё работает: OAuth отвечает, воркер получит токен тем же путём |

   Отдельным строками разбираются отказы: `401` — неверные
   `GIGACHAT_CREDENTIALS` (перевыпустить в кабинете), `402` — пакет токенов не
   оплачен/закончился, `429` — превышен лимит (повторить позже; воркер такой
   ответ не ретраит), `403` — проверьте `GIGACHAT_SCOPE`.

После проверки статус виден и на сайте: админка → «ИИ-провайдеры» →
`GigaChat (Сбер)`, кнопка «Проверить сейчас» дергает
`GET /api/v1/ai/diagnostics` и показывает ту же причину отказа.
