# SELF-CHECK-FIX-RETEST-2026-12-23

pack-296 (волна 34). Правка: ретест и разбор попытки не считают вопросы без эталона
(`answer_status in ('missing','self_check')`) «слабыми» и не включают их в знаменатель.

Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`,
ветка `main`, HEAD `1e6621be`.

## Что изменено

| # | файл:строка | что |
|---|---|---|
| 1 | `workers/api/src/routes/tests/06-retest.ts:6` | импорт `NO_ANSWER_STATUSES, loadAnswerStatuses` из `./answer-status` (строки статусов не дублируются) |
| 2 | `workers/api/src/routes/tests/06-retest.ts:21-24` | шапка: `total` — число оцениваемых вопросов снимка |
| 3 | `workers/api/src/routes/tests/06-retest.ts:174-191` | `buildRetestPayload`: статусы из `questions` (запасной путь — `answer_status` снимка), `gradable` = снимок без `NO_ANSWER_STATUSES`; `total`, `beforeCorrect`, `weak` считаются по `gradable`; номер вопроса — позиция в исходном снимке |
| 4 | `workers/api/src/routes/tests/07-review.ts:24` | импорт `NO_ANSWER_STATUSES, loadAnswerStatuses` из `./answer-status` |
| 5 | `workers/api/src/routes/tests/07-review.ts:83-93` | `gradable` = вопросы с эталоном (статус из `questions` отдельной пачкой); `wrong` — только по `gradable` |
| 6 | `workers/api/src/routes/tests/07-review.ts:140` | `total: gradable.length` вместо `questions.length`; сам список `questions` не изменился |
| 7 | `database/migrations/20261223draft_b109_retest_self_check.sql` (новый, 177 строк) | черновик `CREATE OR REPLACE FUNCTION public.medbiohim_start_retest_attempt(...)`: тело дословно из `20261205120000_test_retest.sql:32-182`, изменено одно условие отбора слабых (см. ниже). **Не применён.** |
| 8 | `workers/api/test/tests-selfcheck-retest-review.test.js` (новый, 310 строк) | 5 кейсов поведения роутов на фейковом Supabase |

Почему в разборе статус читается из `questions`, а не из собранного вопроса: выборка
`loadBankQuestionLinks` (`workers/api/src/routes/tests/shared.ts:7-8`, `BANK_QUESTION_COLUMNS`)
не содержит `answer_status`, поэтому `buildReviewQuestions` всегда ставит `answer_status: null`.
`loadAnswerStatuses(readDb, …)` берёт статусы пачкой из `questions` (тот же приём, что в
`planner.js`-правках и в `answer-status.ts`).

## SQL-черновик: что именно изменено

`git`-независимый diff тела функции (`20261205120000_test_retest.sql:32-182` → черновик):

```diff
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.test_answers ta
      WHERE ta.attempt_id = v_source.id
        AND ta.question_id::text = q.value ->> 'id'
        AND ta.is_correct IS TRUE
-   );
+   )
+  -- B-109 / pack-296: вопрос без эталона (`missing`, `self_check`) не «слабый»: ...
+    AND coalesce(
+          (SELECT qa.answer_status
+             FROM public.questions qa
+            WHERE qa.id::text = q.value ->> 'id'),
+          q.value ->> 'answer_status',
+          ''
+        ) NOT IN ('missing', 'self_check');
```

Соединения с `questions` в функции нет (снимок — `jsonb`-массив), поэтому статус читается
скалярным подзапросом по `q.value ->> 'id'`; если строки вопроса нет — из поля снимка
(`planner.js:1309` его туда кладёт, `medbiohim_start_test_attempt` — нет).

Проверки черновика:
- `NOT IN ('missing', 'self_check')` — 1 вхождение (во всём файле);
- `$function$` — 2 вхождения (открытие/закрытие), баланс есть;
- `rollback`/`commit` в файле нет;
- отличий от исходного тела, кроме блока выше, нет (`unified_diff` пуст в остальном).

`CREATE OR REPLACE` сохраняет гранты `20261205120000_test_retest.sql:184-185`
(`REVOKE ALL … FROM PUBLIC, anon, authenticated`; `GRANT EXECUTE … TO authenticated`),
поэтому отдельные `REVOKE/GRANT` в черновик не включены.

## Вывод команд (точечно)

```
$ cd workers/api && node --test test/tests-retest.test.js test/tests-selfcheck-retest-review.test.js
✔ чужая попытка неотличима от несуществующей: 404 и фильтр user_id
✔ нет ошибок — пустой список, «до» = «после» = total
✔ слабые вопросы: 9 из 12 не зачтены, номера сохраняют исходный порядок
✔ сравнение: было 3 из 12 — стало 11 из 12 после восьми исправленных
✔ по id повтора ответ строится от исходной попытки
✔ запуск повтора идёт через owner-checked RPC, без прямого insert
✔ ошибка RPC NO_MISTAKES отдаётся клиенту как 422
✔ ретест: self_check не попадает в слабые и не входит в total «до»
✔ ретест: known-вопрос с неверным ответом остаётся слабым, верный — нет
✔ ретест: статус без эталона берётся из снимка, если таблица questions недоступна
✔ разбор: total считает только вопросы с эталоном, вопросы без эталона остаются в списке
✔ разбор: self_check не попадает в счётчик ошибок, даже если ответ на него не зачтён
ℹ tests 12
ℹ pass 12
ℹ fail 0
```

(В логе тестов `tests-retest.test.js` видно `[tests:answer-status] TypeError: db.from(...).select(...).in is not a function` — это его фейковый Supabase без метода `.in`: `loadAnswerStatuses` ловит ошибку и возвращает `null`, статус берётся из снимка; поведение старых кейсов не изменилось.)

```
$ cd workers/api && npx tsc --noEmit
tsc exit: 0

$ node --test test/architecture-fitness.test.mjs          # из корня
✔ baseline описывает те же лимиты, что и скрипт аудита
✔ размер файлов не превышает бюджет и общий лимит
✔ в бюджете нет исчезнувших файлов
✔ каждый файл маршрутов достижим из workers/api/src/index.ts
✔ в src/modules, src/lib и src/components нет циклов импортов
✔ модули не импортируют src/app и не ходят в чужие модули напрямую
ℹ tests 6
ℹ pass 6
ℹ fail 0

$ cd workers/api && node --test test/tests-answer-status.test.js test/tests-answer-flags.test.js
ℹ tests 23
ℹ pass 23
ℹ fail 0
```

Размеры файлов (бюджет маршрутов = 400 строк, `test/architecture-fitness.test.mjs`):
`06-retest.ts` — 297, `07-review.ts` — 149.

## Что осталось

- Применить черновик `database/migrations/20261223draft_b109_retest_self_check.sql` (координатор).
  До применения `POST /tests/retest` по-прежнему кладёт `self_check`/`missing` в снимок повтора
  ЧЕРЕЗ RPC, хотя `GET /tests/retest` их уже не показывает: расхождение между «до» на экране и
  составом новой попытки исчезнет только после применения SQL.
- `planner.js` (`isMissingAnswer`, `:783`, `:1664-1676`) и `04-attempts.ts` правят другие дети —
  не мой allowlist, не трогал.
- Прод-БД не читал, миграцию не применял, `POST` на прод не отправлял.
- `vitest`-спеки (`workers/api/vitest/attempt-review.spec.ts`) не запускал — вне точечного прогона пака.

## Чужие файлы

`integrations/cloudflare-api/src/planner.js`, `tools/chem/fix-745.sql`,
`workers/api/src/routes/tests/04-attempts.ts`, `workers/api/src/routes/tests/answer-status.ts`,
`workers/api/test/preparation-self-check.test.js`, `.agent-system/state/TASK_QUEUE.json` —
изменены другими детьми, я их не правил. В `answer-status.ts` другой ребёнок добавил
экспорт `allQuestionsWithoutAnswer`; используемые мной `NO_ANSWER_STATUSES` и
`loadAnswerStatuses` не менялись.
