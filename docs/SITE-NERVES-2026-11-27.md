# Анатомия MEDBIOHIM: позвоночник и нервные ветви (2026-11-27)

Карта сайта в анатомической метафоре: сначала **позвоночник** — то, без чего не работает
ничего, потом **корешки и нервы** — ветви, которые питают конкретные экраны, потом
**вегетативная система** — то, что работает без пользователя. В конце — «клиническая
карта»: какой нерв повредить, чтобы получить конкретный симптом, уже встречавшийся в
аудите (`docs/LOGS-PROBLEMS-2026-11-26.md`).

Метафора не украшение: она задаёт правило чтения. Позвоночник — единственный, трогать
его нельзя без плана; нервы можно перерезать по одному, и сайт останется живым, потеряв
одну функцию; вегетатика ломается тихо, её никто не замечает до утра.

Все числа — из текущего дерева (`HEAD ac97f0f0`) и живой проверки 27.11.2026.

**Источники:** `docs/LOGS-PROBLEMS-2026-11-26.md` (200 находок, каждая привязана к
нерву), `docs/CONSOLIDATED-STATE-2026-11-27.md` (состояние и волны правок).

---

## 1. Позвоночник: пять сегментов

Сайт — не набор страниц, а одна линия передачи сигнала. Пять сегментов, каждый со своим
файлом-позвонком:

| Сегмент | Позвонок (файл) | Что делает | Симптом при повреждении |
| --- | --- | --- | --- |
| **S1. Кора** | `src/app/**` — 108 `page.tsx`, 356 `tsx` | рисует экраны, помнит состояние вкладки, кэширует картинки | страницы белые или «вечный скелетон» (P-01, P-25) |
| **S2. Проводящий путь** | `src/app/api/v1/[...path]/route.ts` | проксирует `/api/v1/*` с сайта на Worker, сохраняя `requestId` и таймауты | весь сайт без данных, но HTML отдаётся — выглядит как «пусто» |
| **S3. Спинной мозг** | `workers/api/src/index.ts` (Hono, 79 монтирований, 1 303 обработчика) | авторизация, права, бизнес-логика, конверт ответа | либо 401 на всё, либо 501 на всё (сработал catch-all) |
| **S4. Внутренние органы** | Supabase `gnobvyjywtqbdfeejxmf` | данные и RLS: 71 таблица из 77 объявленных | пустые списки, при этом API отвечает 200 |
| **S5. Придатки** | Upstash, B2, Workers AI / GigaChat, Telegram, PdfMentor | кэш, файлы, ИИ, бот, документы | деградация по одной функции: картинки, ИИ-проверка, бот |

Порядок важен: **каждый следующий сегмент видит только предыдущий**. Worker не знает,
что его позвал Next-прокси, а не браузер; база не знает, что её позвал Worker, а не
service-role из консоли. Поэтому «сайт лежит» и «API лежит» — разные диагнозы, и в аудите
они разведены (P-03: неизвестный маршрут отдаёт 501 из legacy-воркера, а не 404).

### Живые показатели позвоночника (27.11.2026)

| Показатель | Значение | Откуда |
| --- | --- | --- |
| Ревизия Worker | `2026-11-26-split` | `/api/v1/health` |
| Режим | `production`, `cloudflare-only` | health + заголовки |
| Supabase / Redis | подключены | `supabaseConfigured: true`, `redisConfigured: true` |
| OpenAI | выключен | `openaiConfigured: false` |
| Storage | `b2` | `storageProvider: "b2"` |
| Workers AI | `@cf/meta/llama-3.1-8b-instruct-fp8` | health |
| GigaChat | напрямую, включён | `gigachatConfigured: true` |
| Кэш ответов API | `cache-control: private, no-store` | заголовки health |
| Публичные страницы | проверенные URL отвечают 200; `/trainers` и `/tutor` — намеренные 307 на `/subjects/histology?tab=trainers` и `/tools?tab=tutor`; `/diagnosticum` — 404 | `curl` по списку |

---

## 2. Спинной мозг: конверт, стражи и рефлексы

Внутри S3 всё держится на четырёх вещах — если они в порядке, любой отдельный нерв можно
починить, не трогая остальные.

**Конверт.** Каждый ответ — `{ ok, data, requestId }` или `{ ok: false, error, requestId }`.
Клиент (`src/lib/api/*`) читает только `data` и потому не зависит от формы конкретного
эндпоинта. Отсюда правило: новый маршрут обязан использовать общий `ok()`/`fail()`, иначе
клиент его не увидит (P-04: `/api/v1/admin` отдавал plain-text `404 Not Found`).

**Стражи.** Права висят на монтированиях, не внутри обработчиков — это и есть «миелиновая
оболочка», ускоряющая и защищающая нерв:

| Страж | Что проверяет | Примеры монтирований |
| --- | --- | --- |
| внутри модуля | валидный JWT, кладёт `user` в контекст | всё приватное |
| `studentOnly(...)` | роль студента | `/dashboard`, `/groups`, `/homeworks`, `/favorites`, `/me` |
| `authorOnly(...)` | автор контента | `/my-lectures`, `/my-tools`, `/my-questions` |
| `gatedModule("x", ...)` | раздел включён админом (Access Control) | `/subjects`, `/library`, `/tests`, `/trainers`, `/srs`, `/community` |
| `denyRoles: ["teacher"]` | явный запрет роли | `/workshop` |
| `adminRoutes` и пять `/admin/*` | роль админа | `/admin` (6 монтирований) |

**Рефлексы** (отвечают без участия пользователя):

| Рефлекс | Где | Что делает |
| --- | --- | --- |
| `GET /api/v1/health` | `routes/health.ts` | ревизия, конфигурация, режим |
| catch-all 501 | `index.ts` после всех монтирований | честный `ROUTE_NOT_IMPLEMENTED` вместо пустого 404 |
| cron `scheduled` | `index.ts:340` | удаление аккаунтов по заявкам |
| `presence` | `routes/presence.ts` | кто онлайн (Redis) |
| кэш списков | `lib/cache.ts` | TTL + stale-while-revalidate, fail-open |
| shadow-fallback | `medbiohim-api-shadow` | только на HTTP 501, не прод |

**Где спинной мозг уже повреждён** (из лога): P-03 (501 вместо 404), P-04 (plain-text),
P-05 (три разных request-id на один запрос), P-06 (коды ошибок в двух форматах),
P-26 (дублирующиеся ручки: `/homework` + `/homeworks`, `/curriculum` + `/plans`).

---

## 3. Ветви: 79 корешков, восемь сплетений

Монтирование в `index.ts` — это корешок: префикс URL, модуль, страж. Всего **79
монтирований** на **66 уникальных префиксов** (шесть префиксов заняты несколькими
модулями — см. §8). Ниже — все ветви по «этажам», от головы к крестцу.

### 3.1. Черепные нервы: вход и лицо пользователя

| Ветвь | Модуль | Страж | Что питает |
| --- | --- | --- | --- |
| `/auth` | `routes/auth.ts` | публичный | `/login`, `/register`, `/auth/callback`, refresh токена |
| `/me` | `routes/me.ts` | внутри модуля | шапка, аватар, профиль, `/settings` |
| `/account` | `routes/account-data.ts` | внутри модуля | экспорт данных, заявка на удаление (исполняет cron) |
| `/access` | `routes/access.ts` | внутри модуля | какие разделы открыты: `my-modules` на каждой странице (P-07) |
| `/settings` | `routes/settings.ts` | внутри модуля | `/settings/*`, 41 обработчик |
| `/notifications` | `routes/notifications.ts` | внутри модуля | колокольчик, счётчик непрочитанных |
| `/announcements` | `routes/announcements.ts` | внутри модуля | объявления админа на дашборде |
| `/presence` | `routes/presence.ts` | внутри модуля | «кто онлайн» в `/community`, живёт на Redis |
| `/league` | `routes/league.ts` | внутри модуля | рейтинг, место студента |
| `/activity` | `routes/activity.ts` | `studentOnly` | лента действий |
| `/search` | `routes/search.ts` | `gatedModule("search")` | `/search` по лекциям и материалам |
| `/dashboard` | `routes/dashboard.ts` | `studentOnly` | `/dashboard`: сводка дня |

### 3.2. Шейное сплетение: учёба и расписание

| Ветвь | Модуль | Страж | Что питает |
| --- | --- | --- | --- |
| `/subjects` | `routes/subjects.ts` | `gatedModule("subjects")` | каталог, `/subjects/<slug>`, табы предмета, 26 обработчиков |
| `/subjects-catalog` | `plans.fetch("/subjects-catalog")` | — | витрина каталога; отдаёт 109 строк на 96 slug (P-20) |
| `/curriculum` | `routes/curriculum.ts` | `studentOnly` | `/curriculum`, учебный план |
| `/lesson-plan` | `routes/lesson-plan.ts` | `studentOnly` | план занятия на `/study` |
| `/academic` | `routes/academic.ts` | `gatedModule("academic")` | `/academic`: сессия, стипендия, долги |
| `/study-prep` | `routes/study-prep.ts` | `gatedModule("academic")` | `/study`, `/study-prep`, 57 обработчиков |
| `/materials` | `routes/materials.ts` | `gatedModule("library")` | `/materials`, `/library` |
| `/lectures` | `routes/lectures.ts` | `gatedModule("subjects")` | `/lectures/*`, полные тексты (1.47 МБ, P-18) |
| `/content-sources` | `routes/content-sources.ts` | `gatedModule("library")` | источники контента в админке |
| `/topics` | `routes/topics.ts` | `studentOnly` | темы предметов для тестов и вопросов |
| `/groups` | `routes/groups.ts` | `studentOnly` | `/group`, состав группы, старостат |
| `/homework` + `/homeworks` | `routes/homework.ts` (два монтирования) | `studentOnly` | `/homework`; дубль ручки зафиксирован в P-26 |
| `/assignments` | `routes/assignments.ts` | `gatedModule("assignments")` | `/assignments`, выдача заданий |
| `/submissions` | `routes/submissions.ts` | `studentOnly` | сдача работ, проверка преподавателем |
| `/schedule` ×3 | `schedule.ts` + `schedule-ical.ts` + `schedule-feed.ts` | `gatedModule("schedule")` | `/schedule`: JSON, iCal-фид, лента изменений |
| `/attendance` | `routes/attendance.ts` | `studentOnly` | посещаемость |
| `/planner` | `routes/planner.ts` | `studentOnly` | `/periodic`, план на неделю |
| `/my` | `routes/my.ts` | `studentOnly` | `/my`: личная сводка |
| `/progress` | `routes/progress.ts` | `gatedModule("progress")` | `/progress`, графики, 19 обработчиков |
| `/favorites` | `routes/favorites.ts` | `studentOnly` | `/bookmarks`, избранное, 22 обработчика |
| `/notes` | `routes/notes.ts` | `studentOnly` | конспекты, 18 обработчиков |
| `/srs` | `routes/srs.ts` | `gatedModule("subjects")` | `/cards`, интервальное повторение, 35 обработчиков |
| `/card-packs` | `routes/card-packs.ts` | `gatedModule("subjects")` | наборы карточек, 24 обработчика |
| `/trainings` | `routes/trainings.ts` | `gatedModule("subjects")` | `/practice`, тренажёры |
| `/tests` ×2 | `preparation.ts` + `tests.ts` | `gatedModule("subjects")` | `/tests/*`, `/tests/preparation`; два модуля на одном префиксе |
| `/tickets` | `routes/tickets.ts` | `gatedModule("subjects")` | `/tickets`, билеты |
| `/exam-questions` | `routes/exam-questions.ts` | `gatedModule("subjects")` | банк экзаменационных вопросов |
| `/questions` ×2 | `questions.ts` + `question-comments.ts` | `gatedModule("subjects")` | банк вопросов и комментарии к ним |
| `/sessions` | `routes/sessions.ts` | `studentOnly` | активные сессии и статистика |

### 3.3. Грудные нервы: практика, атлас, диагностикум

| Ветвь | Модуль | Страж | Что питает |
| --- | --- | --- | --- |
| `/trainers` | `routes/trainers.ts` | `gatedModule("subjects")` | `/trainers`, `/atlas`, режимы препаратов, карточки (236 в базе), бонус-снимки; 37 обработчиков |
| `/diagnosticum` | `routes/diagnosticum/` | внутри модуля | `/diagnosticum/*`: серии, экзамен, электронограммы, 19 методичек; 36 обработчиков |
| `/preparations` | `routes/preparations*.ts` | внутри модуля | методические карточки микропрепаратов — общий источник для атласа и диагностикума |
| `/histology` | `routes/histology.ts` | внутри модуля | гистологические препараты: срезы, структуры |
| `/chemistry` | `routes/chemistry.ts` | публичный + `rateLimit` | `/chemistry`: 41 тест, 1 734 вопроса (`GET /chemistry/resolve`) |
| `/labs` | `routes/labs.ts` | внутри модуля | `/labs`: лабораторные работы |
| `/calculators` | `routes/calculators.ts` | `gatedModule("calculators")` | `/calculators`: медицинские калькуляторы |
| `/workshop` | `routes/workshop/` | `gatedModule("workshop")`, `denyRoles: ["teacher"]` | `/workshop`, `/builder`, `/constructors`: конструктор заданий; 37 обработчиков |
| `/` → `block8` | `routes/block8.ts` | внутри модуля | инвайт-ссылки в группы с подтверждением старосты, тревожная кнопка; 17 обработчиков |
| `/` → `plans` | `routes/plans.ts` | внутри модуля | `/plans/*`, конструктор учебных планов; сюда же переписан `/subjects-catalog` |

### 3.4. Поясничные нервы: преподавание и админка

| Ветвь | Модуль | Страж | Что питает |
| --- | --- | --- | --- |
| `/teacher` | `routes/teacher/` | `requireAuth` + проверки роли внутри | `/teacher/*`: журнал, мои предметы, проверка работ; 86 обработчиков |
| `/my-lectures` | `routes/my-lectures.ts` | `authorOnly` | лекции автора |
| `/my-tools` | `routes/my-tools.ts` | `authorOnly` | инструменты автора |
| `/my-questions` | `routes/my-questions.ts` | `authorOnly` | свои вопросы в банке |
| `/staff` | `routes/staff.ts` | `gatedModule("group")` | сотрудники и роли; 36 обработчиков |
| `/attestations` | `routes/attestations.ts` | `gatedModule("attestations")` | `/attestations`: аттестации студентов |
| `/admin` → `adminRoutes` | `routes/admin/index.ts` | `requireAuth` + `requireAdmin` | `/admin/*`: 29 страниц, 103 обработчика — крупнейший нерв сайта |
| `/admin` → `adminSchedule` | `routes/admin-schedule.ts` | админ | расписание: пары, звонки, замены; 18 обработчиков |
| `/admin` → `adminAttestations` | `routes/admin-attestations.ts` | админ | ведомости аттестаций |
| `/admin` → `adminWorkshopConvert` | `routes/admin-workshop-convert.ts` | админ | конвертация заданий мастерской; 9 обработчиков |
| `/admin` → `adminAccount` | `routes/admin-account.ts` | админ | заявки на удаление аккаунтов |
| `/admin` → `adminAiUsage` | `routes/admin-ai-usage.ts` | админ | расход ИИ: 225 вызовов за 30 дней, p95 7.6 с |
| `/integrations` | `routes/integrations.ts` | внутри модуля | `/admin/integrations`: вебхуки и внешние сервисы |
| `/external-platforms` | `routes/external-platforms.ts` | публичный + `rateLimit` | `/admin/external-platforms`: чужие LMS |

### 3.5. Крестцовые и автономные: ИИ, бот, файлы, мост

| Ветвь | Модуль | Страж | Что питает |
| --- | --- | --- | --- |
| `/ai` | `routes/ai/` | `gatedModule("tutor")` | `/tutor`, `/tools?tab=tutor`: 38 обработчиков, модель `llama-3.1-8b-instruct-fp8`, GigaChat |
| `/ai/config` | `routes/ai-config.ts` | `gatedModule("tutor")` | лимиты и модель в админке; `/admin/ai-usage` отдаёт `limits.diagnostics: null` — лимит не задан |
| `/community` | `routes/community.ts` | `gatedModule("community")` | `/community`: посты, комментарии, реакции; 32 обработчика |
| `/telegram` ×4 | `telegram-ingest` + `telegram-digest` + `telegram-trainer` + `telegram` | секрет вебхука | бот: приём апдейтов, дайджест, тренировка в чате |
| `/files` | `routes/files.ts` | внутри модуля | картинки карточек: блоб с Bearer, 404 → `null` |
| `/storage` | `routes/storage.ts` | внутри модуля | B2/S3: подписанные ссылки, загрузка; 32 обработчика |
| `/mentor` | `routes/mentor.ts` | `BRIDGE_SECRET` | мост PdfMentor: SSO-коды, документы, контекст; политика 152-ФЗ |

**Про колонку «Страж».** Глобальной авторизации на `v1` нет. `studentOnly`, `authorOnly`,
`gatedModule` и проверка админа навешиваются при монтировании; в остальных модулях
`requireAuth` стоит на каждом обработчике — проверено по файлам `me`, `settings`,
`notifications`, `announcements`, `presence`, `league`, `export`, `preparations`,
`histology`, `labs`, `plans`, `block8`, `access`, `storage`, `files`, `mentor`,
`integrations`, `teacher`, `staff`, `diagnosticum`. Исключения: `/auth` — публичный,
`/chemistry` и `/external-platforms` — только `rateLimit`, `/telegram` — секрет вебхука,
`/mentor` — `BRIDGE_SECRET`.

**Итог по этажам:** голова и шея — 45 корешков (вход, учёба, расписание),
грудь — 10 (практика и препараты), поясница — 14 (преподавание и админка),
крестец — 10 (ИИ, бот, файлы, мост). Итого 79 корешков, 66 префиксов,
1 303 обработчика: это и есть «все ветви» сайта.

---

## 4. Периферия: 108 страниц и их нервы

Страницы — это дерматомы: каждая зона кожи знает свой корешок. Если помнить карту,
любой баг локализуется за один шаг: «страница → префикс → модуль → таблица».

| Зона страниц | Страниц | Питающий нерв |
| --- | --- | --- |
| `/admin/**` | 29 | `/admin` (6 модулей), `/staff`, `/access` |
| `/subjects/**` | 7 | `/subjects`, `/lectures`, `/materials` |
| `/tests/**` | 6 | `/tests` (2 модуля), `/topics`, `/questions` |
| `/chemistry/**` | 6 | `/chemistry`, `/tests` |
| `/trainers/**` | 5 | `/trainers`, `/preparations`, `/files` |
| `/university/**` | 3 | `/academic`, `/study-prep`, `/curriculum` |
| `/lectures/**` | 3 | `/lectures`, `/my-lectures` |
| парные зоны | 14 | `/tools`+`/tutor` → `/ai`; `/teacher/**` → `/teacher`; `/settings/**` → `/settings`; `/mentor/**` → `/mentor`; `/materials/**` → `/materials`; `/labs/**` → `/labs`; `/study/**` → `/study-prep` |
| одиночные зоны | 34 + корневая `/` | `/dashboard`, `/schedule`, `/progress`, `/practice` → `/trainings`, `/cards` → `/srs`, `/bookmarks` → `/favorites`, `/community`, `/workshop`, `/tickets`, `/search`, `/group`, `/homework`, `/assignments`, `/invite` → `block8`, `/atlas`, `/diagnosticum`, `/library`, `/calculators`, `/builder`, `/constructors`, `/journal`, `/periodic`, `/reader`, `/auth`, `/login`, `/register`, `/extension`, `/help`, `/changelog`, `/embryology`, `/english`, `/latin`, `/curriculum`, `/academic`, `/attestations` |

Исключения — страницы, у которых нерва нет вообще (статический контент):
`/help`, `/changelog`, `/login` (кроме `POST /auth/*`), `/extension`.

---

## 5. Вегетативная нервная система: то, что работает без пользователя

| Орган | Где | Ритм | Что будет, если откажет |
| --- | --- | --- | --- |
| cron удаления аккаунтов | `index.ts:340`, `scheduled` | по расписанию Cloudflare | заявки копятся, данные не удаляются (152-ФЗ) |
| Telegram-вебхук | `/telegram` (4 модуля) | на каждое сообщение | бот молчит, дайджест не приходит |
| Дайджест | `telegram-digest.ts`, 13 обработчиков | cron/по запросу | нет утренней сводки |
| SSO-мост PdfMentor | `/mentor`, Redis-коды | по запросу | внешний сервис не входит (P-195: без Redis код живёт в памяти изолята) |
| Кэш каталога и лекций | `lib/cache.ts` | TTL + stale-while-revalidate, fail-open | сайт медленнее, но живой — это осознанный выбор |
| Presence | `routes/presence.ts` | heartbeat | «кто онлайн» пустой |
| ИИ-вызовы | `/ai`, `ai_call_log` | по запросу | 225 вызовов за 30 дней, 6 ошибок — деградация одной функции |
| Storage B2 | `/storage`, `/files` | по запросу | картинки карточек пропадают (P-136 был именно об этом) |

Вегетатика не имеет страниц, поэтому её отказ виден не сразу: пользователь просто
«не получает письмо» или «не видит картинку». В аудите это отдельный класс находок.

---

## 6. Толщина нервов: где больше всего логики

Число обработчиков в модуле — это миелин: чем толще нерв, тем больше сценариев он несёт
и тем дороже его правка. Топ-20 по числу `.get/.post/...` (всего в дереве **1 303**):

| Модуль | Обработчиков | Зона |
| --- | --- | --- |
| `routes/admin/` | 103 | админка |
| `routes/teacher/` | 86 | преподавание |
| `routes/study-prep/` | 57 | подготовка к занятиям |
| `routes/tests/` | 53 | тесты и подготовка (`/tests`, `/tests/preparation`) |
| `routes/settings/` | 41 | настройки |
| `routes/ai/` | 38 | тьютор |
| `routes/trainers/` | 37 | атлас и режимы |
| `routes/workshop/` | 37 | конструктор заданий |
| `routes/staff.ts` | 36 | сотрудники |
| `routes/diagnosticum/` | 36 | диагностикум |
| `routes/srs/` | 35 | повторение |
| `routes/storage.ts` | 32 | файлы B2 |
| `routes/community.ts` | 32 | сообщество |
| `routes/admin-parity/` | 29 | паритет админки со старым API |
| `routes/subjects.ts` | 26 | предметы |
| `routes/groups.ts` | 24 | группы |
| `routes/card-packs/` | 24 | наборы карточек |
| `routes/favorites.ts` | 22 | избранное |
| `routes/lectures.ts` | 22 | лекции |
| `routes/homework.ts` | 22 | домашние задания |

Правило: правка в нерве толще 30 обработчиков почти всегда задевает чужой сценарий —
такие модули (admin, teacher, tests, study-prep) трогать только с планом и волнами из
`docs/CONSOLIDATED-STATE-2026-11-27.md`.

---

## 7. Клиническая карта: повредили нерв → вот симптом

Таблица для быстрой диагностики: симптом уже встречался в аудите, запись — в логе.

| Нерв | Что с ним сделали | Симптом на сайте | Запись |
| --- | --- | --- | --- |
| catch-all `v1.all("*")` | любой неизвестный путь падает в заглушку | `501 ROUTE_NOT_IMPLEMENTED` вместо 404, без `requestId` | P-03 |
| `/admin` | ответ ушёл мимо конверта | `/api/v1/admin` → `text/plain "404 Not Found"` | P-04 |
| `/subjects` | страница не отличила 404 от загрузки | вечный скелетон на `/subjects/<чужой-slug>` | P-01 |
| `/tests` (модуль `preparation`) | ссылка ведёт на удалённый маршрут | `/tests/preparation` → 404 из навигации тьютора | P-02 |
| `/lectures` | `limit` игнорируется | 1.47 МБ полных текстов на один запрос | P-18 |
| `/schedule` | отладочный текст в UI | «supabase · 344 занятий за семестр» на странице | P-30 |
| `/trainers` + `/files` | редирект на домен воркера | бонус-снимки 404 | P-136 (**закрыт**) |
| `/trainers/feed/:id` | отдаёт `preparation.name` вместо нейтрального заголовка | имя препарата в задании диагностикума | P-193 (**открыт**) |
| `/diagnosticum` | `timer_sec` пишется, но не сравнивается | таймер можно оттянуть перезагрузкой | P-190 |
| `/diagnosticum/answer` | нет проверки статуса серии | ответы принимаются после `/finish` | P-191 |
| `/diagnosticum/stats` | `.limit(300)` без `count` | «всего» и средний балл врут | P-192 |
| `/ai` | свободный ответ проверяется Workers AI мимо GigaChat | иная модель и другое качество проверки | P-186 |
| `/ai` | `aiUsed` — один флаг на попытку | остальные ответы не проверяются ИИ | P-187 |
| `/mentor` | `MENTOR_ENABLED=0` не выключает SSO | `/mentor/sso` продолжает работать | P-194 |
| `/mentor` | код SSO в `Map` изолята без Redis | вход ломается при холодном старте | P-195 |
| `/mentor` | 503 от базы превращается в `200 allowed:false` | PdfMentor не понимает, что база лежит | P-197 |
| `/admin` (мост) | миграция не применена | `bridge_document_results` нет → 503 | P-198 |
| `/telegram` | четыре таблицы объявлены, но не созданы | бот-тренажёр и ежедневные предпочтения падают | P-199 |

Читается так: симптом → нерв → модуль → таблица. Всё остальное в логе — вариации этих
сюжетов.

---

## 8. Двойная иннервация: шесть префиксов с несколькими модулями

| Префикс | Модулей | Кто именно | Риск |
| --- | --- | --- | --- |
| `/admin` | 6 | `adminRoutes`, `adminSchedule`, `adminAttestations`, `adminWorkshopConvert`, `adminAccount`, `adminAiUsage` | шесть роутеров пишут в разные таблицы, но права проверяются одинаково — легко добавить ручку не в тот модуль |
| `/telegram` | 4 | `telegramIngest`, `telegramDigest`, `telegramTrainer`, `telegram` | вебхук, дайджест и тренажёр делят один префикс; секрет проверяется в каждом по-своему |
| `/schedule` | 3 | `schedule`, `scheduleIcal`, `scheduleFeed` | JSON, iCal и лента отвечают на один путь; порядок монтирования важен |
| `/tests` | 2 | `preparation`, `tests` | подготовка и тесты — разные домены на одном префиксе (отсюда P-02) |
| `/questions` | 2 | `questions`, `questionComments` | банк и комментарии к нему |
| `/` | 2 | `block8`, `plans` | инвайты и конструктор планов; `/subjects-catalog` специально переписан на `plans.fetch` до монтирования |

Это не баг, а конструкция Hono: второй роутер получает только те пути, которые не забрал
первый. Но при чтении кода это самая частая ловушка, поэтому список держим явно.

---

## 9. Как обновлять карту

Карта — снимок на `HEAD ac97f0f0` (27.11.2026). Команды, которыми она собрана:

```bash
# все корешки с числом повторов
grep -oE 'v1\.route\("[^"]+"' workers/api/src/index.ts \
  | sed 's/v1.route("//;s/"//' | sort | uniq -c

# сколько обработчиков в каждом модуле
grep -rE '\.(get|post|put|patch|delete)\(' workers/api/src/routes --include=*.ts | wc -l

# страницы по зонам
for d in src/app/*/; do echo "$(find "$d" -name page.tsx | wc -l) $(basename $d)"; done | sort -rn
```

Обновлять при: новом монтировании (меняется §3 и §6), новой папке в `src/app`
(меняется §4), новом cron/вебхуке (§5), появлении ещё одного модуля на занятом
префиксе (§8).

---

## 10. Связь с остальными документами

| Документ | Что добавляет к карте |
| --- | --- |
| `docs/CONSOLIDATED-STATE-2026-11-27.md` | состояние по датам, числа БД, волны правок с DoD |
| `docs/LOGS-PROBLEMS-2026-11-26.md` | 200 находок: каждая привязана к нерву через файл и строку |
| `PROJECT-MAP.md` | оглавление репозитория и соглашения |
| `API-CONTRACTS.md` | форматы запросов и ответов для нервов |
| `AGENTS.md` | правила, которые нельзя нарушать при правке |

Метафора полезна ровно до тех пор, пока не начинает врать: «позвоночник» здесь — не
красивый образ, а четыре реальные вещи (прокси, Worker, база, конверт), без которых
сайт не работает. Всё остальное — ветви, которые можно лечить по одной.
