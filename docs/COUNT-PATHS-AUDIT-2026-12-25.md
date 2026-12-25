# COUNT-PATHS-AUDIT — счётчики вопросов/связей теста без фильтра is_published/archived_at

Волна 47, pack-334. Дата: 2026-12-25. Репозиторий: `medbiohim-main`, ветка `main` (коммит `00ce9ece`).
Только чтение кода (`rg`/`read_file`); код не менялся, прод-БД не трогалась.

**Вход (замер координатора по прод-БД 25.12):** в опубликованных тестах 235 черновых вопросов
(`questions.is_published=false, archived_at is null`) в 39 тестах и 34 группы точных дублей
(text+answer+media) в 12 тестах.

**Топология.** Прод-API — `workers/api/src/**`; из `integrations/cloudflare-api/src/**` в прод идут
только `planner.js`, `question-format.js` и т.п. (`integrations/cloudflare-api/wrangler.toml:1-13` —
«SHADOW ONLY»). `test-attempts.js`, `test-catalog.js`, `listSupabasePublishedTests` из
`supabase-auth.js` — shadow-код (в `workers/api/src` не импортируются); ниже помечены `(shadow)`.

## Таблица путей

Вердикты: **FILTERED** — черновики/архив отсекаются (указано где); **COUNT-ONLY** — текст вопроса
не утекает, но число искажено; **SAFE** — путь не про счётчик или намеренно консервативен;
**N/A** — не считает связи/вопросы.

| file:line | что | фильтр (`is_published` / `archived_at`) | потребитель | вердикт |
|---|---|---|---|---|
| `workers/api/src/routes/tests/catalog-snapshot.ts:51-53` | тесты каталога | SQL: `is_published=true` + `archived_at is null` | студент (`GET /tests`) | FILTERED |
| `workers/api/src/routes/tests/catalog-snapshot.ts:79-86` | страницы `test_questions` + `questions!inner` для `questions_count`/`questionSets` | SQL: `questions.is_published=true`, `questions.archived_at is null` (строки 82-83) | студент | FILTERED (pack-313/325, фикс на месте) |
| `workers/api/src/routes/tests/catalog-snapshot.ts:98-102` | head-счёт `totalLinks` для пагинации | SQL: те же оба фильтра (101-102) | студент | FILTERED |
| `workers/api/src/routes/tests/catalog-snapshot.ts:90` | `counts` инкрементируется на **каждую** живую связь | живые, но дубли (разные `question_id`, одинаковый текст) считаются дважды | студент | FILTERED по черновикам; дубли считаются дважды (см. ниже) |
| `workers/api/src/routes/tests/catalog-snapshot.ts:130-169` | фолбэк `questions_count` по теме/модулю, если живых связей 0 | SQL: `is_published=true` + `archived_at is null` (148-150) | студент | COUNT-ONLY (край): тест, у которого все связи — черновые/архивные, но есть `topic_id/module_id`, получает число всех опубликованных вопросов темы вместо 0 |
| `workers/api/src/routes/tests/01-catalog.ts:59,94` | `questions_count` карточки из `catalog.counts`, `duplicate_of` из `questionSets` | наследует фильтры снапшота | студент | FILTERED |
| `workers/api/src/routes/tests/03-banks.ts:45,63-65` | превью автора: связи из `loadBankQuestionLinks`, JS-отбор `q.is_published === true && q.archived_at == null` | SQL (`shared.ts:8,27-28`) + JS (65) | автор/админ | FILTERED |
| `workers/api/src/routes/tests/03-banks.ts:173-175,201,206-208` | карточка/состав теста `GET /tests/:id` (и `?view=bank`) | тест — SQL `is_published=true`+`archived_at is null` (175); вопросы — SQL (201→`shared.ts:27-28`) + JS (208) | студент | FILTERED |
| `workers/api/src/routes/tests/03-banks.ts:283` | ответ отдаёт `{test, questions, source, view}` — **`total`/`question_count` не отдаёт** | — | студент | N/A (фронт считает `questions.length`, `src/app/tests/bank/[id]/page.tsx:70-75`) |
| `workers/api/src/routes/tests/shared.ts:8,22-31` | `loadBankQuestionLinks` — состав теста страницами | SQL: `question.is_published=true`, `question.archived_at is null` (27-28) + JS в вызовах | студент/преподаватель/админ | FILTERED (pack-325, фикс на месте) |
| `workers/api/src/routes/tests/02-history.ts:56,62-65` | `GET /tests/:id/bank-progress`: `total` = число живых связей | SQL: тест — оба фильтра (56); связи — `questions.is_published=true` + `questions.archived_at is null` (62) | студент | FILTERED (фикс на месте) |
| `workers/api/src/routes/tests/02-history.ts:66-74` | `answered/correct/wrong` по `test_preparation_results` в пределах `questionIds` | ограничены живыми id (62-64) | студент | FILTERED |
| `workers/api/src/routes/tests/02-history.ts:109-110,152` | `GET /tests/assignments`: `question_count` — **колонка `test_assignments`**, не счёт связей; тест фильтруется `tests!inner` (110) | тест — `tests.is_published=true` + `tests.archived_at is null`; сам `question_count` — ввод преподавателя | студент | N/A (см. раздел про `question_count` ниже) |
| `workers/api/src/routes/tests/04-attempts.ts:116-124` | guard состава (`loadPublishedQuestionStatuses`) + RPC старта `medbiohim_start_test_attempt` | guard — JS (150); RPC — SQL (см. строку миграций) | студент | FILTERED |
| `workers/api/src/routes/tests/answer-status.ts:136-151` | `loadPublishedQuestionStatuses`: читает `test_questions` без embedded-фильтра, отсекает в JS (150) | JS: `question.is_published !== true \|\| question.archived_at != null → continue` | студент | FILTERED |
| `workers/api/src/routes/tests/07-review.ts:67,78` | разбор попытки: состав из `loadBankQuestionLinks`, `buildReviewQuestions` | SQL `shared.ts:27-28` + JS `attempt-review.ts:88` | студент | FILTERED |
| `workers/api/src/routes/tests/06-retest.ts:170-175` | retest: состав из `question_snapshot`, статусы из `questions` | по снимку (RPC уже отфильтровал); `loadAnswerStatuses` без фильтра — только `answer_status` | студент | FILTERED (снимок) |
| `workers/api/src/routes/tests/08-readiness.ts:59-64` | повторение по темам: `test_preparation_results` + `questions!inner(topic_id)` | фильтра `is_published`/`archived_at` нет | студент | SAFE (не счётчик банка: метаданные по ответам самого студента; черновой ответ может дать `repeated=true` теме) |
| `workers/api/src/routes/tests/08-readiness.ts:66-76` | считает ответы по темам | — | студент | N/A (не вопросы банка) |
| `workers/api/src/routes/questions.ts:45,53` | список вопросов банка (`count: exact`) | SQL: `is_published=true` + `archived_at is null` | студент | FILTERED |
| `workers/api/src/routes/questions.ts:158-160,191-193` | счёт по темам/предметам | SQL: `is_published=true` + `archived_at is null` | студент | FILTERED |
| `workers/api/src/routes/questions.ts:226,277` | мини-квиз / проверка ответа | SQL: `is_published=true` + `archived_at is null` (оба) | студент | FILTERED |
| `workers/api/src/routes/questions-practice.ts:71-72,133-134,151-152,219,264` | практика вопросов | SQL: оба фильтра | студент | FILTERED |
| `workers/api/src/routes/srs/01-summary.ts:66-70,133-136`; `srs/shared.ts:184-187` | SRS-карточки | SQL: оба фильтра | студент | FILTERED |
| `workers/api/src/routes/question-of-day.ts:50-53,65-68`; `question-traps.ts:51-55`; `questions-confidence.ts:33-37,42-46` | вопрос дня / ловушки / уверенность (в т.ч. `count: exact`) | SQL/embedded: оба фильтра | студент | FILTERED |
| `workers/api/src/routes/me-next-step.ts:135-139` | `volume` предмета (`count: exact`) | SQL: оба фильтра | студент | FILTERED |
| `workers/api/src/routes/me-next-step.ts:117` | метаданные вопросов по id из `user_question_states` | фильтра нет | студент | SAFE (не счётчик) |
| `workers/api/src/routes/search/sources/questions.ts:9-12` | поиск по вопросам | SQL: оба фильтра | студент | FILTERED (pack-325, фикс на месте) |
| `workers/api/src/routes/content-changelog.ts:57-58` | счётчики changelog | SQL: оба фильтра | админ | FILTERED |
| `workers/api/src/routes/admin/overview.ts:27-28` | плитки сводки «Тесты»/«Вопросы» (`count: exact`) | только `.is("archived_at", null)`; **`is_published` не фильтруется** | админ | COUNT-ONLY: плитка «Вопросы» включает 235 черновиков (и черновые тесты в «Тесты») |
| `workers/api/src/routes/admin/overview.ts:94-98` | `GET /admin/content/validate`: читает все `test_questions` без фильтра | нет (все связи) | админ | COUNT-ONLY |
| `workers/api/src/routes/admin/overview.ts:104-110,117` | `counts[tid]` по всем связям; `published_test_without_questions` | нет: черновые/архивные связи считаются как «вопросы есть» | админ | COUNT-ONLY: может маскировать опубликованный тест, у которого 0 живых вопросов, но есть черновые/архивные связи |
| `workers/api/src/routes/admin/tests.ts:60-65,80` | печать варианта: `loadBankQuestionLinks` + JS-отбор | SQL + JS (65) | админ/модератор | FILTERED |
| `workers/api/src/routes/teacher/tests.ts:55-64,81` | `GET /teacher/tests` → `question_count` | SQL: `questions!inner` + `questions.is_published=true` + `questions.archived_at is null` (60-63) | преподаватель | FILTERED (pack-313, фикс на месте) |
| `workers/api/src/routes/teacher/tests.ts:200,205` | создание своего теста: `question_count = insertedIds.length` | вставленные вопросы имеют `is_published: true` (строка 167), только что созданы | преподаватель | SAFE |
| `workers/api/src/routes/teacher/assigned-tests/04-analytics.ts:44-54` | аналитика назначения: связи + `question:questions(...)`, JS-фильтр (52-54) | JS: `is_published === true && archived_at == null` | преподаватель | FILTERED (pack-326, фикс на месте) |
| `workers/api/src/routes/teacher/assigned-tests/01-create.ts:26,37-41,92,112` | создание назначения: `question_count` берётся из тела запроса (1..500) или null | не считается по связям | преподаватель | N/A (пользовательское значение) |
| `workers/api/src/routes/teacher/assigned-tests/02-list.ts:33,94` | список назначений преподавателя | `question_count` — та же колонка | преподаватель | N/A |
| `workers/api/src/routes/question-answer-gate.ts:16-20` | `questionInOpenAttempt`: `test_questions` по `question_id` без фильтра | намеренно нет | студент (гейт эталона) | SAFE (консервативно прячет эталон, а не открывает) |
| `workers/api/src/routes/teacher/students.ts:299-305`; `teacher/review.ts:156`; `tests/mistakes.ts:101-104`; `tests/matching-payload.ts:94`; `lib/question-media.ts:27`; `lib/mastery-source.ts:203`; `lib/topic-stats.ts:37,71` | чтения `questions` по id из попыток/ответов/снимков | `is_published` не фильтруется; для архивных текст/эталон гасится в `teacher/students.ts:306-315`, `lib/mastery-source.ts:205-209`, `attempt-review.ts` | студент/преподаватель | SAFE (не счётчики; см. примечание) |
| `workers/api/src/routes/ai/breakdown.ts:158-172`; `ai/chat.ts:234-245`; `ai/disputed.ts:62-68` | чтение вопроса ИИ/очередью споров | JS/SQL: `is_published` + `archived_at` | студент/ИИ | FILTERED |
| `integrations/cloudflare-api/src/planner.js:1143-1145` | старт подготовки: сам тест | SQL: `is_published=eq.true` + `archived_at=is.null` | студент (прод) | FILTERED (pack-315, фикс на месте) |
| `integrations/cloudflare-api/src/planner.js:1191,1244,1258` | набор подготовки: `test_questions` читается без фильтра (1191), затем вопросы только живые (1244) и кандидаты — из `questionById` (1258) | итоговый состав — SQL `is_published=eq.true`, `archived_at=is.null` (1244) | студент (прод) | FILTERED (черновики не попадают в `ids`/`snapshot`) |
| `integrations/cloudflare-api/src/planner.js:1216-1222` | срез `from`/`to` | `liveRows` с обоими фильтрами (1220), срез после фильтра | студент (прод) | FILTERED (pack-312, фикс на месте) |
| `integrations/cloudflare-api/src/planner.js:1458,1558` | `total_questions: ids.length` | по уже отфильтрованным `ids` | студент (прод) | FILTERED |
| `database/migrations/20261220draft_fix_start_test_attempt.sql:284-288` (то же `20261216070000_question_snapshot_criteria.sql:171-175`, `20261012_secure_test_attempt_rpc.sql:182-186`) | RPC `medbiohim_start_test_attempt`: `question_snapshot` | SQL: `q.is_published = true AND q.archived_at IS NULL` | студент | FILTERED |
| `integrations/cloudflare-api/src/test-attempts.js:43-47,243-250,262-264` (shadow) | `loadTestQuestions` / `snapshotFromRows`: SQL фильтрует `questions.is_published=eq.true` (246), архив — JS (47) | SQL `is_published` + JS `archived_at`; `questions_count` (275) = длина этого снимка | shadow | FILTERED (pack-328, фикс на месте) |
| `integrations/cloudflare-api/src/test-attempts.js:454-461` (shadow) | `getSupabaseBankProgress`: `total` | SQL: `questions.is_published=eq.true` + `questions.archived_at=is.null` | shadow | FILTERED |
| `integrations/cloudflare-api/src/supabase-auth.js:1728-1743,1800` (shadow) | `listSupabasePublishedTests`: `select=test_id,order_index` по `test_questions` **без вложенного вопроса и без фильтров**, затем `counts.set` и `questions_count` | **нет**: считаются все связи `test_questions`, включая черновые и архивные | shadow (каталог) | COUNT-ONLY (shadow): 129 вместо 67; в прод-воркер не импортируется |
| `integrations/cloudflare-api/src/supabase-auth.js:770,1702-1704` (shadow) | поиск вопросов / список тестов | SQL: `is_published=eq.true`, `archived_at=is.null` | shadow | FILTERED |
| `integrations/cloudflare-api/src/test-catalog.js:145-156,215` (shadow) | `question_count` по темам | SQL: оба фильтра | shadow | FILTERED |
| `database/migrations/20261107090000_test_assignments.sql:21,30` (и `supabase/migrations/20261107090000_test_assignments.sql:21,30`) | колонка `test_assignments.question_count int` | не вычисляется в БД: ни default, ни триггера | — | N/A (значение приходит от преподавателя) |

## Отдельно: `catalog-snapshot.ts` vs `03-banks.ts`

- **Карточка каталога** (`GET /tests`): число вопросов = `catalog.counts` (`catalog-snapshot.ts:79-95`, `01-catalog.ts:94`), считается по страницам связей с `questions!inner` и SQL-фильтрами `questions.is_published = true`, `questions.archived_at is null` (82-83; head-счёт 98-102 — те же фильтры). Итог: для теста с черновиками карточка показывает **только живые** вопросы.
- **Карточка/состав теста** (`GET /tests/:id`, `?view=bank`): `03-banks.ts:201` → `loadBankQuestionLinks` (`shared.ts:22-31`) с теми же SQL-фильтрами (`27-28`) + JS-проверка (`208`). **`total`/`question_count` в ответе нет** (`03-banks.ts:283`), фронт берёт `questions.length` (`src/app/tests/bank/[id]/page.tsx:70-75`). Число в каталоге и длина списка в банке совпадают: оба отбрасывают черновые и архивные (для теста с черновиками — 26 и 26; 50 против 26 кодом не объясняется, см. `question_count` ниже).
- **Дубли.** `counts` инкрементируется на каждую живую связь (`catalog-snapshot.ts:90`), поэтому две разные строки `questions` с одинаковыми text+answer+media в одном тесте дают **2**, а не 1 — и в каталоге, и в `GET /tests/:id` (список содержит обе), и в `bank-progress` (`total` дедуплицирует только по `question_id`, `02-history.ts:64`), и в RPC-снимке (`jsonb_agg` без `DISTINCT`, миграции выше), и в `teacher/tests.ts`, и в shadow. Дедупликация по контенту есть только в `questionSets` (`catalog-snapshot.ts:94`, отпечаток `shared.ts:40-61`) и используется **исключительно** для скрытия тестов-копий в `catalog-dedupe.ts` — на счётчик она не влияет. Вывод: расхождения «каталог vs банк» из-за дублей нет, но все счётчики завышены на число дублей; отпечаток `testQuestionFingerprint` не включает `media` (учитывает text/options/answer).
- **Край фолбэка** (`catalog-snapshot.ts:130-169`): если у теста 0 живых связей, но есть `topic_id/module_id`, карточка получает `questions_count` = число всех опубликованных вопросов темы/модуля (148-150), хотя банк `GET /tests/:id` отдаст `questions: []`. Это единственное место в прод-счётчиках студента, где число может разойтись с составом; для 39 тестов с 235 черновиками срабатывает только если у теста **все** связи черновые/архивные.

## Отдельно: `02-history.ts:109` и `test_assignments.question_count`

- `GET /tests/assignments` (`02-history.ts:109-110,152`) отдаёт `question_count` как есть из колонки `test_assignments.question_count`; тест при этом фильтруется `tests.is_published=true` и `tests.archived_at is null` (110).
- Колонка объявлена как `question_count int` (`supabase/migrations/20261107090000_test_assignments.sql:21`, check `>= 1` — строка 30), **default/триггера/пересчёта в миграциях нет** (`rg question_count` по `database/`/`supabase/` даёт только определения/чтения, не заполнение по связям). Значение пишется из тела запроса при создании назначения (`01-create.ts:26,92,112`, валидация 1..500 — строки 37-41) и возвращается в `02-list.ts:94`.
- UI: студент показывает колонку (`src/components/tests/AssignedTests.tsx:135`) и подставляет её в ссылку подготовки `count=` (строка 153; сервер это лишь параметр выборки, не ограничение); преподаватель видит её в списке назначений (`TestAssignments.tsx:288-290`) и в опциях выбора теста — уже живой счёт из `teacher/tests.ts` (`TestAssignments.tsx:381`).
- **Предупреждение:** если назначение создано со старым/ручным `question_count` (например 50, когда живых вопросов 26 — старый UI до pack-313 мог подставить счёт по всем связям, либо преподаватель ввёл число сам), студент увидит «вопросов: 50» при банке из 26. Код это значение не пересчитывает и не сверяет. В прод-БД, сколько таких строк, не проверялось (доступ к прод-БД запрещён).

## Проверка ранее починенных мест

| место | статус |
|---|---|
| `02-history.ts:62` | фикс на месте: оба SQL-фильтра по `questions` |
| `03-banks.ts:65,174-175,208` | на месте: тест — оба SQL-фильтра (175), вопросы — JS (65, 208) и SQL в `shared.ts:27-28` |
| `shared.ts:27` | на месте: `.eq("question.is_published", true)` + `.is("question.archived_at", null)` (27-28) |
| `catalog-snapshot.ts:80-101` | на месте: фильтры и в страницах (82-83), и в head-счёте (101-102) |
| `search/sources/questions.ts` | на месте: строки 11-12 |
| `teacher/tests.ts:55-65` | на месте: `!inner` + оба фильтра (60-63) |
| `04-analytics.ts:38-57` | на месте: JS-фильтр (52-54) после select (46) |
| `admin/overview.ts:25-28` | **частично**: архивный фильтр есть (27-28), но `is_published` нет — плитка «Вопросы» включает 235 черновиков (см. кандидаты) |
| `planner.js:1143,1214-1221` | на месте: тест с `archived_at=is.null` (1145), срез по `liveRows` (1220-1222) |
| `integrations/cloudflare-api/src/test-attempts.js:244` | на месте: `questions.is_published=eq.true` (246), архив — JS `snapshotFromRows:47` |

## Кандидаты и минимальные правки

1. **`workers/api/src/routes/admin/overview.ts:28` — COUNT-ONLY (админ).** Плитка «Вопросы» считает все неархивные вопросы, включая 235 черновиков. Минимальная правка в 1 строку: добавить `.eq("is_published", true)` после `.is("archived_at", null)`. (Для плитки «Тесты», `:27`, аналогично можно `.eq("is_published", true)`, если черновые тесты не должны входить в «живой банк».)
2. **`workers/api/src/routes/admin/overview.ts:104-110` — COUNT-ONLY (админ, validate).** Связи считаются без фильтра, `published_test_without_questions` маскируется черновыми/архивными связями. Минимальная правка: на `:106` считать `counts[tid]` только для живых вопросов (в `questions` уже выбраны `is_published,archived_at`, `:95`), для чего перед инкрементом проверить `questionById.get(qid)?.is_published === true && !questionById.get(qid)?.archived_at` (живой счёт) и отдельно оставить проверку сирот.
3. **`integrations/cloudflare-api/src/supabase-auth.js:1729-1732` — COUNT-ONLY (shadow).** `listSupabasePublishedTests` считает все связи. Правка: `select` → `"test_id,order_index,questions!inner(id,is_published,archived_at)"` + `"questions.is_published": "eq.true"`, `"questions.archived_at": "is.null"`. В прод не идёт (shadow), приоритет низкий.
4. **`workers/api/src/routes/tests/catalog-snapshot.ts:130` — COUNT-ONLY (край, студент).** Фолбэк по теме/модулю срабатывает и тогда, когда связи есть, но все — черновые/архивные. Правка: отличать «связей нет вовсе» от «живых связей 0» (отдельный набор `testsWithAnyLinks` из нефильтрованного чтения или не применять фолбэк, если тест есть в `questionSets`/у него были связи) — 1-2 строки условия.
5. **`test_assignments.question_count` (данные/UI).** Код не пересчитывает колонку (`01-create.ts:92,112`, `02-history.ts:109,152`). Если в прод-БД есть назначения со старым числом (например 50 при 26 живых), UI студента (`AssignedTests.tsx:135`) покажет расхождение. Минимальная правка на чтении: в `02-history.ts:109` вместо колонки отдавать живой счёт (как `teacher/tests.ts:59-64`) или `null`, если колонка не должна быть авторитетной; либо разовая миграция-пересчёт по живым связям (в этом аудите не выполнялась).
6. **Дубли (34 группы в 12 тестах).** Код везде считает строки связей одинаково (каталог = банк = RPC); расхождения UI нет, но число завышено вдвое на дублях. Правка кода (дедуп в `consume`/`total`) создаст расхождение с RPC/`bank-progress`, которые тоже считают строки; правильнее данные — снять лишние живые связи (по образцу `database/migrations/20261224draft_unlink_dup_live_links.sql`, черновик) и/или перепривязать дубли.

## Вывод

- **В основном прод-контуре (студент/преподаватель) расхождения счётчиков с живым банком из-за 235 черновиков не подтверждены кодом:** каталог (`catalog-snapshot.ts:79-102` → `01-catalog.ts:94`), состав/банк (`03-banks.ts:201,206-208` + `shared.ts:27-28`), `bank-progress` (`02-history.ts:62`), guard/RPC/снимок (`answer-status.ts:150`, миграции RPC), подготовка (`planner.js:1191,1220,1244`), список тестов преподавателя (`teacher/tests.ts:59-64`) и аналитика (`04-analytics.ts:52-54`) считают только `is_published=true AND archived_at IS NULL`.
- **Подтверждено кодом (COUNT-ONLY):** (1) плитка «Вопросы» админки `admin/overview.ts:28` — считает неархивные, включая 235 черновиков; (2) `admin/content/validate` `admin/overview.ts:94-110` — все связи без фильтра; (3) shadow-каталог `supabase-auth.js:1728-1743,1800` — все связи (в прод не идёт); (4) край фолбэка `catalog-snapshot.ts:130-169` — тест без живых связей получает счёт вопросов темы/модуля; (5) хранимый `test_assignments.question_count` (`01-create.ts:92,112` → `02-history.ts:109,152` → `AssignedTests.tsx:135,153`) не пересчитывается и может показывать старое/ручное число, например «50» при 26 живых.
- **Дубли:** подтверждено кодом, что все счётчики считают связи, а не уникальные вопросы (`catalog-snapshot.ts:90`; `02-history.ts:64` дедуплицирует только по `question_id`; RPC `jsonb_agg` без `DISTINCT`), поэтому дубли считаются дважды везде одинаково — это завышение, а не расхождение между экранами; дедуп по контенту есть только в `questionSets` (`:94`) для скрытия тестов-копий.

## Осталось

- Не проверялось по прод-БД (запрещено): сколько из 39 тестов с 235 черновиками имеют **все** связи черновыми (сработает ли фолбэк `catalog-snapshot.ts:130`), и есть ли в `test_assignments` строки с `question_count`, расходящимся с живым счётом.
- Не запускались тесты/сборки (запрещено брифом); правки не вносились — только отчёт.
- Вне таблицы остались чтения `questions` по id из снимков/ответов без `is_published` (перечислены одной строкой таблицы: `teacher/students.ts:299`, `teacher/review.ts:156`, `tests/mistakes.ts:101`, `tests/matching-payload.ts:94`, `lib/question-media.ts:27`, `lib/mastery-source.ts:203`, `lib/topic-stats.ts:37,71`, `me-next-step.ts:117`) — они не счётчики; отдельно стоит решить, нужен ли в них `is_published`-фильтр (архивный текст там уже гасится, черновой — нет).
