---
tags: [qa, prod, security, tests, answers, rls, audit, obsidian]
date: 2026-12-08
site: https://medbiohim.vercel.app
account: qa-proverka@medbiohim.test (admin + student)
base_commit: 45b37283
prod_worker_approx: b914b82c (2026-12-06)
status: только чтение — код, БД и деплой не менялись
aliases: ["Аудит утечек эталонов", "Answer leak audit 2026-12-08"]
---

# Утечки эталонов: что отдаёт прод до сдачи

> [!abstract] Одной фразой
> Во время попытки ключи скрыты корректно, **вне попытки — открыты по замыслу**, но кроме
> задуманного банка есть **четыре входа без всякого контекста**: `include_answer=1`,
> `POST /questions/mini-quiz/check`, `?view=bank&mode=control` (режим игнорируется) и прямой
> PostgREST под `authenticated`. Anon-ключ без JWT эталоны **не** отдаёт.

Аудит проведён только чтением: GET-запросы к проду, `information_schema`/`pg_policies`,
чтение кода. Ничего не исправлялось, миграции не применялись, попытки не создавались.

## Условия проверки

- Прод: `https://medbiohim.vercel.app`, API `…/api/v1`, Worker ≈ `b914b82c` (06.12).
  Маркеры версии: `answer_hidden` в карточке вопроса **есть**, `answer_status` из B-109 **нет**.
- Учётка: единственная рабочая — `qa-proverka@medbiohim.test`, роли **admin + student**.
  Отдельного чистого студента нет: `qa-student` → `400 Invalid login credentials`.
- Anon-ключ проверялся **без JWT**, отдельным набором запросов к PostgREST.
- Пароль нигде не печатался: логин шёл через Supabase `grant_type=password` из `.env.local`.

> [!warning] Ограничение метода
> API-выводы про «студента» подкреплены текстом маршрутов (в них нет ролевой проверки вообще),
> а не живой студенческой сессией. Живой PostgREST-доступ проверен на JWT с `role: authenticated`;
> для чистого студента вывод сделан по определению политики `questions_read`.
> Попытка на проде не начиналась, поэтому состояние «идёт контрольная» воспроизведено только кодом.

## Матрица маршрутов

Легенда: **ДА** — эталон приходит; **нет** — не приходит; «(автор)» — только для автора/админа.

| маршрут | статус | эталон | что именно |
|---|---|---|---|
| `GET /tests` | 200 | нет | каталог |
| `GET /tests?subject_slug=…` | 200 | нет | каталог |
| `GET /tests/curriculum-map` | 200 | нет | карта плана |
| `GET /tests/attempts` | 200 | нет | история |
| `GET /tests/assignments` | 200 | нет | назначения |
| `GET /tests/recommended` | 200 | нет | рекомендации |
| `GET /tests/:id` | 200 | **нет** | ключа `answer` в объекте нет вовсе, `correct: true` отсутствует |
| `…?mode=control` | 200 | **нет** | 0 полей эталона |
| `…?mode=exam` | 200 | **нет** | 0 полей эталона |
| `…?mode=solution` | 200 | **нет** | вопрос с `has_answer`, но без ключа |
| `…?view=bank` | 200 | **ДА — 5104 поля** | `answer`, `answer_display`, `answer_indexes`, `explanation`, `options[].correct: true` |
| `…?view=bank&mode=control` | 200 | **ДА — те же 5104** | `mode` в гейте не участвует |
| `GET /tests/preview/:id` | 200 | **ДА** (автор) | `mode: "author_preview"`, студенту 404 |
| `GET /tests/chemistry-master` | 200 | нет (150 позиций, 0 с `answer`) | приходит `pairs_left` — левая колонка заданий на соответствие |
| `GET /tests/chemistry-random` | 200 | **ДА** | полный item с `answer` |
| `GET /tests/:id/bank-progress` | **503** | — | дефект маршрута, не утечка |
| `GET /tests/retest` | 422 | — | требует `attempt_id` |
| `GET /questions` | 200 | нет | банк без флагов |
| `GET /questions?include_answer=1` | 200 | **ДА** | `answer`, `answer_display`, `correct_keys`, `options[].correct` |
| `GET /questions?subject_slug=…&include_answer=1` | 200 | **ДА** | то же на ветке с несколькими subject |
| `GET /questions/mini-quiz` | 200 | нет | варианты без `correct` |
| `POST /questions/mini-quiz/check` | 200 | **ДА** | `is_correct`, `correct_indexes`, `correct_keys`, `answer_display` |
| `GET /questions/:id` | 200 | **ДА** | `answer`, `options[].correct: true`, `answer_hidden: false` при отсутствии попытки |
| `GET /questions/subjects` | 200 | нет | список предметов |
| `GET /questions/topics` | 200 | нет | темы с количеством |
| `GET /attestations` | 200 | нет | список аттестаций |
| `GET /attestations/:subject` | 200 | нет | список |
| `GET /attestations/:subject/:slug` | 200 | 17 полей `answer` | **не ключи тестов**: ответы чек-листа («Лекция org-1-2-…») |
| `GET /questions…` без токена | 401 | — | — |

> [!note] Методика подсчёта
> Считались только непустые значения; `correct: false` и пустой `"Верный ответ:"` в счёт не шли —
> иначе каждый вариант в обычном ответе давал бы ложное «поле эталона» (так на `/tests/:id`
> получалось 4843 «попадания» при реальных нулю).

## Найденные утечки с доказательствами

### 1. `?view=bank` отдаёт полный ключ вне попытки — P0

Тест `5955f3b2` (физиология, 40 вопросов), запрос с `view=bank`:

```
GET /tests/5955f3b2…?view=bank                       → 5104 поля эталона
GET /tests/5955f3b2…?view=bank&mode=control          → 5104 поля (то же самое)
data.questions[].answer            = "Верный ответ: 5) П.К. Анохин."
data.questions[].answer_display    = "Д) П.К. Анохин."
data.questions[].answer_indexes    = [4]
data.questions[].options[].correct = true
data.questions[].explanation       = "Теорию функциональных систем (ФУС) разра…"
```

Гейт `mayRevealTestAnswers` (`workers/api/src/routes/tests/03-banks.ts:177`,
`answer-reveal.ts`) смотрит только на `bankView`, незавершённую попытку и активное назначение —
**режим попытки не участвует**. При открытой попытке гейт срабатывает раньше проверки режима и
скрывает эталон (проверено от лица студента, раздел ниже); `&mode=control` даёт 5104 поля только
тогда, когда попытки нет. То есть ключ забирается заранее — до старта, а не во время сдачи.

### 2. `GET /questions?include_answer=1` — P0

`workers/api/src/routes/questions.ts:67` и `:106`: флаг читается как есть, без роли и контекста.

```
GET /questions?limit=5&include_answer=1
  → answer "Верный ответ: 2) кислая среда в пилорусе"
  → correct_keys ["Б"]
  → options [{label:"кислая среда", correct:true}, …]
```

Клиент ставит флаг по умолчанию (`src/lib/api/content.ts:59`), поэтому «так и задумано» — но
задумано без проверки, кто спрашивает.

### 3. `POST /questions/mini-quiz/check` — оракул на один вопрос — P0

```
POST /questions/mini-quiz/check {"question_id":"<id>","selected_indexes":[]}
  → {"is_correct":false,"correct_indexes":[4],"correct_keys":["Д"],
     "answer_display":"Д) П.К. Анохин."}
```

Пустой выбор принимается, ключ возвращается. Гейт `decideQuestionAnswerReveal` стоит только на
`GET /questions/:id` (`questions.ts:334`), на POST его нет — по запросу на вопрос, ID берутся из
payload попытки.

### 4. Прямой PostgREST под `authenticated` — P0

Политика на проде: `questions_read | SELECT | {authenticated} | (is_published = true)` — без роли,
группы и контекста. Грант `SELECT` у `authenticated` есть.

```
GET https://<project>.supabase.co/rest/v1/questions?select=id,answer
  apikey: <anon>, Authorization: Bearer <JWT пользователя>
  → 200, строки с колонкой answer; content-range 0-0/8211
```

В таблице: **8211 вопросов, 7235 опубликованных, 7215 с эталоном, 3821 с разбором**,
13787 связей `test_questions`. Гейт B-242 обходится одним запросом мимо Worker.

> [!caution] Дрейф схемы
> Политики `questions_read` **нет ни в одной миграции** репозитория — она пришла из дашборда и
> живёт только в проде. Миграция `20261207140000_rls_holder_tables.sql` описывает другую,
> более узкую политику `questions_select_author_teacher`, то есть восстановление из миграций
> даст иную систему прав, чем прод.

### 5. `GET /tests/chemistry-random` — P1

```
GET /tests/chemistry-random
  → data.item.answer = "CHCl₃"   (Формула хлороформа)
  → data.item.answer = "п-этиланилин"
```

`normalizeChemistryItem` (`workers/api/src/routes/tests/shared.ts:52-86`) кладёт в ответ
`answer`, `answer_indexes`, `answer_pairs` и ничем не вырезает их на выдаче.

### 6. `GET /questions/:id` вне попытки — P1 по смыслу

```
GET /questions/8d0049d7…
  → answer "Верный ответ: 5) П.К. Анохин"
  → options[].correct: true, answer_hidden: false
```

Это учебная карточка (задумано), но вместе с п.1 даёт тот же эффект: эталон доступен до того, как
контрольная назначена.

### Про `short` и `correct_option`

Колонок `short` и `correct_option` в БД нет: в `public.questions` есть только `answer`,
`explanation`, `answer_status`. `answer_kind: "short"` — тип оценивания открытого ответа, не ключ,
и в `/tests/:id` не приходит. Ближайшие аналоги `correct_option` — `correct_keys`/`correct_indexes`;
утекают они (пп. 1–4), сам `correct_option` в коде отсутствует.

## Проверка от лица настоящего студента

> [!info] Как получили студента
> Локального Supabase/стейджа с боевыми схемой и данными нет, поэтому одноразовый аккаунт заведён
> в прод-БД через Admin API **без ролей**: `/auth/me` вернул `roles: ["student"]`, групп — 0.
> Чтобы открыть попытку, создавалась **временная** группа `tmp-leak-…` (ни в одну настоящую не
> вступали). После прогонов удалены пользователи, группы, членства, попытки и ответы;
> контрольный запрос: `users_left 0 | groups_left 0 | attempts_left 0`. Пароль нигде не печатался.

### До попытки

| проверка | ответ | эталон |
|---|---|---|
| `GET /auth/me` | 200 | `roles: ["student"]`, групп 0 — ролей admin/teacher нет |
| `GET /tests?limit=5` | 200 | нет |
| `GET /tests/:id` | 200 | нет |
| `GET /tests/:id?view=bank` | 200 | **5104 поля** |
| `…?view=bank&mode=control` | 200 | **5104 поля** |
| `GET /questions?include_answer=1` | 200 | **33 из 50** с текстом эталона, **8** с `correct_keys` |
| `GET /questions/:id` | 200 | `answer`, `correct: true` |
| `POST /questions/mini-quiz/check` | 200 | `correct_indexes: [4]`, `correct_keys: ["Д"]` |
| PostgREST `/rest/v1/questions` | 206 | `content-range: 0-1/7235`, колонка `answer` |

### Во время открытой попытки

Попытка открыта на тесте `9fe8fbd4` (математика, 40 вопросов) и на `5955f3b2` (физиология) —
результат одинаковый.

**Скрывается корректно:**

| проверка | ответ | что видно |
|---|---|---|
| `GET /tests/:id` | 200 | 40 вопросов, `answer` — 0, `correct: true` — 0 |
| `GET /tests/:id?view=bank` | 200 | **5104 → 0**: `answer` и `correct: true` не приходят |
| `…?view=bank&mode=control` | 200 | тоже 0 — гейт попытки срабатывает раньше режима |
| `GET /questions/:id` (вопрос из попытки) | 200 | `answer_hidden: true`, `answer: ""`, `correct: true` — 0 |

То есть B-242 и `mayRevealTestAnswers` для настоящего студента работают: во время сдачи эталон
не отдаётся ни в карточке теста, ни в банке, ни в карточке вопроса.

**Утекает, несмотря на открытую попытку:**

1. **`POST /questions/mini-quiz/check` — главная дыра.** Вопрос `8d0049d7` (MCQ из идущей попытки),
   отправка `selected_indexes: [0]`:

   ```json
   {"is_correct": false, "correct_indexes": [4], "correct_keys": ["Д"],
    "answer_display": "Д) П.К. Анохин."}
   ```

   Гейт стоит только на `GET /questions/:id` (`questions.ts:334`); POST его не спрашивает.
   Один запрос на вопрос, ID берутся из состава теста — ключ сдаваемой работы собирается целиком.

2. **`GET /questions?include_answer=1`** во время попытки: **33 из 50** позиций с настоящим текстом
   эталона и **8** с `correct_keys` — включая вопросы текущего снимка.

3. **PostgREST под `authenticated`**: `206`, `content-range: 0-1/7235`, колонка `answer` читается
   (примеры значений: «Зубная пластинка», «Околоушная железа»). RLS не знает про попытку.

### Находка: свежий студент не может начать тест — `NO_GROUP`

```
POST /tests/<id>/start        → 422 NO_GROUP
{"code":"NO_GROUP","message":"Назначьте активную учебную группу, чтобы проходить тесты"}
```

Воспроизведено на шести тестах подряд, в режимах по умолчанию и `?mode=control`. Банк при этом
читается полностью (`/tests`, `/questions`), то есть новый аккаунт видит контент, но не может
ни пройти тест, ни начать отработку. Это не утечка, а разрыв онбординга: без назначенной группы
практика недоступна, и сообщение об ошибке появляется только по кнопке «Начать».

### Что это меняет в выводах выше

- Пункт 1 (`view=bank`) — не «обход `mode=control`», а доступ **до** старта попытки. Во время
  попытки гейт закрывает и банк, и режим.
- Пункты 2–4 подтверждены живым студентом без ролей: это не артефакт админ-учётки.
- Пункты 5 (химия) и 6 (`/questions/:id` вне попытки) от ролей не зависят и остаются как были.

## Anon-проверка (ключ без JWT)

| таблица | статус | результат |
|---|---|---|
| `questions` | 200 | **rows=0** — политика только `to authenticated` |
| `test_questions` | 200 | rows=0 |
| `tests` | 200 | rows=0 |
| `chemistry_master_documents` | 200 | rows=0 |
| `site_content` | 200 | rows=0 |
| `test_answers` | 401 | `42501` — нет гранта |
| `test_attempts` | 401 | `42501` — нет гранта |
| `test_assignments` | 401 | `42501` — нет гранта |

API без токена: `GET /questions?include_answer=1` → **401**.

> [!warning] Защита держится на отсутствии политик, а не на грантах
> У `anon` есть `SELECT` **и `INSERT`** на `questions`, `test_questions`, `tests`, `site_content`.
> Сейчас это даёт 0 строк только потому, что anon-политик нет. Один созданный `create policy … to anon`
> — и банк с эталонами открыт всему интернету.

## Что не течёт (проверено)

`/tests` и все его подмаршруты; карточка теста в `control`, `exam` и `solution`; `curriculum-map`;
история, назначения, рекомендации; `/questions` без флага; `/questions/subjects`, `/topics`;
`GET /questions/mini-quiz`; списки аттестаций; `preview/:id` (только автор/админ).

## Где смотреть в коде

- `workers/api/src/routes/questions.ts:67`, `:106` — флаг `include_answer` без гейта.
- `workers/api/src/routes/questions.ts:266` — `mini-quiz/check` без гейта.
- `workers/api/src/routes/questions.ts:334` — единственное место, где гейт применяется.
- `workers/api/src/routes/question-answer-gate.ts` — правило «эталон вне открытой попытки».
- `workers/api/src/routes/tests/answer-reveal.ts`, `03-banks.ts:177` — гейт `view=bank` (без учёта `mode`).
- `workers/api/src/routes/tests/shared.ts:52-86` — `normalizeChemistryItem`, пропускает `answer`.
- `workers/api/src/routes/attestations.ts:22` — сервис-клиент, обходящий RLS (по замыслу).

## Ограничения этого аудита

- Студент без ролей проверен отдельным разделом (одноразовый аккаунт, удалён после прогонов).
  Не покрыто им: `mode=control`/`exam` при открытой попытке, химический банк, аттестации.
  Почтовое подтверждение не проходилось — аккаунт создан уже подтверждённым.
- Живая попытка открывалась только для двух тестов (математика, физиология); остальные тесты
  и банки проверены в состоянии «попытки нет».
- `chemistry-master` просмотрен на 150 позициях (50 × 3 страницы) — «0 ответов» факт для выборки,
  а не доказательство для всех 1640.
- `bank-progress` (503) и `retest` (422) по содержимому не проверены.
- Запись anon-ключом (INSERT) не проверялась: это была бы запись в прод.
- Версия Worker определена по двум маркерам (`answer_hidden` есть, `answer_status` нет), точный
  коммит не доказан — `/health` отдаёт ручную строку `revision`.

## Связанные заметки

- [[QA-PROD-CHECK-2026-12-07]] — общий чек-лист прода и §6 про интерактив.
- [[QA-PHYSIOLOGY-CHEMISTRY-MAP-2026-12-08]] — два движка тестов, банки, дефекты контента.
- [[QA-DEFECTS-PROD-2026-12-07]] — реестр найденных дефектов.
- [[BETA-BLOCKERS-2026-12-07]] — B-251 (аватар 404), B-252 (bot-protection).
