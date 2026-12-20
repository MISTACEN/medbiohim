# Codemod палитры — аудит У-173 (20.12.2026)

Связано: ESLint `medbiohim/no-raw-palette-class` (У-172, `eslint.config.mjs`, warn), храповик `test/design-contract.test.mjs` (4076 классов / 276 hex / 40 rgb|hsl; расчёт 20.12.2026). Метод: `scripts/codemod-palette.mjs` (--dry по умолчанию; --apply не запускался).

## Проверка

```
node --check scripts/codemod-palette.mjs   # OK (exit 0)
node scripts/codemod-palette.mjs --dry     # вывод ниже
```

`--dry`-вывод (2026-12-20):

```
Файлов просканировано: 1269 | файлов с попаданиями: 402
Классов-палитры: 4076 (уникальных имён: 277) | hex: 276 | rgb/hsl: 40
Предлагается авто-замену: 2424 | manual-review: 1652 | динамических строк: 91
```

Счётчики совпадают с храповиком теста в точности (4076 / 276 / 40). **Расхождение с брифом**: `pack-121.md` цитирует базовый показатель wave2 pack-06 — 332 имени / 4825 вхождений / 413 файлов. Текущие счётчики 277 / 4076 / 402: база снизилась (компоненты перенесены на токены), 332 имени — устарело. Скриптом пересчитано, без авто-применения.

JSON-отчёт (полные per-file вхождения, 4076 строк): `scratch/palette-codemod-2026-12-20.report.json`.

## Топ-20 классов и замены (дупли автоматической части помечены [proposed])

| # | Класс | Вхождений | Предлагаемая замена | Статус |
|---|-------|-----------|--------------------|--------|
| 1 | text-slate-500 | 569 | text-[var(--muted)] | proposed |
| 2 | text-slate-600 | 304 | text-[var(--muted)] | proposed |
| 3 | text-slate-400 | 255 | text-[var(--muted)] | proposed |
| 4 | text-slate-900 | 199 | text-[var(--text)] | proposed |
| 5 | text-slate-700 | 193 | text-[var(--text)] | proposed |
| 6 | text-indigo-600 | 185 | text-[var(--primary)] | manual-review |
| 7 | border-slate-200 | 163 | border-[var(--border)] | proposed |
| 8 | bg-slate-100 | 145 | bg-[var(--surface-muted)] | proposed |
| 9 | bg-slate-50 | 137 | bg-[var(--surface-muted)] | proposed |
| 10 | text-indigo-700 | 133 | text-[var(--primary)] | manual-review |
| 11 | bg-indigo-50 | 130 | bg-[var(--primary-soft)] | manual-review |
| 12 | bg-indigo-600 | 96 | bg-[var(--primary-soft)] (к solid? — manual) | manual-review |
| 13 | text-slate-800 | 78 | text-[var(--text)] | proposed |
| 14 | hover:bg-slate-50 | 72 | hover:bg-[var(--surface-muted)] | proposed |
| 15 | hover:border-indigo-300 | 69 | — | manual-review |
| 16 | border-indigo-200 | 49 | — | manual-review |
| 17 | text-indigo-500 | 49 | text-[var(--primary)] | manual-review |
| 18 | text-indigo-800 | 46 | text-[var(--primary)] | manual-review |
| 19 | dark:bg-slate-900 | 41 | dark:bg-[var(--card)] | manual-review |
| 20 | border-indigo-100 | 36 | — | manual-review |

Полный перечень по файлам (топ-15): PhysiologyPractice.tsx (131), LeukocyteDifferentialTrainer.tsx (107), AttestationRunner.tsx (82), HomeWidgets.tsx (75), LectureRenderer.tsx (69, +11 hex/+7 rgb), HistologyAtlas.tsx (65), SchedulePanel.tsx (63), MatchingTrainer.tsx (62), AdminDatabaseConsole.tsx (61), HomeHero.tsx (52), RichLectureEditor.tsx (44), HistologyMaterials.tsx (44), TodaySummary.tsx (42), TestsHub.tsx (42), TrainerCardEditor.tsx (41).

## Риски: что нельзя менять автоматически

1. **Динамические строки** — 91 вхождение внутри строк с шаблонными литералами (`${...}`): `className={`... ${x ? 'bg-indigo-500' : '...'}`}`, условные классы, карты состояний. Автозамена ломает порядок/семантику и может не сработать на части мест. **Не трогать автоматически** — только по файлу, с ручной проверкой.
2. **opacity-модификаторы** (`/50`, `/10`…) — `bg-[var(--surface-muted)]/50` — строится по var() плохо; не авто-замена.
3. **Градиенты** (`from-`/`via-`/`to-`) — нужны токены `--hero-from`/`--hero-to`, а не generic bg-* замены.
4. **Статус-тона** (emerald/amber/rose/red/green) — автозамена на `--status-*-fg/bg` корректна только если цвет семантически именно статус; иначе нужен ревью (69+ вхождений в top-20 без замены).
5. **Семантика текста vs фона**: нейтральные тёмные оттенки (>=700) → `--text`, остальные → `--muted`. Для фонов <300 → `--surface-muted`. Остальные тона — ручная проверка.
6. **Сами tailwind.config.ts / globals.css не трогать**. Токены уже определены; `--primary` в theme.config (#6366F1) отличается от `--primary` в globals.css (#2563eb) — это отдельная проблема (см. docs/archive/TECH-AUDIT-PLAN), не решается кодом.
7. Предложение `suggest()` для `bg-indigo-600` → `bg-[var(--primary-soft)]` **неверно** по семантике (кнопка залита сплошным primary, не мягким тоном) — ручной ревью: `bg-[var(--primary-solid)]` или `bg-[var(--primary)]`. В отчёте отмечено комментарием к manual-review.

## План по волнам

- **Волна A (30–40 мин)**: `proposed` (~2424 вхождений) по 6 переведённых подкаталогов, уже покрытых храповиком: home, tests-hub, questions, test-prep, layout, subjects. Точечные правки + `node --test test/design-contract.test.mjs` после волны. План не командный — вручную.
- **Волна B**: `manual-review` доменных цветов (`text-indigo-*`, `bg-indigo-*`): проверить, совпадает ли семантика с `--primary`/`--primary-solid`, заменить на семантические токены. Группа ~400–450 вхождений.
- **Волна C**: динамические строки (91 вхождение) и градиенты + opacity — вручную по файлу.
- **Не трогать**: CSS-файлы, `tailwind.config.ts`, `globals.css` (только токены).

## Чего не проверено

- Не запускался `--apply` (по брифу).
- Не запускался `npm test`/`vitest` — только точечная проверка скрипта (`node --check` + `--dry`).
- Распознавание «динамических» строк основано на `${` в строке — не полное парсинг-решение; возможны ложные срабатывания/пропуски.

## Результат

`node --check scripts/codemod-palette.mjs` — OK. `node scripts/codemod-palette.mjs --dry` — работает (вывод выше). Ни один файл `src/` не изменён.
