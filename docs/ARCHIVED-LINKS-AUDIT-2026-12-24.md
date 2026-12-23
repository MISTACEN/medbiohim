# Аудит путей чтения: архивные вопросы в опубликованных тестах (ARCHIVED-LINKS-READPATH)

Волна 41, pack-308. Дата: 2026-12-24. Репозиторий: `medbiohim-main`, ветка `main`, коммит `53beeab4`.
Только чтение кода; прод-БД не трогались, код не менялся.

## Шапка: что считали и откуда числа

**Вход.** `arch_pairs.json` (955 пар `test_questions` → вопрос с `archived_at is not null`), выгружено координатором из прод-БД запросом к `test_questions` ⟕ `questions`.

Числа из файла (пересчитано на месте, не на память):

| Показатель | Значение |
|---|---|
| связей `test_questions` на архивные вопросы | 955 |
| тестов с такими связями | 56 |
| из них опубликованных (`test_pub = true`) | 53 |
| связей в опубликованных тестах | 766 |
| уникальных архивных вопросов | 697 |
| тестов архивных сами по себе (`test_arch != null`) | 3 (все неопубликованные) |
| у скольких из 955 вопросов `is_published = true` | 0 (все 955 — `is_published = false`) |
| дата архивации | 899 из 955 — 2026-12-13, остальные 2026-11-24 / 2026-11-09 / 2026-10-05 / 2026-12-22 |

Лидеры по связям: `histology-test-derived-mixed-2007` (94, тест архивный/неопубл.), `hist_testset:e93083eeaddd` (62, архивный/неопубл.), `histology-mbh:embryology` (62 из 129), `histology-test-derived-embryology` (61 из 67), `hist_testset:bdd58f623b83` (49), `topic-test:b1000001-0000-4000-8000-000000000005` (38 из 40), `histology-mbh:cytology` (35), `histology-test-derived-cytology` (33). По префиксам ключей: `local:*` 333, `histology*` 197, `hist_testset:*` 167, `histology-mbh:*` 102, `topic-test:*` 67, `full:*` 43, `chem-archive:*` 17, `orphans:*` 16.

**Топология (важно для вердиктов).** Прод-API — Worker `medbiohim-api` (`workers/api/src/**`), см. `integrations/cloudflare-api/wrangler.toml:1-13` («SHADOW ONLY — NOT PRODUCTION… правки student/admin API — в workers/api/, не здесь»). Из `integrations/cloudflare-api/src/**` в прод бандлятся только:
- `planner.js` — подготовка/сессии (`workers/api/src/routes/preparation.ts:15-22`), то есть код планировщика набора вопросов продовый;
- `question-format.js`, `ai-chat.js`, `calculators.js` и т.п. (нормализация/ИИ, к `test_questions` отношения не имеют).

`test-attempts.js`, `test-catalog.js` и `listSupabasePublishedTests` из `supabase-auth.js` в `workers/api/src` не импортируются — это код shadow-воркера (фолбэк-путь). Ниже они помечены `(shadow)`.

Единственный источник списка вопросов теста в проде — функция `loadBankQuestionLinks` (`workers/api/src/routes/tests/shared.ts:19-34`): читает `test_questions` **без** фильтра по вопросу, а `is_published === true && archived_at == null` проверяется в JS на каждом из 4 вызовов. Отдельно список вопросов теста читают RPC старта попытки (SQL), `loadPublishedQuestionStatuses`, `catalog-snapshot`, `planner.js`.

## Таблица путей

Вердикты: **FILTERED** — архивный вопрос/его счёт отсекается (указано где); **COUNT-ONLY** — текста вопроса пользователь не видит, но число/позиция/прогресс искажены; **LEAK** — архивный вопрос (или его текст) уходит пользователю; **N/A** — путь вообще не читает `test_questions`/вопросы теста.

### Прод: `workers/api/src` + бандл `planner.js` (студент)

| Путь | файл:строка | Фильтр (`is_published` / `archived_at`) | Вердикт |
|---|---|---|---|
| Каталог тестов `GET /tests` → `questions_count` | `workers/api/src/routes/tests/catalog-snapshot.ts:79-86` (страничное чтение), `:98-102` (head-счёт), `:148-150` (добор по теме/модулю) → `01-catalog.ts:94` | SQL: `questions.is_published = true` + `questions.archived_at is null` (и на связях, и в доборе); тесты — `is_published` + `archived_at is null` (`:51-53`) | **FILTERED** (в `questions_count` архивные не входят: 67, а не 129) |
| Карточка/состав теста `GET /tests/:id` (тест и `view=bank`) | чтение `shared.ts:19-34` (без фильтра), фильтр в map `03-banks.ts:206-208`; тест — `03-banks.ts:173-175` | JS: `q.is_published !== true \|\| q.archived_at != null → []`; тест — SQL `is_published = true` + `archived_at is null` | **FILTERED** |
| Превью автора `GET /tests/preview/:id` | `03-banks.ts:63-65` (тест — `:29`) | JS: та же проверка. Тест: `archived_at is null` без `is_published` (превью черновика автору — намеренно) | **FILTERED** |
| Прогресс банка `GET /tests/:id/bank-progress` (`total`) | `workers/api/src/routes/tests/02-history.ts:62` | SQL: `questions.is_published = true` + `questions.archived_at is null`; тест — `:56` | **FILTERED** (`total` = 67, не 129) |
| Старт попытки `POST /tests/:id/start` / `:id/attempts` (снимок попытки) | `04-attempts.ts:123` → RPC `medbiohim_start_test_attempt`; SQL: `database/migrations/20261220draft_fix_start_test_attempt.sql:284-288` (то же в `20261216070000_question_snapshot_criteria.sql:171-175`, `20261012_secure_test_attempt_rpc.sql:182-186`) | SQL: `q.is_published = true AND q.archived_at IS NULL` | **FILTERED** |
| Guard «тест из одних самопроверок» до RPC | `answer-status.ts:141-150` | JS: `question.is_published !== true \|\| question.archived_at != null → continue` | **FILTERED** |
| Разбор попытки `GET /tests/attempts/:id/review` | `07-review.ts:67` → `lib/attempt-review.ts:88` | JS: `q.is_published !== true \|\| q.archived_at != null → continue` | **FILTERED** |
| Проверочный прогон `GET/POST /tests/retest` | `06-retest.ts:153-222` | Состав — из `question_snapshot` попытки (архивных там быть не могло: см. RPC выше); `test_questions` не читает | **N/A** (снимок) |
| Подготовка: набор вопросов теста `POST /tests/:id/preparation/start` | `integrations/cloudflare-api/src/planner.js:1189` (чтение связей без фильтра) → `:1237` (вопросы по id) | ids из `test_questions` берутся без фильтра, но потом вопросы читаются с `is_published: eq.true, archived_at: is.null` (`:1237`); кандидаты — только из `questionById` (`:1251`) | **FILTERED** для текста/состава (`total_questions = 67`); **COUNT-ONLY** для диапазона `from`/`to` — см. ниже |
| Подготовка: позиционный срез `from`/`to` («вопросы 1–20») | `planner.js:1214-1216` (срез **до** фильтра `:1237`) | Нет: срез идёт по `ids`, куда входят id архивных вопросов из `test_questions` | **COUNT-ONLY (LEAK позиций)**: архивные id занимают места в срезе, затем выпадают на `:1237` → студент, запросивший «1–20», получает меньше 20 вопросов, а для `histology-mbh:embryology` (62 архивных из 129) границы «1–20» вообще не совпадают с видимым банком |
| Подготовка: фолбэк «тема/модуль», если связей нет | `planner.js:1202` | SQL: `is_published: eq.true, archived_at: is.null` | **FILTERED** |
| Подготовка: `scope=bank` (весь банк предмета) | `planner.js:1156-1162` | SQL: `is_published: eq.true, archived_at: is.null` | **FILTERED** |
| Подготовка: сам тест | `planner.js:1143` | Только `is_published: eq.true` — **без** `archived_at: is.null` | **дыра (не про вопросы)**: тест, архивированный преподавателем (`teacher/tests.ts:268` ставит только `archived_at`, публикацию не снимает), остаётся стартуемым по прямому id. В выгрузке таких тестов 0 (`pub ∧ arch` = 0), но правило одностороннее |
| Чтение/сохранение/финиш/разбор подготовки (`GET /preparation/:id`, `PATCH`, `/finish`, `/ai-review`) | `workers/api/src/routes/preparation.ts:126-330` → `planner.js:1463,1558,1674,1856` | Работают по `question_snapshot` сессии, `test_questions` не перечитывают | **N/A** |
| `GET /tests/curriculum-map` (`question_count` по темам) | `01-catalog.ts:113-123` → view `test_curriculum_map`; SQL: `database/migrations/20261026000000_add_test_curriculum_map_view.sql:34-36,57-59` | SQL: `q.is_published and q.archived_at is null` | **FILTERED** |
| `GET /tests/assignments` (`question_count`) | `02-history.ts:109-110,152` | `question_count` — колонка `test_assignments` (ставит преподаватель), не счёт связей; тест фильтруется `tests.is_published` + `tests.archived_at is null` | **N/A** |
| `GET /tests/:id` → дубли банков (`duplicate_of`) | `catalog-dedupe.ts` по `questionSets` из `catalog-snapshot.ts:79-95` | Наборы вопросов собраны с фильтром (`:80-83`) | **FILTERED** |
| Тренажёр `GET /trainers/feed` | `workers/api/src/routes/trainers/01-feed.ts:72-78` | Читает `trainer_feed_cards` (`is_published`, `is_archived`), а не `test_questions`; вопрос — JSON внутри карточки (`trainers/shared.ts:176`) | **N/A** |
| SRS / мини-квиз по лекциям / практика вопросов | `srs/01-summary.ts:70,136`, `srs/shared.ts:187`, `questions.ts:226`, `questions-practice.ts:72,134,152`, `question-of-day.ts:53,68`, `question-traps.ts:55`, `me-next-step.ts:139` | SQL `is_published = true` + `archived_at is null` во всех перечисленных | **FILTERED** (к `test_questions` не относятся, но проверено) |
| Мини-квиз: проверка ответа `POST /questions/mini-quiz/check` | `workers/api/src/routes/questions.ts:275` | Только `is_published = true`, **без** `archived_at` | **дыра (не про наши 955)**: архивный вопрос с `is_published = true` прошёл бы. Среди 955 таких нет (все `is_published = false`), т.е. на текущих данных LEAK = 0 |
| Журнал ошибок `GET /tests/mistakes` | `mistakes.ts:70-100`, текст вопроса `:101-103` | Источник — `test_answers` + `question_snapshot` попытки; по id вопроса читается `questions(id,text,type)` без фильтра, но id берутся только из снимков попыток (архивных там не было) | **N/A** (снимок) / FILTERED by construction |
| Готовность `GET /tests/readiness`, отработка `POST /tests/:id/drill` | `08-readiness.ts:60-68`, `05-drill.ts:30-47` | `test_questions` не читают | **N/A** |

### Прод: преподаватель/админ (для полноты — «где фильтра нет»)

| Путь | файл:строка | Фильтр | Вердикт |
|---|---|---|---|
| Список тестов преподавателя `GET /teacher/tests` (`question_count`) | `workers/api/src/routes/teacher/tests.ts:55-62` (счёт `test_questions.select("test_id")` без фильтра), `:73` | Нет: считаются все связи, включая архивные | **COUNT-ONLY (преподаватель)**: `histology-mbh:embryology` показывается как 129 вопросов вместо 67 |
| Аналитика назначения `GET /teacher/assigned-tests/:id/analytics` | `workers/api/src/routes/teacher/assigned-tests/04-analytics.ts:38-43` (связи + `question:questions(id,text)`), `:47-48` | Нет: ни `is_published`, ни `archived_at` | **LEAK (преподаватель)**: текст архивного вопроса из `test_questions` попадает в строку аналитики, даже если в снимках попыток его нет (в список `questionIds` идёт `:52`) |
| Валидация контента `GET /admin/content/validate` | `workers/api/src/routes/admin/overview.ts:94-105` | Нет: считает все связи; проверка `published_test_without_questions` (`:108`) | **COUNT-ONLY (админ)** — на вывод «у опубликованного теста есть вопросы» не влияет, разве что маскирует тест, где опубликованных вопросов 0, а архивных >0 |
| Модерация теста `GET /admin/tests/:id` | `workers/api/src/routes/admin/tests.ts:60-64` | JS: `q.is_published !== true \|\| q.archived_at != null → []` (как в `attempt-review.ts:88`) | **FILTERED** |
| Гейт эталона `questionInOpenAttempt` | `workers/api/src/routes/question-answer-gate.ts:15-24` | Читает `test_questions` по `question_id` без фильтра — намеренно консервативно (прячет эталон, если вопрос в любом тесте с открытой попыткой/назначением) | **не LEAK** (закрывает показ, а не открывает) |

### Shadow `integrations/cloudflare-api/src` (не прод; фолбэк-воркер)

| Путь | файл:строка | Фильтр | Вердикт |
|---|---|---|---|
| `getSupabaseTestDetail` / `getSupabaseTestBankDetail` (состав теста + `questions_count`) | `test-attempts.js:242-250` (чтение), `:43-47` (`snapshotFromRows`: `if (!q \|\| !q.id \|\| q.archived_at) continue`) | Архив — JS-фильтр (`:47`). `is_published` **не проверяется** | **FILTERED** (по архиву); отдельная дыра: неопубликованный, но не архивный вопрос прошёл бы |
| `getSupabaseBankProgress` | `test-attempts.js:453-460` | SQL: `questions.is_published = true` + `questions.archived_at is null` | **FILTERED** |
| `getSupabaseTestCurriculumMap` | `test-catalog.js:110-116,145-168` | SQL: `is_published = true` + `archived_at is null`; `test_questions` не читает | **FILTERED** |
| `listSupabasePublishedTests` (каталог shadow) → `questions_count` | `supabase-auth.js:1728-1743` (счёт связей `test_id,order_index` без фильтра), `:1800` | Нет: `questions_count` = все связи `test_questions` | **COUNT-ONLY (shadow)**: в карточке будет 129 вместо 67. В прод этот код не попадает (импортов нет) |
| `listSupabaseSubjects` / прочее в `supabase-auth.js` | `:770` (`is_published` + `archived_at is null`), `:1702-1704` (тесты) | Есть | **FILTERED** |

### Фронт `src/` (кто откуда берёт число вопросов)

| Место | файл:строка | Откуда число | Вердикт |
|---|---|---|---|
| Модель карточки теста TestsHub | `src/components/tests/tests-hub-model.ts:240` (`questions_count ?? question_count`) | Ответ `GET /tests` (`01-catalog.ts:94`) | **FILTERED** (API уже отфильтровал) |
| Плитки тестов на странице предмета | `src/components/subjects/SubjectPracticePanels.tsx:76` | Тот же каталог | **FILTERED** |
| Страница банка `/tests/bank/:id` | `src/app/tests/bank/[id]/page.tsx:65,69` (`questions.length`) | Ответ `GET /tests/:id?view=bank` (массив уже без архивных) | **FILTERED** |
| Legacy-каталог MC `portalContent.ts` | `src/lib/portalContent.ts:248-261` (`questions_count`) | `fetchTestsCatalog` → `GET /tests` (`collectionContent.ts:41-48`) | **FILTERED** |
| Страницы подготовки/попытки | `src/app/tests/preparation/[id]/page.tsx:44-55`, `src/components/test-prep/AttemptRunner.tsx:60` | `page.questions.length` из `/preparation/*` и `/tests/*` | **FILTERED** |
| Клиентский счёт архива/публикации в админке тестов | `src/components/admin/tests-hub/useTestQuestions.ts:89`, `useAdminTests.ts:80,109` | Свои фильтры `!archived_at` (админка) | **FILTERED** |
| Свой счёт вопросов во фронте по `test_questions` | — | Не найден: `src/**` не запрашивает `test_questions` напрямую (только админский импорт `content-import/page.tsx`, `workshop`-конвертер, `WorkshopQueue` — это запись, не чтение состава) | **N/A** |

## Сводка по вердиктам (прод, студент)

- **LEAK архивного вопроса студенту: 0 путей.** Ни один продовый маршрут не отдаёт текст/варианты архивного вопроса из `test_questions`.
- **COUNT-ONLY у студента: 1** — позиционный срез `from`/`to` в подготовке (`planner.js:1214-1216` до фильтра `:1237`).
- **FILTERED: 12** продовых путей чтения (каталог/`questions_count`, состав теста, превью, bank-progress, RPC старта, guard самопроверок, разбор, подготовка-состав, подготовка-фолбэк, подготовка `scope=bank`, curriculum-map view, дубли) + 2 N/A по снимку + 2 N/A по тренажёру/SRS.
- **Дыры «не про архив» (на 955 связях не срабатывают, все 955 вопросов `is_published = false`)**: `questions.ts:275` (mini-quiz/check — только `is_published`), `test-attempts.js:47` (shadow — нет `is_published`), `planner.js:1143` (архивный тест с `is_published = true` стартует подготовку).
- **Вне студента**: преподаватель — 1 COUNT-ONLY (`teacher/tests.ts:55-62`) и 1 LEAK (текст архивного вопроса в аналитике, `04-analytics.ts:39-43`); админ — 1 COUNT-ONLY (`overview.ts:94-108`); shadow — 1 COUNT-ONLY (`supabase-auth.js:1728-1743,1800`).

## Что чинить

Код в прод-контуре **можно не трогать ради самого факта архива**: студент архивных вопросов не видит, число вопросов в каталоге/карточке/прогрессе/подготовке/попытке/разборе уже совпадает с реально доступным (67, а не 129). Достаточно данных: убрать (или перепривязать к актуальным дублям) 955 связей `test_questions` на `archived_at is not null` — это лечит и прод, и shadow, и преподавательские счётчики, и лишние строки в выборках.

Минимальные правки кода (если хочется закрыть дыры независимо от данных) — по возрастанию приоритета:

1. `integrations/cloudflare-api/src/planner.js:1214-1216` — применять срез `from`/`to` **после** фильтра `:1237` (то есть к `candidates`, а не к `ids`), либо фильтровать id на `:1189` join-ом: `select: "question_id,order_index,questions!inner(id)"` с `questions.is_published: eq.true, questions.archived_at: is.null`. Убирает COUNT-ONLY у студента.
2. `integrations/cloudflare-api/src/planner.js:1143` — добавить `archived_at: "is.null"` в выборку теста (и в `:1463`-подобных проверках, если читают тест). Закрывает старт подготовки на архивированном тесте (`teacher/tests.ts:268` не снимает `is_published`).
3. `workers/api/src/routes/teacher/tests.ts:55-62` — считать `test_questions` через `questions!inner(id)` с `questions.is_published: eq.true`, `questions.archived_at: is.null` (как `catalog-snapshot.ts:79-86`). Убирает COUNT-ONLY у преподавателя.
4. `workers/api/src/routes/teacher/assigned-tests/04-analytics.ts:39-43` — тот же embedded-фильтр (`questions.is_published`, `questions.archived_at`) или фильтр в JS после map (`:45-49`). Убирает текст архивного вопроса из аналитики.
5. `workers/api/src/routes/questions.ts:275` — добавить `.is("archived_at", null)` в `/mini-quiz/check` (единообразие с `:226`).
6. (shadow, не прод) `integrations/cloudflare-api/src/supabase-auth.js:1728-1732` — присоединить `questions!inner(id)` с `questions.is_published` + `questions.archived_at`, иначе `questions_count` завышен; `test-attempts.js:47` — добавить `|| q.is_published === false` в `snapshotFromRows`.
7. Дешёвая страховка на уровне БД (pack-309/310): `loadBankQuestionLinks` (`tests/shared.ts:19-34`) читает связи без фильтра и полагается на JS в 4 местах — серверный фильтр в `shared.ts:8` (`questions!inner` + фильтры) сделал бы невозможным забыть проверку при пятом вызове.

## Чего не хватило

- **Фактическое состояние прод-БД и прод-функций**: проверить, что на проде развёрнута именно редакция RPC из `database/migrations/20261220draft_fix_start_test_attempt.sql` (файл в `database/migrations`, а не в `supabase/migrations`; применён ли он — по коду не видно). Если прод живёт со старой редакцией RPC без `q.archived_at IS NULL`, старт попытки был бы LEAK — это стоит подтвердить `pg_get_functiondef` (координатору, не мне: прод-БД трогать запрещено).
- Не проверялось живым запросом: сколько из 53 опубликованных тестов с архивными связями реально открываются студенту именно через `preparation/start` с `from`/`to` и какой процент это составляет — оценка «1–20 из 129» сделана по данным, без вызова API.
- Не проверялись `test/` (тесты-контракты) на наличие ассертов по `questions_count`: правки из раздела «что чинить» могут потребовать синхронизации фикстур; это работа pack-310 (CI-гейт) / pack-311 (сверка seeds↔БД).
- В shadow-коде `tutor.js`, `trainings.js`, `mini-quiz.js`, `srs.js` чтение вопросов фильтруется (`archived_at: "is.null"` в `mini-quiz.js:163,211,321`, `srs.js:166,243`, `tutor.js:158`), но `test_questions` там не используется вовсе — в таблицу не включал, потому что путей 0.
- Файлы pack-309/310/311 не читались и не изменялись.
