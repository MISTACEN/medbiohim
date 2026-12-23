# SELF-CHECK-FIX-PLANNER-2026-12-23

pack-295 (волна 34). Закрывает находки аудита `docs/SELF-CHECK-STATUS-AUDIT-2026-12-23.md`
**B1, B2, B3, B4, B5** в `integrations/cloudflare-api/src/planner.js` — модуле, который прод-воркер
`workers/api/src/routes/preparation.ts:15-22` импортирует как реализацию `/tests/:id/preparation/*`.

Политика теперь одна с воркером (`workers/api/src/routes/tests/answer-status.ts:31`,
`NO_ANSWER_STATUSES = {missing, self_check}`): «вопрос без эталона» — это и `missing`, и `self_check`.

## 1. Что изменено

### `integrations/cloudflare-api/src/planner.js`

| пункт | файл:строка | что было | что стало |
|---|---|---|---|
| B1 политика | `planner.js:776-790` | `isMissingAnswer(q)` = `answer_status === "missing"` | `const NO_ANSWER_STATUSES = new Set(["missing","self_check"])` (`:784`) + `noAnswerStatus(q)` (`:787-790`) возвращает нормализованный статус `"missing"` / `"self_check"` либо `""`. Имя `isMissingAnswer` больше не используется (в файле его нет, grep — 0 вхождений) |
| B2 фильтр `control`/`exam` | `planner.js:1262-1265` | `selected.filter(row => !isMissingAnswer(...))` — `self_check` оставался | `selected.filter(row => !noAnswerStatus(questionById.get(row.id)))` — в выборку не попадают оба статуса (символ `STRICT_EXPERIENCES` и строки `ordered`/`shuffleAttemptRows` не тронуты — их проверяет `test/anti-cheat-shuffle.test.js`) |
| B3 снимок сессии | `planner.js:1315-1318` | `isMissingAnswer(q) ? "missing" : (q.answer_status ?? null)` | `noAnswerStatus(q) \|\| (q.answer_status ?? null)` — `missing` остаётся `missing`, `self_check` едет как `self_check`, прочие статусы как пришли из БД |
| B4 выдача вопроса | `planner.js:1517-1521` | `if (isMissingAnswer(q)) pub.answer_status = "missing"` — `self_check` уходил без пометки | `const noAnswer = noAnswerStatus(q); if (noAnswer) pub.answer_status = noAnswer;` — вопрос получает свой статус (`missing` / `self_check`) |
| B5 финиш | `planner.js:1675-1693`, `1733`, `1736-1737` | цикл по всем `ids`; `total = ids.length`; `answered = results.length` | `gradableIds = ids.filter(id => !noAnswerStatus(byId.get(id)))` (`:1679`), `gradableSet` (`:1680`), цикл по `gradableIds` (`:1681`) → `correct`, `unresolved`, `selfAssessed`, `topics[*].total/correct/percent` считаются без вопросов без эталона; `total = gradableIds.length`, `answered = results.filter(r => gradableSet.has(question_id)).length` (`:1693`). Строки `1733` (`FINISH_PATCH_FAILED`) и `1736-1737` (`stats`) используют эти же переменные, поэтому `wrong`, `unresolved`, `unanswered`, `percent`, `topics` поехали автоматически |

Что НЕ менялось:

- поведение при `answer_status = 'known'` / `null` / пустом;
- выборка для `prepare` и `solve` (режим не строгий — вопросы остаются все, `selectAttemptQuestions`,
  `count=all`, `scope=bank`, `only=wrong` не трогались);
- `errors: results` в финише (`planner.js:1738`) — разбор попытки отдаёт сырые результаты как раньше;
- `publicPreparationQuestion` (`:801-840`), `gradePreparationAnswer`, `verdictRevealed`;
- `workers/api/src/routes/tests/answer-status.ts`, `workers/api/src/index.ts`, `src/**`, `package.json`.

Отдельно про `answered`: по брифу его нельзя было сломать, а не «не трогать». При `total` без вопросов
без эталона `answered = results.length` давало бы `answered > total` (студент ответил на `self_check`-вопрос
в тренировке) и врало бы в `wrong`/`unanswered`. Поэтому `answered` считается по тем же `gradableIds`;
в обычном случае (все вопросы оцениваемые) это ровно `results.length`, что и закреплено регрессия-тестом
`preparation-self-check.test.js` («финиш в control — регрессия»).

## 2. Тесты

Новый файл `workers/api/test/preparation-self-check.test.js` (6 тестов, фейковый Supabase REST как в
`preparation-control-verdict.test.js`, настоящий `planner.js`, без сети и БД):

1. `control`/`exam` — в выборке остаётся только `known`; `self_check` и `missing` не попадают ни в
   `question_ids`, ни в `groups`, ни в снимок сессии, `total_questions = 1`;
2. `control` с тестом из одних `self_check`/`missing` → `422 NO_QUESTIONS`;
3. `prepare` — выборка не изменилась (все 3 вопроса), снимок хранит свои статусы (`self_check`, `missing`, `known`);
4. `prepare` и `solve` — выдача вопроса: `self_check` → `answer_status: "self_check"`, `missing` → `"missing"`,
   `known` — без пометки;
5. `finish` в `prepare`: студент верно ответил на `known` и сохранил ответ на `self_check` →
   `total 1`, `answered 1`, `correct 1`, `percent 100`, `unanswered 0`, `unresolved 0`, `wrong 0`,
   `self_assessed 0`, `topics[0] = {total 1, correct 1, percent 100}`, `errors.length 2` (разбор не тронут).
   До правки здесь было бы `total 3`, `answered 2`, `percent 33.33`, `unresolved 1`;
6. регрессия: `control` с одним `known` — `total 1`, `answered 1`, `percent 100` как раньше.

Существующие тесты не ослаблялись и не редактировались.

## 3. Вывод команд (точечно)

```
$ cd workers/api && npx tsc --noEmit
tsc_exit=0

$ cd workers/api && node --test test/preparation-*.test.js test/tests-answer-status.test.js \
    test/anti-cheat-shuffle.test.js test/open-answer-self-check.test.js test/mistakes-only.test.js
✔ pack-284: control/exam — self_check и missing не попадают в выборку, known остаётся (47.8093ms)
✔ pack-284: control — если в тесте только self_check/missing, старт отвечает 422 NO_QUESTIONS (1.7008ms)
✔ pack-284: prepare — выборка не изменилась (все три вопроса остаются) (13.8994ms)
✔ pack-284: выдача вопроса — self_check получает свой answer_status, missing — missing, known — без пометки (6.595ms)
✔ pack-284: финиш — self_check не входит в total, topic.total, percent, unanswered и answered (5.7111ms)
✔ pack-284: финиш в control — регрессия: обычные вопросы считаются как раньше (2.6489ms)
...
ℹ tests 80
ℹ pass 80
ℹ fail 0

$ cd integrations/cloudflare-api && node --test test/frontend-contract.test.js test/index.test.js test/planner-homework.test.js
ℹ tests 118
ℹ pass 118
ℹ fail 0

$ cd <корень> && node --test test/architecture-fitness.test.mjs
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

`npm run check` целиком не запускался намеренно: скрипт `workers/api/package.json` = `npm run typecheck && npm test`,
а `npm test` — это `node --test` по всему каталогу (правило пака: не `npm test` целиком). Вместо него —
`tsc --noEmit` + точечный список тестов (выше).

Про бюджет строк: `integrations/cloudflare-api/src/planner.js` в `docs/architecture/registry/loc-budgets.json`
не заведён (`grep -n planner` — пусто), `scripts/audit-loc.mjs` его не сканирует; файл вырос 1854 → 1871
строка, `architecture-fitness.test.mjs` зелёный. Обходных путей не понадобилось.

## 4. Риски и что осталось

- `current_index` в `patchFull` (`planner.js:1707`) и в fallback-объекте (`:1728`) = `total`, а это теперь
  число оцениваемых вопросов, а не `ids.length`. Семантика `current_index` — «докуда дошли»; у завершённой
  сессии она читается только в разборе, продолжение берётся из `in_progress`/`abandoned`. Если продукт
  ожидает `current_index == число вопросов в сессии`, это одна строка правки — нужно решение координатора.
- Старые сессии (созданные до правки) уже хранят в снимке `answer_status: "self_check"` (B3 пропускал
  статус), поэтому выдача берёт его из снимка и помечает вопрос корректно. Сессии, у которых в снимке
  `answer_status` пустой (старые `missing`-вопросы до B-109), пометки не получат — как и раньше.
- Вне правки остались другие `needs-fix` аудита: A6 (`07-review.ts`), A7/D4 (ретест), C5 (фронт — следствие B5),
  B6 (`self_check`-вопрос в `prepare`/`solve` уходит в `pending` → теперь в `errors`, но не в `unresolved`;
  исключать его из тренировки или показывать отдельной карточкой — продуктовое решение).
- БД, деплой, `git commit` не трогались. В рабочем дереве рядом лежат чужие незакоммиченные правки
  (`.agent-system/state/TASK_QUEUE.json`, `workers/api/src/routes/tests/06-retest.ts`, `.../07-review.ts`) —
  не изменялись.
