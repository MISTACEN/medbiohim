# MEDBIOHIM — разведка структуры и живой сайт

Base commit (фиксировано в начале): **30841082** `refactor(diagnosticum): файлы снова в архитектурном бюджете`
Working copy: **чисто** (`git status --short` пусто).
Проверка живого сайта: `https://medbiohim.vercel.app/` + `/api/v1/health`.

---

## Как я понимаю структуру проекта

Это «две шкуры на одном API»:

1. **Фронтенд — Next.js (Vercel)**
   - `src/app/` — 95 страниц, каждая ≤200 строк (тонкая точка входа).
   - `src/components/<домен>/` — UI-компоненты домена.
   - `src/lib/api/<домен>.ts` — клиенты к `/api/v1`, пути только из `src/lib/endpoints.ts`.
   - `src/lib/endpoints.ts` — **единственное** место строк `/api/v1/*`.
   - `src/app/api/v1/[...path]/route.ts` — same-origin proxy: Next → Cloudflare Worker (Hono).
   - Есть вспомогательные серверные роуты вне `/api/v1`: `src/app/api/auth/*`, `src/app/api/chemistry/*`, `src/app/api/media/*`, `src/app/api/university/*`.

2. **Бэкенд — Cloudflare Worker `medbiohim-api` (Hono)**
   - `workers/api/src/index.ts` — монтирует `/api/v1`; неизвестные маршруты → 501 `ROUTE_NOT_IMPLEMENTED` (shadow fallback снят, ADR 0004).
   - `workers/api/src/routes/*.ts` — 82 барреля, многие разбиты на подкаталоги (`admin/`, `ai/`, `teacher/`, `tests/`, `lectures/`, `search/` и т.д.).
   - `workers/api/src/lib/` — кэш (Upstash Redis), ответы, Supabase-клиенты, caller-roles, request-body, timing, permissions, cloze/слайды и др.
   - `workers/api/src/middleware/` — auth, CORS, security headers.
   - `workers/api/src/jobs/` — фоновые задачи (удаление аккаунта, course-rollover, activity-prune, exam-agent).
   - `workers/api/test/` — 530 тестов воркера.

3. **Слои данных и инфраструктуры**
   - Supabase — каноническая source of truth (Postgres + Auth + RLS). `supabase/migrations/` — 18 миграций.
   - Upstash Redis — кэш списков + ephemeral state, fail-open.
   - Облачный файловый storage — B2 / Upstash Blob; медиа тренажёра/гистологии идут отдельным путём (публичный Drive index → public Upstash).
   - Telegram — отдельный bot Worker (`medbiohim-telegram`); ingest/digest/trainer-колбэки в основном воркере.

4. **Владение путями (кратко)**
   - Frontend: `src/app/**` (кроме `/api/v1` proxy), `src/components/**`, `src/lib/**`, `src/modules/**`.
   - Backend: `workers/api/src/**` (кроме Storage-путей), `src/app/api/**` серверные хендлеры кроме proxy.
   - Database: миграции, RLS, audits.
   - Storage: `lib/b2.ts`, `lib/redis.ts`, `routes/storage.ts`, `files.ts`, `trainer-atlas.ts`.
   - DevOps: proxy `src/app/api/v1/[...path]/route.ts`, wrangler, CI, деплой.
   - Shared surfaces: `src/shared/**`, `src/modules/subjects/registry.json`, реестры компонентов — один writer на цикл, контракт-стражи в тестах.

5. **Декомпозиция/дедупликация (сделано по ROADMAP/README)**
   - 40 страниц разнесены (0 сверх лимита 200 строк), 22 маршрута воркера разнесены (0 сверх 400), 2 модуля химии разнесены.
   - 6 групп дублей слиты: timing, escapeHtml, caller-roles, bodyJson, content-json, download.

---

## Удобство ориентирования

**Плюсы:**
- Есть живая карта (`PROJECT-MAP.md`), сводная структура (`PROJECT-STRUCTURE.md`), модель модулей (`docs/architecture/MODULE-ARCHITECTURE.md`), контракты (`API-CONTRACTS.md`), матрица владения (`AGENT-OWNERSHIP.md`), статус работы (`ROADMAP.md`, `README.md`).
- Единый реестр путей (`endpoints.ts`) вместо раз散ных строк `/api/v1/*` по коду.
- Единый формат ответа `{ok,data,requestId}` / `{ok:false,error,code,message,requestId}`.
- LOC-бюджеты + архитектурные fitness-тесты (`scripts/audit-loc.mjs`, `test/architecture-fitness.test.mjs`) — рост монолитов должен отлавливаться автоматически.
- Каждый большой файл воркера разбит по доменам с `_shared.ts` для хелперов — образец `routes/teacher/`, `routes/admin/`, `routes/ai/`, `routes/study-prep/`, `routes/tests/`, `routes/lectures/`, `routes/search/`.

**Минусы/шероховатости:**
- Есть legacy-зоны, которые по умолчанию нельзя трогать (`backend/**`, `integrations/cloudflare-api/**`, `integrations/telegram-bot/**`, `deploy/**`) — хорошая дисциплина, но нужно помнить, где граница.
- «Shared»-зона (`src/shared/`) пока маленькая (file-engine, permissions); большая часть «общего» пока размазана по `src/lib/`, `src/lib/api/**`, `workers/api/src/lib/**` — это нормально для текущего этапа, но может давать модуль «где живёт этот хелпер?».
- Реестр модулей платформы целиком (subjects/tests/lectures/…) есть только для подмодулей предметов (`src/modules/subjects/registry.json` — сейчас только chemistry). Для остальных доменов навигация идёт по папкам/файлам, а не по единому реестру.
- Учебный контент живёт в нескольких местах: кафедральные лекции в БД, авторские — в `site_content`, архивные конспекты — в `public/content/portals/*.json`, поиск — по отдельному индексу. Это осознанно и описано в `LECTURES-MAP.md`, но формирует «три независимых хранилища», которые нужно держать в голове.
- То, что в README/PROJECT-STRUCTURE показано как «всё ≤ лимита / 0 сверх», в дереве still has большие страницы в ряде мест (см. «схожие места / разхождения» ниже).

---

## Схожие места, которые могут быть слиты, но сейчас раздельно (кандидаты, не правки)

Это не доказательство, что их надо сливать — просто observation where duplicate concepts / overlapping registries / similar shapes live separately.

### 1. Поиск лекций — три источника, три поверхности (осознанно, но пересекаются в глазах студента)
- `GET /lectures` — кафедральные/опубликованные из `histology_lectures`.
- Вкладка «Портал» на странице предмета — архивные JSON (`public/content/portals/lectures-*.json`).
- `/search` — полнотекстовый поиск только по архивному индексу `public/content/lectures-search-index.json`.

**Где может быть шероховатость:** студент ищет тему и видит её одновременно в `/lectures` и в архивной вкладке, но поиск их не объединяет. В `LECTURES-MAP.md` это задокументировано (0 точных дублей названий в статическом срезе, но тематические пересечения: цитология, эмбриология). Это не баг, а design-решение; «слить» можно было бы только на уровне UX/поиска, а не перенося данные.

### 2. Два API-клиента «похожих вещей»: `src/lib/api/` + отдельные `*api.ts` ฮอโดы
- Доменные клиенты: `src/lib/api/subjects.ts`, `tests.ts`, schedule.ts, homeworks.ts, content.ts, teacher.ts, admin.ts, files.ts, workshop.ts, myLectures.ts, myQuestions.ts, myTools.ts, community.ts, staff.ts, access.ts, auth.ts, misc.ts, ai.ts, srs.ts.
- Отдельный транспорт/кэш: `src/lib/api/client.ts`, `cache.ts`, `types.ts`.
- Но часть функций/хуков/загрузчиков живет в пакетных файлах: `src/lib/subject-plan-static.ts`, `src/lib/subjectCategories.ts`, `src/lib/topic-tests.ts`, `src/lib/navigation.ts`, `src/lib/home-layout.ts`, `src/lib/content-api.ts`, `src/lib/diagnosticum-api.ts`, `src/lib/mentor-sso.ts`, `src/lib/library.ts`, `src/lib/libraryFiles.ts`, `src/lib/libraryExternal.ts`, `src/lib/physiologyContent.ts`, `src/lib/histologyAtlas.ts`, `src/lib/histologyOrder.ts`, `src/lib/lectureBlocks.ts`, `src/lib/lectureProgress.ts`, `src/lib/seo.ts`, `src/lib/now-parts.ts` и др.

**Где может быть шероховатость:** иногда не сразу видно, 무엇은 «API-клиент», 무엇은 «утилита/модель/рендер», 무엇은 «контент». Это скорее вопрос схематизации, чем честный дубль — но навигация «гдеlive загрузка предмета/темы/лекции» может требовать переключения между `lib/api`, `lib`, `components/`, `modules/`.

### 3. Два места «реестра/типов вопросов/ответов»: клиентский реестр + серверное описание
- Клиент: `src/components/questions/` (в т.ч. `optionOrder.ts`), типы/грейдеры по домену.
- Сервер: `workers/api/src/routes/tests/` (shared.ts: `testQuestionFingerprint`, `normalizeChemistryItem`, `safeAttempt`), типы маршрутов.

**Где может быть шероховатость:** формат вопроса, перемешивание вариантов, грейдинг — живут в обоих слоях и должны согласовываться. Текущая архитектура это делает явно (общий контракт), но это именно **два места**, которые нужно держать в синхронизации; одна ошибка в формате вопроса может проявляться и в `normalizeChemistryItem`, и в клиентском рендере.

### 4. Реестр подмодулей «chemistry» и старые пути химии
- `src/modules/subjects/registry.json` — реестр подмодулей (ADR-0001). Химия сейчас единственный submodule.
- Старые URL `/chemistry/*` должны редиректиться на `/subjects/<slug>/chemistry/*`.

**Где может быть шероховатость:** есть еще `src/lib/elements.ts`, `src/lib/collation.ts`, химические данные в `src/lib/chemistry/**` и `src/lib/api/chemistry` proxy. Это не дубли, но 여러 точек входа в «химию» — нормально для предмета, но требует понимать, что часть этого — модель предмета, часть — модуль химии, часть — отдельные серверные роуты.

### 5. Два «админских реестра»: админ-консоль vs админ-маршруты vs админ-пробы
- `src/app/admin/*` — 26 страниц.
- `workers/api/src/routes/admin/` — домены админки на сервере.
- `src/lib/api/admin.ts` — клиент админки.
- `src/lib/endpoints.ts` — `admin.*` endpoint-билдеры.
- `workers/api/src/lib/permissions.ts` — capabilities/роли; `workers/api/src/routes/admin/shared.ts` — общие хелперы админки.

**Где может быть шероховатость:** админ-панель — самый пересекающий слои блок (UI, client, server routes, permissions, audits). Это правильно для платформы, но именно здесь «слить» можно было бы на уровне общего реестра сущностей/прав, а не на уровне кода — сейчас их несколько (permissions, access, admin, roles, teacher-вид на тесты и т.п.).

### 6. Два «доступа»: section access (Access Control) vs roles/capabilities vs teacher scope
- `GET /access/my-modules`, `GET /access/admin/modules`, grants, audit — централизованный раздел access.
- `workers/api/src/lib/permissions.ts` — роли + capabilities.
- `teacherBlock()`, `studentOnly()`, `authorOnly()`, `gatedModule()` в `index.ts` — окружение маршрутов.

**Где может быть шероховатость:** это не дубли, но **несколько осей** одного Concern: доступ к разделу, роли, capability, область учителя, владение контентом (created_by/owner), RLS. В коде они разделены осознанно, но при анализе «кто может видеть/делать что» приходится собирать из нескольких мест.

### 7. Очищенные дубли, но «параллельные» библиотеки в истории
- `components/chem` удален, `components/chemistry` переехал в модуль химии.
- `LectureRenderer` / `ChemRichText` — единый рендер у автора и студента.
- `downloadBlob` — общий хелпер вместо 4 копий.

Это уже **слито**. Остается вопрос: где хранится канон контента для предмета — модель в `src/lib/chemistry/**`, модуль в `src/modules/subjects/submodules/chemistry/**`, серверные ответы в `workers/api/src/routes/chemistry.ts`/и-history. Это правильное разделение, но добавляет «слоёный» характер проекта.

---

## Общее «всякое такое» — что всё равно стоит держать в голове при работе

- Есть отдельный legacy-бот-воркер и ingest/digest-маршруты в основном; телеграм-вход/привязка отдельная история.
- PdfMentor bridge — отдельная интеграция только по HTTP (`/api/v1/mentor/*`), с HMAC и одноразовым кодом; в MEDBIOHIM не дублировать редактор/просмотрщик/каталог препаратов.
- Фоновые задачи (`jobs/`) — account-deletion, course-rollover, activity-prune, exam-agent — часть runtime’а, а не просто утилиты.
- Proxy-роуты Next вне `/api/v1` (chemistry, media, university) существуют и живут по своим правилам, их нельзя воспринимать как часть Hono.
- Кэш на фронтенде (память + sessionStorage, 60c) и кэш на бэкенде (Upstash Redis, TTL + stale-while-revalidate) — разные слои, разные политики, оба fail-open.
- Archive/JSON для лекций — часть контента, но не в БД и не в `/lectures`; поиск идёт только по архиву.
- Крупные страницы/роуты всё ещё есть (например, tutor 561, teacher 556, admin/teachers 533 — см. очередь в ROADMAP), хотя основной LOC-аудит пока 0 сверх лимита.

---

## Проверка живого сайта (не login, только публичные срезы)

1. **`GET /api/v1/health`** — 200, `ok: true`.
   ```
   data.status: "ok"
   data.service: "medbiohim-api"
   data.revision: "2026-11-26-split"
   data.mode: "production"
   data.env: "production"
   data.time: "2026-11-26T10:56:15.606Z"
   data.supabaseConfigured: true
   data.redisConfigured: true
   data.openaiConfigured: false
   data.cloudflareAiConfigured: true
   data.cloudflareAiModel: "@cf/meta/llama-3.1-8b-instruct-fp8"
   data.gigachatConfigured: true
   data.gigachatTransport: "direct"
   data.telegramIngestConfigured: true
   data.telegramIngestVerifier: "bot"
   ```
   Заголовки: `X-Mbh-Api-Source: cloudflare`, `X-Medbiohim-Api-Mode: cloudflare-only`, `X-Medbiohim-Build: 30841082db036b94374a23edfb3d447299f82e18`, `x-medbiohim-proxy: cloudflare-only`, `cache-control: private, no-store`.

2. **Главная страница** — сайт отдает HTML (рендер на Vercel), Next.js-пространство, приветственная/навигационная часть, рекомендованные/стартовые элементы. Конкретные блоки не детализировал в этот раз (см. ограничение ниже).

3. **Страницы предмета** — `/subjects/histology` рендерится: навигация, хлебные крошки, разделы, план, контрольные/подготовка, «(53 препарата)».

4. **Страница тестов** — `/tests`: банки вопросов, фильтры (Все/База/Понимание/Применение), разделы, поиск, назначенное тестирование.

5. **Сетевые каналы на `/tests`** (зафиксированы в предыдущей проверке того же открытого preview-окна):
   - `GET /api/v1/auth/me`
   - `GET /api/v1/access/my-modules`
   - `GET /api/v1/storage/avatar/<userId>`
   - повтор `my-modules`
   - RSC-запросы для `/tests?_rsc=...`

6. **Каноничный URL:** `https://medbiohim.vercel.app/` (в т.ч. `/tests` → `https://medbiohim.vercel.app/tests`).

**Что не проверено (и 의도енно не трогалось):**
- Полноценный логин/сессия (нет локальной сессии; создание аккаунта в production без разрешения нельзя).
- Более тщательная клик-проба по экранам (без явного просьбы — без открытия полного браузера).
- Свежие данные банков/лекций из живой БД (нет ключей; code-срез — это намерение, а не состояние).
- Мобильный/доступность/скорость каждого экрана — не погонялся.

---

## Итог коротко

Структура — в целом «две шкуры (Next.js фронтенд + Hono-воркер) + Supabase/Redis/storage», с явным реестром путей, явным контрактом ответов, разбиением монолитов по доменам и LOC-бюджетами. Ориентироваться можно, но проект многослойный: учебный контент живёт в нескольких хранилищах, «общее» размазано по `lib/` и `workers/api/src/lib/`, а админ-панель и вопросы/тесты пересекают многие слои.

Если коротко про «схожие места, которые можно было бы слить»: честных дублей кода сейчас мало (6 групп уже слиты), но есть несколько мест **пересечения концепций**, а не кода:
- лекции: БД-каталог ↔ архивный JSON ↔ поиск по архиву (уже задокументировано в `LECTURES-MAP.md`);
- реестры/типы вопросов: клиентский реестр/грейдер ↔ серверное нормализование/грейдинг;
- админ/доступ/роли: несколько осей одного Concern (разделы, роли, capability, область учителя, владение);
- химия: модель предмета + модуль химии + серверные роуты + старые URL/редиректы.

Это не баги, а точки, которые стоит держать на острие при любых правках «схожего» поведения, потому что они живут в разных слоях.

Если нужно, могу детализировать один из кандидатов (например, как именно сейчас разведены клиентский и серверный грейдинг вопросов, или как именно живёт archive-поиск лекций и где лежат наборы) — с путями и цитатами из кода.

---

## Дополнение: живая проверка маршрутов + кандидаты на слияние с точными путями (2026-11-26)

Base: `30841082` (рабочая копия чистая, не считая этого файла).

### 1. Живой сайт: что реально проверено

Прогон в браузере по `https://medbiohim.vercel.app/`, без изменяющих действий.

| Маршрут | Что получилось | Консоль / сеть |
|---|---|---|
| `/` | рендерится | 200, ошибок нет |
| `/subjects` | каталог, 51 ссылка, фильтры курса/семестра | все `/api/v1/*` → 200 |
| `/subjects/histology?tab=trainers` | страница предмета, вкладки (План/Тесты/Материалы/Практика/Порталы/Экзамен/Прогресс/Тренажёры) | 200, ошибок нет |
| `/tests` | «Тесты и банки вопросов», назначания преподавателя | `/curriculum-map`, `/tests/assignments`, `/my/attempts`, `/tests/recommended` → 200 |
| `/lectures` | 3 модуля (histology / organic_chemistry / physiology), ссылки `/lectures/hist-00-…` | `GET /api/v1/lectures` → 200 |
| `/lectures/hist-00-gistotekhnika` | лекция целиком, 22.7k символов, 7 картинок, 0 битых | **23 запроса `/api/v1/*`**, 55 ресурсов, ~382 KB, DCL 398 ms, load 764 ms |
| `/chemistry` | редирект на `/subjects/chemistry_organic_physical?tab=chem` | — |
| `/chemistry/balance` | редирект на `?tab=chem&section=reactions` | — |
| `/schedule` | расписание группы МБХ 201, «supabase · 344 занятий за семестр» | `/schedule`, `/planner` → 200 |
| `/search` | форма + подсказки; запрос «митохондрия» → «Найдено: 12» | `/search/suggest` и `/search?q=…&limit=30` → 200, плюс `GET /content/lectures-search-index.json` |
| `/study` | план/отработки/лига/карточки | **25 запросов `/api/v1/*`**, дубли: `/assignments` ×3, `/academic/state` ×2, `/access/my-modules` ×2 |
| `/admin` | под текущей сессией браузера открывается CMS (значит, сессия — админская) | `/admin/users`, `/admin/overview` → 200 |

Функциональная проба (вне «просто открыть»):
- Калькулятор химии: `KMnO4 + HCl -> KCl + MnCl2 + H2O + Cl2` → `2 KMnO4 + 16 HCl -> 2 KCl + 2 MnCl2 + 8 H2O + 5 Cl2` + таблица сверки атомов (Cl 16/16, H 16/16, K 2/2, Mn 2/2, O 8/8). Работает.
- Пустая отправка формы → «Введите уравнение реакции». Валидация работает, но сообщение не сбрасывается, пока пользователь печатает.

Внешняя зависимость на живой лекции: `https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.min.js` — схемы лекций грузятся со стороннего CDN.

### 2. Найденный живой баг: несуществующий предмет = вечный скелетон

Воспроизведение: `/subjects/no-such-subject-xyz` → `GET /api/v1/subjects/no-such-subject-xyz` отвечает **404**, в консоли `Failed to load resource: 404`, а в `main` остаются только хлебные крошки («Главная / Предметы / no such subject xyz») и скелетон. Сообщения «предмет не найден» нет, состояние загрузки не завершается.

Причина (по коду):
- `src/components/subjects/useSubjectPage.ts:145-146` — `const loading = coreLoading || !coreLoad?.ready;`
- `src/app/subjects/[id]/page.tsx:39,53` — сначала `if (page.loading) return <скелетон>`, и только потом `if (page.error && !page.subject) return <карточка ошибки>`.
- `src/components/subjects/subject-loaders.ts:77` — при 404 без каталожного попадания бросает `throw new Error(describeApiError(r.error))`.
- `src/hooks/useApiRequest.ts` на ошибке делает `data = null, error = msg, loading = false`.

Итог: `coreLoad` остаётся `null` → `!coreLoad?.ready === true` → `loading` навсегда `true` → ветка с ошибкой недостижима. Лечится либо `loading = coreLoading` + отдельное «пусто», либо порядком проверок в странице.

### 3. Кандидаты на слияние — уже с точными путями

**(а) `callerRoles` живёт в четырёх местах и делает одно и то же.**
Один и тот же запрос `user_roles(roles(code))` c `limit(25)`, одна и та же нормализация кодов:
- `workers/api/src/lib/permissions.ts:88` — `callerRoles` (фильтрует только известные роли)
- `workers/api/src/lib/caller-roles.ts:6` — `getCallerRoles`
- `workers/api/src/routes/homework/shared.ts:7` — локальная копия
- `workers/api/src/routes/submissions.ts:45` — приватная копия
Плюс ре-экспорт-шимы: `routes/admin-schedule/shared.ts:4`, `routes/labs/shared.ts:5`.
Это самый «дешёвый» реальный дубль: одна функция, 4 реализации, ~30 файлов-потребителей. Слить в `lib/permissions.ts`, шимы оставить на время перехода.

**(б) Двойной источник истины у учебных планов.**
`src/lib/subject-plan-static.ts` держит `SUBJECT_STATIC_PLANS` (6 slug → JSON в `public/content`) и тут же `DB_FIRST_PLAN_SLUGS` — и в нём перечислены **все те же 6** слагов. То есть статический JSON уже везде только фолбэк, но продолжает поддерживаться: `public/content` — 284 файла, 19 MB, из них планы `chem/plan-*.json`, `histology/plan-*.json`, `physiology/plan-*.json`. Либо убрать статику, либо оставить её как явный «оффлайн-снимок» с датой — сейчас это неявно.

**(в) Два поиска по разным корпусам.**
`/api/v1/search` (воркер) и клиентский `src/components/search/model.ts`, который тянет `public/content/lectures-search-index.json` напрямую. Пользователь видит один экран «Поиск», но под ним две разные машины: серверный поиск и клиентский архивный индекс. Это осознанно (архивные конспекты вне БД), но интерфейс об этом не сообщает.

**(г) Шесть URL-алиасов химии + один тренажёров.**
`src/app/chemistry/page.tsx`, `chemistry/balance`, `chemistry/elements`, `chemistry/lab`, `chemistry/practice`, `chemistry/tools` — каждый файл целиком `redirect(...)` на секцию страницы предмета; `src/app/trainers/page.tsx` — редирект на `/subjects/histology?tab=trainers`. Это не дубли логики, а совместимость со старыми ссылками; держать, но стоит собрать в один список, чтобы не плодить седьмой.

**(д) Дубли сетевых запросов на одной странице.**
`/study` делает `/api/v1/assignments` три раза, `/academic/state` два, `/access/my-modules` два. Причина — несколько независимых хуков на одни данные: `src/lib/study/agenda.ts`, `src/components/learning/StudySection.tsx`, `src/components/study/useStudyHub.ts`, `src/components/study/PrepPlan.tsx`, `src/components/study/WeakTopics.tsx`. API отдаёт `cache-control: private, no-store`, поэтому браузер не схлопывает повторы. Кандидат на один общий кэш/контекст уровня страницы.

**(е) Мелочь, но видно на живом:**
хлебные крошки показывают сырой слаг — «Предметы / chemistry_organic_physical», тогда как заголовок страницы «Органическая и физическая химия».

### 4. Лог найденных проблем

Все дефекты с воспроизведением, доказательствами и гипотезами причин — в отдельном файле
[LOGS-PROBLEMS-2026-11-26.md](LOGS-PROBLEMS-2026-11-26.md) (P-01…P-17).

### 5. Что по-прежнему не проверено

- Сценарии записи: старт попытки теста, оценка, загрузка файла, создание/правка контента — сознательно не трогал (это запись в production).
- Логин/логаут и поведение под другой ролью: в браузере оказалась активная админская сессия, я работал только на чтение.
- Мобильная вёрстка, доступность, Lighthouse — не запускал.
