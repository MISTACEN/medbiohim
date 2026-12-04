# Утечка верных вариантов до ответа — закрыто (2026-12-05)

Снимок на 2026-12-05. Base commit на старте работы — `1b6705531e41f837cb188d75cc91f832d2e1d8c8`;
во время работы другой агент закоммитил `e57d0405` («content: +247 эталонов…»), рабочая копия
общая — перед применением патча сверяйтесь с `main`.

## Что было

Экран попытки (`useAttemptRunner`) берёт вопросы из `GET /tests/:id` (`endpoints.tests.detail`).
Обычная карточка теста флаг `correct` не отдавала, но **тот же маршрут с `?view=bank`** отдавал
его без проверки контекста: студенту достаточно было открыть DevTools (или второй таб) с
`/api/v1/tests/{id}?view=bank` во время контрольной и увидеть верные варианты до ответа.
Замер (реальный роутер на фейковом Supabase, до правки):

| Запрос | `correct` в options | `answer`/`explanation` |
|---|---|---|
| `GET /tests/{id}` | нет | нет |
| `GET /tests/{id}?view=bank`, попытки нет | **да** | да |
| `GET /tests/{id}?view=bank`, попытка `in_progress` | **да** | да |
| `GET /tests/retest?attempt={in_progress}` | **да** | да |

Причины:

1. `03-banks.ts`: `bankView` = один query-параметр `view=bank`; `publicOptions(normalized, bankView)`
   и блок `if (bankView)` с `answer`/`answer_display`/`answer_indexes`/`explanation` не смотрели
   ни на попытку, ни на назначение.
2. `06-retest.ts`: `buildRetestPayload` не проверял статус попытки, поэтому снимок незавершённой
   попытки (`question_snapshot`) отдавался вместе с эталоном через `publicOptions(normalized, true)`.
3. Клиент: `useAttemptRunner` считал число `option.correct === true`, чтобы понять, что вопрос
   мультивыборный, — то есть логика UI опиралась на флаг, который не должен приезжать.

## Что теперь

### Правило (server)

`workers/api/src/routes/tests/answer-reveal.ts`:

```ts
decideAnswerReveal({ bankView, inProgress, assigned }) =>
  bankView && !inProgress && !assigned;
```

- `bankView` — запрос именно с `?view=bank` (обычная карточка теста эталон не отдаёт никогда);
- `inProgress` — у пользователя есть незавершённая попытка этого теста (`test_attempts.status = 'in_progress'`);
- `assigned` — тест выдан студенту как активная контрольная (`group_memberships` /
  `test_assignment_students` → `test_assignments`, дедлайн не истёк). Реализовано в
  `assignment-gate.ts` как `hasActiveAssignment`, общий разбор назначений вынесен в `assignedRows`
  (поведение `assignmentGate` не изменилось).

Ошибка чтения закрывает показ (fail closed): лучше банк без подсветки, чем утёкший эталон.

`06-retest.ts`: `buildRetestPayload` требует сданную попытку
(`submitted`/`graded`/`completed`/`finished`), иначе бросает `AttemptNotFinishedError`, а маршруты
`GET /tests/retest` и `POST /tests/retest` отвечают `409 ATTEMPT_NOT_FINISHED`.

### Payload (что реально отдаётся)

Вопрос попытки теперь: `id`, `text`, `type`, `is_closed`, `multi`, `allow_multiple`,
`requires_order`, `options: [{ key, label }]`, `media`, `difficulty`, `has_answer`.
Ни `correct` в вариантах, ни `answer`/`explanation`/`answer_indexes`/`answer_display` до сдачи нет.

`multi` — новый признак множественного выбора: `type` из набора
`multi|multiple|multi_choice|multi-choice|multi_select|multi-select` **или** `allow_multiple`.
`allow_multiple` исторически считается по числу верных вариантов, поэтому остаётся подсказкой
«верных больше одного» — но не говорит, какие именно. Сам эталон приходит только в разборе:
`GET /tests/retest?attempt=<submitted>` и `GET /tests/{id}?view=bank` после сдачи.

Проверено тем же стендом после правки: в bank-виде с `in_progress`-попыткой `correct`/`answer`
отсутствуют, `multi: true` у вопроса с двумя верными остаётся; после сдачи `correct` в разборе
снова появляется.

### Клиент

- `src/components/test-prep/answers.ts`: `questionAllowsMultiple(q)` и
  `isMultiChoiceQuestion(q, grading)` — мультивыбор по `multi` / `allow_multiple` / `type`,
  а после проверки ещё и по числу `correct_keys`. Флаг `option.correct` в решении о мультивыборе
  не участвует.
- `src/components/test-prep/useAttemptRunner.ts`: тип `AttemptQuestion` получил `multi?: boolean`
  (и `options` описан как `{ key?, label? }`), `isMulti` считается через `isMultiChoiceQuestion`;
  эвристика `localCorrectCount` по `option.correct` удалена.
- `src/components/test-prep/view.ts`: та же функция вместо `correctOptionKeys.size > 1`
  (поведение для банка/подготовки сохранено — там эталон приходит легально).

### Тесты

Новые:

- `workers/api/test/tests-answer-flags.test.js` — настоящий Hono-роутер с фейковым Supabase:
  - обычная карточка теста: в JSON нет ни одного ключа `correct`, у варианта только `key/label`;
  - `?view=bank` без попытки и без назначения: разбор на месте (самоподготовка не сломана);
  - `?view=bank` во время `in_progress`: `correct`/`answer`/`explanation`/`answer_indexes` нет,
    `multi: true` у мультивыбора и `multi: false` у одиночного;
  - `?view=bank` по открытому назначению: эталон скрыт даже без начатой попытки;
  - `?view=bank` после сдачи: эталон снова часть разбора;
  - `retest` по `in_progress` → `AttemptNotFinishedError`; по `submitted` → `correct` в разборе;
  - чистое правило `decideAnswerReveal` и `isMultiAnswerQuestion`.
- `src/components/test-prep/__tests__/answer-flags.test.tsx` (vitest): `multi: true`, типы
  `multi/multiple/...`, `allow_multiple`; отдельный кейс «options с `correct` сами по себе НЕ
  делают вопрос мультивыборным» — регрессия ровно на эту утечку.

Обновлён `workers/api/test/supabase-contract.test.js`: контракт больше не требует
`publicOptions(normalized, bankView)` — теперь `publicOptions(normalized, revealAnswers)` +
`mayRevealTestAnswers(...)`, и `correct` не может зависеть от одного query-параметра.

## Маршруты, которые не тронуты (и почему)

| Маршрут | Что отдаёт | Почему оставлено |
|---|---|---|
| `GET /tests/preview/:id` | `correct`, `answer`, `explanation` | Предпросмотр автора: `teacher.content.manage` + проверка `created_by`/админ; не попытка студента |
| `GET /tests/retest?attempt=` | `correct` | Только для **сданной** попытки — это и есть разбор |
| `GET /questions/:id` | `correct_keys`, `answer`, `options.correct` | Банк вопросов для подготовки; **остаточный риск** (см. ниже) |
| `GET /questions/mini-quiz` | варианты без `correct` | Уже безопасно |
| `GET /tests/preparation/:sessionId`, `/tests/preparation/*/start` | эталон по режиму (`practice`/`solve`) | Тренировочные сессии, а не контрольная; продуктовая логика «показать после ответа» |
| `GET /tickets/generate` | `correct` только в `mode=practice` | Билеты/практика вне назначений |
| `POST /tests/attempts/:id/answers` | без `is_correct`/`score`/`grading_*` (`hideAnswerGrade`) | Уже закрыто ранее (B-005), RPC вообще не возвращает `correct_keys` |

### Остаточный риск

`GET /questions/:id` (`workers/api/src/routes/questions.ts`, `requireAuth`) по-прежнему отдаёт
`correct_keys`, `correct_indexes` и `answer` любому авторизованному. Студент, знающий id вопроса
(они есть в payload попытки), может открыть карточку вопроса в DevTools и увидеть эталон.
Полное закрытие требует продуктового решения: либо запретить просмотр банка вопросов во время
активной контрольной (проверка «вопрос входит в незавершённую попытку»), либо считать банк
вопросов открытым учебным материалом и принять риск. В этой задаче маршрут намеренно не тронут:
он обслуживает основную учебную функцию и не относится к `routes/tests*`.

## Гейты (фактические команды и результаты)

| Команда | Результат |
|---|---|
| `npm run typecheck` (корень) | без ошибок |
| `npx vitest run src/components/test-prep` | 13 файлов / 58 тестов — pass |
| `cd workers/api && npm run check` (`tsc --noEmit` + `node --test`) | typecheck без ошибок, 911 тестов — pass, 0 fail (включая 9 новых в `tests-answer-flags.test.js`; общее число плывёт — соседние агенты добавляют свои тесты в ту же копию) |

Проверки запускались на общей рабочей копии; соседние агенты параллельно меняли другие файлы
(SRS, study-prep и т. д.) — в этот diff они не входят.

## Что не проверено

- Реальный деплой Worker/Vercel и прод-база: SQL не применялся, `wrangler deploy` не запускался.
- Живой браузерный сценарий (DevTools на проде) — выводы основаны на реальном роутере с фейковым
  Supabase и на диффе кода.
- `?view=bank` для преподавателя/админа: правило скрывает эталон и им, если тест выдан как
  контрольная; отдельного байпаса нет (авторский просмотр — `GET /tests/preview/:id`).
- Клиентский экран банка (`src/components/tests-hub/bank`) не получил отдельного текста
  «эталон скрыт до сдачи»: при открытом назначении вопросы показываются без подсветки, как без
  эталона. Формулировку стоит добавить отдельной задачей.

## Изменённые файлы

- `workers/api/src/routes/tests/answer-reveal.ts` (новый)
- `workers/api/src/routes/tests/03-banks.ts`
- `workers/api/src/routes/tests/06-retest.ts`
- `workers/api/src/routes/tests/assignment-gate.ts`
- `src/components/test-prep/answers.ts`
- `src/components/test-prep/useAttemptRunner.ts`
- `src/components/test-prep/view.ts`
- `workers/api/test/tests-answer-flags.test.js` (новый)
- `workers/api/test/supabase-contract.test.js`
- `src/components/test-prep/__tests__/answer-flags.test.tsx` (новый)
- `docs/ANSWER-FLAGS-LEAK-2026-12-05.md` (этот отчёт)

Коммит не выполнялся: рабочая копия общая, интеграцию делает назначенный интегратор.
