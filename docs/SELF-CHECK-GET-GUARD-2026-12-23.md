# SELF-CHECK-GET-GUARD (pack-298) — 2026-12-23

`GET /tests/:id?mode=control|exam` для теста из одних самопроверок (`answer_status = 'self_check'`,
пять тестов «Физическая химия · Самопроверка 1–5», 141 вопрос) больше не отдаёт **200 с
`questions: []`**: ответ — **422 `NO_GRADABLE_QUESTIONS`**, тем же конвертом `fail()`, что и старт
попытки (pack-297, `04-attempts.ts:116-143`). До правки экран теста до нажатия «Начать» был пустым,
а студент узнавал о проблеме только по 422 на старте.

## Что изменено

| Файл:строка | Что |
|---|---|
| `workers/api/src/routes/tests/03-banks.ts:6` | импорт `isStrictMode`, `NO_GRADABLE_QUESTIONS`, `SELF_CHECK_ONLY_MESSAGE` из `./answer-status` (строки статусов не дублируются, `answer-status.ts` не менялся) |
| `workers/api/src/routes/tests/03-banks.ts:272` | `const beforePolicy = questions.length;` — сколько вопросов было до политики B-109 |
| `workers/api/src/routes/tests/03-banks.ts:280-284` | guard: `isStrictMode(mode) && beforePolicy > 0 && questions.length === 0` → `fail(NO_GRADABLE_QUESTIONS, SELF_CHECK_ONLY_MESSAGE, 422, rid)`; ответ — до `ok()`-конверта, `data` не отдаётся |
| `workers/api/test/tests-selfcheck-get-guard.test.js` | новый тест, 9 проверок на настоящем роутере поверх фейкового Supabase |
| `tools/chem/check-745.sql:11-13` | рядом со `marked_missing` добавлен `marked_self_check` — самопроверки больше не выглядят незакрытым долгом разметки |

Почему не `loadPublishedQuestionStatuses` + `allQuestionsWithoutAnswer` (как на старте попытки):
`GET /tests/:id` уже прочитал состав теста (`loadBankQuestionLinks`) и уже прогнал
`applyAnswerStatusPolicy`, которая сама подгружает статусы по id. Второй запрос состава был бы
лишним чтением; предикат «до политики вопросы были, после — ни одного» эквивалентен
`allQuestionsWithoutAnswer` для непустого списка, потому что в строгом режиме политика выкидывает
ровно `NO_ANSWER_STATUSES`.

Не тронуты: `04-attempts.ts`, `answer-status.ts`, `index.ts`, `package.json`, `src/**`, `06-retest.ts`,
`07-review.ts`, `planner.js`. Порядок проверок банка (UUID → тест опубликован → назначение/группа →
доступ к предмету → состав → политика) не менялся: 404/403/503 по-прежнему отвечаются раньше guard'а.
Тест без единого опубликованного вопроса (`beforePolicy === 0`) остаётся 200 с `questions: []` —
это не «одни самопроверки», его отдельно отвергает старт попытки (`NO_QUESTIONS`).

## Матрица поведения `GET /tests/:id`

| Сценарий | Было | Стало | Где |
|---|---|---|---|
| `mode=control`, все вопросы `self_check` | 200, `questions: []` | **422 `NO_GRADABLE_QUESTIONS`**, `{"ok":false,"error":{"code":"NO_GRADABLE_QUESTIONS","message":"Тест состоит только из вопросов-самопроверок — откройте его в режиме решения"},"requestId":"…"}` | `03-banks.ts:280-284` |
| `mode=exam`, все вопросы `self_check` | 200, `questions: []` | **422** тот же | там же |
| `mode=control`, все вопросы `missing` | 200, `questions: []` | **422** тот же (политика одна на `NO_ANSWER_STATUSES`) | там же |
| `mode=solution` | 200, вопросы с `answer_status: "self_check"` | без изменений | `answer-status.ts:99-102` |
| `mode=control`, есть ≥1 `known` | 200, только `known` | без изменений | `answer-status.ts:98` |
| без `mode` (подготовка) | 200, все вопросы без пометок | без изменений | `answer-status.ts:94` |
| тест без опубликованных вопросов, `mode=control` | 200, `questions: []` | 200, `questions: []` | `03-banks.ts:280` (`beforePolicy > 0`) |
| `view=bank&mode=control` на тесте из самопроверок | 200, `questions: []` | **422** тот же | guard не различает `view` |

## Проверки

```
$ cd workers/api && node --test test/tests-selfcheck-get-guard.test.js
✔ контроль: тест из одних самопроверок — 422 NO_GRADABLE_QUESTIONS, а не 200 с questions: [] (277.6ms)
✔ экзамен: тест из одних самопроверок — 422 NO_GRADABLE_QUESTIONS
✔ контроль: тест только из missing-вопросов — тоже 422, а не пустая выборка
✔ конверт 422 совпадает с конвертом старта попытки (код и текст — из answer-status.ts)
✔ решение: тест из одних самопроверок — 200, вопросы с пометкой answer_status=self_check
✔ контроль: есть хотя бы один вопрос с эталоном — 200, самопроверок в questions нет
✔ экзамен: есть хотя бы один вопрос с эталоном — 200, самопроверок нет
✔ без mode: поведение прежнее — 200 и самопроверки без пометок
✔ тест без опубликованных вопросов: это не «одни самопроверки» — 200 остаётся
ℹ tests 9  pass 9  fail 0
```

RED-проверка (guard временно выключен условием `false &&` в `03-banks.ts:280`, затем возвращён):
4 из 9 падают (`контроль`, `экзамен`, `missing-only`, `конверт`) — тест действительно ловит
исходное поведение 200 с `questions: []`.

```
$ cd workers/api && node --test test/tests-selfcheck-get-guard.test.js test/tests-answer-status.test.js test/tests-selfcheck-empty-attempt.test.js
ℹ tests 33  pass 33  fail 0

$ cd workers/api && npx tsc --noEmit
tsc exit=0

$ node --test test/architecture-fitness.test.mjs        # из корня
✔ baseline описывает те же лимиты, что и скрипт аудита
✔ размер файлов не превышает бюджет и общий лимит
✔ в бюджете нет исчезнувших файлов
✔ каждый файл маршрутов достижим из workers/api/src/index.ts
✔ в src/modules, src/lib и src/components нет циклов импортов
✔ модули не импортируют src/app и не ходят в чужие модули напрямую
ℹ tests 6  pass 6  fail 0

$ wc -l workers/api/src/routes/tests/03-banks.ts
290 workers/api/src/routes/tests/03-banks.ts        # бюджет роут-файла 400

$ cd workers/api && node --test test/*.test.js test/*.test.mjs     # весь пакет workers
ℹ tests 1491  pass 1491  fail 0
```

Контрактный тест конверта `GET /tests/:id` (`tests-answer-status.test.js`) гоняет `control`/`exam`
на тесте, где есть `known` (`KNOWN`, `KNOWN2`), — его 422 не задевает; сценарии `solution` и без
`mode` там же проходят без изменений.

## Риски и остатки

- **Клиент.** `src/lib/errors.ts:27` уже знает текст `NO_GRADABLE_QUESTIONS`, но экран карточки
  теста при 422 должен показать сообщение и кнопку «Открыть в режиме решения», а не пустой список.
  Это фронт (`src/**`) — вне allowlist этого пака.
- **`view=bank&mode=control`** на тесте из самопроверок тоже отвечает 422: режим строгий, и
  показывать нечего. Если банку нужен особый ответ — отдельная задача.
- **Порядок цены запроса.** Guard стоит после `assignmentTimeLimit` (лишний запрос к назначению на
  пути 422). Переносить его выше политики нельзя — без фильтра не узнать, что остались одни
  самопроверки; экономия одного запроса на редком 422 не стоит усложнения.
- **Повторная разметка.** Если у теста из одних самопроверок появится `known`-вопрос, 422 сам
  сменится на 200 — состояние не кэшируется.
- **`tools/chem/check-745.sql`** — только диагностика (SELECT), данные не меняет; `marked_missing`
  оставлен как был, `marked_self_check` добавлен рядом.
