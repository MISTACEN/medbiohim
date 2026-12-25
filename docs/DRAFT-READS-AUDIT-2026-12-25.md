# DRAFT-READS-AUDIT — черновые вопросы в чтениях `questions` по id (без фильтра `is_published`)

Волна 48, pack-340. Дата: 2026-12-25. Репозиторий: `medbiohim-main`, ветка `main` (общая копия дерева, HEAD `795981a7`).
Только чтение кода (`grep`/`read_file`); код не менялся (кроме этого файла), тесты не запускались, прод-БД не трогалась.

**Вход (замер координатора по прод-БД 25.12):** в прод-БД **211 черновых вопросов** (`questions.is_published=false, archived_at is null`) сцеплены с **39 опубликованными тестами**; **2 незавершённые попытки** от 11.12 (`attempt_kind in_progress`) на тестах `0556a114…` и `d7982947…` имеют в `question_snapshot` по **2 черновых вопроса**.
(В `docs/COUNT-PATHS-AUDIT-2026-12-25.md` тот же замер записан как «235 черновых вопросов в 39 тестах» — расхождение 211/235 см. в §5, п. 6.)
Все числа ниже помечены: **[коорд.]** — замер координатора, **[код]** — следует из кода.

## 1. Критерий вердикта

Черновик = `questions.is_published = false AND archived_at IS NULL`. Текущие страховки (pack-321/pack-326) гасят только **архивный** текст; черновик не проверяется нигде.

| вердикт | что значит |
|---|---|
| `LEAK-DRAFT` | черновой текст/варианты/эталон может получить **студент** (в т.ч. через снимок попытки/сессии) |
| `NEEDS-CODE` | нужен фильтр `is_published`, но черновой **эталон** (и студенту — контент) не уходит: получатель — преподаватель, либо уходят только метаданные/медиа |
| `SAFE` | путь доступен только админу/модератору (или штабу), либо чтение отдаёт только `id`/`answer_status`, которыми пользуется система |
| `FILTERED` | черновик уже отсекается (SQL или JS-проверкой `is_published !== true`) |

Почему черновик вообще может попасть в такие чтения **[код]**: id берутся из `test_attempts.question_snapshot`, `test_preparation_sessions.question_snapshot/question_ids`, `test_answers`, `test_preparation_results`, `user_question_states`. В снимок попытки при старте черновик не попадает (RPC `medbiohim_start_test_attempt` фильтрует `q.is_published = true AND q.archived_at IS NULL` — `database/migrations/20261220draft_fix_start_test_attempt.sql:285-288`), в подготовку — тоже (`integrations/cloudflare-api/src/planner.js:1220,1244`). Значит, черновик в снимке — это **вопрос, который был опубликован при старте попытки/сессии и снят с публикации позже**. Замер координатора подтверждает, что такие строки в прод-БД есть (2 попытки × 2 черновика **[коорд.]**). Дальше любое чтение «по id» возвращает **текущую (черновую) строку** `questions` — то есть уже отредактированный/незавершённый текст, варианты и эталон, а не копию из снимка.

## 2. Все чтения `questions` по id без фильтра `is_published` — `workers/api/src`

Перечисление: 51 совпадение `from("questions")` в `workers/api/src`, из них 6 — записи, **45 select-чтений** **[код]**; из них **25 — по id** (`.in("id"` / `.eq("id"`), из них **15 без `is_published`** (9 строк из восьми мест `COUNT-PATHS-AUDIT` + 6 новых строк). Встроенные `question:questions(...)` — 2 (`04-analytics.ts:46`, `answer-status.ts:142`), оба с JS-фильтром (см. `COUNT-PATHS-AUDIT`).

| file:line | потребитель | поля (что уходит наружу) | откуда id | вердикт | правка (минимальная) |
|---|---|---|---|---|---|
| `routes/teacher/students.ts:299-302` | преподаватель (`GET /teacher/students/:id/test/:testId/answers`, `requireTeachingCapability` :205; владелец теста/админ :224-228; студенту 403) | `id,text,answer,archived_at` → `items[].text` (:311,325), `items[].etalon` (:312,336, только `detail_level ≥ 3`), `items[].archived` (:309,326) | `test_preparation_results.question_id` + `test_answers.question_id` этого студента по тесту (:265-297) | **NEEDS-CODE** | в `:300` добавить `is_published` в select; в `:309` считать `hidden = archived \|\| question.is_published === false` и для `hidden` отдавать `text=""`, `etalon=""` (сейчас проверяется только `archived_at`); отдельный флаг `draft` — по желанию. Альтернатива одной строкой: `.eq("is_published", true)` в `:301` (тогда `text` → «—», `etalon` → `null`) |
| `routes/teacher/review.ts:156` | преподаватель/админ (`GET /teacher/review/open-answers`, `requireTeachingCapability` :89; тесты только свои/подключённые :25-39) | `id,text,answer,archived_at` → `question_text` (:76), `etalon` (:77), `archived` (:78) | `test_preparation_results` / `test_answers` студентов по его тестам, `grading_status in (pending,error)` (:102-120,153) | **NEEDS-CODE** | `is_published` в select `:156`; в `shapeAnswer` (`:67`) — `hidden = archived \|\| question.is_published === false`, для `hidden` `question_text: "—"`, `etalon: null` (как уже сделано для архивных `:76-77`) |
| `routes/tests/mistakes.ts:100-104` | **студент** (`GET /tests/mistakes`, `requireAuth`; UI `src/components/study/MistakeLog.tsx:115`) | `id,text,type` → `items[].question_text` (:122), `questions_type` (:123) | свои `test_answers` с `is_correct=false` (:70-79,96) | **LEAK-DRAFT** | `:102` → `.select("id,text,type,is_published,archived_at")`, далее `.in("id", questionIds).eq("is_published", true).is("archived_at", null)`; либо JS в `:117-122`: при `is_published === false \|\| archived_at` отдавать `question_text: ""` (сейчас архивный тоже отдаётся — строка `:101` без фильтра и без JS-проверки) |
| `routes/tests/matching-payload.ts:94` | **студент** (сессия подготовки: `routes/preparation.ts:117,141,269`) | `id,options,answer` → `question.options` (левая колонка из БД) и `question.match_right` (подписи правой колонки, строятся в т.ч. из `answer` — `:104`, `matchRightChoices:42`) | id вопросов-соответствий из уже выданного payload подготовки (`question_snapshot` сессии, `planner.js:1478-1555`) | **LEAK-DRAFT** | `:94` → `+ .eq("is_published", true).is("archived_at", null)`; при отсутствии строки — `continue` (`:98-101`), у вопроса останутся `options`/`match_rights` из снимка сессии (старая, опубликованная версия) |
| `lib/question-media.ts:27` | студент (`routes/preparation.ts:115,139,267`; `routes/tests/04-attempts.ts:144`) | `id,media` → подставляется в `question.media` уже выданных вопросов (:32-36) | id из уже выданного payload (снимок сессии/попытки) | **NEEDS-CODE** | `:27` → `+ .eq("is_published", true).is("archived_at", null)`; строки нет — медиа не подставляется. Текст/эталон не читаются; новая строка в ответ не добавляется |
| `lib/mastery-source.ts:203` | **студент** (`GET /progress/mastery` — `progress-mastery.ts:59`; `attachMasteryToTopics` — `study-prep/plan/01-plan.ts:77,151`) | `id,topic_id,subject_id,text,type,archived_at` → `queue[].prompt` (:264,278,289 — до 160 символов) | id из своих `test_attempts.question_snapshot` + `test_answers`/состояний (:201) | **LEAK-DRAFT** (текст, без эталона) | в `:203` добавить `is_published` в select; в `:205-208` условие `row?.archived_at \|\| row?.is_published === false ? { ...row, text: "" } : row` (тема/числа мастерства не меняются) |
| `lib/topic-stats.ts:37` | студент (`routes/agents.ts:72`, паспорт «методист»; `:110` — подсказка паспорта) | `id,topic_id` | свои `test_answers` (:23-26) | **NEEDS-CODE** (метаданные) | `:37` → `+ .eq("is_published", true)`; тексты/эталон не читаются, черновик только сдвигает счётчик темы |
| `lib/topic-stats.ts:71` | студент (там же) | `id,topic_id` | свои `user_question_states` (:62-66) | **NEEDS-CODE** (метаданные) | `:71` → `+ .eq("is_published", true)` |
| `routes/me-next-step.ts:117` | студент (`GET /me/next-step`) | `id,topic_id,subject_id` | свои `user_question_states` (:103-111) | **NEEDS-CODE** (метаданные) | `:117` → `+ .eq("is_published", true)` либо пропускать черновик в `:118-120`; контент не читается — черновик может попасть в «провалы по темам» (:149-154) |
| `routes/tests/answer-status.ts:71` | система (guard состава, review, retest) | `id,answer_status` | id вопросов попытки/снимка | **SAFE** (только статус) | — |
| `routes/admin/questions.ts:198` | админ/модератор (`gate(CONTENT_MODERATORS)` :84) — правка вопроса, чтение текущей версии для журнала | полный набор полей вопроса | id из URL | **SAFE** (админ-редактор) | — |
| `routes/admin/questions.ts:285` | админ (`gate(STRICT_ADMINS)` :280) — diff версий | `QUESTION_VERSION_SELECT` | id из URL | **SAFE** (админ) | — |
| `routes/admin-parity/problem-center.ts:22` | админ (`gate` = `ADMIN_ONLY`, `admin-parity/shared.ts:38-46`) — центр проблем | `id,text,answer,options,type,subject_id,archived_at,is_published` | `question_reports.question_id` | **SAFE** (осознанно, коммент :18-20) | — |
| `routes/ai/breakdown.ts:158` | студент/ИИ | все поля + `is_published,archived_at`; JS-фильтр `:167` (`is_published === false \|\| archived_at` → null) | `question_id` из запроса (за гейтом раскрытия) | **SAFE** (`FILTERED` JS) | — |
| `routes/ai/chat.ts:234` | студент/ИИ (проверяющий) | `explanation,is_published,archived_at`; JS-фильтр `:245` | `question_id` из запроса | **SAFE** (`FILTERED` JS) | — |

Вне таблицы — чтения без фильтра **не по id** (для полноты, обе SAFE): `routes/staff/04-topics.ts:34` — `select("id").eq("topic_id", …)` при переносе темы, админ/модератор (`:13-15`), только id; `routes/admin/content.ts:128` — `select("id").eq("source_key", …)` при импорте связей теста, админ, только id.
Плитка «Вопросы» `routes/admin/overview.ts:28` в текущем дереве уже содержит `.eq("is_published", true)` (`COUNT-PATHS-AUDIT`, кандидат №1 применён, pack-335) — к черновикам чтений по id отношения не имеет.

**Итог по чтениям по id (15 строк):** LEAK-DRAFT — 3 (`mistakes.ts:101`, `matching-payload.ts:94`, `mastery-source.ts:203`); NEEDS-CODE — 6 строк / 5 мест (`teacher/students.ts:299`, `teacher/review.ts:156`, `question-media.ts:27`, `topic-stats.ts:37,71`, `me-next-step.ts:117`); SAFE — 6 (`answer-status.ts:71`, `admin/questions.ts:198,285`, `admin-parity/problem-center.ts:22`, `ai/breakdown.ts:158`, `ai/chat.ts:234`); FILTERED — 0 (все 15 — либо без фильтра, либо SAFE по характеру полей).

## 3. Пути по `question_snapshot` (не чтения `questions`, но тот же черновик)

| file:line | потребитель | поля | откуда id | вердикт | правка |
|---|---|---|---|---|---|
| `routes/tests/06-retest.ts:170-221` (`presentQuestion` :90-115) | **студент**, владелец **завершённой** попытки (`GET /tests/retest?attempt=`, `requireAuth`, `user_id` в запросе :64; статус проверяется :162-164) | из снимка `id,text,options,answer` → `questions[].text`, `options`, `answer` (эталон, :107-113) | `test_attempts.question_snapshot` исходной попытки (:62,170) | **LEAK-DRAFT** | черновой текст/эталон гасится **только** для архивных (нигде), для черновика — **нет**: `is_published` в снимке отсутствует и не проверяется. Правка: в `buildRetestPayload` исключать из `gradable` (:181-183) вопросы, у которых текущая строка `questions` имеет `is_published === false \|\| archived_at != null` — проще всего расширить `loadAnswerStatuses` (`answer-status.ts:64-79`) до `select("id,answer_status,is_published,archived_at")` и вернуть второй признак (или отдельный запрос по `snapshot`); тогда такие вопросы не попадают ни в `total`, ни в `weak` (:191), ни в `before.correct` |
| `database/migrations/20261205120000_test_retest.sql:81-91` (и черновик `20261223draft_b109_retest_self_check.sql:65-86`) | БД, RPC `medbiohim_start_retest_attempt` | копирует `weak`-вопросы в новый `question_snapshot` | исходный снимок | **NEEDS-CODE** (источник черновика для повтора) | в `WHERE` подзапроса добавить `AND EXISTS (SELECT 1 FROM public.questions q WHERE q.id::text = q.value->>'id' AND q.is_published = true AND q.archived_at IS NULL)`; без этого повтор создаёт попытку со черновиком в снимке (и `max_score` в неё включает) |
| `routes/tests/07-review.ts:67,78-82` + `lib/attempt-review.ts:88` | студент, владелец завершённой попытки | `text,answer,options,explanation,media` | `loadBankQuestionLinks` (`shared.ts:27-28`: SQL `is_published=true` + `archived_at is null`) + JS `attempt-review.ts:88` (`q.is_published !== true \|\| q.archived_at != null → continue`) | **FILTERED** (черновик выброшен из разбора полностью) | — |
| `routes/tests/04-attempts.ts:258-292` (`POST /tests/attempts/:id/cards`) | **студент**, владелец **сданной** попытки (:268-271) | из снимка: `front = text` (:282), `back = correct?.label \|\| answer` (:285-287) | `test_attempts.question_snapshot` (:260) | **LEAK-DRAFT** | та же болезнь, что в `06-retest.ts`: `is_published`/`archived_at` не проверяются вообще. Правка: перед циклом `:281` прочитать `questions.select("id,is_published,archived_at").in("id", selected.map(q=>q.id))` и пропускать `is_published === false \|\| archived_at != null` |
| `routes/preparation.ts:63-64,80` | система (дедлайн сессии) | только длина снимка, содержимое не отдаётся | `test_preparation_sessions` | **SAFE** | — |
| `integrations/cloudflare-api/src/test-attempts.js:47,244-250` (shadow, не прод) | shadow-студент | — | — | **FILTERED** (pack-328: `questions.is_published=eq.true` в запросе :246 + JS `is_published !== true` в :47) | — |

Свод по снимкам **[код]**: черновой вопрос, попавший в снимок (такие есть — 2 незавершённые попытки × 2 черновика **[коорд.]**), **не виден** студенту в прохождении: старт/продолжение попытки возвращает только метаданные попытки (`20261220draft_fix_start_test_attempt.sql:248-262`), а список вопросов раннер берёт из банка `GET /tests/:id` с фильтрами (`src/components/test-prep/useAttemptRunner.ts:111-115`). Он также выброшен из разбора `07-review`. Но он **уходит** в `GET /tests/retest` (после сдачи попытки), в `POST /tests/attempts/:id/cards` и копируется в снимок повтора RPC — там текст и эталон уже не гаснут.

## 4. Что проверить в прод-БД координатору (SQL не выполнялся, доступ запрещён)

1. **Черновики в снимках попыток по статусу** (от этого зависит, срабатывает ли `06-retest`/`cards` прямо сейчас или после сдачи):
   ```sql
   select a.status, a.attempt_kind, count(distinct a.id) attempts, count(distinct q.id) draft_questions
   from public.test_attempts a
   cross join lateral jsonb_array_elements(coalesce(a.question_snapshot,'[]'::jsonb)) s
   join public.questions q on q.id::text = s->>'id'
   where q.is_published = false and q.archived_at is null
   group by 1,2;
   ```
   Ожидание из замера **[коорд.]**: 2 строки со `status='in_progress'`, по 2 черновика. Если есть `submitted` — `LEAK-DRAFT` по `06-retest.ts`/`04-attempts.ts:258` уже достижим.
2. **Слабые черновики в сданных попытках** (те, что попадут в `weak` повтора — не отвечены или `is_correct=false`/`null`):
   ```sql
   select count(*) from public.test_attempts a
   cross join lateral jsonb_array_elements(coalesce(a.question_snapshot,'[]'::jsonb)) s
   join public.questions q on q.id::text = s->>'id'
   where a.status = 'submitted' and q.is_published = false and q.archived_at is null
     and not exists (select 1 from public.test_answers ta where ta.attempt_id = a.id
                     and ta.question_id::text = s->>'id' and ta.is_correct is true);
   ```
   А также: доживут ли 2 попытки от 11.12 до сдачи или будут заброшены (`abandoned`) — при сдаче их 2 черновика станут кандидатами в повтор.
3. **Черновики в сессиях подготовки** (`test_preparation_sessions.question_ids` / `question_snapshot`) — для `matching-payload.ts:94` (только `type` из семейства matching, с `options` `side:"right"`), `question-media.ts:27` (`media <> '[]'`), `lib/mastery-source.ts:203` (любой текст). Число сессий и вопросы:
   ```sql
   select q.id, q.type, q.is_published, q.archived_at, s.id session_id, s.status
   from public.test_preparation_sessions s
   join public.questions q on q.id::text = any (s.question_ids::text[])  -- или по jsonb снимка
   where q.is_published = false and q.archived_at is null;
   ```
4. **Черновики в ответах/состояниях студентов** — для `mistakes.ts:101` (`test_answers` с `is_correct=false`), `mastery-source.ts:203` (снимки попыток + `test_preparation_results`), `topic-stats.ts:37,71` (`test_answers`/`user_question_states`), `me-next-step.ts:117` (`user_question_states`): сколько студентов и строк.
5. **Преподавательский контур**: черновики в `test_preparation_results` / `test_answers` с `grading_status in ('pending','error')` по тестам `tests.created_by` преподавателя (очередь `teacher/review.ts:156`) и в разборе `teacher/students.ts:299` при `detail_level ≥ 3` — сколько строк и у кого. Студенту эти маршруты закрыты (`requireTeachingCapability`), вопрос только в том, видит ли преподаватель чужой черновик.
6. **Свести 211 и 235**: бриф даёт 211 черновиков в 39 опубликованных тестах **[коорд.]**, `COUNT-PATHS-AUDIT` — 235 в 39 тестах **[коорд.]**. Похоже на разные срезы (только `is_published=false` vs включая архивные/`archived_at is null`), но цифры стоит пересчитать одним запросом:
   ```sql
   select count(*) filter (where q.is_published = false and q.archived_at is null) drafts,
          count(*) filter (where q.archived_at is not null) archived,
          count(distinct tq.test_id) tests_with_drafts
   from public.test_questions tq join public.questions q on q.id = tq.question_id
   join public.tests t on t.id = tq.test_id and t.is_published = true and t.archived_at is null;
   ```
7. **Признаки, от которых зависит тяжесть утечки**: у черновиков с типом matching есть `options` с `side:"right"` (иначе `matching-payload` берёт `match_right` из `answer` снимка); у черновиков непустой `media`; у черновиков непустой `explanation` (в `mistakes`/`mastery` он не читается, но его отдаёт `07-review` для живых).

## 5. Как считал и границы

- **Перечисление.** `grep -rn 'from("questions")' workers/api/src` (+ `from('questions')`) → 51 совпадение; из них 6 — записи (`admin-workshop-convert.ts:131` insert, `admin/content.ts:118` upsert, `admin/questions.ts:247` update, `staff/03-fixes.ts:115` update, `staff/04-topics.ts:41` update, `teacher/tests.ts:171` insert), остальные — select-чтения. Из 45 select-чтений 25 — по id (`.in("id"` / `.eq("id"`), **15 без `is_published`** — все в таблице §2; ещё 2 чтения без фильтра не по id (`staff/04-topics.ts:34`, `admin/content.ts:128`) — вынесены в примечание под таблицей; итого без `is_published` — 17 из 45 select-чтений.** Встроенных `question:questions(` — 2 (`04-analytics.ts:46`, `answer-status.ts:142`), оба с JS-фильтром (`is_published`/`archived_at` в select, `COUNT-PATHS-AUDIT`). Чтения `questions` не по id (списки/счётчики) — вне этой задачи, см. `COUNT-PATHS-AUDIT`.
- **Прочитано в контексте:** `teacher/students.ts`, `teacher/review.ts`, `tests/mistakes.ts`, `tests/matching-payload.ts`, `lib/question-media.ts`, `lib/mastery-source.ts`, `lib/topic-stats.ts`, `routes/me-next-step.ts`, `tests/06-retest.ts`, `tests/07-review.ts`, `lib/attempt-review.ts`, `tests/answer-status.ts`, `tests/04-attempts.ts`, `preparation.ts`, `planner.js` (`getSupabasePreparation:1470-1563`, `startSupabasePreparation:1143-1258`), миграции RPC `medbiohim_start_test_attempt`/`medbiohim_start_retest_attempt`, `admin/questions.ts`, `admin-parity/problem-center.ts`, `ai/breakdown.ts`, `ai/chat.ts`, `staff/04-topics.ts`, `agents.ts`, `progress-mastery.ts`.
- **Не проверялось:** SQL-чтения `questions` внутри RPC/вью БД (кроме `medbiohim_start_test_attempt` и `medbiohim_start_retest_attempt`, просмотренных по миграциям); `integrations/cloudflare-api/src/**` — кроме `planner.js` и `test-attempts.js:47,244`; фронт `src/**` (прямых чтений `questions` нет — `grep` пуст); `test/**`; прод-БД, прод-API, деплой.
- **Проверки:** `git status --short` — среди изменений только этот файл добавлен мной (остальные строки — чужие незакоммиченные правки дерева, см. ниже).

## 6. Вывод

- **Подтверждено кодом: черновой вопрос может утечь студенту в 3 чтениях по id и 2 маршрутах по снимку.** `LEAK-DRAFT`: `routes/tests/mistakes.ts:101-104` (текст черновика в журнале ошибок), `routes/tests/matching-payload.ts:94` (варианты + `match_right`/эталонные подписи в сессии подготовки), `lib/mastery-source.ts:203` (текст `prompt` в очереди мастерства); по снимку — `routes/tests/06-retest.ts:170-221` (текст + эталон + варианты) и `routes/tests/04-attempts.ts:258-292` (карточки `front/back`).
- **5 мест требуют фильтра, но эталон студенту не уходит** (`NEEDS-CODE`): `teacher/students.ts:299-302` и `teacher/review.ts:156` (черновой текст+эталон видит преподаватель — маршрут за `requireTeachingCapability`), `lib/question-media.ts:27` (только `media` по id уже выданных вопросов), `lib/topic-stats.ts:37,71` и `routes/me-next-step.ts:117` (только `topic_id/subject_id`, сдвигают счётчики тем).
- **6 чтений по id — `SAFE`:** `answer-status.ts:71` (статус), `admin/questions.ts:198,285`, `admin-parity/problem-center.ts:22` (админ/модератор), `ai/breakdown.ts:158`, `ai/chat.ts:234` (JS-фильтр); ещё 2 без фильтра и не по id — `staff/04-topics.ts:34`, `admin/content.ts:128` (админ/модератор, только id).
- **`07-review` + `attempt-review.ts:88` черновик уже отсекают** (`FILTERED`), `preparation`-старт и `medbiohim_start_test_attempt` черновик в снимок не пускают; дыра — в **повторе** (`06-retest` и RPC `medbiohim_start_retest_attempt:81-91`, который копирует слабый черновик из снимка в новый снимок без проверки `is_published`).
- Пока не доказано прод-замером, что черновики есть в **сданных** попытках/сессиях подготовки, «горячими» остаются `mistakes.ts` / `mastery-source.ts` / `topic-stats.ts` / `me-next-step.ts` (им достаточно `test_answers`/`user_question_states`/снимка, а 2 незавершённые попытки с черновиками уже есть **[коорд.]**). `06-retest`/`cards`/RPC повтора станут достижимы, как только одна из этих попыток сдастся.

## 7. Осталось

- **Правки не вносились** (бриф: код не менять). Кандидаты в READY — §2 (`mistakes.ts:101`, `matching-payload.ts:94`, `mastery-source.ts:203` — P1/P2, студент; `question-media.ts:27`, `topic-stats.ts:37,71`, `me-next-step.ts:117`, `teacher/students.ts:299`, `teacher/review.ts:156` — P2/P3) и §3 (`06-retest.ts:170-221`, `04-attempts.ts:258-292`, миграция RPC повтора).
- **Тесты к правкам** (фикстуры свои, поведение — на ответ): «черновик в `test_answers` → `question_text` пустой / вопроса нет в `items`» для `mistakes`; «черновик в снимке → его нет в `questions[]`/`before.total` и в карточках» для `06-retest`/`cards`; «черновик matching в сессии → `hydrateMatchingColumns` не подменил `options`/`match_right`»; «`mastery.queue[].prompt` = null для черновика»; «преподаватель не видит черновой текст/эталон». Похожий образец — `test/archived-leaks-ai-mastery.test.js`.
- **Прод-замеры** — §4 (пп. 1-6): без них приоритет `06-retest`/RPC повтора неясен, а расхождение 211/235 не объяснено.
- **Вне рамок этого аудита:** остальные чтения `questions` без фильтра не по id (списки/счётчики) — см. `COUNT-PATHS-AUDIT-2026-12-25.md`; `integrations/cloudflare-api/src` (shadow) — только `test-attempts.js:47,244` проверен (FILTERED, pack-328), остальные shadow-чтения в `ARCHIVED-READS-AUDIT-2-2026-12-24.md`.

### Список изменений рабочего дерева на момент проверки (`git status --short`)

```
 M .agent-system/state/TASK_QUEUE.json                          (не мой)
 M workers/api/src/routes/admin/overview.ts                     (не мой, pack-335)
 M workers/api/src/routes/tests/02-history.ts                   (не мой)
 M workers/api/src/routes/tests/catalog-snapshot.ts             (не мой)
 M workers/api/test/admin-overview-archived.test.js             (не мой)
 M workers/api/test/admin-overview-draft-counts.test.js         (не мой)
?? database/migrations/20261225draft_backfill_text_key.sql      (не мой, появился в ходе работы)
?? docs/HIST-ANSWER-PHOTO-2026-12-25.md                         (не мой, появился в ходе работы)
?? workers/api/test/catalog-fallback-scope.test.js              (не мой)
?? workers/api/test/tests-assignments-question-count.test.js    (не мой)
?? docs/DRAFT-READS-AUDIT-2026-12-25.md                         ← этот файл (мой)
```
