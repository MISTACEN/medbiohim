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
`integrations/cloudflare-api/src/ai-chat.js`. Он **статический** и быстро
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
