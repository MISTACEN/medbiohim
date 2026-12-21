# AI-провайдеры и модельные предложения для MEDBIOHIM OS

**Дата:** 2026-12-21. **Статус:** проектное распределение и план подключения; никакие новые аккаунты, ключи или production-провайдеры не созданы.

Связанная спецификация: [PDFMentor provider routing](https://github.com/MISTACEN/pdfmentor/blob/main/docs/22-provider-routing-and-offer-allocation.md). Сама OS должна показывать нативные точки входа и выбор профиля качества, а обработка документов должна пользоваться общим PDFMentor document/AI engine через Bridge.

## 1. Модель взаимодействия продуктов

- MEDBIOHIM OS показывает пользователю режимы Auto / Fast / Main / Advanced / BYOK/Local и сохраняет учебный контекст (предмет, тема, вопрос, слабая концепция, учебная цель).
- PDFMentor остаётся владельцем document pipeline и `AiGateway` для задач чтения/извлечения/разметки/объяснения материалов, с точными citation anchors.
- Не создавать в MEDBIOHIM второй OCR/anchor/document-tutor pipeline и отдельный набор конкурирующих provider credentials.
- Требуется расширить bridge contract: получение доступных model profiles/limits; запуск разрешённых задач с контекстом; возврат модели/стоимости/ошибок и цитатных результатов; явный egress/consent flag. В текущем Bridge v1.2 SSO, context, Document Bridge и Result Bridge частично реализованы, а Sync Bridge и единый публичный model-offer catalog не являются завершёнными возможностями.
- Для OS-only задач (например, AI-проверка тестового ответа без привязки к документу) использовать согласованный server-side provider-routing contract, а не хранить отдельные API keys в Next.js browser code. Владелец endpoint/обработки и точные границы Bridge должны быть определены до реализации.

## 2. Что должно видеть пользователь

| Профиль | Назначение | Пример поставщиков/моделей |
|---|---|---|
| **Auto** | Выбрать подходящую модель по задаче, quota, цене и политике передачи данных | Только активные/разрешённые registry entries |
| **Fast / Base** | Короткое объяснение, классификация, поиск ключевого фрагмента, простые вопросы | Gemini Flash-Lite, Qwen/GLM Flash из уже доступных аккаунтов |
| **Main** | Основной учебный тьютор, разбор ошибки, проверка ответа с источником | Munito DeepSeek V4.1 Flash, Klio DeepSeek/GLM после PoC |
| **Advanced** | Сложное reasoning, длинный материал, сопоставление нескольких источников | SubQ Savant 1.4 (Preview, 4M context), Corti/Multiverse только после benchmark и privacy review |
| **Voice** | Устный ответ, транскрипция, озвучка | Deepgram или Speechmatics для STT; ElevenLabs для TTS |
| **My API / Local** | Пользовательский BYOK или локальная модель | OpenAI-compatible endpoint, Ollama, LM Studio, vLLM |

В интерфейсе указывать понятную пользу и лимит, а по желанию раскрывать provider/model ID, остаток app quota, режим обработки изображений и куда отправляется текст. Не обещать все Advanced-модели каждому пользователю бесплатно: это ограниченный trial/offer, зависящий от действующих кредитов и условий.

## 3. Практическое распределение провайдеров для сайта

| Сервис | Использование в MEDBIOHIM OS/PDFMentor | Регистрация / доступ |
|---|---|---|
| [Keenable](https://keenable.ai/pricing) | Внешний поиск учебных источников, когда пользователь явно запускает Web Research; результаты сохраняются со ссылками/датами | Новый key по account audit; 100K free requests/month и academic program 100K credits/month |
| [Exa](https://exa.ai/pricing) | Semantic/deep search для поиска по внешней литературе и официальным источникам | Новый key; Starter $10 monthly credits + $10 bonus, no payment method |
| [Context.dev](https://www.context.dev/pricing) | Scrape/read публичных страниц в структурированный Markdown | Новый key; 1000 credits/month, no card |
| [Tabstack](https://tabstack.ai/pricing) | Альтернативный web extraction/research endpoint | P1; 10,000 free credits, no card; подключать только после сравнения с Context.dev |
| [Tavily](https://www.tavily.com/pricing) | Search fallback / student program | P1; 1000 credits/month, no card; не дублировать все вызовы Keenable/Exa |
| [Deepgram](https://deepgram.com/pricing) | Русская речь → текст, голосовой ввод и устные ответы | Новый account/key; $200 free credit no card; прогнать русскую медицинскую терминологию |
| [Speechmatics](https://www.speechmatics.com/pricing) | Сравнить multilingual and medical transcription (Oak 1) с Deepgram | Новый account/key; $100 free credits, no card; сравнить WER на аудиокорпусе |
| [ElevenLabs](https://elevenlabs.io/pricing) | Озвучка объяснений и голосового ответа | API key для продукта не подтверждён; free tier 10K credits/month; ChatGPT connector не равен проектному API-key |
| [Voyage AI](https://docs.voyageai.com/docs/faq) | Embeddings / reranking для семантического поиска в документах | Новый account; первые 200M tokens free; только public corpus benchmark до privacy approval |
| [Klio](https://klio.tech/docs/model-api) | Main-tier endpoint для DeepSeek V4.1 Flash/GLM-5.3 Flash | Новый account/key; $1 usage before card; prompts/outputs не хранит по docs. В PDFMentor сейчас нужен multi-provider registry expansion |
| **SubQ Savant 1.4** | Advanced long-context reasoning по многостраничному материалу | Account/key уже записан в Hermes registry; повторно не регистрировать; Preview, `store:false`, privacy gate. Промо «free until 13 Dec» уже прошло; current model page показывает Free input/output, но баланс $15 нужно проверить в account dashboard. |
| **Munito / Gemini / Zro / Groq / OpenRouter / TokenRouter / TokenHarbor / Coarena / Cloudflare** | Имеющиеся API endpoints для своих model profiles и fallback | Already present in stale provider inventory; перепроверить живые quotas before routing |
| [Corti](https://www.corti.ai/) | Экспериментальная модель для медицинско-ориентированных учебных ответов | P2; $5 promo/domain-email not independently verified. Не считать clinical authority; обязательные citations and methodical-source check |
| [Multiverse Computing](https://www.multiversecomputing.com/) | Альтернативные compressed GLM/Qwen endpoints для Advanced benchmark | P2; $10 bonus only after $10 top-up; выбрать EU region и изучить data processing |

## 4. Что не подключать как бесплатную website API

- **CCode:** бесплатный plan/launch offer работает только внутри CCode app. Внешний API требует Starter/Pro; не регистрировать с ожиданием бесплатного API.
- **OpenCode free:** CLI/free model access не является подтверждённым product API backend; оставить в личном toolset, не в пользовательском runtime.
- **PolyAI:** не использовать для русского core voice UX, пока не подтверждена поддержка русского языка.
- **Inception Mercury 3:** не обещать 100M free tokens, пока promo credit не подтверждён в кабинете.
- **Nscale, Baseten, Melious, RightNow, Oxylabs, Ghost Proxies:** только после проверки dashboard/условий; не считать заявленные небольшие promo суммы гарантированными бесплатными кредитами.
- **Daytona/InstaBox:** инструменты sandbox/QA, не пользовательские model providers; не раздавать их как генеративные модели.

## 5. Порядок включения в UI и backend

1. Реализовать provider/model offer catalog на сервере: provider, exact model ID, capabilities, input/output prices, context, modalities, quota, rate limits, region, retention, enabled state, verified_at.
2. Добавить multi-provider OpenAI-compatible registry: отдельный `adapter`/secret/model set на provider ID; проверить `handles(model)` и выбор конкретного adapter. Текущего одного generic `AI_*` config slot недостаточно для всех новых API.
3. Привязать provider profiles к задачам и capability (`text`, `vision`, `json_schema`, tool calls, embeddings, speech); не маршрутизировать embeddings/STT/TTS через обычный chat completion adapter.
4. UI MEDBIOHIM запрашивает доступные уровни через защищённый server-side endpoint и передаёт выбранный profile в общую платформенную маршрутизацию. Не передавать API keys в браузер и не добавлять `NEXT_PUBLIC_*`.
5. Отображать прозрачные usage caps и статус, без скрытого переключения на дорогую/менее приватную модель. На exhausted quota — сообщать о причине и разрешённом fallback.
6. Для document-aware requests передавать тот же `file/source version/page/anchor` контекст в PDFMentor; возвращать citations и usage metadata в MEDBIOHIM. Ссылки на фрагменты должны разрешаться к тому же документу и версии.

## 6. Приватность и доступность

- По архитектуре PDFMentor `DEFAULT_EGRESS_POLICY=ru_only` по умолчанию. Не включать зарубежные API через общий флаг для всех пользователей.
- EU hosting не эквивалентен размещению в РФ. Нужна отдельная проверка юрисдикции/оснований обработки/согласия/retention/deletion до отправки личных студенческих материалов.
- Для первых PoC использовать public/open educational corpus и тестовые вопросы. Не отправлять персональные документы, сканы зачёток, персональные медицинские данные или закрытые материалы без соответствующей проверки.
- Пользователь должен видеть, что текст/изображение отправляется внешнему provider/model. При необходимости должно быть отдельное согласие на remote AI.
- Встроенные базовые сценарии обучения и чтение оригинала не должны ломаться, если внешняя модель недоступна или promo quota закончилась.
- Production transfer через PDFMentor Bridge остаётся отдельно gated; этот каталог не включает secrets и не меняет конфигурацию `MENTOR_ENABLED`/content transfer.

## 7. Состояние аккаунтов

Сохранённый provider inventory Hermes датирован 14.12.2026 и должен считаться устаревающим snapshot: Munito, SubQ, Zro/MoonMath, TokenRouter, TokenHarbor×3, Gemini×2, Groq×2, OpenRouter×2, Coarena, Cloudflare, Fortytwo и несколько меньших endpoints уже встречались. Не создавать повторные аккаунты/ключи до проверки password manager, email/SSO, Hermes config/auth list и local FreeLLMAPI. Несколько keys у одного account не обязательно дают независимые quotas.

В этой сессии внешние accounts не создавались, email/phone/captcha не подтверждались и новые API keys не выпускались. В GitHub не записывать реальные secrets — только variable names/secret manager references.

## 8. Acceptance criteria

- Один и тот же benchmark corpus проходит на всех кандидатах с фиксированными prompts/температурой.
- По каждому provider есть real non-empty response, проверка JSON/tool call, rate limits и 2–4 parallel requests.
- Стоимость считается на реальные вход/выход; дневные/monthly quota учитываются отдельно от одного-time promo credits.
- В `ai_usage` фиксируются model/provider IDs, tokens, cost, latency, request_id, retries/fallback; private prompt/document body в telemetry не писать.
- Не менее одного ручного reviewer-а оценивает factuality/citations against the reference methodology; медицинский/учебный ответ без источника не получает статус verified.
- Новая модель включается в user-facing profile только после privacy and egress approval, quota budget, regression tests and rollback switch.

## Источники

Официальные страницы: [Keenable](https://keenable.ai/pricing), [Exa](https://exa.ai/pricing), [Context.dev](https://www.context.dev/pricing), [Tabstack](https://tabstack.ai/pricing), [Tavily](https://www.tavily.com/pricing), [Daytona](https://www.daytona.com/pricing), [Deepgram](https://deepgram.com/pricing), [Speechmatics](https://www.speechmatics.com/pricing), [Klio](https://klio.tech/docs/model-api), [SubQ](https://docs.subq.ai/using-the-api/models/), [CCode](https://ccode.si/docs/api), [Voyage](https://docs.voyageai.com/docs/faq), [ElevenLabs](https://elevenlabs.io/pricing).