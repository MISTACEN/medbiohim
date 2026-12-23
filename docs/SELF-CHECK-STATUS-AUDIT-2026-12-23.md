# SELF-CHECK-STATUS-AUDIT-2026-12-23

Аудит **только чтение** (правок кода нет). Вопрос: где в коде и SQL «вопрос без эталона» всё ещё
означает ТОЛЬКО `answer_status = 'missing'`, и `self_check` (141 вопрос физхимии, 5 тестов
«Физическая химия · Самопроверка 1–5») туда просачивается — в подсчётах, статистике, выдачах,
разборе, ретесте, импортёрах, RPC.

Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`,
HEAD `51dc89e7` (pack-284).

## 1. Эталон, с которым сравниваю (политика pack-284)

- `workers/api/src/routes/tests/answer-status.ts:31` — `NO_ANSWER_STATUSES = new Set(["missing","self_check"])`.
- `answer-status.ts:98` — `control`/`exam`: вопросы из `NO_ANSWER_STATUSES` выбрасываются из выдачи.
- `answer-status.ts:101` — `solution`: вопрос остаётся, ему выставляется его статус (`missing` / `self_check`).
- `answer-status.ts:94` — режим не задан (`mode === ""`) → политика не применяется вовсе.
- Прод-БД: `database/migrations/20261223draft_b109_self_check_score.sql:127,133` —
  `medbiohim_finish_test_attempt`: `q.answer_status NOT IN ('missing','self_check')` ×2
  (перекрывает `20261207150000_b109_exclude_missing_from_score.sql:126,132`, где было `<> 'missing'`).
- Закреплено тестами `workers/api/test/tests-answer-status.test.js:251-297`.

**Важно для понимания путей:** продовый воркер `workers/api` **импортирует реализацию подготовки из
`integrations/cloudflare-api/src/planner.js`** (`workers/api/src/routes/preparation.ts:15-22`:
`startSupabasePreparation`, `getSupabasePreparation`, `saveSupabasePreparation`,
`finishSupabasePreparation`, `retrySupabasePreparationGrading`, `reviewSupabasePreparation`).
Поэтому `planner.js` — не «только shadow»: его `isMissingAnswer` работает в проде на всех
маршрутах `/tests/:id/preparation/*`.

## 2. Как искал (команды)

```
grep -rn "answer_status" workers/api/src src tools scripts database/migrations | wc -l   # 1105 (с данными)
grep -rn "answer_status" workers/api/src src scripts | grep -v __tests__                # 22 строки
grep -rn "self_check" workers/api/src src tools database/migrations                     # (кроме 20261223draft_*)
grep -rn "=== \"missing\"|!== \"missing\"|=== 'missing'|!== 'missing'" workers/api/src src tools scripts integrations/cloudflare-api/src
grep -rn "= 'missing'|<> 'missing'|not in ('missing" database/migrations/*.sql | grep -v 20261223draft_question_answers\|20261223draft_exam_answers
python: разбор всех CREATE OR REPLACE FUNCTION в database/migrations, supabase, database на answer_status
node --test test/architecture-fitness.test.mjs                                          # контроль дерева
```

Ключевой результат грепа сравнений «только missing» в JS/TS (полный вывод):

```
src/lib/portalContent.ts:293:  const selfCheck = q?.answer_status === "missing" || q?.answer_status === "self_check" || q?.has_answer === false;
integrations/cloudflare-api/src/planner.js:783:  return String(question?.answer_status || "").trim().toLowerCase() === "missing";
```

SQL-функции, которые вообще упоминают `answer_status` (скан всех `CREATE OR REPLACE FUNCTION`):
`public.medbiohim_finish_test_attempt` — `20261207150000_b109_exclude_missing_from_score.sql:11`
и `20261223draft_b109_self_check_score.sql:12` (последняя по дате — актуальная). Других RPC,
считающих/фильтрующих по `answer_status`, нет; `medbiohim_question_provenance_counts` в
`20261207_question_provenance.sql:94` `answer_status` не использует (совпал только по файлу).

## 3. Находки

### A. `workers/api/src/**` (роуты, либы)

| # | файл:строка | что делает | вердикт |
|---|---|---|---|
| A1 | `workers/api/src/routes/tests/answer-status.ts:31` | `NO_ANSWER_STATUSES = {missing, self_check}` — базовая политика | ok |
| A2 | `workers/api/src/routes/tests/answer-status.ts:94` | `if (!list.length || !mode) return list;` — без `mode` статусы не грузятся и не помечаются (в т.ч. `self_check` в solution-выдаче без `?mode=solution`) | ok (по контракту; потребители `answer_status` ходят с `mode=solution`, см. C1) |
| A3 | `workers/api/src/routes/tests/03-banks.ts:272` | `GET /tests/:id` → `applyAnswerStatusPolicy(db, questions, mode)` (уровень 168–169) | ok |
| A4 | `workers/api/src/routes/tests/04-attempts.ts:112,115` | старт попытки: политика на оба конверта (`data.questions` и `data.data.questions`) | ok |
| A5 | `workers/api/src/routes/tests/07-review.ts:82` | `wrong` = вопросы с `is_correct === false` — `self_check` сюда не попадает (у него `null`) | ok |
| A6 | `workers/api/src/routes/tests/07-review.ts:129` | `total: questions.length` — считает ВСЕ вопросы из `test_questions`+снимка, включая `answer_status in (missing,self_check)`; UI пишет «ошибок N из total» (`src/components/test-prep/AttemptReview.tsx:144-145`) → знаменатель раздутый | **needs-fix** |
| A7 | `workers/api/src/routes/tests/06-retest.ts:171-176` | `total = snapshot.length`, `beforeCorrect`, `weak` = все без `is_correct=true` → вопрос-самопроверка всегда попадает в «слабые» и в `before.total`; далее `POST /tests/retest` отдаёт его в новую попытку | **needs-fix** |
| A8 | `workers/api/src/routes/tests/06-retest.ts:99-104` | `presentQuestion` показывает `answer` из снимка (у `self_check` он пуст → «эталон» пустой строкой) | ok (следствие A7/D4) |
| A9 | `workers/api/src/routes/tests/05-drill.ts:42` | `percent = closed/total` — оба приходят от клиента; клиент считает слабые через `canDrillQuestion` (см. C2), вопрос без эталона туда не попадает | ok |
| A10 | `workers/api/src/routes/tests/08-readiness.ts:78-84` | индекс готовности по `user_topic_progress.percent` / `test_preparation_results` — `answer_status` не читает | ok (наследует процент из A11/C5) |
| A11 | `workers/api/src/lib/topic-mastery.ts:19-25` | `recordTopicMastery` пишет `percent` как есть (от RPC финиша или из preparation-stats) | question (если источник процента кривой — A7/planner B5; своих правок не требует после их фикса) |
| A12 | `workers/api/src/lib/attempt-stats.ts:18-29` | агрегат кабинета преподавателя по `attempt.percent` | ok |
| A13 | `workers/api/src/routes/exam-questions.ts:159` (и `:95`) | `answered`/`has_answer` по непустому `answer` — `self_check`/`missing` считаются «без эталона» естественно | ok |
| A14 | `workers/api/src/routes/admin/overview.ts:114` | `/admin/content/validate`: `published_exam_question_without_answer` — только `exam_questions` типов `mc/mcq/case`, по пустому `answer`, без `answer_status` | question (в `exam_questions` статусы `missing` ставились миграцией `20261207120000_b109_answer_status.sql:51`; `self_check` там сейчас нет) |
| A15 | `workers/api/src/routes/tests/shared.ts:99` | `normalizeChemistryItem`: `answer_status` — это статус позиции `chemistry_master_documents` (`prepared_from_text`/`unprepared`), не `questions.answer_status` | ok (другой домен) |
| A16 | `workers/api/src/routes/preparation.ts:15-22` | прод-воркер бандлит `planner.js` (старт/сохранение/финиш/разбор подготовки) — отсюда все находки группы B бьют по проду | ok (ссылка; правки — в B) |
| A17 | админские роуты `workers/api/src/routes/admin*/**` | `grep answer_status` — ни одного вхождения; статистики/фильтров по `answer_status` в админке нет | ok (n/a) |

### B. `integrations/cloudflare-api/src/planner.js` — исполняется в прод-воркере (см. A16)

| # | файл:строка | что делает | вердикт |
|---|---|---|---|
| B1 | `integrations/cloudflare-api/src/planner.js:780-783` | `STRICT_EXPERIENCES = {control, exam}`; `isMissingAnswer(q)` = `answer_status === "missing"` — **`self_check` не считается «без эталона»** (корень всех B) | **needs-fix** |
| B2 | `planner.js:1257-1258` | старт подготовки в `control`/`exam`: `usable = selected.filter(row => !isMissingAnswer(...))` — `self_check` остаётся в выборке, в снимке и в `total_questions`; для 5 тестов «Самопроверка» контроль через preparation отдаёт все вопросы вместо `422 NO_QUESTIONS` (в attempt-ветке A4 — `questions: []`) | **needs-fix** |
| B3 | `planner.js:1309` | снимок сессии: `answer_status: isMissingAnswer(q) ? "missing" : (q.answer_status ?? null)` — для `self_check` протаскивается `'self_check'` из БД, статус не теряется | ok |
| B4 | `planner.js:1510` | выдача вопроса клиенту: `if (isMissingAnswer(q)) pub.answer_status = "missing"` — `self_check`-вопрос **никогда не получает `answer_status` в payload** (иного присваивания там нет, `publicPreparationQuestion` его не ставит, 793–830) → интерфейс не видит, что вопрос — самопроверка, и обещает проверку | **needs-fix** |
| B5 | `planner.js:1664-1676`, `1716`, `1720` | финиш подготовки: цикл по всем `ids` (`:1676 total = ids.length`, `:1673 topic.total++`), `percent = correct/total`, `unanswered = total - answered`. `self_check`-вопрос не бывает `is_correct === true` → **деноминатор завышен, «Верно X из Y · Z%» занижен** | **needs-fix** |
| B6 | `planner.js:669-733` (и `:1551`) | `gradePreparationAnswer` для вопроса с пустым эталоном возвращает `is_correct:null, grading_status:"pending"` → в B5 он уходит в `unresolved` («Проверка не завершена: N»), а не в «самопроверку» | question (продуктовое: что делать с `self_check`-вопросом в prepare/solve — исключать или показывать отдельной карточкой) |

### C. `src/**` (фронт)

| # | файл:строка | что делает | вердикт |
|---|---|---|---|
| C1 | `src/lib/portalContent.ts:292-293` | `selfCheck = answer_status === "missing" \|\| === "self_check" \|\| has_answer === false` — оба статуса учтены; данные приходят с `mode=solution` (`src/lib/collectionContent.ts:51-58`), т.е. статус приложен политикой A2 | ok |
| C2 | `src/components/test-prep/error-drill.ts:63-72` | `canDrillQuestion`: закрытый — есть ли `correct_keys`, открытый — есть ли эталон; вопрос без эталона в отработку ошибок не берётся | ok |
| C3 | `src/components/questions/SubjectQuestionBank.tsx:147,484` | бейдж «без эталона» по `has_answer` (у `self_check` он `false`) | ok |
| C4 | `src/components/tests-hub/catalog/ChemistryBank.tsx:137,219` | `answer_status` тут — статус позиции `chemistry_master_documents` (`prepared_from_text`/`unprepared`), не `questions` | ok (другой домен) |
| C5 | `src/components/test-prep/PreparationResults.tsx:48-50` | «Верно X из Y · Z%», «Проверка не завершена: N» — рендер `stats` из B5 | **needs-fix** (исправляется в B5; собственной правки не требует) |
| C6 | `src/app/tests/preparation/[id]/oral/page.tsx:84-88` | устный экзамен отбрасывает вопросы без эталона (`filter(q => q.etalon)`) | ok |
| C7 | `src/components/test-prep/usePreparation.ts:452-457`, `src/components/test-prep/view.ts:194-208`, `result-tone.ts:27`, `PreparationResults.tsx:109` | **коллизия имён:** `grading_source === "self_check"` — это самопроверка развёрнутого ответа студентом; это НЕ `answer_status='self_check'` (вопрос без эталона). Любая правка «по строке self_check» должна смотреть на поле `answer_status`, а не `grading_source` | question (зафиксировать в комментарии/тесте, чтобы не перепутать) |

### D. SQL (`database/migrations/*.sql`)

| # | файл:строка | что делает | вердикт |
|---|---|---|---|
| D1 | `database/migrations/20261223draft_b109_self_check_score.sql:127,133` | `medbiohim_finish_test_attempt`: `q.answer_status NOT IN ('missing','self_check')` в `v_max_score` и `v_score` — **актуальная** (последняя по дате) версия RPC | ok |
| D2 | `database/migrations/20261207150000_b109_exclude_missing_from_score.sql:126,132` | та же функция, `<> 'missing'` — историческая, перекрыта D1 | ok (история) |
| D3 | `database/migrations/20261220draft_fix_start_test_attempt.sql:264-288` | последняя `CREATE OR REPLACE` для `medbiohim_start_test_attempt`: снимок собирает ВСЕ опубликованные вопросы теста без фильтра `answer_status`; фильтрация только при выдаче (A4) — поэтому `missing`/`self_check` остаются в `question_snapshot` | question (дизайн pack-284; из-за этого A6/A7/D4 видят лишние вопросы; менять RPC или считать по статусу — решать после A6/A7) |
| D4 | `database/migrations/20261205120000_test_retest.sql:82-96` | `medbiohim_start_retest_attempt`: снимок повтора = все вопросы исходного снимка без `is_correct=true`, `answer_status` не проверяется → `self_check`/`missing`-вопрос попадает в повтор как «слабый» | **needs-fix** |
| D5 | `database/migrations/20261207120000_b109_answer_status.sql:48,51` | частичные индексы `where answer_status = 'missing'` (`questions`, `exam_questions`) — для `self_check` не покрывают, но запросов с фильтром по `self_check` в SQL нет | ok |
| D6 | `database/migrations/20261220draft_exam_answers.sql:670` | проверочный SELECT: `status_mismatch = count(*) filter (where answer_status='missing' and answer не пуст)` — `self_check` с непустым ответом не заметит | question (черновая проверка данных) |
| D7 | `database/migrations/20261222draft_exam_answers_chem_sources*.sql:98…`, `20261220draft_exam_answers.sql:49…`, `20261223draft_question_answers_{chem,hist,minor,physio}.sql` | `UPDATE … SET answer=…, answer_status='known' WHERE … AND answer_status='missing'` — guard только `missing`; `self_check` они НЕ тронут (ничего не сломают, но и ответы им не подставят) | ok |
| D8 | `database/migrations/20261207_question_provenance.sql:94` (`medbiohim_question_provenance_counts`) | `answer_status` в теле функции отсутствует (считает `provenance_status`) | ok |

### E. `tools/**`, скрипты отчётов

| # | файл:строка | что делает | вердикт |
|---|---|---|---|
| E1 | `tools/chem/fix-745.sql:8-13` | `update questions set answer_status='missing' where is_published and trim(answer)='' and coalesce(answer_status,'') <> 'missing'` — **перезапишет `self_check` → `missing`** (141 вопрос), если скрипт когда-нибудь запустят: пометка «самопроверка» потеряется, а тест в /rules самопроверки уйдёт в общий `missing` | question (одноразовый скрипт от 2026-12-17; либо не запускать, либо добавить `and coalesce(answer_status,'') <> 'self_check'`) |
| E2 | `tools/chem/check-745.sql:10` | отчёт `marked_missing` считает только `answer_status='missing'` → `self_check`-вопросы с пустым ответом попадут в «без эталона, не помечены» | question (низкий, диагностический) |
| E3 | `tools/content/import_mc_tests.mjs:82,85,250` | импортёр ставит `missing` позициям без ответа | ok (импорт; `self_check` для физхим-самопроверок он не создаёт) |
| E4 | `tools/db/fix_answers_nearmatch.py:100,118,233` | трогает только `answer_status='known'`; `self_check`/`missing` вне обработки | ok |
| E5 | `tools/anatomy/import_banks.py:177,181` | открытые вопросы без эталона импортируются как `missing` | ok (импорт) |
| E6 | `tools/chem/import_part2_tests.mjs:284`, `tools/chem/add_missing_from_methodichka.py:77` | вставка с `answer_status='missing'` | ok (импорт) |
| E7 | `tools/chem/align_chem_to_methodichka.py:208` (`case when answer_status='known' then 'known' else answer_status end`), `tools/chem/export_master_catalog.py:53,79` (`prepared_from_text/unprepared`) | не трогает `self_check` / другой домен | ok |

## 4. Сводка

**45 проверенных мест: 29 ok, 8 needs-fix, 8 question.**

needs-fix (8):
`A6 07-review.ts:129` · `A7 06-retest.ts:171-176` · `B1 planner.js:780-783` · `B2 planner.js:1257-1258` ·
`B4 planner.js:1510` · `B5 planner.js:1664-1676,1716,1720` · `C5 PreparationResults.tsx:48-50` (следствие B5) ·
`D4 20261205120000_test_retest.sql:82-96`.

question (8): `A11`, `A14`, `B6`, `C7`, `D3`, `D6`, `E1`, `E2`.

## 5. needs-fix по приоритету (что даёт студенту неправильный процент/показ)

### P1 — неправильный процент подготовки (планировщик, `planner.js:780-783` + `:1664-1676`, `:1716`, `:1720`)
`self_check`-вопрос попадает в `total` и `topic.total`, никогда не бывает `is_correct===true` →
`percent = correct/total` занижен, «Верно X из Y» неверно, «Проверка не завершена: N» растёт
(`PreparationResults.tsx:48-50`). Для 5 тестов «Самопроверка» (141 вопрос) это 0–100% вместо «не
оценивается». Критично: маршрут `/tests/:id/preparation/*` — прод (A16).

Предлагаемая правка (текстом, не применена):
```js
// planner.js:782-783
const NO_ANSWER_STATUSES = new Set(["missing", "self_check"]);
function isMissingAnswer(question) {
  return NO_ANSWER_STATUSES.has(String(question?.answer_status || "").trim().toLowerCase());
}
```
```js
// planner.js:1664-1676 — считать только оцениваемые вопросы
const gradableIds = ids.filter((id) => !isMissingAnswer(byId.get(id)));
for (const id of gradableIds) { /* ...как сейчас... */ }
const total = gradableIds.length, answered = results.filter((r) => gradableIds.includes(String(r.question_id))).length;
```

### P2 — `self_check` просачивается в контроль/экзамен подготовки (`planner.js:1257-1258`)
`usable = selected.filter(row => !isMissingAnswer(...))` пропускает `self_check`: в `control`/`exam`
студент получает вопросы без эталона (в attempt-ветке A4 фильтр работает — выдачи расходятся).
Лечится той же правкой P1 (одна функция `isMissingAnswer`).

### P3 — `self_check`-вопрос в выдаче не помечен (`planner.js:1510`)
`pub.answer_status` ставится только при `isMissingAnswer(q)`; `self_check` уходит без пометки →
клиент не может показать «самопроверка / не оценивается». Та же правка P1. (В `solution`-выдаче
банка `03-banks.ts` пометка есть — `answer-status.ts:101`.)

### P4 — ретест считает `self_check` «слабым» вопросом и тащит его в повтор
JS: `workers/api/src/routes/tests/06-retest.ts:171-176` (`total = snapshot.length`; `weak` = все без
`is_correct===true`). SQL: `database/migrations/20261205120000_test_retest.sql:82-96`.
Предлагаемая правка JS:
```ts
import { NO_ANSWER_STATUSES, loadAnswerStatuses } from "./answer-status";
// после snapshot:
const statuses = await loadAnswerStatuses(db, snapshot.map((q: any) => String(q?.id ?? "")));
const statusOf = (q: any) => String(statuses?.get(String(q?.id ?? "")) ?? q?.answer_status ?? "").trim().toLowerCase();
const gradable = snapshot.filter((q: any) => !NO_ANSWER_STATUSES.has(statusOf(q)));
const total = gradable.length;
// weak считать только по gradable
```
SQL (новой миграцией, не сейчас): в подзапросе `medbiohim_start_retest_attempt` добавить
`AND NOT EXISTS (SELECT 1 FROM public.questions q JOIN … WHERE q.id::text = q.value->>'id' AND q.answer_status IN ('missing','self_check'))`
— с оговоркой: миграция D4 уже применена на проде, переопределение делать отдельным файлом.

### P5 — разбор попытки: `total` включает неоцениваемые вопросы (`07-review.ts:129`)
`total: questions.length` → «ошибок N из total» (`AttemptReview.tsx:145`) завышен. Правка:
```ts
import { questionIsMissingAnswer } from "./answer-status";
const gradable = questions.filter((q) => !questionIsMissingAnswer(q));
// ... total: gradable.length
```

## 6. Что осталось / ограничения

- Прод-БД не читал (правило пака): фактические значения `questions.answer_status` (141 `self_check`)
  и содержимое 5 тестов «Самопроверка» взяты из брифа, не проверены SQL-выборкой.
- Полные `npm test` / `npx vitest run` не запускал (правило пака); прогнан только
  `test/architecture-fitness.test.mjs` — контроль дерева.
- `docs/SELF-CHECK-STATUS-AUDIT-2026-12-23.md` — единственный созданный файл; код не менялся
  (`git status --short` до/после — только мой новый файл и уже существовавшие чужие незакоммиченные файлы).

## 7. Контроль: дерево в порядке

```
$ cd C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main && node --test test/architecture-fitness.test.mjs
✔ baseline описывает те же лимиты, что и скрипт аудита
✔ размер файлов не превышает бюджет и общий лимит
✔ в бюджете нет исчезнувших файлов
✔ каждый файл маршрутов достижим из workers/api/src/index.ts
✔ в src/modules, src/lib и src/components нет циклов импортов
✔ модули не импортируют src/app и не ходят в чужие модули напрямую
ℹ tests 6
ℹ pass 6
ℹ fail 0
```
