# Приёмка спецификации 09: химия и единая система тестирования (CHEM-01…CHEM-14)

Дата: 2026-12-06. Задача Ф4-07 фазы 4.
Base commit: `e98c2e3e` (взят из условия задачи; `git` в этой задаче запрещён, `rev-parse` не запускался).
Источник требований: vault `01 Проект/Спецификации 2026-12/Спецификация 09 — Химия и тестирование.md`
(§1–13 — контекст, §14 — критерии `CHEM-01`…`CHEM-14`, §15 — план этапов).
Метод: чтение кода, SQL-миграций и существующих тестов. Production/БД не опрашивались,
ничего не изменялось; единственная запись — этот файл.

Статусы:

- **готово** — требование выполнено в коде/схеме, путь прослеживается end-to-end;
- **частично** — выполнена часть, конкретный пробел назван в колонке «Статус»;
- **не готово** — в коде не найдено;
- **нет данных** — без БД/production проверить нельзя.
- Пометка **«требует живого прогона»** — логика есть, но её нельзя подтвердить чтением кода:
  нужны реальные строки в Supabase, применённые миграции или HTTP-ответы.

## 1. Таблица приёмки §14

| ID | Требование (кратко) | Где проверяется | Статус |
|---|---|---|---|
| CHEM-01 | Формула/структура читается и масштабируется; оригинал доступен | `src/modules/subjects/submodules/chemistry/StructureView.tsx:15` (RDKit SVG → PubChem PNG, 3D), `ChemicalFigure.tsx:21` (`<img object-contain>` + подпись «Источник»), `src/components/test-prep/QuestionMedia.tsx:22` (нарезки-сканы через `next/image`), `src/components/subjects/StructuresArea.tsx:84`, `src/components/chemistry/StructureCanvas.tsx:50` | **частично**: чтение и доступ к оригиналу есть (фото/скан/структура сосуществуют); отдельного зума/панорамирования у химических представлений нет — SVG тянется по ширине контейнера, `<img>` ограничен `max-h-*`. `ImageLightbox` с зумом подключён к тренажёрам, не к химии |
| CHEM-02 | Химическая запись вводится прямо в контексте задания | `src/components/test-prep/ChemAnswerInput.tsx:13` (юникод-формулы, быстрые вставки, предпросмотр), подключён в `OtherAnswers.tsx:118` (OpenAnswer) и `src/components/attestations/AttestationRunner.tsx:451`; `StructureCanvas` — только в `StructuresArea.tsx:219` (раздел «Структуры», не задание) | **частично**: формульный/уравненческий ввод в задании есть; структурный редактор (рисование по клеткам) вне задания. Тестам доступен только текстовый ввод формулы |
| CHEM-03 | Реагенты, продукты, коэффициенты и условия отображаются без потерь | `questions.answer/text` хранятся текстом; рендер `ChemRichText` (`src/modules/subjects/submodules/chemistry/ChemRichText.tsx`), `RichChemText` в `AnswerVerdict.tsx:87`; балансировщик `src/lib/chemistry/balance.ts` + `ReactionBalancer.tsx:6` — отдельный инструмент; `database/migrations/20261007_chemistry_item_provenance.sql:5` (`formula_kind`, без `conditions`) | **частично**: текст сохраняется дословно и не режется; структурных полей «реагенты/продукты/коэффициенты/условия» и их валидации нет, коэффициенты не проверяются |
| CHEM-04 | ОВР, гидролиз, цепочки, структуры и расчёты встроены в задания | Типы вопросов: `src/lib/question-types/registry.ts:15` (`structure_formula` → `grading: "none"`), серверный enum принимает только `mcq/open/problem/theory/practical` (`workers/api/src/routes/admin/questions.ts:85`); ОВР/гидролиз/цепочки встречаются лишь как тема/текст и в `src/lib/chemistry/organicLabs.ts`; расчёты — отдельный тренажёр `src/lib/chemistry/practice.ts:376` | **частично**: расчётные задачи и формулы живут как отдельные инструменты/типы, но ОВР, гидролиз, цепочки и структуры не имеют собственных типов задания и проверки. Совпадает с оговоркой спеки §13 (`CHEM-04` — частично) |
| CHEM-05 | Ввод/чтение формул и уравнений во всех заявленных типах | Сервер: `integrations/cloudflare-api/src/question-format.js:21` (`OPEN_TYPES`), `:26` (`CLOSED_TYPES`, включая `match/matching/cloze`); `formula` в наборах отсутствует и трактуется как open; клиент: `registry.ts:62` (`formula` → `open`), `src/lib/question-types/grade.ts:92`; раннер: `src/components/test-prep/view.ts:86` (cloze), `:91` (match), `:110` (open) | **частично**: открытый/короткий ответ, cloze, match и ordering читаются/вводятся; типов `structure_formula`, `equation`, `redox`, `hydrolysis`, `reaction_chain` нет в серверном enum, поэтому «все заявленные типы» не покрыты |
| CHEM-06 | Объективная корректность проверяется детерминированно; ИИ не переопределяет её | `integrations/cloudflare-api/src/question-format.js:563` (`gradeClosedAnswer`: cloze/match/closed), `src/lib/open-answer.js:94` (`gradeShortOpenAnswer`), `integrations/cloudflare-api/src/planner.js:667` (`gradePreparationAnswer`), `:766` (`verdictRevealed`); ИИ — второй ступенью и только для открытых: `workers/api/src/routes/preparation.ts:157-227`, `workers/api/src/routes/tests/open-answer-ai.ts:167` (`answersEquivalent` до модели), `grading_source: "ai"` отделён от `"rule_engine"` | **частично**: детерминированная проверка есть, ИИ отделён и не переписывает вердикт правила; но нет допусков/единиц для чисел, проверки баланса атомов и заряда, химической эквивалентности структур. `structure_formula` = `grading: none` |
| CHEM-07 | Подготовка, проверка в конце и экзамен имеют разные правила | `src/components/test-prep/PreparationModePicker.tsx:37` (prepare/solve/control/exam), `view.ts:123` (`revealAnswers` только prepare), `planner.js:766` (сервер скрывает вердикт вне prepare), `preparation.ts:147-153` (ответ после срока — 422 `TIME_EXCEEDED`), `src/components/test-prep/AttemptRunner.tsx:99-116` (нейтральное «результат после завершения»); эталон в банке — `workers/api/src/routes/tests/answer-reveal.ts:29` | **готово** (по коду): четыре режима, раскрытие эталона решает сервер, а не клиентский флаг. **Требует живого прогона** (сравнить HTTP-ответы режимов). Таймер в пути `medbiohim_*_test_attempt` сервером не проверяется — см. CHEM-14 |
| CHEM-08 | Вопрос связан с несколькими тестами без потери происхождения и попыток | Связь `test_questions` (`workers/api/src/routes/tests/03-banks.ts:35`, `:172` — join по `order_index`), стабильные `questions.source_key` (`admin/questions.ts:124`), версии — `content_versions` (`admin/questions.ts:140-162`), снимок вопроса в попытке — `database/migrations/20261012_secure_test_attempt_rpc.sql:165-186` | **готово** (по схеме/коду): вопрос не копируется, происхождение на самом вопросе, попытка хранит снимок. **Требует живого прогона**: нет локального доказательства, что один вопрос реально связан с несколькими тестами и снимки не перезаписаны |
| CHEM-09 | Сохранение, восстановление и неизменность истории попыток | `20261012_secure_test_attempt_rpc.sql:24` (start: возврат `in_progress` — resume, `unique_violation` — возврат существующей), `:264` (save: только `in_progress`, upsert по `(attempt_id, question_id)`, лимит 20 000), `:444` (finish: повторная сдача — 409, `UPDATE ... WHERE status='in_progress'`); история — `workers/api/src/routes/tests/02-history.ts:10`; повторный прогон отдельной попыткой — `06-retest.ts:250` (`parent_attempt_id`, исходная не меняется) | **частично**: логика неизменности и восстановления есть в SQL/RPC; автотестов на эти функции нет, `database/migrations` локально не исполняются. **Требует живого прогона** |
| CHEM-10 | Показаны правильный ответ, визуальное представление и пошаговый разбор | `src/components/test-prep/AnswerVerdict.tsx:82-128` (эталон + пояснение кафедры), `:137-162` (полный разбор через ИИ, лестница подсказок), `PreparationResults.tsx:155-158` (пояснение в итогах), `ChemRichText`/`RichChemText` (визуальная формула), эталон после сдачи — `planner.js:766`, `answer-reveal.ts:29` | **готово** (по коду): эталон, визуальное представление и разбор предусмотрены, раскрытие привязано к режиму. **Требует живого прогона**: фактическое наличие `explanation` у вопросов — свойство данных |
| CHEM-11 | Исходный текст, порядок, изображения и места в источнике сохранены; есть dry-run/dedup отчёт | `database/migrations/20261007_chemistry_master_catalog.sql:5` (документ, версия), `20261007_chemistry_item_provenance.sql:5` (`source_key`, `source_page`, `source_item_number`, `formula_kind`, `extraction_status`); импорт: `tools/chem/import_archive.mjs:8` (по умолчанию отчёт, запись только `--apply`), `:20`, `tools/chem/import_chemistry_to_db.mjs:138` (идемпотентность по `source_key`), `tools/chem/build_import_xlsx.mjs:236` (`dedupe.json`); состояние медиа — `docs/CHEM-MEDIA-RECONCILE-2026-12-06.md` | **частично**: текст, порядок, страница и номер задания сохраняются, dry-run и отчёт по дублям есть; изображения привязаны не массово (по отчёту 06.12: 946 вопросов, 125 с картинкой; 61 заданию рисунок нужен, 25 привязываются однозначно), 207 match и 29 MCQ без ключа не импортируются. **Требует живого прогона/БД** |
| CHEM-12 | Match: колонки, пары, ключ, ввод, API и grading работают end-to-end | Enum: `supabase/migrations/20261202000000_question_type_matching.sql:12` (`alter type ... add value 'matching'`); сервер: `question-format.js:36` (`MATCH_TYPES`), `:595` (эталон `right1|right2`, ответ — JSON-массив), `:767` (`matchRightsOf`); `planner.js:809-812` (`match_rights` в подготовке); клиент: `view.ts:91-106`, `OtherAnswers.tsx:52-105` (`MatchAnswer`), `registry.ts:80` (`matching`, grading `closed`), `grade.ts:138`; импорт: `docs/CHEM-MEDIA-RECONCILE-2026-12-06.md` (`skippedMatch: 207`) | **частично**: grading, отображение и enum есть; создание/редактирование — нет: `src/components/admin/tests-hub/model.ts:45` не содержит `matching`, а `admin/questions.ts:85` отклоняет любой тип вне `mcq/open/problem/theory/practical` (422). `match_rights` отдаётся только в preparation-пути и строится из эталонного `answer` без учёта режима; в пути попытки (`GET /tests/:id`, `03-banks.ts`) поля нет, поэтому правая колонка до сдачи пуста. **Требует живого прогона** |
| CHEM-13 | Слабые темы и ошибки извлекаются из фактических попыток | `workers/api/src/lib/mastery.ts:110` (`buildQuestionFacts`), `:263` (`topicMastery`: 1 / 0.5 / 0), `:196` (`buildDrillQueue`), `workers/api/src/routes/progress-mastery.ts:24`, `workers/api/src/lib/mastery-source.ts:83` (попытки + ответы), запись — `04-attempts.ts:70-83`, `05-drill.ts:42`; `workers/api/src/lib/study-daily.ts:191` (`summarizeAnswers`); тест `workers/api/test/progress-mastery.test.js` | **частично**: слабые темы/вопросы и очередь отработки считаются из реальных `test_attempts`/`test_answers`; разделения ошибок на «знание / пропуск / формат / неподтверждённый эталон» нет — `is_correct` только true/false/null |
| CHEM-14 | Сроки, лимиты попыток, таймер и доступ enforce-ятся сервером | `supabase/migrations/20261107090000_test_assignments.sql:13` (`due_at`, `time_limit_sec`, `max_attempts`, группы/студенты, RLS), `workers/api/src/routes/teacher/assigned-tests/01-create.ts:38-44` (валидация), `workers/api/src/routes/tests/assignment-gate.ts:67` (дедлайн и лимит до RPC), вызов — `04-attempts.ts:16`, тест `workers/api/test/test-assignment-gate.test.js`; доступ — `20261012_secure_test_attempt_rpc.sql:52-133` (группа, специальность, курс) | **частично**: дедлайн, лимит попыток и доступ проверяются сервером (6/6 тестов гейта); `time_limit_sec` для попыток не проверяется ни в start, ни в save, ни в finish (`04-attempts.ts` его не читает; ограничение действует только в подготовке — `preparation.ts:56-84`). `question_count`/`topic_ids` назначения сохраняются, но при старте не применяются |

## 2. Соответствие разделам §1–15

| § | Тема | Статус | Комментарий |
|---|---|---|---|
| 1 | Продуктовая задача и границы | частично | Цикл «изучение → решение → проверка → разбор → повторение» собран из отдельных частей; единого химического ядра внутри задания нет |
| 2 | Chemical Core: структуры, редактор, уравнения, цепочки, ОВР, гидролиз, расчёты, графики, соответствие | частично | Есть структуры, формулы, расчёты, соответствие; ОВР/гидролиз/цепочки/графики — как темы и тексты, не как типы с проверкой. Логическая модель §2.2 в схеме не заведена |
| 2.1 | Сохранение исходного изображения и статус «требует сверки» | частично | `photoUrl/imageUrl` и `media` сохраняются с подписью источника; отдельного `verification_status` у химического объекта нет |
| 3 | Типы химических заданий | частично | Реестр (`registry.ts:15`) знает 14 типов, но серверный enum и проверка покрывают меньше; `structure_formula` — `grading: none` |
| 4 / 4.1 | Единая система тестирования и сценарии | частично | Четыре режима и серверное скрытие эталона есть; правила различаются, но не все серверные лимиты действуют в пути попытки |
| 5 / 5.1 / 5.2 | Банк, происхождение, неизменность формулировки | частично | `source_key`, `source_page`, версии (`content_versions`) есть; отдельного неизменяемого поля «исходная формулировка рядом с нормализованной» в схеме не найдено |
| 6 / 6.1–6.3 | Проверка, роль ИИ, сравнение с эталоном | частично | См. CHEM-06, CHEM-10 |
| 7 | Попытки и прогресс | частично | См. CHEM-09; история не перезаписывается, но разрез ошибок по типам отсутствует |
| 8 | Аналитический учебный цикл | частично | `mastery.ts` + `progress-mastery.ts` дают слабые темы и очередь; индивидуальная лекция/объяснение — через `ExplainWithAi`, не отдельная система |
| 9 / 9.1 / 9.2 | Архивная оцифровка и match | частично | См. CHEM-11, CHEM-12 |
| 10 | Редактор и управление банками | частично | Редактор есть (`TestQuestionModal.tsx`), но allowlist типов расходится с моделью UI (см. §4 разбора); предпросмотра в режиме проверки в модалке нет |
| 11 | Роли и права | частично | `CONTENT_MODERATORS`/`requireTeachingCapability`, RLS на назначениях; скрытие кнопок не является защитой — проверки на сервере есть |
| 12 | API и технические контракты | частично | Каталог с пагинацией (`01-catalog.ts:58`), скрытие ключей (`answer-reveal.ts`), идемпотентность upsert ответа, единый формат ошибок (`lib/response.ts`); `match_rights` отдаётся в preparation-пути, но не в карточке теста — контракт поля расходится между маршрутами |
| 13 | Известные баги и ограничения | — | Исторические статусы CHEM-04/05/06/07/09 остаются в силе как «не подтверждено live»; часть закрыта кодом позже (гейт назначений, match-grading), но без живого прогона «готово» не объявляется |
| 14 | Критерии приёмки | — | См. таблицу §1 |
| 15 | План этапов | — | Этапы 0–2 частично, 3–7 частично; сквозной этап 8 (доказательства и production) не выполнен |

## 3. Что проверено командами (реальные результаты)

Изменений в коде не вносилось; запускались только существующие тесты.

```
node --test test/question-type-registry.test.mjs
→ 5 tests, 5 pass, 0 fail
  (реестр типов, алиасы сервера, покрытие ActivityType, отсутствие пересечений,
   запись question-type.registry ссылается на живые файлы)

cd workers/api && node --test test/test-assignment-gate.test.js
→ 6 tests, 6 pass, 0 fail
  (без назначений; чужая группа; истёкший дедлайн; действующий дедлайн;
   исчерпанный лимит; персональное назначение)

cd workers/api && node --test test/progress-mastery.test.js
→ 11 tests, 11 pass, 0 fail
  (освоенность темы, «почему в плане», эндпоинт отдаёт source_attempt_id/since,
   план использует действие из мастерства)
```

`npm run build`, `npm install`, `git`, SQL к БД и деплой не запускались (запрещено условием задачи).

## 4. Найденные расхождения (требуют решения, не исправлялись)

1. **Allowlist типов в админке не совпадает с UI.** `src/components/admin/tests-hub/model.ts:45` предлагает `mcq/multiple/open/short/number/ordering`, а `PUT /admin/question-bank/:id` (`workers/api/src/routes/admin/questions.ts:85`) принимает только `mcq/open/problem/theory/practical`. Сохранение `multiple`, `short`, `number`, `ordering` из модалки вернёт 422. `matching` в UI отсутствует вовсе.
2. **`match_rights` отдаётся только в preparation-пути.** `planner.js:809-812` строит поле из эталонного `answer` и отправляет его в любом режиме, включая экзамен: правая колонка — условие задания, но порядок строк совпадает с порядком эталонных пар, т.е. это потенциальная подсказка. `GET /tests/:id` (`03-banks.ts`) поле не добавляет вовсе — в контролируемой попытке правая колонка до сдачи пуста. `matchRightsOf` (`question-format.js:767`) не используется.
3. **`time_limit_sec` не enforced в пути попытки.** `04-attempts.ts` не читает лимит; `medbiohim_start_test_attempt`/`save`/`finish` его не знают. Ограничение работает только в подготовке (`preparation.ts:56-84`, `TIME_EXCEEDED`).
4. **Настройки назначения применяются частично.** `question_count` и `topic_ids` сохраняются (`01-create.ts:24-27`), но старт берёт все опубликованные вопросы теста (`20261012_secure_test_attempt_rpc.sql:165-186`).
5. **Нет числовых допусков и проверки уравнений.** `gradeShortOpenAnswer` (`open-answer.js:94`) сравнивает нормализованный текст; допуск/единицы и баланс атомов/заряда не проверяются. Отдельный `practice.ts:431` умеет допуски, но это не грейдер тестов.
6. **Две ветки миграций.** Enum `matching` добавлен в `supabase/migrations/`, а RPC попыток и каталог химии — в `database/migrations/`. Применённость `20261202000000_question_type_matching.sql` к production локально не подтверждается.

## 5. Что непроверяемо локально

- **Состояние БД и production.** Применены ли миграции `20261012_secure_test_attempt_rpc.sql`, `20261107090000_test_assignments.sql`, `20261202000000_question_type_matching.sql`; сколько строк в `test_attempts`, `test_assignments`, `chemistry_master_item_provenance`; какие вопросы имеют `explanation`/`media`.
- **Поведение RPC.** `start/save/finish` — SQL-функции; локального исполнения нет, автотестов на них в репозитории не найдено (есть только клиентский гейт назначений).
- **Реальный путь match.** UI + grading + enum прослеживаются, но создание вопроса с типом `matching` через текущую админку невозможно; живой прогон заблокирован этим.
- **Фактическое наличие изображений у вопросов.** Есть локальный отчёт `docs/CHEM-MEDIA-RECONCILE-2026-12-06.md`, но сами строки `questions.media` — только в БД.
- **Commit/build.** `git rev-parse` не запускался; `e98c2e3e` взят из задания. Production build не сверялся (P-17).

## 6. Прочитанные файлы (для трассировки)

**Спека:** `Спецификация 09 — Химия и тестирование.md` (полностью).

**Реестр типов:** `src/lib/question-types/registry.ts`, `index.ts` (через импорт), `normalize.ts`, `grade.ts`, `types.ts` (по импортам), `test/question-type-registry.test.mjs`, `src/lib/__tests__/question-types.test.ts` (наличие).

**Химия (клиент):** `src/lib/chemistry/practice.ts`, `validation.ts`, `balance.ts` (по импортам/тестам), `src/components/chemistry/StructureCanvas.tsx`, `src/components/subjects/StructuresArea.tsx`, `src/components/test-prep/ChemAnswerInput.tsx`, `src/components/test-prep/OtherAnswers.tsx`, `view.ts`, `AnswerVerdict.tsx`, `AttemptRunner.tsx`, `useAttemptRunner.ts`, `usePreparation.ts`, `PreparationModePicker.tsx`, `QuestionMedia.tsx`, `src/modules/subjects/submodules/chemistry/StructureView.tsx`, `ChemicalFigure.tsx`.

**Worker / тесты:** `workers/api/src/routes/tests/01-catalog.ts`, `02-history.ts`, `03-banks.ts`, `04-attempts.ts`, `05-drill.ts`, `06-retest.ts`, `shared.ts`, `answer-reveal.ts`, `assignment-gate.ts`, `open-answer-ai.ts`, `workers/api/src/routes/admin/questions.ts`, `workers/api/src/routes/preparation.ts`, `workers/api/src/routes/progress-mastery.ts`, `workers/api/src/lib/mastery.ts`, `activity.ts`, `study-daily.ts`, `question-breakdown.ts`; `workers/api/test/test-assignment-gate.test.js`, `progress-mastery.test.js`.

**SQL:** `database/migrations/20261012_secure_test_attempt_rpc.sql`, `20261007_chemistry_master_catalog.sql`, `20261007_chemistry_item_provenance.sql`, `supabase/migrations/20261107090000_test_assignments.sql`, `20261202000000_question_type_matching.sql`.

**Серверный канон типов:** `integrations/cloudflare-api/src/question-format.js` (`OPEN_TYPES`, `CLOSED_TYPES`, `gradeClosedAnswer`, `matchRightsOf`), `integrations/cloudflare-api/src/open-answer.js` (`gradeShortOpenAnswer`), `integrations/cloudflare-api/src/planner.js` (`gradePreparationAnswer`, `verdictRevealed`, save).

**Админка:** `src/components/admin/tests-hub/model.ts`, `TestQuestionModal.tsx`, `useTestQuestions.ts`.

**Импорт/артефакты:** `tools/chem/import_archive.mjs`, `tools/chem/import_chemistry_to_db.mjs`, `tools/chem/build_import_xlsx.mjs`; `docs/CHEM-MEDIA-RECONCILE-2026-12-06.md`, `docs/DIAGNOSTICUM-ACCEPTANCE-2026-12-06.md` (образец формы).

## 7. Итог

Из 14 критериев: **готово по коду — 3** (CHEM-07, CHEM-08, CHEM-10, все с пометкой «требует живого прогона»),
**частично — 11** (CHEM-01…06, 09, 11…14), **не готово — 0**, **нет данных — 0**.
Ни один пункт не подтверждён на production; статусы описывают текущую рабочую копию, а не задеплоенное состояние.
