# PALETTE-MANUAL: классификация manual-review — admin/teacher + physiology/portals (pack-188, волна 19)

Дата: 21.12.2026. Репозиторий: `medbiohim-main`, `main` @ `2e8182eff457fd9b74863ac3ebe4a3bcda2442c0` (на старте работы `git status --short` был пуст; к концу работы в дереве появились чужие правки других детей — `data/chemistry/part1-collection-2026-11.json`, `docs/MIGRATE-15-*`, `docs/architecture/STATIC-FREE-PLAN-2026-12-19.md`, `tools/ops/route-smoke.mjs`, `database/migrations/20261220draft_chem_explanations_batch4.sql`, `docs/ACCEPTANCE-MATRIX-2026-12-21.md` — их не трогал). Только отчёт: код, скрипты, конфиги не менялись; `--apply` не запускался.

Источники: `node scripts/codemod-palette.mjs --dry --json <scratch>/pack-188-codemod.json` (JSON-выгрузка: `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/delegation/wave19/pack-188-codemod.json`), `docs/PALETTE-CODEMOD-2026-12-20.md`, `src/app/globals.css`.

## 0. Сверка с брифом

| Показатель | Бриф | Факт (`codemod-palette --dry --json`) |
|---|---|---|
| manual-review admin/** | — | 171 в 41 файле |
| manual-review teacher/** | — | 42 в 7 файлах |
| admin + teacher | 213 в 50 файлах | **213 в 48 файлах** (на 2 файла меньше; счётчик вхождений совпал) |
| manual-review physiology/** | — | 87 в 6 файлах |
| manual-review portals/** | — | 69 в 6 файлах |
| physiology + portals | 156 | **156 в 12 файлах** ✓ |
| Итого в моей зоне | 369 | **369 в 60 файлах** ✓ |
| всего manual-review по `src/**` | — | 1652 (остальные 1283 — вне моей зоны: lectures, home, tests-hub root, trainers и т.д.) |
| динамические строки среди моих 369 | — | 19 |
| proposed-классов в моей зоне | — | 0 (все 369 — только manual-review) |
| hex / rgb/hsl в моей зоне (вне задачи pack-188) | — | 12 hex / 1 rgb — в категории не входят, не разбирались |

Команда-доказательство:
```
$ node scripts/codemod-palette.mjs --dry --json C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/delegation/wave19/pack-188-codemod.json
Файлов просканировано: 1271 | файлов с попаданиями: 377
Классов-палитры: 3352 (уникальных имён: 266) | hex: 276 | rgb/hsl: 40
Предлагается авто-замену: 1700 | manual-review: 1652 | динамических строк: 62
JSON-отчёт записан: ...pack-188-codemod.json
```

## 1. Mapping и правила (из `docs/PALETTE-CODEMOD-2026-12-20.md` и `src/app/globals.css`)

- Нейтральные: `text-{slate,gray,zinc,neutral,stone}-{400..600}` → `text-[var(--muted)]`; `{700..900}` → `text-[var(--text)]`; `bg-*-{50..300}` → `bg-[var(--surface-muted)]`; `border-*` → `border-[var(--border)]`. Статус `proposed` — в моей зоне таких уже нет (волны У-173A/B/C их вычистили).
- Бренд (`indigo|blue|sky|violet|purple|fuchsia|cyan|teal`): `text-*` → `text-[var(--primary)]`; `bg-*` светлые → `bg-[var(--primary-soft)]` (в `suggest()` уже есть, но помечено `manual-review` — скрипт «не уверен в семантике»).
- **Сплошная заливка** `bg-{indigo,blue}-{500,600,700}` → `bg-[var(--primary-solid)]`, hover → `bg-[var(--primary-solid-hover)]` (B-240 в `globals.css`: `--primary`/`--primary-soft` только для текста и мягких подсветок, белый текст на них не проходит AA). Текущий `suggest()` для `bg-indigo-600` даёт `bg-[var(--primary-soft)]` — **ошибочно** (то же зафиксировано в `PALETTE-CODEMOD-2026-12-20.md`, §«Риски», п.7).
- Красный сплошной: `bg-red-600` (+ `text-white`) → `bg-[var(--danger-solid)]` / `text-[var(--on-primary)]`.
- Статусы: `text-{red,rose}` → `--status-critical-fg`, `bg-{red,rose}-50` → `--status-critical-bg`, `green|emerald` → `--status-ok-*`, `amber|yellow` → `--status-warn-*`, `orange-500` → `text-[var(--warning)]`.
- Рамки: в `globals.css` **нет** токена «рамка primary»; ближайшие — `--status-info-border` (rgba(primary, 0.3); уже 10 использований в `src`) и `--primary`. `border-indigo-100..300` по тону ложатся в `--status-info-border`, `400..600` — в `--primary`; это решение за дизайном.
- Не трогать: opacity (`/NN`), градиенты (`from-/via-/to-`), `ring-*`, `accent-*`, тёмные нейтральные фоны `bg-slate-900` (роль «тёмной сплошной кнопки» токеном не описана: `--sidebar` — это меню, `--card` в светлой теме белый).

## 2. Классификация 369 вхождений

| Категория | Вхождений | Файлов | Динамических | Что это |
|---|---|---|---|---|
| **(а) безопасно по mapping** | **246** | 55 | 13 | ⓐ1 — 191: точное попадание в существующий `suggest()`; ⓐ2 — 55: сплошные `bg-*` 500–700, цель известна (`--primary-solid`), но `suggest()` надо поправить |
| **(б) статусные тона / дизайн-решение** | **96** | 40 | 5 | рамки primary 69, статусные red/green/orange 17, тёмный `bg-slate-900` 8, `bg-red-600` 1, `accent-indigo-600` 1 |
| **(в) opacity / градиенты / ring** | **27** | 13 | 1 | не трогать |
| Итого | 369 | 60 | 19 | |

По каталогам:

| Каталог | (а) | (б) | (в) | Всего |
|---|---|---|---|---|
| `src/components/admin/**` | 111 (85+26) | 50 | 10 | 171 |
| `src/components/teacher/**` | 31 (28+3) | 11 | 0 | 42 |
| `src/components/physiology/**` | 61 (39+22) | 15 | 11 | 87 |
| `src/components/portals/**` | 43 (39+4) | 20 | 6 | 69 |

### (а) Безопасно заменить — 246 (55 файлов, 13 динамических)

**ⓐ1. Существующий `suggest()` уже даёт точную цель — 191 вхождение, 48 файлов** (8 из них — в динамических строках, только вручную):

| Правило | Вхождений |
|---|---|
| `text-indigo-{400..900}` (+ `hover:text-indigo-*`, `group-hover:text-indigo-*`) → `text-[var(--primary)]` | 128 (из них 12 с вариантами `hover:`/`group-hover:`) |
| `bg-indigo-{50,100}` (+ `hover:bg-indigo-50`, `focus:bg-indigo-50`) → `bg-[var(--primary-soft)]` | 59 (2 с вариантами) |
| `bg-blue-50`, `text-blue-700`, `bg-sky-50`, `text-sky-700` → `bg-[var(--primary-soft)]` / `text-[var(--primary)]` | 4 |

Топ-файлы ⓐ1: `physiology/PhysiologyPractice.tsx` 28 · `admin/AdminDatabaseConsole.tsx` 13 · `portals/MatchingTrainer.tsx` 11 · `teacher/TestAssignments.tsx` 9 · `portals/HobaPortal.tsx` 7 · `portals/LatinRecipes.tsx` 7 · `physiology/TestRunner.tsx` 6 · `admin/ModerationHub.tsx` 6 · `portals/ChemSdf.tsx` 6 · `teacher/MyQuestionBank.tsx` 6.

**ⓐ2. Сплошная бренд-заливка — 55 вхождений, 22 файла** (5 динамических). Цель определена (B-240), но `suggest()` сейчас даёт неверный `--primary-soft`:

| Класс | Вхождений | Правильная замена |
|---|---|---|
| `bg-indigo-600` | 32 | `bg-[var(--primary-solid)]` |
| `hover:bg-indigo-700` | 15 | `hover:bg-[var(--primary-solid-hover)]` |
| `bg-blue-600` | 3 | `bg-[var(--primary-solid)]` |
| `bg-indigo-500` | 2 | `bg-[var(--primary-solid)]` |
| `hover:bg-indigo-500` | 2 | `hover:bg-[var(--primary-solid-hover)]` |
| `file:bg-indigo-600` | 1 | `file:bg-[var(--primary-solid)]` |

Рядом в проверенных местах стоит `text-white` — его стоит перевести в `text-[var(--on-primary)]` (в счётчике codemod не участвует: `text-white` не сырая палитра). Топ-файлы ⓐ2: `physiology/PhysiologyPractice.tsx` 13 · `physiology/TestRunner.tsx` 8 · `admin/TrainerCardEditor.tsx` 7 · `portals/MatchingTrainer.tsx` 2 · `portals/LegacyMCTests.tsx` 2 · `teacher/TestAssignments.tsx` 2 · `admin/attestations/AttestationEditorPanel.tsx` 2 · `admin/attestations/page.tsx` 2 · `admin/PreparationGuideEditor.tsx` 2 · `admin/AdminMissingTools.tsx` 2.

Примеры (проверено чтением): `physiology/PhysiologyPractice.tsx:404` — `<span className="... rounded-xl bg-indigo-600 text-white">`; `:424`, `:578`, `:614`, `:818` — кнопки `bg-indigo-600 ... text-white hover:bg-indigo-700`; `admin/MaterialsPanel.tsx:166` и `admin/AdminMissingTools.tsx:42,69` — `bg-blue-600 ... text-white`.

### (б) Статусные тона / дизайн-решение — 96 (40 файлов, 5 динамических)

| Подгруппа | Вхождений | Почему (б) и что нужно от дизайна |
|---|---|---|
| Рамки `border-indigo-*` / `border-sky-200` (+`hover:`/`focus:`): 100–300 — 51, 400–600 — 16 | **67** | В `globals.css` нет токена primary-рамки, `suggest()` для `border` статус-семейства не покрыт. Вариант: 100–300 → `border-[var(--status-info-border)]`, 400–600 → `border-[var(--primary)]` (либо ввести `--primary-border`) |
| Статусные `text`/`bg` (не сплошные): `bg-red-50` 4, `text-red-700` 4, `hover:text-red-600` 3, `text-red-600` 2, `text-red-500` 1, `text-orange-500` 1, `bg-green-50` 1, `text-green-700` 1 | **17** | `statusMap` в `suggest()` уже даёт `--status-*-fg/bg`, но статус manual-review: подтвердить, что цвет действительно статус (ошибка/успех), а не декор |
| `bg-red-600` (`admin/PreparationSubmissions.tsx:206`, рядом `text-white`) | **1** | Должен быть `bg-[var(--danger-solid)]`, а не `--status-critical-bg` |
| Рамки красно-статусные: `border-red-200` (`teacher/MyLectures.tsx:215`), `border-l-red-500` (`admin/tests-hub/TestImportUpload.tsx:66`) | **2** | → `border-[var(--status-critical-border)]` (с сохранением стороны `-l`) |
| Тёмные нейтральные фоны: `bg-slate-900` 4, `hover:bg-slate-700` 3, `dark:bg-slate-900` 1 | **8** | В светлой теме `--card` белый → цель `suggest()` `--card` неверна. `MatchingTrainer.tsx:142`, `LegacyMCTests.tsx:364`, `ChemSdf.tsx:90` — тёмная кнопка `bg-slate-900 ... text-white hover:bg-slate-700` («Новый вариант»), `ArchiveLectures.tsx:122` — `dark:bg-slate-900`, `VariantBuiltList.tsx:54` — `bg-slate-900` в динамической строке. Нужен токен тёмной сплошной кнопки (`--sidebar` — это меню) |
| `accent-indigo-600` (`portals/MatchingTrainer.tsx:220`, чекбокс) | **1** | → `accent-[var(--primary)]`; утилита `accent` в `suggest()` не покрыта |

Топ-файлы (б): `physiology/PhysiologyPractice.tsx` 12 (все рамки) · `portals/LegacyMCTests.tsx` 8 · `admin/TrainerCardEditor.tsx` 7 · `admin/tests-hub/TestImportUpload.tsx` 7 · `portals/MatchingTrainer.tsx` 6 · `admin/AdminDatabaseConsole.tsx` 5 · `admin/tests-hub/TestImportReview.tsx` 4 · `admin/ModerationHub.tsx` 3 · `portals/ChemSdf.tsx` 3 · `teacher/MyQuestionBank.tsx` 3.

### (в) Opacity / градиенты / ring — 27 (13 файлов, 1 динамическая), не трогать

| Подгруппа | Вхождений | Токены |
|---|---|---|
| opacity-модификаторы | 17 | `bg-slate-50/60` 5, `hover:bg-indigo-50/40` 4, `bg-indigo-50/50` 2, `bg-indigo-50/40` 2, `bg-indigo-50/60` 1, `bg-indigo-50/70` 1, `bg-indigo-600/90` 1, `hover:bg-indigo-50/50` 1, `hover:bg-indigo-50/40` (в сумме — 4) — `var()` + `/NN` несовместимы; для `bg-indigo-600/90` при желании `--primary-solid` без прозрачности |
| градиенты | 6 | `from-indigo-50` 3, `to-emerald-50` 3 — все в `physiology/PhysiologyPractice.tsx:269,381,815`; нужны `--hero-from`/`--hero-to` или готовый gradient-токен |
| ring | 4 | `focus:ring-indigo-100` 4 — `portals/LegacyMCTests.tsx:267`, `admin/AdminSearch.tsx:183`, `admin/attestations/model.ts:13`, `admin/tests-hub/model.ts:156`; `ring-*`/`ring-offset-*` вне mapping |

Топ-файлы (в): `physiology/PhysiologyPractice.tsx` 11 · `portals/LegacyMCTests.tsx` 4 · `admin/TrainerCardEditor.tsx` 2 · далее по 1: `portals/MatchingTrainer.tsx`, `admin/tests-hub/TestImportUpload.tsx`, `portals/ChemSdf.tsx`, `admin/SrsImagesPanel.tsx`, `admin/tests-hub/AdminTestBuilder.tsx`, `admin/panels/ModerationNotifications.tsx`, `admin/AdminSearch.tsx`, `admin/attestations/model.ts`, `admin/tests-hub/model.ts`, `admin/panels/AuditPanel.tsx`.

## 3. Предложение для следующей автоматической волны

Добавить в `suggest()` (`scripts/codemod-palette.mjs`) ветку для бренд-/статус-семейств **после** проверки `alpha` (всё с `/NN` по-прежнему остаётся manual-review) и **до** общей ветки `isStatus`. Варианты (`hover:`, `focus:`, `group-hover:`, `dark:`, `file:`) уже захвачены в `prefix`, `bang` (`!`) сохраняется. Сейчас в скрипте: `statusMap` покрывает только `text`/`bg` и всегда помечает их `manual-review`; `border` в этой ветке не участвует; для `bg-*` 500–700 цель берётся из `statusMap` без учёта «сплошной» семантики.

Правила (regex применяются к извлечённому токену; симуляция в Python по 369 токенам — `--apply` не запускался, файлы не менялись):

| # | Regex | Замена | Срабатываний | Замечание |
|---|---|---|---|---|
| R1 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)(?P<u>text\|bg)-(?:indigo\|blue\|sky)-(?:50\|[1-9]00)$` | `u=text` → `{pre}{bang}text-[var(--primary)]`; `u=bg` (shade ≤ 300) → `{pre}{bang}bg-[var(--primary-soft)]` | **191** | это уже есть в `suggest()`; достаточно сменить статус на `proposed` (8 динамических — пропускать) |
| R2 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)bg-(?:indigo\|blue\|sky)-(?:500\|600\|700)$` | `pre` содержит `hover:` и shade ≥ 600 → `{pre}bg-[var(--primary-solid-hover)]`; иначе → `{pre}bg-[var(--primary-solid)]` | **55** | исправляет неверный `--primary-soft` (5 динамических — пропускать) |
| R3 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)bg-(?:red\|rose)-(?:500\|600\|700)$` | `hover:` → `{pre}bg-[var(--danger-solid-hover)]`; иначе → `{pre}bg-[var(--danger-solid)]` | **1** | `bg-red-600`; рядом `text-white` → `text-[var(--on-primary)]` |
| R4 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)(?P<u>text\|bg)-(?:red\|rose\|green\|emerald\|amber\|orange\|yellow)-(?:50\|[1-9]00)$` | `bg-*` → `bg-[var(--status-{critical\|ok\|warn}-bg)]`; `text-*` → `text-[var(--status-{...}-fg)]`, исключение `orange` shade ≥ 400 → `text-[var(--warning)]` | **17** | только после подтверждения дизайном, что это статусы; список — в приложении |
| R5 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)(?P<u>border(?:-[trblxy])?)-(?:indigo\|blue\|sky)-(?:50\|[1-9]00)$` | shade ≤ 300 → `{u}-[var(--status-info-border)]`; shade ≥ 400 → `{u}-[var(--primary)]` | **67** | **требует решения дизайна** (или нового токена `--primary-border`) |
| R6 | `^(?P<pre>(?:[a-z][a-z-]*:)*)(?P<bang>!?)border(?:-(?:t\|b\|l\|r\|x\|y))?-(?:red\|rose)-(?:50\|[1-9]00)$` | `{u}-[var(--status-critical-border)]` с сохранением стороны | **2** | `border-red-200`, `border-l-red-500` |
| R7 | `^accent-indigo-600$` | `accent-[var(--primary)]` | **1** | опционально |

Покрытие: R1–R3 = 247 вхождений (кандидат на «волну 20» без дизайн-решений), R4–R7 = 87 (только после дизайн-решения). Остаток вне правил = 35: opacity 17, градиенты 6, ring 4, `bg-slate-900`-семейство 8 (нужен токен).

Инженерные требования к волне:
- **Динамические строки не трогать**: в `codemod-palette.mjs` уже вычисляется `dynamic` (`line.includes("${")`); в `--apply` добавить `if (hit.dynamic) continue;`. В моей зоне таких 19 (в приложении колонка `dyn`).
- **Порядок правил**: R2/R3 (сплошные) проверять раньше R1/R4, иначе `bg-indigo-600` уедет в `--primary-soft`.
- **`text-white`**: менять на `text-[var(--on-primary)]` только точечно в тех же `className`, где был `bg-{indigo,blue}-{500..700}` или `bg-red-600`; по одному токену `text-white` не трогать (он же на тёмных фонах).
- **Не менять**: opacity (`/NN`), `from-/via-/to-`, `ring-*`, `accent-*` (до R7), `bg-slate-900`/`hover:bg-slate-700`.
- После волны — точечно: `node --test test/design-contract.test.mjs` (храповик) и `node scripts/codemod-palette.mjs --dry` (manual-review в моей зоне должен упасть с 369 до 122: 369 − 247).

## 4. Приложение. Полный список manual-review в моей зоне (369)

Формат: `строка: токен [категория]` + пометка `dyn`, если строка содержит `${`. Категории: `A1`/`A2` = (а), `B` = (б), `V` = (в).

| Файл | Всего | A1 | A2 | B | V | dyn |
|---|---|---|---|---|---|---|
| `src/components/admin/AdminBreadcrumbs.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/admin/AdminDatabaseConsole.tsx` | 19 | 13 | 1 | 5 | 0 | 0 |
| `src/components/admin/AdminMissingTools.tsx` | 2 | 0 | 2 | 0 | 0 | 1 |
| `src/components/admin/AdminNav.tsx` | 4 | 2 | 1 | 1 | 0 | 4 |
| `src/components/admin/AdminSearch.tsx` | 2 | 0 | 0 | 1 | 1 | 0 |
| `src/components/admin/AnswerTypeEditor.tsx` | 1 | 0 | 1 | 0 | 0 | 0 |
| `src/components/admin/DiagnosticumSetsAdmin.tsx` | 1 | 0 | 1 | 0 | 0 | 0 |
| `src/components/admin/EmCaptionsBulk.tsx` | 4 | 1 | 1 | 2 | 0 | 0 |
| `src/components/admin/GroupInvites.tsx` | 3 | 3 | 0 | 0 | 0 | 0 |
| `src/components/admin/MaterialsPanel.tsx` | 1 | 0 | 1 | 0 | 0 | 0 |
| `src/components/admin/ModerationHub.tsx` | 10 | 6 | 1 | 3 | 0 | 0 |
| `src/components/admin/PreparationGuideEditor.tsx` | 5 | 2 | 2 | 1 | 0 | 0 |
| `src/components/admin/PreparationSubmissions.tsx` | 6 | 3 | 0 | 3 | 0 | 0 |
| `src/components/admin/SrsImagesPanel.tsx` | 5 | 3 | 0 | 1 | 1 | 0 |
| `src/components/admin/TrainerCardEditor.tsx` | 18 | 2 | 7 | 7 | 2 | 0 |
| `src/components/admin/VariantBuiltList.tsx` | 1 | 0 | 0 | 1 | 0 | 1 |
| `src/components/admin/attestations/AttestationEditorPanel.tsx` | 9 | 5 | 2 | 2 | 0 | 0 |
| `src/components/admin/attestations/AttestationListPanel.tsx` | 2 | 2 | 0 | 0 | 0 | 0 |
| `src/components/admin/attestations/StageItemEditor.tsx` | 2 | 1 | 0 | 1 | 0 | 0 |
| `src/components/admin/attestations/model.ts` | 2 | 0 | 0 | 1 | 1 | 0 |
| `src/components/admin/attestations/page.tsx` | 6 | 3 | 2 | 1 | 0 | 0 |
| `src/components/admin/panels/AccessPanel.tsx` | 4 | 3 | 0 | 1 | 0 | 0 |
| `src/components/admin/panels/AnnouncementsList.tsx` | 3 | 3 | 0 | 0 | 0 | 0 |
| `src/components/admin/panels/AuditPanel.tsx` | 1 | 0 | 0 | 0 | 1 | 1 |
| `src/components/admin/panels/ContentPackagePanel.tsx` | 4 | 3 | 1 | 0 | 0 | 0 |
| `src/components/admin/panels/GroupsMembersSection.tsx` | 5 | 4 | 0 | 1 | 0 | 3 |
| `src/components/admin/panels/ModerationNotifications.tsx` | 3 | 1 | 0 | 1 | 1 | 0 |
| `src/components/admin/panels/ModerationPanel.tsx` | 2 | 2 | 0 | 0 | 0 | 0 |
| `src/components/admin/panels/ToolsPanel.tsx` | 2 | 0 | 1 | 1 | 0 | 2 |
| `src/components/admin/panels/ToolsStorageTab.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/admin/panels/WorkshopPanel.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/admin/panels/WorkshopQueue.tsx` | 6 | 5 | 0 | 1 | 0 | 3 |
| `src/components/admin/panels/model.ts` | 3 | 2 | 0 | 1 | 0 | 0 |
| `src/components/admin/tests-hub/AcademicGroupPanel.tsx` | 2 | 2 | 0 | 0 | 0 | 2 |
| `src/components/admin/tests-hub/AdminTestBuilder.tsx` | 5 | 2 | 0 | 2 | 1 | 0 |
| `src/components/admin/tests-hub/AdminTestsTable.tsx` | 2 | 2 | 0 | 0 | 0 | 0 |
| `src/components/admin/tests-hub/GroupMembersList.tsx` | 2 | 0 | 2 | 0 | 0 | 0 |
| `src/components/admin/tests-hub/TestImportReview.tsx` | 7 | 3 | 0 | 4 | 0 | 0 |
| `src/components/admin/tests-hub/TestImportUpload.tsx` | 10 | 2 | 0 | 7 | 1 | 0 |
| `src/components/admin/tests-hub/TestQuestionsTable.tsx` | 2 | 2 | 0 | 0 | 0 | 0 |
| `src/components/admin/tests-hub/model.ts` | 2 | 0 | 0 | 1 | 1 | 0 |
| `src/components/physiology/DigestViewer.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/physiology/PhysiologyPractice.tsx` | 64 | 28 | 13 | 12 | 11 | 0 |
| `src/components/physiology/PracticalCard.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/physiology/StudyItem.tsx` | 4 | 2 | 1 | 1 | 0 | 0 |
| `src/components/physiology/TestRunner.tsx` | 16 | 6 | 8 | 2 | 0 | 2 |
| `src/components/physiology/practice-lecture.tsx` | 1 | 1 | 0 | 0 | 0 | 0 |
| `src/components/portals/ArchiveLectures.tsx` | 6 | 5 | 0 | 1 | 0 | 0 |
| `src/components/portals/ChemSdf.tsx` | 10 | 6 | 0 | 3 | 1 | 0 |
| `src/components/portals/HobaPortal.tsx` | 8 | 7 | 0 | 1 | 0 | 0 |
| `src/components/portals/LatinRecipes.tsx` | 8 | 7 | 0 | 1 | 0 | 0 |
| `src/components/portals/LegacyMCTests.tsx` | 17 | 3 | 2 | 8 | 4 | 0 |
| `src/components/portals/MatchingTrainer.tsx` | 20 | 11 | 2 | 6 | 1 | 0 |
| `src/components/teacher/CreateTest.tsx` | 3 | 2 | 0 | 1 | 0 | 0 |
| `src/components/teacher/MyLectures.tsx` | 8 | 5 | 0 | 3 | 0 | 0 |
| `src/components/teacher/MyQuestionBank.tsx` | 9 | 6 | 0 | 3 | 0 | 0 |
| `src/components/teacher/OpenAnswersReview.tsx` | 5 | 4 | 0 | 1 | 0 | 0 |
| `src/components/teacher/TestAssignments.tsx` | 12 | 9 | 2 | 1 | 0 | 0 |
| `src/components/teacher/preview/PreviewFinished.tsx` | 3 | 2 | 0 | 1 | 0 | 0 |
| `src/components/teacher/preview/PreviewQuestionCard.tsx` | 2 | 0 | 1 | 1 | 0 | 0 |

### Построчно

**src/components/admin/AdminBreadcrumbs.tsx** (1)

- L28: `hover:text-indigo-600` [A1]

**src/components/admin/AdminDatabaseConsole.tsx** (19)

- L476: `text-indigo-600` [A1]
- L488: `bg-indigo-50` [A1]
- L488: `border-indigo-300` [B]
- L491: `text-indigo-500` [A1]
- L491: `text-orange-500` [B]
- L510: `text-indigo-600` [A1]
- L543: `bg-indigo-600` [A2]
- L543: `border-indigo-600` [B]
- L552: `bg-indigo-50` [A1]
- L552: `border-indigo-100` [B]
- L552: `text-indigo-800` [A1]
- L612: `text-indigo-500` [A1]
- L625: `focus:bg-indigo-50` [A1]
- L669: `bg-indigo-50` [A1]
- L669: `text-indigo-700` [A1]
- L689: `bg-indigo-50` [A1]
- L689: `border-indigo-200` [B]
- L689: `text-indigo-900` [A1]
- L754: `text-indigo-600` [A1]

**src/components/admin/AdminMissingTools.tsx** (2)

- L42: `bg-blue-600` [A2]
- L69: `bg-blue-600` [A2] `dyn`

**src/components/admin/AdminNav.tsx** (4)

- L154: `bg-indigo-50` [A1] `dyn`
- L154: `text-indigo-700` [A1] `dyn`
- L179: `bg-indigo-600` [A2] `dyn`
- L179: `border-indigo-600` [B] `dyn`

**src/components/admin/AdminSearch.tsx** (2)

- L183: `focus:border-indigo-400` [B]
- L183: `focus:ring-indigo-100` [V]

**src/components/admin/AnswerTypeEditor.tsx** (1)

- L185: `bg-indigo-600` [A2]

**src/components/admin/DiagnosticumSetsAdmin.tsx** (1)

- L105: `bg-indigo-600` [A2]

**src/components/admin/EmCaptionsBulk.tsx** (4)

- L213: `bg-indigo-600` [A2]
- L277: `hover:text-red-600` [B]
- L287: `hover:border-indigo-300` [B]
- L287: `hover:text-indigo-600` [A1]

**src/components/admin/GroupInvites.tsx** (3)

- L67: `text-indigo-600` [A1]
- L77: `bg-indigo-50` [A1]
- L77: `text-indigo-700` [A1]

**src/components/admin/MaterialsPanel.tsx** (1)

- L166: `bg-blue-600` [A2]

**src/components/admin/ModerationHub.tsx** (10)

- L61: `bg-indigo-50` [A1]
- L61: `border-indigo-300` [B]
- L61: `text-indigo-800` [A1]
- L72: `bg-indigo-50` [A1]
- L72: `border-indigo-300` [B]
- L72: `text-indigo-800` [A1]
- L83: `bg-indigo-50` [A1]
- L83: `border-indigo-300` [B]
- L83: `text-indigo-800` [A1]
- L108: `bg-indigo-600` [A2]

**src/components/admin/PreparationGuideEditor.tsx** (5)

- L196: `hover:border-indigo-200` [B]
- L214: `bg-indigo-50` [A1]
- L214: `text-indigo-800` [A1]
- L319: `bg-indigo-600` [A2]
- L319: `hover:bg-indigo-700` [A2]

**src/components/admin/PreparationSubmissions.tsx** (6)

- L136: `bg-indigo-50` [A1]
- L136: `text-indigo-700` [A1]
- L152: `bg-red-50` [B]
- L152: `text-red-700` [B]
- L206: `bg-red-600` [B]
- L282: `text-indigo-600` [A1]

**src/components/admin/SrsImagesPanel.tsx** (5)

- L101: `bg-indigo-50` [A1]
- L101: `text-indigo-700` [A1]
- L129: `hover:bg-indigo-50/50` [V]
- L129: `hover:border-indigo-400` [B]
- L138: `text-indigo-600` [A1]

**src/components/admin/TrainerCardEditor.tsx** (18)

- L306: `bg-indigo-600` [A2]
- L306: `hover:bg-indigo-700` [A2]
- L313: `bg-indigo-50/40` [V]
- L313: `border-indigo-200` [B]
- L345: `file:bg-indigo-600` [A2]
- L369: `bg-indigo-600` [A2]
- L369: `hover:bg-indigo-700` [A2]
- L374: `bg-red-50` [B]
- L374: `text-red-700` [B]
- L396: `bg-indigo-50` [A1]
- L396: `text-indigo-800` [A1]
- L425: `hover:border-indigo-200` [B]
- L470: `bg-indigo-600` [A2]
- L470: `hover:bg-indigo-700` [A2]
- L498: `bg-indigo-600/90` [V]
- L531: `hover:text-red-600` [B]
- L570: `hover:text-red-600` [B]
- L601: `hover:border-indigo-200` [B]

**src/components/admin/VariantBuiltList.tsx** (1)

- L54: `bg-slate-900` [B] `dyn`

**src/components/admin/attestations/AttestationEditorPanel.tsx** (9)

- L33: `bg-indigo-600` [A2]
- L33: `hover:bg-indigo-700` [A2]
- L125: `text-indigo-600` [A1]
- L135: `bg-indigo-50` [A1]
- L135: `text-indigo-600` [A1]
- L186: `hover:border-indigo-300` [B]
- L186: `hover:text-indigo-600` [A1]
- L199: `hover:border-indigo-300` [B]
- L199: `hover:text-indigo-600` [A1]

**src/components/admin/attestations/AttestationListPanel.tsx** (2)

- L41: `hover:text-indigo-600` [A1]
- L51: `hover:text-indigo-600` [A1]

**src/components/admin/attestations/StageItemEditor.tsx** (2)

- L136: `hover:border-indigo-300` [B]
- L136: `hover:text-indigo-600` [A1]

**src/components/admin/attestations/model.ts** (2)

- L13: `focus:border-indigo-300` [B]
- L13: `focus:ring-indigo-100` [V]

**src/components/admin/attestations/page.tsx** (6)

- L24: `bg-indigo-600` [A2]
- L24: `hover:bg-indigo-700` [A2]
- L31: `text-indigo-600` [A1]
- L41: `bg-indigo-50` [A1]
- L41: `border-indigo-200` [B]
- L41: `text-indigo-900` [A1]

**src/components/admin/panels/AccessPanel.tsx** (4)

- L34: `text-indigo-600` [A1]
- L48: `bg-indigo-50` [A1]
- L48: `border-indigo-200` [B]
- L48: `text-indigo-800` [A1]

**src/components/admin/panels/AnnouncementsList.tsx** (3)

- L67: `bg-indigo-50` [A1]
- L67: `text-indigo-600` [A1]
- L72: `text-indigo-600` [A1]

**src/components/admin/panels/AuditPanel.tsx** (1)

- L151: `bg-slate-50/60` [V] `dyn`

**src/components/admin/panels/ContentPackagePanel.tsx** (4)

- L10: `text-indigo-600` [A1]
- L28: `text-indigo-600` [A1]
- L35: `text-indigo-600` [A1]
- L59: `bg-indigo-600` [A2]

**src/components/admin/panels/GroupsMembersSection.tsx** (5)

- L37: `bg-indigo-50` [A1]
- L37: `text-indigo-700` [A1]
- L43: `bg-indigo-50` [A1] `dyn`
- L43: `border-indigo-200` [B] `dyn`
- L43: `text-indigo-700` [A1] `dyn`

**src/components/admin/panels/ModerationNotifications.tsx** (3)

- L17: `text-indigo-600` [A1]
- L20: `bg-indigo-50/40` [V]
- L20: `border-indigo-200` [B]

**src/components/admin/panels/ModerationPanel.tsx** (2)

- L56: `text-indigo-600` [A1]
- L57: `text-indigo-600` [A1]

**src/components/admin/panels/ToolsPanel.tsx** (2)

- L100: `bg-indigo-600` [A2] `dyn`
- L100: `border-indigo-600` [B] `dyn`

**src/components/admin/panels/ToolsStorageTab.tsx** (1)

- L46: `text-indigo-600` [A1]

**src/components/admin/panels/WorkshopPanel.tsx** (1)

- L37: `text-indigo-600` [A1]

**src/components/admin/panels/WorkshopQueue.tsx** (6)

- L33: `bg-indigo-50` [A1]
- L33: `text-indigo-700` [A1]
- L37: `hover:text-indigo-600` [A1]
- L46: `bg-indigo-50` [A1] `dyn`
- L46: `border-indigo-200` [B] `dyn`
- L46: `text-indigo-700` [A1] `dyn`

**src/components/admin/panels/model.ts** (3)

- L189: `bg-sky-50` [A1]
- L189: `border-sky-200` [B]
- L189: `text-sky-700` [A1]

**src/components/admin/tests-hub/AcademicGroupPanel.tsx** (2)

- L63: `bg-indigo-50` [A1] `dyn`
- L63: `text-indigo-700` [A1] `dyn`

**src/components/admin/tests-hub/AdminTestBuilder.tsx** (5)

- L29: `text-indigo-600` [A1]
- L37: `bg-indigo-50/70` [V]
- L37: `border-indigo-100` [B]
- L78: `bg-indigo-50` [A1]
- L78: `border-indigo-300` [B]

**src/components/admin/tests-hub/AdminTestsTable.tsx** (2)

- L32: `bg-indigo-50` [A1]
- L32: `text-indigo-700` [A1]

**src/components/admin/tests-hub/GroupMembersList.tsx** (2)

- L60: `bg-indigo-600` [A2]
- L60: `hover:bg-indigo-700` [A2]

**src/components/admin/tests-hub/TestImportReview.tsx** (7)

- L23: `text-indigo-600` [A1]
- L37: `bg-green-50` [B]
- L37: `text-green-700` [B]
- L38: `bg-red-50` [B]
- L38: `text-red-700` [B]
- L108: `bg-blue-50` [A1]
- L108: `text-blue-700` [A1]

**src/components/admin/tests-hub/TestImportUpload.tsx** (10)

- L15: `text-indigo-600` [A1]
- L32: `bg-indigo-50/50` [V]
- L32: `border-indigo-200` [B]
- L32: `hover:border-indigo-300` [B]
- L34: `text-indigo-400` [A1]
- L66: `bg-red-50` [B]
- L66: `border-l-red-500` [B]
- L68: `text-red-500` [B]
- L70: `text-red-700` [B]
- L71: `text-red-600` [B]

**src/components/admin/tests-hub/TestQuestionsTable.tsx** (2)

- L44: `bg-indigo-50` [A1]
- L44: `text-indigo-700` [A1]

**src/components/admin/tests-hub/model.ts** (2)

- L156: `focus:border-indigo-300` [B]
- L156: `focus:ring-indigo-100` [V]

**src/components/physiology/DigestViewer.tsx** (1)

- L82: `text-indigo-600` [A1]

**src/components/physiology/PhysiologyPractice.tsx** (64)

- L62: `bg-indigo-50` [A1]
- L62: `text-indigo-700` [A1]
- L241: `text-indigo-500` [A1]
- L255: `text-indigo-600` [A1]
- L269: `border-indigo-100` [B]
- L269: `from-indigo-50` [V]
- L269: `to-emerald-50` [V]
- L270: `text-indigo-500` [A1]
- L281: `hover:border-indigo-300` [B]
- L288: `hover:border-indigo-300` [B]
- L302: `hover:border-indigo-300` [B]
- L305: `bg-indigo-50` [A1]
- L305: `text-indigo-600` [A1]
- L316: `text-indigo-600` [A1]
- L334: `hover:border-indigo-300` [B]
- L336: `text-indigo-500` [A1]
- L352: `text-indigo-500` [A1]
- L376: `text-indigo-600` [A1]
- L381: `border-indigo-200` [B]
- L381: `from-indigo-50` [V]
- L381: `to-emerald-50` [V]
- L382: `text-indigo-500` [A1]
- L404: `bg-indigo-600` [A2]
- L424: `bg-indigo-600` [A2]
- L424: `hover:bg-indigo-700` [A2]
- L436: `bg-slate-50/60` [V]
- L437: `text-indigo-600` [A1]
- L452: `text-indigo-500` [A1]
- L496: `hover:border-indigo-300` [B]
- L514: `text-indigo-600` [A1]
- L520: `text-indigo-500` [A1]
- L555: `hover:border-indigo-300` [B]
- L555: `hover:text-indigo-600` [A1]
- L566: `bg-indigo-50/50` [V]
- L566: `border-indigo-200` [B]
- L569: `text-indigo-500` [A1]
- L578: `bg-indigo-600` [A2]
- L578: `hover:bg-indigo-700` [A2]
- L614: `bg-indigo-600` [A2]
- L614: `hover:bg-indigo-700` [A2]
- L643: `text-indigo-500` [A1]
- L660: `bg-indigo-50/60` [V]
- L664: `bg-slate-50/60` [V]
- L665: `text-indigo-600` [A1]
- L725: `text-indigo-600` [A1]
- L731: `text-indigo-500` [A1]
- L775: `hover:border-indigo-300` [B]
- L777: `bg-indigo-50` [A1]
- L777: `text-indigo-600` [A1]
- L797: `text-indigo-600` [A1]
- L815: `border-indigo-200` [B]
- L815: `from-indigo-50` [V]
- L815: `to-emerald-50` [V]
- L818: `bg-indigo-600` [A2]
- L822: `text-indigo-500` [A1]
- L832: `bg-indigo-600` [A2]
- L832: `hover:bg-indigo-700` [A2]
- L854: `text-indigo-500` [A1]
- L863: `bg-slate-50/60` [V]
- L866: `bg-indigo-600` [A2]
- L880: `bg-indigo-600` [A2]
- L880: `hover:bg-indigo-700` [A2]
- L897: `hover:border-indigo-300` [B]
- L905: `group-hover:text-indigo-500` [A1]

**src/components/physiology/PracticalCard.tsx** (1)

- L26: `text-indigo-700` [A1]

**src/components/physiology/StudyItem.tsx** (4)

- L78: `focus:border-indigo-400` [B]
- L85: `bg-indigo-600` [A2]
- L115: `text-indigo-700` [A1]
- L130: `text-indigo-700` [A1]

**src/components/physiology/TestRunner.tsx** (16)

- L164: `text-indigo-500` [A1]
- L175: `bg-indigo-500` [A2] `dyn`
- L178: `bg-indigo-600` [A2]
- L178: `hover:bg-indigo-700` [A2]
- L192: `text-indigo-600` [A1]
- L202: `bg-indigo-500` [A2] `dyn`
- L267: `text-indigo-600` [A1]
- L290: `bg-indigo-50` [A1]
- L290: `border-indigo-500` [B]
- L290: `text-indigo-700` [A1]
- L291: `hover:border-indigo-300` [B]
- L345: `text-indigo-700` [A1]
- L417: `bg-indigo-600` [A2]
- L417: `hover:bg-indigo-700` [A2]
- L423: `bg-indigo-600` [A2]
- L423: `hover:bg-indigo-700` [A2]

**src/components/physiology/practice-lecture.tsx** (1)

- L44: `text-indigo-500` [A1]

**src/components/portals/ArchiveLectures.tsx** (6)

- L112: `text-indigo-500` [A1]
- L116: `hover:text-indigo-500` [A1]
- L116: `text-indigo-600` [A1]
- L122: `dark:bg-slate-900` [B]
- L151: `bg-indigo-100` [A1]
- L151: `text-indigo-700` [A1]

**src/components/portals/ChemSdf.tsx** (10)

- L39: `bg-indigo-100` [A1]
- L39: `text-indigo-700` [A1]
- L57: `hover:bg-indigo-50/40` [V]
- L57: `hover:border-indigo-300` [B]
- L90: `bg-slate-900` [B]
- L90: `hover:bg-slate-700` [B]
- L116: `bg-indigo-100` [A1]
- L116: `text-indigo-700` [A1]
- L198: `bg-indigo-100` [A1]
- L198: `text-indigo-700` [A1]

**src/components/portals/HobaPortal.tsx** (8)

- L150: `bg-indigo-100` [A1]
- L150: `text-indigo-700` [A1]
- L169: `focus:border-indigo-400` [B]
- L193: `bg-indigo-100` [A1]
- L193: `text-indigo-700` [A1]
- L204: `bg-indigo-100` [A1]
- L204: `text-indigo-700` [A1]
- L278: `text-indigo-700` [A1]

**src/components/portals/LatinRecipes.tsx** (8)

- L50: `text-indigo-500` [A1]
- L61: `focus:border-indigo-400` [B]
- L70: `bg-indigo-100` [A1]
- L70: `text-indigo-700` [A1]
- L84: `bg-indigo-100` [A1]
- L84: `text-indigo-700` [A1]
- L105: `bg-indigo-50` [A1]
- L105: `text-indigo-600` [A1]

**src/components/portals/LegacyMCTests.tsx** (17)

- L219: `bg-slate-50/60` [V]
- L250: `hover:bg-indigo-50/40` [V]
- L250: `hover:border-indigo-300` [B]
- L267: `focus:border-indigo-400` [B]
- L267: `focus:ring-indigo-100` [V]
- L286: `hover:bg-indigo-50/40` [V]
- L286: `hover:border-indigo-300` [B]
- L292: `bg-indigo-50` [A1]
- L292: `border-indigo-400` [B]
- L315: `border-indigo-300` [B]
- L315: `hover:bg-indigo-50` [A1]
- L315: `text-indigo-700` [A1]
- L355: `bg-indigo-600` [A2]
- L355: `hover:bg-indigo-500` [A2]
- L364: `bg-slate-900` [B]
- L364: `hover:bg-slate-700` [B]
- L383: `hover:border-indigo-300` [B]

**src/components/portals/MatchingTrainer.tsx** (20)

- L103: `hover:bg-indigo-50/40` [V]
- L103: `hover:border-indigo-300` [B]
- L109: `bg-indigo-50` [A1]
- L109: `border-indigo-400` [B]
- L142: `bg-slate-900` [B]
- L142: `hover:bg-slate-700` [B]
- L151: `bg-indigo-600` [A2]
- L151: `hover:bg-indigo-500` [A2]
- L220: `accent-indigo-600` [B]
- L333: `text-indigo-500` [A1]
- L344: `bg-indigo-100` [A1]
- L344: `text-indigo-700` [A1]
- L354: `bg-indigo-100` [A1]
- L354: `text-indigo-700` [A1]
- L365: `bg-indigo-100` [A1]
- L365: `text-indigo-700` [A1]
- L380: `bg-indigo-100` [A1]
- L380: `text-indigo-700` [A1]
- L403: `focus:border-indigo-400` [B]
- L440: `hover:text-indigo-600` [A1]

**src/components/teacher/CreateTest.tsx** (3)

- L110: `bg-indigo-50` [A1]
- L110: `border-indigo-200` [B]
- L110: `text-indigo-800` [A1]

**src/components/teacher/MyLectures.tsx** (8)

- L150: `text-indigo-600` [A1]
- L157: `bg-indigo-50` [A1]
- L157: `border-indigo-200` [B]
- L157: `text-indigo-800` [A1]
- L177: `bg-indigo-50` [A1]
- L177: `text-indigo-700` [A1]
- L215: `border-red-200` [B]
- L215: `text-red-600` [B]

**src/components/teacher/MyQuestionBank.tsx** (9)

- L150: `text-indigo-600` [A1]
- L157: `bg-indigo-50` [A1]
- L157: `border-indigo-200` [B]
- L157: `text-indigo-800` [A1]
- L178: `bg-indigo-50` [A1]
- L178: `text-indigo-700` [A1]
- L257: `focus:border-indigo-400` [B]
- L294: `text-indigo-600` [A1]
- L314: `focus:border-indigo-400` [B]

**src/components/teacher/OpenAnswersReview.tsx** (5)

- L68: `bg-indigo-50` [A1]
- L68: `border-indigo-200` [B]
- L68: `text-indigo-800` [A1]
- L88: `bg-indigo-50` [A1]
- L88: `text-indigo-700` [A1]

**src/components/teacher/TestAssignments.tsx** (12)

- L226: `text-indigo-600` [A1]
- L238: `bg-indigo-50` [A1]
- L238: `border-indigo-200` [B]
- L238: `text-indigo-800` [A1]
- L262: `bg-indigo-50` [A1]
- L262: `text-indigo-700` [A1]
- L438: `bg-indigo-50` [A1]
- L438: `text-indigo-800` [A1]
- L469: `bg-indigo-600` [A2]
- L482: `bg-indigo-50` [A1]
- L482: `text-indigo-800` [A1]
- L511: `bg-indigo-600` [A2]

**src/components/teacher/preview/PreviewFinished.tsx** (3)

- L15: `bg-indigo-50` [A1]
- L15: `border-indigo-200` [B]
- L16: `text-indigo-600` [A1]

**src/components/teacher/preview/PreviewQuestionCard.tsx** (2)

- L26: `bg-indigo-600` [A2]
- L88: `focus:border-indigo-400` [B]

---

## Результат

- Изменён только этот файл отчёта (`docs/PALETTE-MANUAL-REVIEW-2026-12-21.md`); `src/**`, `scripts/**`, `package.json`, `tailwind.config.ts`, `globals.css` не тронуты.
- `--apply` не запускался; `worker`/миграции/БД не затрагивались.
- Счётчики проверены программно по JSON-выгрузке codemod (369 = 191 A1 + 55 A2 + 96 B + 27 V).
