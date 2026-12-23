# SELF-CHECK-GUARD-2026-12-23 (pack-297, волна 34)

Вопрос: что видит студент, когда у теста все вопросы — самопроверки без эталона
(`answer_status = 'self_check'`, 5 тестов «Физическая химия · Самопроверка 1–5»,
141 вопрос), а он стартует попытку в `control`/`exam`. Плюс: ручной скрипт
`tools/chem/fix-745.sql` переписывал бы `self_check` → `missing`.

Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`,
ветка `main`. Правки только в allowlist пака; прод-БД, деплой, коммиты не трогал.

## 1. Что было (по коду)

- `workers/api/src/routes/tests/04-attempts.ts:105` — `medbiohim_start_test_attempt`
  (RPC создаёт попытку и снимок).
- `04-attempts.ts:111-116` (до правки) — `applyAnswerStatusPolicy(...)` на
  `data.questions` и `data.data.questions`. В `control`/`exam`
  (`answer-status.ts:98`) вопросы из `NO_ANSWER_STATUSES` (`missing`, `self_check`)
  выбрасываются. Для теста из одних самопроверок список становится пустым, и
  `rpcResult` отдавал **200** с `questions: []` — попытка при этом уже создана в
  БД (RPC), лимит назначения израсходован. Ошибки нет, объяснения нет.
- `03-banks.ts:272` (`GET /tests/:id`, только чтение): та же политика; при
  `?mode=control` на тесте из одних самопроверок отдаётся **200** с
  `questions: []`. Этот путь не в allowlist пака — не менял (см. «осталось»).
- `tools/chem/fix-745.sql:7-10` (до правки): `update questions set answer_status='missing'
  ... and coalesce(answer_status,'') <> 'missing'` — переписал бы 141 `self_check` в
  `missing`, самопроверки потеряли бы статус.

## 2. Что стало (поверхность → было → стало)

| Поверхность | Было | Стало | Файл:строка |
|---|---|---|---|
| Старт попытки, `control`/`exam`, тест из одних самопроверок (`POST /tests/:id/attempts`, `POST /tests/:id/start`) | 200, `questions: []`, попытка создана в БД | **422** `{"ok":false,"error":{"code":"NO_GRADABLE_QUESTIONS","message":"Тест состоит только из вопросов-самопроверок — откройте его в режиме решения"},"requestId":"…"}` — конверт тот же `fail()`, что у `NO_MISTAKES`/`NO_CARDS`; RPC старта **не вызывается**, попытка не создаётся | `workers/api/src/routes/tests/04-attempts.ts:116-122` |
| Второй рубеж: состав теста прочитать не удалось / RPC всё же вернул только самопроверки | 200, `questions: []` | **422** `NO_GRADABLE_QUESTIONS`, пустой список клиенту не уходит | `workers/api/src/routes/tests/04-attempts.ts:133-143` |
| Состав теста до RPC (строгий режим) | — | `loadPublishedQuestionStatuses`: `test_questions` → `question:questions(id,answer_status,is_published,archived_at)`, только `is_published=true AND archived_at IS NULL` (как снимок RPC), страницы по 500; `null` — прочитать не удалось (тогда не блокируем, решает второй рубеж) | `workers/api/src/routes/tests/answer-status.ts:136-159` |
| Предикат «все вопросы без эталона» | — | `allQuestionsWithoutAnswer(questions)`; пустой список → `false` (это зона RPC `NO_QUESTIONS`, поведение не менял) | `workers/api/src/routes/tests/answer-status.ts:115-119` |
| Код/текст 422 | — | `NO_GRADABLE_QUESTIONS`, `SELF_CHECK_ONLY_MESSAGE` | `workers/api/src/routes/tests/answer-status.ts:122-123` |
| `control`/`exam`, есть хотя бы один вопрос с эталоном | 200, самопроверки отфильтрованы | 200, без изменений; самопроверок в `questions` нет (цикл фильтра на `[data, data.data]` заменил две копии `if (Array.isArray(...))`) | `workers/api/src/routes/tests/04-attempts.ts:133-139` |
| `solution` | 200, вопросы с пометкой `answer_status` | 200, без изменений: состав до RPC не перечитывается, пометки `self_check`/`missing` на месте | `workers/api/src/routes/tests/04-attempts.ts:116` (`isStrictMode`), `answer-status.ts:99-102` |
| Подготовка (без `mode`) | 200, вопросы как есть | 200, без изменений (`mode === ""` → политика и guard не срабатывают) | `04-attempts.ts:116,138` |
| `tools/chem/fix-745.sql` | `update … and coalesce(answer_status,'') <> 'missing'` (перепишет `self_check` → `missing`) | шапка «B-109: self_check — вопрос-самопроверка без эталона; не переводить в missing», `update … and coalesce(answer_status,'') not in ('missing','self_check')`; `select`-ы не менял | `tools/chem/fix-745.sql:1-3,13` |

Новый тест: `workers/api/test/tests-selfcheck-empty-attempt.test.js`
(фейковый Supabase + подмена `middleware/auth.ts` тем же приёмом, что
`tests-answer-status.test.js`; свой файл, своё состояние `__MBH_SELFCHECK_GUARD__`).
Покрывает: `control`/`exam` только self_check → 422 и RPC старта не вызван (строки
272, 284); алиас `/start` → 422 (292); только `missing` → 422 (300); есть `known` →
200 без self_check (308, 319); `solution` → 200 с `answer_status: "self_check"` и без
лишнего чтения состава (326); подготовка без `mode` → 200 без пометок (337); второй
рубеж при нечитаемом составе → 422 (346); юнит-тест предиката (355).

## 3. Вывод команд

```
$ cd workers/api && node --test test/tests-selfcheck-empty-attempt.test.js test/tests-answer-status.test.js
✔ контроль: тест из одних самопроверок — 422, попытка не создаётся
✔ экзамен: тест из одних самопроверок — 422, попытка не создаётся
✔ алиас /:id/start: тот же 422 в контроле
✔ тест только из missing-вопросов: тоже 422, а не пустая выборка
✔ контроль: есть хотя бы один вопрос с эталоном — 200, самопроверок в questions нет
✔ экзамен: есть вопрос с эталоном — 200, самопроверок в questions нет
✔ решение: тест из одних самопроверок — 200, вопросы с пометкой answer_status=self_check
✔ подготовка (без mode): поведение прежнее — 200 и вопросы без пометок
✔ второй рубеж: состав теста не прочитался — после фильтра всё равно 422, а не questions: []
✔ allQuestionsWithoutAnswer: все без эталона — true, пусто и смесь — false
… (tests-answer-status.test.js: 14/14 ✔)
ℹ tests 24
ℹ pass 24
ℹ fail 0
```

```
$ cd workers/api && npx tsc --noEmit
(пусто)  TSC_EXIT=0
```

```
$ node --test test/architecture-fitness.test.mjs        # из корня репо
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

Дополнительно (соседние поверхности старта, не входили в бриф):
`node --test test/start-test-attempt-course-gate.test.js test/tests-answer-flags.test.js`
→ `tests 13 / pass 13 / fail 0` (в логе `tests-answer-flags` есть
`[tests:answer-status] TypeError: db.from(...).select(...).in is not a function` из
чужой правки `06-retest.ts:178` — тест при этом зелёный, к этому паку не относится).

`04-attempts.ts` 360 строк (лимит файла маршрутов 400, в `loc-budgets.json` его нет) —
architecture-fitness зелёный. `answer-status.ts` 159 строк (модульный лимит 400).

## 4. Риски / что учесть

- **Клиент, ждавший 200 с пустым списком.** Раньше в строгом режиме он получал
  `questions: []` и мог показывать «0 из 0». Теперь 422: `useAttemptRunner.ts:74-82`
  (`src/components/test-prep/useAttemptRunner.ts`) показывает `describeApiError(start.error)`,
  а `friendlyApiError` (`src/lib/errors.ts:69-84`) для русского `message` отдаёт его
  как есть — студент увидит «Тест состоит только из вопросов-самопроверок — откройте
  его в режиме решения». Неизвестный код `NO_GRADABLE_QUESTIONS` в `CODE_TEXT` не
  заносил (сообщение сервера человеческое); если понадобится отдельная кнопка
  «Открыть в режиме решения» — это фронт, вне allowlist пака.
- **Ветка «попытка уже была in_progress».** RPC при существующей активной попытке
  отвечает `resumed: true`; preflight в строгом режиме теперь отсекает и её (422),
  т.к. тест из самопроверок в `control`/`exam` бессмысленен. Выйти — `mode=solution`
  или без `mode`. Раньше в этой ветке RPC вопросов не возвращал вовсе (в снимке
  миграции `medbiohim_start_test_attempt` `questions` в ответе нет), так что
  фактического изменения для клиента нет.
- **Дополнительное чтение в строгом режиме.** На старт `control`/`exam` — один
  paged-запрос `test_questions` (страницы по 500) сервисным клиентом
  (`createServiceClient(c.env) ?? db`, как в `03-banks.ts:160`). Для обычной
  подготовки и `solution` запроса нет. Если RLS/гранты не дадут встроенное
  `question:questions(...)` — запрос вернёт ошибку, preflight вернёт `null`
  и сработает второй рубеж (поведение: 422 после фильтра, попытка успеет создаться).
  Проверить на проде стоило бы одним стартом `?mode=control` на тесте «Самопроверка 1».
- **Тест только из `missing`** теперь тоже 422 с текстом про самопроверки
  (статус `missing` — дефект данных, но результат тот же — пустая выборка). Текст
  сообщения про самопроверки для него не идеален; отдельный текст — продуктовое
  решение, не менял ради единого кода ошибки.
- **`GET /tests/:id?mode=control` (`03-banks.ts:272`)** по-прежнему отдаёт 200 с
  `questions: []` на тесте из одних самопроверок. Это поверхность карточки/детали,
  не старт попытки; файл не в allowlist. Студент, пришедший на раннер, стартует
  попытку (`POST /:id/attempts`) и получит 422 с объяснением.

## 5. Осталось

- `03-banks.ts:272` (`GET /tests/:id`, `mode=control|exam`): та же пустая выборка
  отдаётся 200 — вне allowlist, отдельным патом (или скрывать кнопки
  «Контроль»/«Экзамен» в каталоге для таких тестов — вариант Б из
  `docs/SELF-CHECK-TESTS-UX-2026-12-23.md`).
- `tools/chem/check-745.sql:10` (`marked_missing` считает только `missing`) —
  диагностический скрипт, не в allowlist.
- Прод не проверял: живой старт `?mode=control` на «Самопроверка 1» и прод-значения
  `questions.answer_status` (141 `self_check`) взяты из брифа/аудита, SQL-выборкой
  не подтверждал (правило пака: БД не трогать).

## 6. Файлы этого пака

- `workers/api/src/routes/tests/04-attempts.ts` — preflight + второй рубеж (422).
- `workers/api/src/routes/tests/answer-status.ts` — добавлены `allQuestionsWithoutAnswer`,
  `NO_GRADABLE_QUESTIONS`, `SELF_CHECK_ONLY_MESSAGE`, `loadPublishedQuestionStatuses`;
  существующее поведение не менялось.
- `tools/chem/fix-745.sql` — шапка B-109 + `not in ('missing','self_check')` в `update`.
- `workers/api/test/tests-selfcheck-empty-attempt.test.js` — новый тест (10 тестов).
- `docs/SELF-CHECK-GUARD-2026-12-23.md` — этот отчёт.
