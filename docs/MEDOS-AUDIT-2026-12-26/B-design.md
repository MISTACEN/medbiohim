# B. Аудит дизайн-системы MEDBIOHIM — «Clinical clarity»

- Дата: 2026-12-26 (RTZ 9). Режим: read-only; изменён только этот файл. Git/npm/тесты не запускались.
- База: git main, HEAD ~c4dcaa56 (по контексту задачи).
- Область: `src/**` — 1324 `.ts/.tsx` вне `__tests__` и `*.test.*` (та же выборка `sourceFiles`, что в `test/design-contract.test.mjs`), `src/app/globals.css` (1640 строк), `docs/design/*`, `test/*`.
- Метод: `search_files` (content / target=files / count) + `read_file`; агрегаты — по тем же regex, что в тестах (комментарии учитываются, как в `design-contract`). «Файлов» = исходники, без тестов.

## 0. Коротко

- В `globals.css:1602–1640` определено **9 `.cl-*` классов**: `cl-card`, `cl-panel`, `cl-sunk`, `cl-btn`, `cl-btn-primary`, `cl-btn-secondary`, `cl-btn-quiet`, `cl-link`, `cl-eyebrow`.
- Реально применены в **14 боевых файлах** (89 вхождений) + определения в `globals.css` = 15 файлов волны 54. Ещё тест `wave56-ui-low.test.tsx` ссылается на 3 класса. **12 из 14 — `src/components/home`.**
- Из 1324 исходников `.cl-*` есть в 14 (**1,06%**). В `src/app` — 143 `page.tsx`; `.cl-*` использует только главная `app/page.tsx` (2 ссылки `cl-link`).
- Сырая палитра: **2760 классов / 276 hex / 40 rgb|hsl в 329 файлах** (храповик У-172). С `bg-white/text-white` — **406 файлов** (3876 вхождений). `rounded-lg|md|sm|3xl` — 0; `text-gray-*` — 0.
- `docs/design/DESIGN_SYSTEM.md` (18.12) устарел: в таблице 46 токенов (заявлено 47), фактически **63**; 17 токенов и все 9 `.cl-*` не описаны; 139 страниц против 143; счётчики тем 47/45/45/45/45/45/26 против 57/55/55/55/55/55/36.
- `test/design-contract.test.mjs` — про радиусы, два храповика и 2 файла заголовков; `.cl-*`, производные токены и aero-glass он не проверяет.

## 1. `.cl-*` слой: определение и распространение

Определения (9 классов, `src/app/globals.css:1602–1640`; ссылки в стеклянных темах — 520–522, 1200–1203).
Применение в `src` (14 файлов, 89 вхождений):

| Класс | Вхождений | Файлов | Где |
|---|---:|---:|---|
| `cl-btn` | 23 | 10 | home |
| `cl-card` | 14 | 12 | home |
| `cl-btn-quiet` | 12 | 6 | home |
| `cl-link` | 9 | 5 | home + `app/page.tsx` |
| `cl-eyebrow` | 9 | 7 | home |
| `cl-sunk` | 9 | 5 | home |
| `cl-btn-primary` | 8 | 7 | home |
| `cl-btn-secondary` | 4 | 4 | home + `ContinueCard.tsx` |
| `cl-panel` | 1 | 1 | `NextStepCard.tsx` |

| Область | файлов | `.cl-*` файлов | вхождений | Примечание |
|---|---:|---:|---:|---|
| `src/components/home` | 14 | 12 | 83 | эталон; 2 файла без `.cl` — `dashboard-model.ts`, `useHomeDashboard.ts` |
| `src/components/tests` | 15 | 1 | 4 | `hub/ContinueCard.tsx` |
| `src/components/tests-hub` | 13 | 0 | 0 | — |
| `src/components/subjects` | 47 | 0 | 0 | — |
| `src/components/practice` | 6 | 0 | 0 | — |
| `src/components/study` | 45 | 0 | 0 | — |
| `src/components/teacher` | 17 | 0 | 0 | — |
| `src/components/admin` | 104 | 0 | 0 | — |
| `src/components/library` | 12 | 0 | 0 | — |
| `src/components/layout` | 11 | 0 | 0 | — |
| `src/components/ai` | 3 | 0 | 0 | — |
| `src/app/today` | 1 | 0 | 0 | — |
| `src/app` (без `today`; 142 `page.tsx`) | 183 | 1 | 2 | только `app/page.tsx` |
| `src/lib`, `modules`, `shared`, прочие | 853 | 0 | 0 | — |
| **Итого `src`** | **1324** | **14** | **89** | + `globals.css` (определения) + тест = 16 файлов с упоминанием |

## 2. Захардкоженная палитра

Две метрики: **У-172** (как в `design-contract.test.mjs`: номерные классы Tailwind + hex + `rgb()/hsl()`) и **+white** (то же + `bg-white|text-white|border-white`; в храповик не входят).
Итог по `src` (1324 файла): У-172 — **2760 классов, 276 hex, 40 rgb|hsl; 329 файлов** (298 с классами, 43 с hex, 9 с rgb|hsl). +white — **406 файлов, 3876 вхождений**.
Дополнительно: `bg-white` — 505 в 169 файлах; `text-white` — 270 в 139; `bg-slate-*` — 393 в 142; `text-slate-*` — 1176 в 202; `text-gray-*` — 0; `rounded-lg/md/sm/3xl` — 0. 77 файлов имеют только white-классы (часто `text-white` на `--primary` — не дефект).

| Область | файлов | У-172 файлов | классов | hex | rgb | +white файлов | +white вхожд. | Статус |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| `components/home` | 14 | 0 | 0 | 0 | 0 | 0 | 0 | есть |
| `components/tests` | 15 | 6 | 89 | 0 | 0 | 7 | 113 | частично |
| `components/tests-hub` | 13 | 4 | 10 | 0 | 0 | 8 | 45 | частично |
| `components/subjects` | 47 | 3 | 3 | 0 | 0 | 7 | 10 | частично |
| `components/practice` | 6 | 4 | 84 | 0 | 0 | 4 | 97 | нет |
| `components/study` | 45 | 10 | 60 | 0 | 0 | 13 | 68 | частично |
| `components/teacher` | 17 | 2 | 0 | 4 | 1 | 4 | 8 | частично |
| `components/admin` | 104 | 15 | 21 | 0 | 0 | 28 | 73 | частично |
| `components/library` | 12 | 1 | 7 | 0 | 0 | 2 | 10 | частично |
| `components/layout` | 11 | 4 | 3 | 2 | 1 | 6 | 19 | частично |
| `components/ai` | 3 | 0 | 0 | 0 | 0 | 0 | 0 | частично |
| `app/today` | 1 | 0 | 0 | 0 | 0 | 0 | 0 | частично |
| `src/app` (без `today`; 142 `page.tsx`) | 183 | 85 | 556 | 23 | 3 | 87 | 622 | нет |
| `lib` + `modules` + `shared` + прочие | 853 | 195 | 1927 | 247 | 35 | 240 | 2811 | нет |
| **Итого `src`** | **1324** | **329** | **2760** | **276** | **40** | **406** | **3876** | — |

Примеры (файл — что именно):
- `components/tests/TestsHub.tsx` (42: `text-indigo-600`, `bg-indigo-50`), `TestsHubFullBanks.tsx` (18), `SocraticHints.tsx` (12), `hub/BankRow.tsx` (10), `AssignedTests.tsx` (`bg-white text-slate-600`).
- `components/subjects`: `ChemPlan.tsx` (`hover:text-indigo-500`), `MaterialReader.tsx` (`text-indigo-500`), `SubjectPortalPanels.tsx` (`text-indigo-900`).
- `components/practice`: `PracticeFilters.tsx` (`border-indigo-600 bg-indigo-600`), `PracticeView.tsx` (`text-indigo-300`), `QuestionDetail.tsx` (`bg-slate-100 text-slate-600`), `QuestionList.tsx` (`text-slate-700`).
- `components/study`: `AgendaTimeline.tsx` (20: `bg-indigo-50 text-indigo-700 dark:…`), `ProgramOverview.tsx` (15), `StudyTrainer.tsx` (12), `DailyCard.tsx` (`bg-slate-50/60`).
- `components/admin`: `AdminNav.tsx` (`bg-indigo-…`), `AdminSearch.tsx` (`bg-white … text-[var(--text)]`), `SrsImagesPanel.tsx`; 21 класс в 15 файлах + 13 white-only файлов.
- `components/teacher`: только литералы — `MyStudents.tsx` (2×`#fff`), `TeacherWorkspaceTabs.tsx` (2×`#fff` + 1 `rgb()`).
- `components/library`: `UserFiles.tsx` 7 классов (`bg-slate-50`; ошибка `border-red-200 bg-red-50 text-red-700`; `hover:border-red-300 hover:text-red-600`; `hover:text-red-500`); `app/library/page.tsx` — 2 (`text-indigo-600`, `text-slate-500`).
- `components/layout`: `Sidebar.tsx` (9 `bg-white/10` — альфа-оверлеи), `TopBar.tsx` (2 `bg-white` + hex), `AppShell.tsx`/`MobileNav.tsx` (`bg-slate-900/40`), `Breadcrumbs.tsx` (1 класс).
- `src/app`: `app/about/page.tsx` (39), `app/extension/page.tsx` (25), `app/university/import/page.tsx` (23).
- hex/rgb-концентрация: `components/lectures/LeukocyteIllustration.tsx` (23 hex), `lib/chemistry/projections/haworth.ts` (23 hex), `components/schedule/utils.ts` (20 hex), `components/theme/ThemeProvider.tsx` (18 hex), `modules/.../periodic/model.ts` (15 hex), `components/media/ImageLightbox.tsx` (24 rgb).

## 3. Токены 7 тем против `DESIGN_SYSTEM.md` (18.12)

| Тема | В документе | Фактически в `globals.css` | Δ |
|---|---:|---:|---:|
| `classic-light` | 47 (в таблице 46 строк) | 57 | +10 |
| `classic-dark` | 45 | 55 | +10 |
| `midnight` | 45 | 55 | +10 |
| `aurora-glass` | 45 | 55 | +10 |
| `medical-glass` | 45 | 55 | +10 |
| `crystal-glass` | 45 | 55 | +10 |
| `aero-glass` | 26 | 36 | +10 |
| **Уникальных токенов** | **46** | **63** | **+17** |

Расхождения:
1. **17 токенов есть в CSS, но отсутствуют в таблице документа:** `--hairline`, `--hairline-strong`, `--surface-sunk`, `--surface-raised`, `--track`, `--primary-line`, `--primary-border`, `--ink-solid`, `--ink-solid-hover`, `--on-ink`, `--danger-solid-hover`, `--sidebar-muted`, `--surface`, `--surface-muted`, `--surface-accent`, `--on-surface`, `--on-accent`.
2. **9 `.cl-*` классов документ не знает вовсе** (0 упоминаний `cl-` в `DESIGN_SYSTEM.md`).
3. **Счётчики токенов по темам устарели** (таблица выше); в самом документе заявлено 47 у `classic-light` при 46 строках таблицы.
4. **139 страниц** в шапке документа против **143 `page.tsx`** сейчас (+4).
5. Производные токены заданы одним блоком `globals.css:1587–1600` для `:root` + 6 тем. Благодаря `:root` они доступны и `aero-glass` (наследование), но в самом блоке `aero-glass` не перечислен, а комментарий говорит «во всех шести темах» — для 7 тем формулировка неверна.
6. `aero-glass` не задаёт 21 токен (18 `--status-*`, `--input-border`, `--danger-solid`, `--danger-solid-hover`) и наследует значения `classic-light` через `:root`; `theme-contrast.test.mjs` специально мержит базу, поэтому это не ловится.
7. **aero-glass и `.cl-*`:** основное правило blur (`520–522`) перечисляет только aurora/medical/crystal; у `aero-glass` свой blur для `.card`/`.hero-banner` (691–695), но не для `.cl-*`. В `@supports`-фолбэке (1200–1203) `aero-glass :is(.cl-card…)` есть — наборы правил несимметричны.
8. Документ не упоминает плотность (`html[data-density]`, `--cell-py`, строки 437–443) и не содержит раздела о `.cl-*`-контракте.

## 4. Что реально проверяют тесты

`test/design-contract.test.mjs` (140 строк, 4 теста):
- **Радиусы:** запрещены `rounded-sm|md|lg|3xl` во всех `sourceFiles`; сейчас 0 нарушений (и `rounded-lg` = 0 по поиску).
- **Храповик 6 «переведённых» разделов:** `home`, `tests-hub`, `questions`, `test-prep`, `layout`, `subjects`; бюджет **320**, факт **55** (home 0, tests-hub 10, questions 21, test-prep 18, layout 3, subjects 3) — запас 5,8×.
- **Заголовки:** проверяет только `HomeWidgets.tsx` (`section-title`) и `tests-hub/catalog/TestsPageHero.tsx` (`page-title`). Фактически `page-title` — 75 файлов / 96 вхождений, `section-title` — 13 / 19.
- **Храповик У-172 по всему `src`:** 2760 классов при baseline **4076** (запас +1316, +47%); hex 276/276 и rgb 40/40 — ровно на пределе. Считает комментарии; смотрит только `.ts/.tsx`, `globals.css` и прочие `.css` вне гейта; нет пер-файловой блокировки — новый файл можно добавлять, пока общий счёт ≤ baseline.

Смежные тесты:
- `theme-tokens.test.mjs` (2): `bg-background`/`bg-card` в `tailwind.config.ts` — только `var(--…)`; тёмные темы задают `--background/--card/--text`.
- `theme-contrast.test.mjs` (20): считает контраст пар по токенам всех тем (AA для `--muted`, статусных троек, сайдбара, `--on-primary-soft`, сплошных кнопок, `text-white` на бренде, селектов, подписей графиков); мержит `aero-glass` с базой; запрещает светлые литералы в затронутых компонентах/страницах.
- `status-tokens.test.mjs` (1): нет сырых `text|bg|border-(emerald|rose|amber)-N` (градиенты/ring разрешены).
- `dark-theme-surfaces.test.mjs` (4): светлые подложки и inline-литералы в `src/app` + `src/components` — только по baseline-спискам с причинами (У-174).
- `src/components/home/__tests__/wave56-ui-low.test.tsx` (2): `opacity-75` в `TodaySummary` и 3 CSS-строки `.cl-card/.cl-panel/.cl-sunk` для стеклянных тем + `@supports`-фолбэк.
- CSS-инварианты: `pwa-app-shell-css` (3), `mobile-tap-floor` (4), `nav-safe-area`, `modal-backdrop-css` (2), `ui-modal-motion` (3), `print-styles`.
- **Не проверяется:** применение `.cl-*` в разметке, поведение `.cl-btn*`/`.cl-link`/`.cl-eyebrow`, производные токены (в `test/` 0 упоминаний `hairline`), blur `.cl-*` в `aero-glass`, синхронность `DESIGN_SYSTEM.md` с CSS, счётчики токенов.

## 5. Насколько «новый дизайн» волны 54 распространён на сайт

- 15 файлов волны 54 = `globals.css` + 12 компонентов `components/home` + `app/page.tsx` + `components/tests/hub/ContinueCard.tsx` (плюс wave56-тест — 16-й файл с упоминанием классов).
- 143 страницы `src/app` (184 исходника): `.cl-*` есть только в `app/page.tsx` (главная, 2 `cl-link`). Остальные 142 страницы `.cl-*` не используют; исключение — хаб тестов, куда `ContinueCard` приходит через `components/tests/TestsHub.tsx` (`app/tests/page.tsx`, `app/subjects/[id]/tests/page.tsx`).
- Производные токены вне `globals.css` используются только в 7 файлах `components/home` (`--hairline` — 6 файлов/13, `--surface-sunk` — 4/7, `--primary-line` — 6/10, `--track` — 1/1, `--surface-raised` — 0); в остальном сайте их нет.
- Итог: «Clinical clarity» — локальный остров главной (1,06% исходников), а не система сайта.

## 6. Итоговая таблица

| Область | файлов | `.cl-*` есть | hardcoded палитра | Статус Clinical clarity |
|---|---:|---|---|---|
| `src/components/home` | 14 | да — 12 файлов / 83 | 0 / 0 | **есть** |
| `src/components/tests` + `tests-hub` | 28 | да — 1 файл / 4 | 15 файлов / 158 | **частично** |
| `src/components/subjects` | 47 | нет | 7 файлов / 10 (У-172: 3/3) | **частично** |
| `src/components/practice` | 6 | нет | 4 файла / 97 (У-172: 4/84) | **нет** |
| `src/components/study` | 45 | нет | 13 файлов / 68 (У-172: 10/60) | **частично** |
| `src/components/teacher` | 17 | нет | 4 файла / 8 (У-172: 2/5) | **частично** |
| `src/components/admin` | 104 | нет | 28 файлов / 73 (У-172: 15/21) | **частично** |
| `src/components/library` (+ `app/library/page.tsx`) | 13 | нет | 2 файла / 10 + 2 класса в page | **частично** |
| `src/components/layout` | 11 | нет | 6 файлов / 19 (У-172: 4/6) | **частично** |
| `src/components/ai` | 3 | нет | 0 / 0 | **частично** |
| `src/app/today` | 1 | нет | 0 / 0 | **частично** |
| `src/app` (143 `page.tsx` всего) | 183 | да — 1 файл / 2 | 87 файлов / 622 (У-172: 85/582) | **нет** |
| `src/lib` + `modules` + `shared` + прочие | 853 | нет | 240 файлов / 2811 (У-172: 195/1927) | **нет** |
| **Итого `src`** | **1324** | **14 файлов / 89** | **406 / 3876 (У-172: 329 / 3076)** | — |

Критерии: «есть» — `.cl-*` в большинстве файлов, сырой палитры нет; «частично» — преимущественно токены темы, но `.cl-*` нет/точечно; «нет» — заметная сырая палитра (≥50 вхождений или массовые файлы).

## 7. 10 приоритетных разрывов

1. **`DESIGN_SYSTEM.md` — снимок 18.12, а не источник истины.** 46 токенов в таблице против 63; 17 токенов и 9 `.cl-*` не описаны; 139 страниц против 143; счётчики тем 47/45/…/26 против 57/55/…/36. Агент, читающий документ, не знает ни `--hairline/--surface-*/--track/--primary-line`, ни `.cl-*`.
2. **`.cl-*` — остров.** 14 боевых файлов из 1324 (1,06%), 12 из 14 — `components/home`; в subjects/practice/study/teacher/admin/library/layout/ai — 0. На 142 из 143 страниц нового слоя нет.
3. **aero-glass и `.cl-*`:** `.cl-card/.cl-panel/.cl-sunk` не получают blur (основное правило 520–522 без aero; у aero свой blur только для `.card/.hero-banner`), хотя в `@supports`-фолбэке (1203) они есть. Тест wave56 этого не ловит.
4. **Два параллельных слоя кнопок:** старый `.btn-primary/.btn-secondary/.btn-pill/.btn-danger` (177/88/8/4 файлов; 273/173/11/6 вхождений) и новый `.cl-btn*` (23 вхождения в 10 файлах, только home). `components/ui/Button.tsx` использует `btn-*`, а не `cl-btn*`; консолидации нет.
5. **Новый слой почти не охраняется тестами.** `wave56-ui-low.test.tsx` проверяет 3 CSS-строки и `opacity-75`; нет тестов на `.cl-btn/.cl-link/.cl-eyebrow`, на производные токены (0 упоминаний `hairline` в `test/`), на aero и на применение `.cl-*` вне home.
6. **Храповики протухли.** У-172: baseline 4076 классов при факте 2760 (запас +1316); hex 276/276 и rgb 40/40 — на пределе. 6-раздельный храповик: бюджет 320 при факте 55. При этом У-172 не смотрит `.css` и считает комментарии.
7. **Сырая палитра — всё ещё основа.** 329 файлов (2760 классов, 276 hex, 40 rgb/hsl); с white — 406 файлов. Основные очаги: `components` вне списка (1789 классов / 162 файла), `src/app` (556), `modules` (87), `shared` (51), lectures (304 + 38 hex + 7 rgb), trainers (526), university (290).
8. **`bg-white`/`text-white` вне храповика.** 505 `bg-white` в 169 файлах, 270 `text-white` в 139; 77 файлов содержат только их. Часть — легитимный `text-white` на `--primary`, но слой держится на `.dark :where(...)`-перекраске и отдельном aero-наборе, без общего контракта.
9. **Оболочка не переведена.** `components/layout` — 11 файлов, 0 `.cl-*`: `Sidebar.tsx` (9 `bg-white/10`), `TopBar.tsx` (2 `bg-white` + hex), `AppShell/MobileNav` (`bg-slate-900/40`), `Breadcrumbs.tsx` (1 класс). Каркас задаёт вид всех 143 страниц, но остаётся на старых утилитах.
10. **Примитивы и заголовки не унифицированы.** `page-title` — 75 файлов/96 против `section-title` — 13/19, а тест проверяет только 2 файла. `ui/Button`, `ui/Badge`, `ui/Field` не используют `.cl-*` (`.badge-*`, `.btn-*`, inline `var()`). Производные токены вне CSS — только в 7 home-файлах; `--surface-raised` — 0 вне `globals.css`.

## 8. Рекомендация: следующий визуальный пакет

**Начать с `/library` — самый дешёвый и безопасный раздел после home.**
Почему: 12 компонентов + 1 страница; сырая палитра только в 2 файлах (`UserFiles.tsx` — 7 классов, `app/library/page.tsx` — 2 класса), `LibraryBrowser.tsx` — 0 сырых классов (только `text-white` на `--primary`); компоненты уже на `var(--…)` (53/68/38/15/13 ссылок); `.cl-*` — 0; изолированный маршрут, низкая цена ошибки.

Конкретные файлы:
- `src/app/library/page.tsx` — `text-indigo-600` → `.cl-eyebrow`, `text-slate-500` → `text-[var(--muted)]`.
- `src/components/library/UserFiles.tsx` — `bg-slate-50` → `.cl-sunk`/`--surface-sunk`; `border-red-200 bg-red-50 text-red-700` и `hover:border-red-300 hover:text-red-600` → `--status-critical-*`.
- `src/components/library/LibraryBrowser.tsx`, `GroupLibraryPanel.tsx`, `GroupLibraryMaterialCard.tsx`, `GroupLibraryUploadForm.tsx`, `LibraryPreviewBadge.tsx`, `MaterialAccessControls.tsx`, `MaterialShareControls.tsx`, `MaterialIdListEditor.tsx`, `GroupLibraryMaterialAccess.tsx` — надеть `.cl-card/.cl-panel/.cl-sunk/.cl-btn/.cl-link/.cl-eyebrow` на существующие `rounded-2xl border bg-[var(--card)]`.
- До пакета: перегенерировать `DESIGN_SYSTEM.md`; добавить `aero-glass :is(.cl-card, .cl-panel, .cl-sunk)` в blur-правило 520–522; добавить тест на `.cl-*` (наличие в разметке, `.cl-btn`/`.cl-link`, производные токены, aero); опустить baseline У-172 до фактических 2760/276/40 и бюджет 6 разделов до 55.

Второй по очереди — `/subjects` (47 файлов, всего 3 сырых класса + 7 white): `ChemPlan.tsx`, `MaterialReader.tsx`, `SubjectPortalPanels.tsx`, `MaterialsTab.tsx`, `SubjectAssignments.tsx`, `TicketGenerator.tsx`, `TabFallback.tsx`. Третий — хаб тестов (ядро продукта): `components/tests/TestsHub.tsx` (42), `TestsHubFullBanks.tsx` (18), `SocraticHints.tsx` (12), `hub/BankRow.tsx` (10), `tests-hub/bank/BankHeader.tsx` (5), `tests-hub/catalog/TestsPageHero.tsx` (6 `bg-white`).

## 9. Ограничения

- Git/npm/тесты/прод не запускались (запрет задачи); «статус тестов» — статический разбор их кода и текущих чисел, а не результат прогона.
- Числа — на момент чтения дерева; `docs/design/DESIGN_SYSTEM.md` и `src/app/globals.css` могли измениться параллельно.
- `src/components/home/**` и `workers/api/**` не редактировались; изменён только этот отчёт.
