# Фаза 4: три оставшиеся задачи — что сделано и как проверено (2026-12-06)

Основание: `Фаза 4 — Химия и тесты.md`, задачи Ф4-01, Ф4-02, Ф4-05.
База: `main @ 6e6ee4ec`. Миграции только файлами, к прод-БД не применялись.

## Ф4-01 — Chemical Core внутри задания

Один компонент задания вместо трёх экранов: формула → строение → расчёт.

| Файл | Роль |
|---|---|
| `src/modules/subjects/submodules/chemistry/ChemicalCoreTask.tsx` (287) | три части в одной карточке, вердикт по каждой части |
| `src/lib/chemistry/task-parts.ts` (108) | проверка формулы и строения по составу, а не по строке |
| `src/lib/chemistry/answer-draft.ts` (118) | черновик в localStorage по id вопроса (версия схемы 1) |
| `src/lib/chemistry/practice.ts` | `PracticeQuestion.parts`: формула, строение (`expectedFormula`), расчёт |
| `src/modules/subjects/submodules/chemistry/PracticeRunner.tsx` | рендерит `ChemicalCoreTask`, сброс ответов чистит и черновики |
| `src/components/chemistry/StructureCanvas.tsx` | проп `initial` (восстановление рисунка) и `atoms/bonds` в `onChange` |

Решения:
- что нужно в задании, решает генератор: `parts` есть только у задач с
  веществом (молярная масса, растворы, pH); у газов и кинетики — только расчёт;
- строение сверяется по брутто-формуле, которую редактор считает по связям
  (`C2H5OH` → рисунок `C2H6O`), а не по SMILES: одна молекула имеет несколько
  валидных записей;
- при восстановлении расчёт поднимается в `PracticeRunner`, иначе «Проверить
  заполненные» считает вопрос пустым после reload.

Тесты: `src/modules/subjects/submodules/chemistry/__tests__/chemical-core-task.test.tsx`
(5 кейсов: три поля; восстановление черновика; вопрос без строения; проверка
формулы по составу; ключ черновика по id).

## Ф4-02 — match: серверная проверка и админка

Политика зачёта: **частичный ответ — неверный**; доля верных пар пишется в
`score` (0..1) для разбора, но `is_correct = true` только при всех верных парах.
Правило зафиксировано в обоих местах (SQL и TS) и в комментарии миграции.

| Файл | Роль |
|---|---|
| `database/migrations/20261207_question_match_grading.sql` (622) | `medbiohim_match_parts`, `medbiohim_grade_match`, ветка `match` в `medbiohim_save_test_answer`, `medbiohim_apply_match_grades`, досчёт в `medbiohim_finish_test_attempt` |
| `workers/api/src/lib/match-grading.ts` (105) | та же проверка на TS: разбор пар, нормализация, вердикт |
| `workers/api/src/routes/tests/04-attempts.ts` | на финише: `applyMatchGrades` до `medbiohim_finish_test_attempt` |
| `src/components/admin/tests-hub/model.ts` | `match` в `QUESTION_TYPES`, `CLOSED_TYPES`, `OPTION_TYPES`, `MATCH_TYPES`, `matchPairCount` |
| `TestQuestionModal.tsx`, `useTestQuestions.ts` | редактор левых частей + правые через «|», валидация «пар поровну» |

Тесты: `workers/api/test/match-grading.test.js` — 10 кейсов (полный, частичный,
перепутанный, пустой ответ, ответ без эталона, старый строковый формат, разбор
частей, нормализация).

## Ф4-05 — происхождение контента

| Файл | Роль |
|---|---|
| `src/lib/chemistry/provenance.ts` (117) | типы и единственная трактовка `source/version/status/checked_at` |
| `database/migrations/20261207_question_provenance.sql` (117) | `questions.provenance_*`, CHECK-правила, индекс, `medbiohim_question_provenance_counts` |
| `data/chemistry/provenance-2026-12-06.json` | происхождение банков целиком (наследуется вопросами) |
| `tools/chem/validate_provenance.mjs` (200) | валидатор: без источника → код 1, `--allow-unknown` → 0, `--json` |
| `tools/chem/import_chemistry_to_db.mjs` | тот же гейт перед импортом + запись `provenance_*` |
| `docs/CHEM-PROVENANCE-2026-12-06.md` | счётчики по реальным банкам |

Счётчики (`node tools/chem/validate_provenance.mjs`): всего **1157**,
с источником **1049**, `unknown` **108** (каталог сканов), `draft` 1049,
`checked` 0 — сверка с первоисточником не делалась.

## Проверки

| Команда | Результат |
|---|---|
| `npx vitest run src/modules/subjects/submodules/chemistry/__tests__/chemical-core-task.test.tsx` | 5 passed |
| `npx vitest run src/lib/chemistry src/modules/subjects/submodules/chemistry src/components/admin src/lib/__tests__/question-types.test.ts` | 158 passed (24 файла) |
| `node --test tools/chem/validate_provenance.test.mjs` | 7 passed |
| `cd workers/api && node --test test/match-grading.test.js` | 10 passed |
| `cd workers/api && npm run check` | typecheck ок, 993 tests passed |
| `npx tsc --noEmit` | ок |
| `npx eslint <изменённые файлы>` | ок |
| `node --test test/architecture-fitness.test.mjs test/module-boundaries.test.mjs` | 8 passed (лимиты: компонент 287 ≤ 600, маршрут 256 ≤ 400) |
| `npx vitest run` (весь фронт) | 2099/2100; 1 падение в `subject-page-tabs.test.tsx` — тест attestations, воспроизводится как flaky: отдельно проходит (7/7), к фазе 4 не относится |

Не проверено: SQL-миграции не применялись и не исполнялись — локального
PostgreSQL нет (в `tools/pg17` только `bin`/`lib`, `initdb` без `share`),
прод-БД трогать нельзя. Синтаксис сверен с `20261012/20261013`: новый файл
содержит прежние тела функций без удалений (только вставки).

## Что осталось

- Применить миграции в Supabase (отдельное разрешение) и прогнать живой
  прогон match: старт → ответ → финиш → `is_correct` не `null`.
- 946 вопросов химии в БД после миграции — `unknown`; нужен повторный импорт
  или сверка, чтобы получить `draft`/`checked`.
- Импорт 207 заданий-соответствий из «Части I» по-прежнему пропускается
  (`kind === "match"`): серверная проверка готова, но перенос пар в банк —
  отдельная задача контента.
