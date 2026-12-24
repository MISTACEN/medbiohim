# Архивные вопросы: второй проход аудита чтений `questions` (ARCHIVED-READS-AUDIT-2)

Волна 44, pack-324. Дата: 2026-12-24. Репозиторий: `medbiohim-main`, ветка `main` (общая копия дерева).
Только чтение кода (`search_files` + `read_file`); прод-БД не трогалась, деплоя не было, код не менялся — создан только этот файл.

**Итог: 74 чтения таблицы `questions` в 44 файлах; из них 17 в `integrations/cloudflare-api/src` (shadow) и 57 в `workers/api/src`.**
Утечек текста архивного вопроса **студенту в прод-контуре — 0**. Кандидатов на правку — 5 (3 реальных «дыры по неопубликованным/преподавателю» + 2 страховки), см. §5.

## 1. Вход и критерий вердикта

Факт прод-БД (замер координатора 24.12 18:45 RTZ, принят как данность): `public.questions` — 9 851 строка, архивных (`archived_at is not null`) **1 094**, и **все 1 094 архивных имеют `is_published = false`**; `test_questions` — 15 986 строк, **955** ссылаются на архивные вопросы (грязь, которую снимет `20261224draft_unlink_archived_test_questions.sql`).

Отсюда правило:

| профиль чтения | что можно сказать | вердикт |
|---|---|---|
| есть `is_published = true`, нет `archived_at` | архивный вопрос (все 1 094 — `is_published=false`) в выборку не попадает | `OK-BY-PUBLISHED` |
| есть оба фильтра в SQL | архивный отсечён в запросе | `FILTERED` |
| оба флага есть в `select`, но проверка в JS | архивный отсечён после чтения | `FILTERED (JS)` |
| фильтров нет, id — из собственных снимков/ответов студента | отдаётся история самого студента | `SAFE-BY-ID` / `HISTORICAL` |
| фильтров нет, получатель — админ/штаб | не студент | `ADMIN-ONLY` |
| фильтров нет, id не от студента, и есть текст/эталон | утечка | `CANDIDATE` |

Первый проход (17 не-тестовых путей, 5 LEAK) — `docs/ARCHIVED-READS-NONTEST-2026-12-24.md`; те 5 закрыты в pack-320/321. Здесь — всё остальное: тестовые маршруты, srs, search, teacher, staff, admin, workshop, tickets, my-questions, `lib/*` и legacy-воркер.

## 2. Сводка счётчиков

| контур | чтений | файлов | FILTERED (SQL) | FILTERED (JS) | OK-BY-PUBLISHED | SAFE-BY-ID | HISTORICAL | ADMIN-ONLY | HEALTH | CANDIDATE |
|---|---|---|---|---|---|---|---|---|---|---|
| `workers/api/src` — студент | 44 | 25 | 30 | 5 | 1 | 7 | 1 | 0 | 0 | 0 |
| `workers/api/src` — преподаватель | 4 | 4 | 1 | 1 | 0 | 0 | 0 | 0 | 0 | 2 |
| `workers/api/src` — админ/штаб/health | 9 | 7 | 1 | 0 | 0 | 0 | 0 | 7 | 1 | 0 |
| `integrations/cloudflare-api/src` (shadow) | 17 | 8 | 16 | 0 | 0 | 0 | 0 | 0 | 0 | 1 |
| **итого** | **74** | **44** | **48** | **6** | **1** | **7** | **1** | **7** | **1** | **3** |

(В таблице §4, кроме 17 чтений `questions`, есть 2 справочные строки про `test_questions` — они в счёт не входят.)

## 3. `workers/api/src`

### 3.1 Студент

| путь:строка | что за запрос | `is_published` | `archived_at` | кто получает | вердикт | что сделать |
|---|---|---|---|---|---|---|
| `routes/questions.ts:45` | список по предмету (`readDb.from("questions").select(…).in(subject_id).range`) | + | + | студент | FILTERED | — |
| `routes/questions.ts:53` | общий список вопросов, пагинация | + | + | студент | FILTERED | — |
| `routes/questions.ts:158` | `countByColumn("topic_id")` — счёт темы | + | + | студент | FILTERED | — |
| `routes/questions.ts:191` | `countByColumn("subject_id")` — счёт предмета | + | + | студент | FILTERED | — |
| `routes/questions.ts:226` | мини-квиз: пачка по `in id`, `limit 20` | + | + | студент | FILTERED | — |
| `routes/questions.ts:277` | мини-квиз: проверка ответа по `eq id` | + | + (добавлено pack-321) | студент | FILTERED | — |
| `routes/questions.ts:316` | карточка вопроса по id (эталон под гейтом B-242) | + | + | студент | FILTERED | — |
| `routes/questions-practice.ts:67` | добор «провалов» (свои id) | + | + | студент | FILTERED | — |
| `routes/questions-practice.ts:129` | основная выдача тренировки (text/answer/explanation) | + | + | студент | FILTERED | — |
| `routes/questions-practice.ts:146` | добор short/long answer | + | + | студент | FILTERED | — |
| `routes/questions-practice.ts:215` (`GET /hooks`) | крючки темы по `is_hook` | + | + (добавлено pack-321) | студент | FILTERED | — |
| `routes/questions-practice.ts:261` (`POST /answer`) | вопрос по id + эталон | + | + (добавлено pack-321) | студент | FILTERED | — |
| `routes/questions-confidence.ts:33` | `user_question_states` + `questions!inner(topic_id)`, фильтры по `questions.*` | + | + | студент | FILTERED | — |
| `routes/questions-confidence.ts:42` | `total` по теме (`count exact`) | + | + | студент | FILTERED | — |
| `routes/favorites.ts:24` | подписи закладок по `in id` | + | + | студент | FILTERED | — |
| `routes/notes.ts:34` | подписи заметок по `in id` | + | + | студент | FILTERED | — |
| `routes/question-of-day.ts:50` | `count exact` корпуса вопроса дня | + | + | студент | FILTERED | — |
| `routes/question-of-day.ts:65` | вопрос дня по `range(offset,offset)` | + | + | студент | FILTERED | — |
| `routes/question-traps.ts:51` | вопрос по id для «ловушек» | + | + | студент/преподаватель | FILTERED | — |
| `routes/srs/01-summary.ts:66` | `POST /srs/ensure` по `question_ids` (промахи) | + | + | студент | FILTERED | — |
| `routes/srs/01-summary.ts:133` | добор новых карточек страницами | + | + | студент | FILTERED | — |
| `routes/srs/shared.ts:184` | `countNewQuestions` (`count exact`, и по `covered`) | + | + | студент | FILTERED | — |
| `routes/search/sources/questions.ts:9` (фильтр `:11`) | поиск: `select(…,answer)`, `eq is_published`, `limit 80`, текст + `answer` в выдаче | + | — | студент | **OK-BY-PUBLISHED** | страховка: `+ .is("archived_at", null)` (1 строка, см. §5.4) |
| `routes/me-next-step.ts:117` | `id,topic_id,subject_id` по id из своих `user_question_states` | — | — | студент | SAFE-BY-ID (текста нет) | — |
| `routes/me-next-step.ts:135` | `count exact` по предмету при выборе | + | + | студент | FILTERED | — |
| `routes/tests/mistakes.ts:101` | `id,text,type` по id из своих `test_answers`/снимков | — | — | студент (свой журнал ошибок) | HISTORICAL | — |
| `routes/tests/08-readiness.ts:61` | `test_preparation_results` + `questions!inner(topic_id)` | — | — | студент (агрегат по темам) | SAFE-BY-ID (id из своих ответов, текста нет) | — |
| `routes/tests/matching-payload.ts:94` | `id,options,answer` по id вопросов уже выданной сессии подготовки | — | — | студент | SAFE-BY-ID (id из сессии; эталон сессии уже у студента) | — |
| `routes/tests/answer-status.ts:71` | `id,answer_status` пачками по id вопросов попытки | — | — | студент/система | SAFE-BY-ID (метаданные) | — |
| `routes/tests/answer-status.ts:142` | `question:questions(id,answer_status,is_published,archived_at)` без `!inner` | в select | в select | система (guard самопроверок) | FILTERED (JS: `:150`) | — |
| `routes/tests/catalog-snapshot.ts:80` | связи теста + `questions!inner(...)`, фильтры по `questions.*` | + | + | студент (каталог) | FILTERED | — |
| `routes/tests/catalog-snapshot.ts:99` | `count exact` тех же связей | + | + | студент | FILTERED | — |
| `routes/tests/catalog-snapshot.ts:148` | добор `questions_count` по теме/модулю | + | + | студент | FILTERED | — |
| `routes/tests/02-history.ts:62` | `progress` по тесту: `questions!inner`, фильтры по `questions.*` | + | + | студент | FILTERED | — |
| `routes/tests/shared.ts:22` (select в `:8`) | `loadBankQuestionLinks`: `test_questions.select("…,question:questions(…is_published,archived_at…)")` **без `!inner`-фильтров**; 4 вызова: `03-banks.ts:45` (JS `:65`), `03-banks.ts:201` (JS `:208`), `07-review.ts:67` → `lib/attempt-review.ts:88` (JS), `admin/tests.ts:60` (JS `:64`) | в select | в select | студент/автор/админ | FILTERED (JS во всех 4 вызовах) | страховка: перенести фильтр в `shared.ts:8` (§5.5) |
| `lib/question-media.ts:27` | `id,media` по id уже выданных вопросов | — | — | студент | SAFE-BY-ID (текст/эталон не читаются) | — |
| `lib/topic-stats.ts:37` | `id,topic_id` по id из своих `test_answers` | — | — | студент | SAFE-BY-ID (текста нет) | — |
| `lib/topic-stats.ts:71` | `id,topic_id` по id из своих `user_question_states` | — | — | студент | SAFE-BY-ID (текста нет) | — |
| `lib/mastery-source.ts:203` | `id,topic_id,subject_id,text,type,archived_at` по id своих снимков; `:207` обнуляет `text` при `archived_at` | — | в select | студент | FILTERED (JS, pack-321) | — |
| `routes/ai/breakdown.ts:158` | вопрос по id, `is_published,archived_at` в select, JS `:167` | в select | в select | студент | FILTERED (JS) | — |
| `routes/ai/chat.ts:234` | `explanation,is_published,archived_at` по id, JS `:245` | в select | в select | студент | FILTERED (JS, pack-321) | — |
| `routes/ai/disputed.ts:62` | проверка «опубликован и не в архиве» перед очередью | + | + | студент | FILTERED | — |
| `routes/content-changelog.ts:57` | `count exact` опубликованных за период | + | + | любой авторизованный | FILTERED | — |
| `routes/content-changelog.ts:71` | заголовки (text) за период | + | + | любой авторизованный | FILTERED | — |

### 3.2 Преподаватель

| путь:строка | что за запрос | `is_published` | `archived_at` | кто получает | вердикт | что сделать |
|---|---|---|---|---|---|---|
| `routes/teacher/tests.ts:60` | `question_count` своих тестов: `questions!inner`, фильтры по `questions.*` | + | + | преподаватель | FILTERED | — |
| `routes/teacher/assigned-tests/04-analytics.ts:46` | аналитика назначения: `question:questions(id,text,is_published,archived_at)`, JS `:52-54` | в select | в select | преподаватель | FILTERED (JS) | — |
| `routes/teacher/review.ts:151` | очередь проверки: `id,text,answer` по id из `test_preparation_results`/`test_answers` студентов | — | — | преподаватель | **CANDIDATE** (текст+эталон архивного вопроса в очереди; студент не затронут) | см. §5.2 |
| `routes/teacher/students.ts:299` | разбор попытки студента: `id,text,answer` по id его ответов; эталон — при `detail_level ≥ 3` | — | — | преподаватель | **CANDIDATE** (то же; `:330` отдаёт `etalon`) | см. §5.3 |

### 3.3 Админ / штаб / служебное

| путь:строка | что за запрос | `is_published` | `archived_at` | кто получает | вердикт | что сделать |
|---|---|---|---|---|---|---|
| `routes/admin/questions.ts:198` | текущая версия вопроса по id (правка) | в select | в select | админ | ADMIN-ONLY | — |
| `routes/admin/questions.ts:285` | текущая версия по id (`QUESTION_VERSION_SELECT`) | в select | в select | админ | ADMIN-ONLY | — |
| `routes/admin/content.ts:128` | `id` по `source_key` при импорте связей теста | — | — | админ (импорт) | ADMIN-ONLY | — |
| `routes/admin/overview.ts:28` | `count exact` неархивных вопросов | — | + | админ | FILTERED | — |
| `routes/admin/overview.ts:95` | `readAll("questions","id,is_published,archived_at")` — валидация контента | в select | в select | админ | ADMIN-ONLY (читает и архивные — считает `orphan_question_link`) | — |
| `routes/admin-parity/problem-center.ts:22` | центр проблем: `id,text,answer,options,…,archived_at,is_published` по id жалоб | в select | в select | админ (`gate`, коммент `:18-20` — осознанно) | ADMIN-ONLY | — |
| `routes/staff/04-topics.ts:34` | `id` вопросов темы перед переносом темы | — | — | штаб | ADMIN-ONLY | — |
| `routes/admin-database.ts:12,92,126` | просмотрщик таблиц: `questions` в `ALLOWED_TABLES`, `select("*")` | — | — | админ (`requireAdmin`, `:68,:80,:105`) | ADMIN-ONLY | — |
| `routes/health.ts:62` (+ `:110`) | health-probe: `head count` по таблице | — | — | система | HEALTH PROBE (метаданные, `head:true`) | — |

## 4. Legacy-воркер `integrations/cloudflare-api/src` (shadow, по ADR 0004 выводится)

Топология (подтверждена по `wrangler.toml` и импортам): shadow-воркер не прод; из `integrations/cloudflare-api/src/**` в прод-бандл `workers/api` попадают только `planner.js` (через `routes/preparation.ts`), `question-format.js`, `ai-chat.js`, `calculators.js`. `test-attempts.js`, `test-catalog.js`, `supabase-auth.js` в `workers/api/src` не импортируются. Маршруты `index.js:1110-1195` (`/questions/mini-quiz`, `/questions/mini-quiz/check`, `/questions/:id/report`, `/questions`) ведут либо в фильтрованные чтения, либо в `exam_questions` (`listSupabaseExamQuestions`).

| путь:строка | что за запрос | `is_published` | `archived_at` | кто получает | вердикт | что сделать |
|---|---|---|---|---|---|---|
| `planner.js:1158` (`scope=bank`, прод-бандл) | `rowsAll("questions", …subject_id…)` | `eq.true` | `is.null` | студент | FILTERED | — |
| `planner.js:1204` (фолбэк «тема/модуль») | `rowsAll("questions", {select:"id"})` | `eq.true` | `is.null` | студент | FILTERED | — |
| `planner.js:1220` | `rowsByIds("questions", ids, {select:"id"})` | `eq.true` | `is.null` | студент | FILTERED | — |
| `planner.js:1244` | `rowsByIds("questions", ids, {select:"id,…,answer,options,explanation"})` | `eq.true` | `is.null` | студент | FILTERED | — |
| `planner.js:1189` (для полноты) | `rowsAll("test_questions", …)` — id без фильтра; срез `from`/`to` до фильтра `:1244` | — | — | студент | COUNT-ONLY по позициям (см. `ARCHIVED-LINKS-AUDIT`, п.1) | — |
| `test-attempts.js:244` (+ JS `:47`) | `getSupabaseTestDetail`/`…BankDetail`: `questions(id,…,archived_at,…)` в select **без `is_published`**; `snapshotFromRows` режет только `q.archived_at` | **нет** | в select + JS | студент (shadow `GET /tests/:id`) | **CANDIDATE**: архив отсечён, но черновик (`is_published=false, archived_at is null`) уходит студенту | см. §5.1 |
| `test-attempts.js:453` | `getSupabaseBankProgress`: `questions!inner(id)` + оба фильтра | `eq.true` | `is.null` | студент | FILTERED | — |
| `mini-quiz.js:158` | миниквиз по `in id` (список карточек лекции) | `eq.true` | `is.null` | студент | FILTERED | — |
| `mini-quiz.js:206` | проверка ответа миниквиза по id | `eq.true` | `is.null` | студент | FILTERED | — |
| `mini-quiz.js:317` | проверка вопроса перед жалобой | `eq.true` | `is.null` + JS `:328` | студент | FILTERED | — |
| `question-reports.js:87` | то же в отдельном обработчике жалобы | `eq.true` | `is.null` + JS `:98` | студент | FILTERED | — |
| `srs.js:164` | сводка SRS: `count` новых (`select:"id"`) | `eq.true` | `is.null` | студент | FILTERED | — |
| `srs.js:249` | `srs/ensure`: добор карточек (`limit 2000`) | `eq.true` | `is.null` | студент | FILTERED | — |
| `supabase-auth.js:770` | выборка вопросов для профиля/прогресса | `eq.true` | `is.null` | студент | FILTERED | — |
| `test-catalog.js:110` | `unclassified` при пустых модулях (`select:"id,subject_id"`) | `eq.true` | `is.null` | студент | FILTERED | — |
| `test-catalog.js:145` | счёт по темам (`select:"id,subject_id,topic_id"`) | `eq.true` | `is.null` | студент | FILTERED | — |
| `test-catalog.js:161` | `unclassified` по предмету | `eq.true` | `is.null` | студент | FILTERED | — |
| `tutor.js:156` | чанки для ИИ-репетитора (`select:"id,subject_id,topic,text,answer"`) | `eq.true` | `is.null` | студент | FILTERED | — |
| `supabase-auth.js:1728-1743` (для полноты) | `test_questions` для `questions_count` — **не** `questions` | — | — | студент (shadow) | вне таблицы (COUNT-ONLY, см. `ARCHIVED-LINKS-AUDIT`) | — |

Вердикт по legacy: **чтений `questions` без `is_published` — одно** (`test-attempts.js:244`+`:47`, shadow); все остальные 16 — с `is_published: eq.true` и `archived_at: is.null`. Маршрутов, отдающих вопрос студенту в обход `workers/api`, в legacy два: `GET /tests/:id` (shadow, `index.js:1320`) и `/questions/mini-quiz*` — оба с фильтрами, кроме указанной дыры по черновикам.

## 5. Кандидаты в READY (5: 3 CANDIDATE + 2 страховки)

Утечек **архивного** вопроса студенту в прод-контуре нет (все найденные пути — FILTERED / OK-BY-PUBLISHED / SAFE-BY-ID / HISTORICAL). Ниже — что стоит поправить.

### 5.1 `integrations/cloudflare-api/src/test-attempts.js:47` (рядом `:244`) — shadow, черновики

- **Что утекает:** `snapshotFromRows` (`:47`) режет только `q.archived_at`; `is_published` не запрашивается (`:244`) и не проверяется → неопубликованный вопрос (`is_published=false, archived_at is null`), привязанный к опубликованному тесту, попадает в снимок `GET /tests/:id` shadow-воркера. Архивных не отдаёт (архив отсечён), на 1 094 архивных не срабатывает.
- **Правка (одна строка + select):** в `:244` добавить `is_published` в select; в `:47` — `if (!q || !q.id || q.archived_at || q.is_published === false) continue;`.
- **Оценка:** P3, ~5 минут; shadow (в прод не бандлится), прод-воркер не затронут. Совпадает с п.6 `ARCHIVED-LINKS-AUDIT-2026-12-24.md`.

### 5.2 `workers/api/src/routes/teacher/review.ts:151` — преподаватель

- **Что утекает:** `select("id,text,answer")` по id из ответов студентов без фильтров → в очереди проверки преподаватель видит текст и эталон архивного вопроса. Студент не затронут (маршрут за `requireTeachingCapability`).
- **Правка (одна строка):** `+ .is("archived_at", null)` — но тогда строки журнала по архивным вопросам потеряют текст; предпочтительно добавлять `archived_at` в select и помечать строку «вопрос в архиве» без эталона.
- **Оценка:** P3, ~15 минут с тестом; преподавательский контур.

### 5.3 `workers/api/src/routes/teacher/students.ts:299` — преподаватель

- **Что утекает:** `select("id,text,answer")` по id из ответов студента; при `detail_level ≥ 3` (`:330`) эталон архивного вопроса уходит в разбор. Студент не затронут.
- **Правка (одна строка):** `+ .is("archived_at", null)` (текст станет «—» для архивных) либо `archived_at` в select + не отдавать `etalon` для архивных.
- **Оценка:** P3, ~15 минут.

### 5.4 Страховка (не LEAK): `workers/api/src/routes/search/sources/questions.ts:11`

- **Что утекает:** сегодня — ничего: фильтр `eq("is_published", true)` отсекает все 1 094 архивных (у всех `is_published=false`). Правило одностороннее: архивный вопрос с `is_published=true` (таких 0) попал бы в поиск с `answer` в выдаче (`:42`).
- **Правка (одна строка):** `+ .is("archived_at", null)` в цепочку `:11-12`.
- **Оценка:** P2 по дешевизне, 2 минуты, поведение не меняется.

### 5.5 Страховка (не LEAK): `workers/api/src/routes/tests/shared.ts:8`

- **Что:** `BANK_QUESTION_COLUMNS` — встроенный `question:questions(…is_published,archived_at…)` без `!inner`-фильтров; чтение `:22` возвращает и архивные, и черновики, а отсекают их JS-проверки в 4 вызовах (`03-banks.ts:65`, `03-banks.ts:208`, `lib/attempt-review.ts:88`, `admin/tests.ts:64`). Пятый вызов без проверки = утечка.
- **Правка (одна строка):** `question:questions` → `questions!inner(...)` + `+ .eq("questions.is_published", true).is("questions.archived_at", null)` в `loadBankQuestionLinks:22-27` (JS-проверки оставить как вторую линию).
- **Оценка:** P2, ~20 минут (нужны 4 вызова + тесты `archived-links*`).

## 6. Как считал

- **Перечисление.** `search_files` (ripgrep) по `workers/api/src/**` и `integrations/cloudflare-api/src/**` с шаблонами: `from("questions")` / `from('questions')` (51 совпадение в `workers/api/src`, из них 6 — записи: `admin/content.ts:118` upsert, `admin-workshop-convert.ts:131` insert, `admin/questions.ts:247` update, `staff/04-topics.ts:41` update, `staff/03-fixes.ts:115` update, `teacher/tests.ts:171` insert → осталось 45 чтений), `questions!inner` (6), `questions(` внутри select-строк (`question:questions(`, `questions(` — 4), `readAll(… "questions" …)` (`admin/overview.ts:95`), и по legacy — `rows("questions"`, `rowsAll(c, "questions"`, `rowsByIds(c, "questions"`, `call("test_questions" … questions(…)` (17 чтений). Плюс контекстный поиск `questions` по всем 95 файлам `workers/api/src`, где слово встречается, чтобы не пропустить чтение через переменную/алиас (динамических чтений `questions` кроме `admin-database.ts` и health-probe не нашлось).
- **Прочитано файлов:** 44 файла с чтениями (25 + 4 + 7 в `workers/api/src`, 8 в legacy) целиком или по нужным окнам; дополнительно просмотрены без чтения `questions`: `routes/my-questions.ts` (это `site_content:user_questions`), `routes/tickets.ts` и `routes/tickets-public.ts` (`exam_questions` + JSON-билет), `routes/workshop/*` (`workshop_item_questions`), `lib/cases.ts` (RPC `medbiohim_cases_for_questions`), `lib/question-convert.ts` (черновики), `lib/workshop.ts`, `lib/exam-agent.ts` (`exam_questions`), `routes/question-answer-gate.ts` (`test_questions`, гейт эталона), `routes/admin/cases.ts` (`case_questions`), `routes/workshop/catalog.ts`/`items.ts`, `routes/search/collect.ts` (только регистрация источника), `routes/admin/index.ts`, `routes/admin/shared.ts`, `routes/staff/shared.ts` (список таблиц импорта), `routes/exam-questions.ts`, `routes/question-comments.ts`, `routes/question-fixes.ts`, `routes/curriculum-plan.ts`, `lib/question-progress.ts`.
- **Что не считалось чтением `questions`:** все `exam_questions`, `test_questions`, `case_questions`, `workshop_item_questions`, `content_versions`, `user_question_states`-only запросы; записи/обновления (`insert/upsert/update`) — перечислены выше.
- **Исключено и почему:** `routes/admin/**`, `routes/staff/**`, `routes/admin-database.ts` — отдельно в §3.3 как ADMIN-ONLY (получатель — не студент), но в общий счёт 74 входят. Health-probe (`health.ts:62,110`) — метаданные `head count`, в счёт входит одной строкой.
- **Что не проверялось (границы):** SQL-чтения `questions` внутри RPC и view на стороне БД (`medbiohim_start_test_attempt`, `questions_topic_progress`, `medbiohim_cases_for_questions`, view `test_curriculum_map`) — это не `src`, см. `ARCHIVED-LINKS-AUDIT` и миграции; `src/**` (фронт) — не читает `questions` напрямую; `test/**` — вне задачи; прод-БД и живые запросы не выполнялись (только `file`-инструменты).
- **Итог счёта:** 45 (прямые `from("questions")`) + 9 (встроенные `questions!inner`/`question:questions`, `shared.ts:8` считается один раз) + 1 (`readAll("questions")` в `admin/overview.ts:95`) + 1 (динамический просмотрщик `admin-database.ts`) + 1 (health-probe `health.ts:62`) = 57 в `workers/api/src`; 17 в legacy; **всего 74 чтения в 44 файлах**.

## 7. Вывод

- В прод-контуре (`workers/api/src` + бандл `planner.js`) **ни одно** чтение `questions` не отдаёт студенту архивный вопрос: либо оба фильтра в SQL, либо `is_published = true` (OK-BY-PUBLISHED: `search/sources/questions.ts:9`), либо JS-проверка по `archived_at`/`is_published` (`shared.ts:8` + 4 вызова, `answer-status.ts:142`, `attempt-review.ts:88`, `mastery-source.ts:207`, `ai/breakdown.ts:167`, `ai/chat.ts:245`), либо id берутся из собственных снимков/ответов студента (HISTORICAL/SAFE-BY-ID: `mistakes.ts:101`, `08-readiness.ts:61`, `matching-payload.ts:94`, `answer-status.ts:71`, `question-media.ts:27`, `topic-stats.ts:37,71`, `me-next-step.ts:117`).
- Единственное чтение без `is_published` (и без JS-проверки) — `integrations/cloudflare-api/src/test-attempts.js:244/47`, shadow-воркер (не прод), и оно пропускает черновики, но не архивные.
- `OK-BY-PUBLISHED` держится на прод-факте «все 1 094 архивных — `is_published=false`»; после миграции `20261224draft_unlink_archived_questions*` / `…unlink_archived_test_questions.sql` и любых будущих массовых архиваций правило стоит закрыть фильтром `archived_at` (страховки §5.4, §5.5 — по одной строке).
- Shadow-перечень к правке: `test-attempts.js:47` (+`is_published`), и по мелочи — `supabase-auth.js:1728` (`questions_count` по `test_questions` без фильтра, вне таблицы этого аудита).
