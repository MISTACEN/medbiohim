# Архивные вопросы в «не-тестовых» чтениях `questions`: аудит и 3 фикса (ARCH-READS-NONTEST)

Волна 42, pack-318. Дата: 2026-12-24. Репозиторий: `medbiohim-main`, ветка `main`, HEAD `7ec0ad84`.
Прод-БД не использовалась, деплоя не было; тесты на моках.

## 1. Подтверждённые дефекты и правки

| # | файл:строка до | что было | после | тест |
|---|---|---|---|---|
| 1а | `workers/api/src/routes/questions-confidence.ts:39-43` | `total` по теме: `eq("topic_id").eq("is_published", true)` — архивный вопрос входил в знаменатель | `+ .is("archived_at", null)` (`:46`) | «GET /confidence: total …» |
| 1б | `workers/api/src/routes/questions-confidence.ts:31-35` | состояния `user_question_states … questions!inner(topic_id)`: `eq("user_id").eq("questions.topic_id")` — архивные и неопубликованные считались в `recognition/reproduction/application/solved` | `+ .eq("questions.is_published", true).is("questions.archived_at", null)` (`:36-37`) | то же |
| 2 | `workers/api/src/routes/favorites.ts:24` | `from("questions").select("id,text,subject_id").in("id", …).limit(500)` без фильтров — закладка на архивный/черновой вопрос отдавала его текст (до 140 знаков) + ссылку `/practice?subject_id=…` | `+ .eq("is_published", true).is("archived_at", null)` (в той же строке 24) | «GET /favorites: …» |
| 3 | `workers/api/src/routes/notes.ts:34` | то же в подсказке списка заметок | `+ .eq("is_published", true).is("archived_at", null)` (та же строка 34) | «GET /notes: …» |

Синтаксис фильтра по вложенной таблице: `!inner` в PostgREST фильтруется по имени вложенного ресурса через точку — `.eq("questions.topic_id", …)` уже стоял в коде, поэтому `.eq("questions.is_published", true)` и `.is("questions.archived_at", null)` — та же форма (`questions.<col>=eq.true` / `=is.null`), JS-фильтр не понадобился.

**Что видит пользователь без заголовка** (проверено по `src/components/bookmarks/BookmarkLists.tsx`): закладка — `title=null`, `missing=true` → строка показывает «Запись удалена или недоступна» без ссылки (`BookmarkLists.tsx:14-16`); заметка — `title=null`, `href=null` → вместо заголовка `target_id` (UUID), сама заметка и её текст остаются на месте (`BookmarkLists.tsx:86-90`). Фолбэк приемлемый, поведение фронта не менялось.

## 2. Аудит остальных чтений `questions` вне тестов (только отчёт, код не менялся)

| путь | что читает | `is_published` | `archived_at` | вердикт |
|---|---|---|---|---|
| `routes/questions-practice.ts:67` | вопросы «провалов»: `in id`, `subject_id`, типы; текст → `stem` | + | + | FILTERED |
| `routes/questions-practice.ts:129` | основная выдача тренировки (text/answer/explanation) | + | + | FILTERED |
| `routes/questions-practice.ts:146` | добор `short_answer`/`long_answer` | + | + | FILTERED |
| `routes/questions-practice.ts:215` (`GET /hooks`) | `eq(topic_id).eq(is_hook, true).eq(is_published, true)`, select `id,type,text,options,media` → `text` в ответе | + | — | **LEAK-текст** |
| `routes/questions-practice.ts:261` (`POST /answer`) | `eq(id).eq(is_published, true)`, select с `answer/explanation`; по id архивного отвечает и при `revealAnswers` отдаёт `correct_indexes/answer_display/explanation` (`:375-388`) | + | — | **LEAK-текст** (по id, эталон) |
| `routes/ai/breakdown.ts:158` | вопрос по id, select включает `is_published,archived_at`, JS-проверка `is_published === false \|\| archived_at != null` (`:170`) | JS | JS | FILTERED (JS после чтения) |
| `routes/ai/chat.ts:233` | `explanation,is_published` по id; JS режет только `is_published === false`, `archived_at` не читается → пояснение архивного вопроса уходит как эталон-цитата (`:295`) | JS | — | **LEAK-текст** |
| `routes/ai/disputed.ts:62` | проверка «вопрос опубликован» перед постановкой в очередь | + | + | FILTERED |
| `routes/me-next-step.ts:117` | `id,topic_id,subject_id` по id из своих `user_question_states`; текста нет (счётчик объёма `:135` уже с `archived_at`) | — | — | SAFE-BY-ID (архивный может лишь повлиять на выбор предмета) |
| `lib/mastery-source.ts:197` | `id,topic_id,subject_id,text,type` по id из своих снимков попыток/ответов; `text` → `prompt` очереди отработки (`:255,:269`) | — | — | **LEAK-текст** (свои id, но prompt архивного вопроса отдаётся) |
| `lib/topic-stats.ts:37` | `id,topic_id` по id из своих `test_answers` | — | — | SAFE-BY-ID (текста нет; счёт темы включает свои ответы на архивные) |
| `lib/topic-stats.ts:71` | `id,topic_id` по id из своих `user_question_states` | — | — | SAFE-BY-ID (то же) |
| `lib/question-media.ts:27` | `id,media` по id уже выданного вопроса | — | — | SAFE-BY-ID (текст не читается, эталон не отдаётся) |
| `routes/admin-parity/problem-center.ts:19` | `id,text,answer,options` по `question_reports.question_id` → админу (`gate` = ADMIN_ONLY, `shared.ts:38`) | — | — | **LEAK-текст** (только админ: текст+эталон архивного в центре проблем) |
| `routes/questions.ts:158` | `countByColumn("topic_id")` — число вопросов темы | + | + | FILTERED |
| `routes/questions.ts:191` | `countByColumn("subject_id")` — число вопросов предмета | + | + | FILTERED |
| `routes/questions.ts:316` | карточка вопроса по id (с `archived_at` в select) | + | + | FILTERED |

## 3. Тест `workers/api/test/archived-reads-nontest.test.js`

Настоящие Hono и `questions-confidence.ts` / `favorites.ts` / `notes.ts`; подменены только `middleware/auth.ts` и `lib/supabase.ts` (как в `mini-quiz-archived.test.js`). Фейковая база держит PostgREST-семантику `eq/in/is(null)/limit` и `{count:"exact", head:true}`, вложенные колонки (`questions.topic_id`) читает по точке. В теме три вопроса: живой, архивный (`is_published=true, archived_at≠null`), черновик (`is_published=false`).

- до правки: `node --test test/archived-reads-nontest.test.js` → `tests 3, pass 0, fail 3`, exit 1 (`total` 2 вместо 1; в favorites/notes `title` = «Архивный вопрос про печень» вместо `null`);
- после правки: `tests 3, pass 3, fail 0`, exit 0.

## 4. Проверки (запущены)

| команда | результат |
|---|---|
| `cd workers/api && node --test test/archived-reads-nontest.test.js` | exit 0, tests 3 / pass 3 / fail 0 |
| `cd workers/api && npx tsc --noEmit` | exit 0, 0 ошибок |
| `node --test test/architecture-fitness.test.mjs` (корень) | exit 0, tests 6 / pass 6 / fail 0 |

## 5. Вывод

- Три подтверждённых дефекта закрыты фильтром `.eq("is_published", true).is("archived_at", null)`; поведение для живых вопросов не изменилось (тесты проверяют обе стороны).
- Аудит нашёл ещё 5 чтений с текстом архивного вопроса без фильтра `archived_at`: `questions-practice.ts:215` (`/hooks`), `questions-practice.ts:261` (`POST /answer`, отдаёт эталон), `ai/chat.ts:233` (пояснение как цитата), `lib/mastery-source.ts:197` (`prompt` очереди), `admin-parity/problem-center.ts:19` (админский центр проблем). В зону pack-318 не входили — не правились, вынесены в отчёт.
- `me-next-step.ts:117`, `topic-stats.ts:37,71`, `question-media.ts:27` — SAFE-BY-ID: только метаданные/media по id из собственных ответов, текст и эталон не отдаются.
- `breakdown.ts:158` фильтрует архив в JS после чтения; `disputed.ts:62`, `questions-practice.ts:67,129,146`, `questions.ts:158,191,316` — с фильтром в запросе.
