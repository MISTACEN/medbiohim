# Дизайн-система MEDBIOHIM

Сгенерировано 2026-12-18 из `src/app/globals.css` (разбор токенов, 7 тем, 139 страниц
в `src/app`). Актуализировано 2026-12-26: 143 страницы `src/app/**/page.tsx`, 63
уникальных токена (57/55/55/55/55/55/36 по темам), добавлен §4 — слой `.cl-*` и
производные токены волны 54. Это источник для UI-агентов: токены и правила, а не
вкусовые рекомендации. Если `globals.css` изменился — файл надо перегенерировать,
а не править руками (генератора пока нет — обновляет агент, подтверждая числа разбором).

## 1. Темы (7)

Тема задаётся на `html[data-theme]`; `:root` и `classic-light` — одна и та же таблица.

| Тема | `--background` | `--card` | `--text` | `--muted` | Токенов |
|---|---|---|---|---|---:|
| `classic-light` | #f9fafb | #ffffff | #0f172a | #5f6e83 | 57 |
| `classic-dark` | #0b1220 | #111827 | #e5e7eb | #9aa9bc | 55 |
| `midnight` | #0f0a1a | #1a1430 | #ede9fe | #a5b4fc | 55 |
| `aurora-glass` | #eafaff | rgba(255, 255, 255, 0.74) | #102b4a | #607286 | 55 |
| `medical-glass` | #eff7ff | rgba(255, 255, 255, 0.83) | #10294a | #617285 | 55 |
| `crystal-glass` | #f3fbff | rgba(255, 255, 255, 0.9) | #112b49 | #637488 | 55 |
| `aero-glass` | #eaf7ff | rgba(255,255,255,.78) | #102b4a | #5f7284 | 36 |

`aero-glass` — экспериментальная (36 токенов, часть берёт наследованием из `:root`).
Счётчики — 2026-12-26, разбор блоков `globals.css`; всего 63 уникальных токена.

## 2. Токены: classic-light / classic-dark

| Токен | classic-light | classic-dark |
|---|---|---|
| `--background` | #f9fafb | #0b1220 |
| `--card` | #ffffff | #111827 |
| `--text` | #0f172a | #e5e7eb |
| `--muted` | #5f6e83 | #9aa9bc |
| `--border` | rgba(15, 23, 42, 0.16) | rgba(255, 255, 255, 0.08) |
| `--input-border` | rgba(15, 23, 42, 0.55) | rgba(226, 232, 240, 0.5) |
| `--primary` | #2563eb | #3b82f6 |
| `--primary-soft` | #eff6ff | #1e3a5f |
| `--primary-solid` | #2563eb | #2563eb |
| `--primary-solid-hover` | #1d4ed8 | #1d4ed8 |
| `--primary-dark` | #1d4ed8 | #2563eb |
| `--on-primary` | #ffffff | #ffffff |
| `--on-primary-soft` | #1d4ed8 | #93c5fd |
| `--accent` | #3b82f6 | #60a5fa |
| `--accent-solid` | #1d4ed8 | #1d4ed8 |
| `--accent-solid-hover` | #1e3a8a | #1e3a8a |
| `--danger` | #ef4444 | #f87171 |
| `--danger-solid` | #be123c | — |
| `--success` | #10b981 | #34d399 |
| `--warning` | #f59e0b | #fbbf24 |
| `--hero-from` | #eff6ff | #0f172a |
| `--hero-to` | #f8fafc | #111827 |
| `--glass-shadow` | 0 10px 35px rgba(15, 23, 42, 0.08) | 0 14px 40px rgba(0, 0, 0, 0.25) |
| `--body-art` | none | none |
| `--sidebar` | #0f172a | #020617 |
| `--sidebar-active` | #2563eb | #2563eb |
| `--sidebar-text` | #e2e8f0 | #e2e8f0 |
| `--status-critical-bg` | #fff1f2 | rgba(248, 113, 113, 0.12) |
| `--status-critical-border` | rgba(190, 18, 60, 0.3) | rgba(248, 113, 113, 0.35) |
| `--status-critical-fg` | #be123c | #f87171 |
| `--status-warn-bg` | #fffbeb | rgba(251, 191, 36, 0.12) |
| `--status-warn-border` | rgba(146, 64, 14, 0.3) | rgba(251, 191, 36, 0.35) |
| `--status-warn-fg` | #92400e | #fbbf24 |
| `--status-ok-bg` | #ecfdf5 | rgba(52, 211, 153, 0.12) |
| `--status-ok-border` | rgba(4, 120, 87, 0.3) | rgba(52, 211, 153, 0.35) |
| `--status-ok-fg` | #047857 | #34d399 |
| `--status-info-bg` | #eff6ff | rgba(147, 197, 253, 0.12) |
| `--status-info-border` | rgba(29, 78, 216, 0.3) | rgba(147, 197, 253, 0.35) |
| `--status-info-fg` | #1d4ed8 | #93c5fd |
| `--status-pending-bg` | #f5f3ff | rgba(196, 181, 253, 0.12) |
| `--status-pending-border` | rgba(109, 40, 217, 0.3) | rgba(196, 181, 253, 0.35) |
| `--status-pending-fg` | #6d28d9 | #c4b5fd |
| `--status-neutral-bg` | #f1f5f9 | rgba(203, 213, 225, 0.12) |
| `--status-neutral-border` | rgba(71, 85, 105, 0.3) | rgba(203, 213, 225, 0.35) |
| `--status-neutral-fg` | #475569 | #cbd5e1 |
| `--status-solid-ink` | #ffffff | #0b1220 |

## 3. Жёсткие правила (проверяются тестами)

1. **Никаких литералов в `tailwind.config.ts`** — `background`/`card` → `var(--background)`/`var(--card)`.
2. **`--muted` ≥ 4.5:1 к `--background`** своей темы (`test/theme-contrast.test.mjs`).
3. **`--primary` и `--primary-soft` — заливки, не цвет текста.** Текст на мягком акценте —
   `--on-primary-soft`, белый текст на сплошной заливке — `--primary-solid`, мелкая подпись —
   `--muted` или `--text`. `--primary-solid-hover` — ховер.
4. **Светлый литерал на активной карточке** (`bg-indigo-50` и т.п.) — дефект тёмной темы;
   `--primary-soft`/`--card` + `color-mix` (`test/dark-theme-surfaces.test.mjs`).
5. **Сырые статусные цвета (`text|bg|border-(emerald|rose|amber)-<цифра>`) валят
   `test/status-tokens.test.mjs`.** Статусы — только `--status-*-fg/bg/border`; декоративные
   `from-/via-/to-/ring-` гейт пропускает.
6. **Сброс палитровых утилит** живёт одним слоем в `globals.css` (`.dark :where(...)`) —
   `:where()` держит специфичность 0,1,1, ховеры 0,2,0 перекрывают без `!important`;
   для `dark:`-утилит отдельные правила.
7. **Нижнее меню:** `--bottom-nav-height: calc(62px + max(8px, env(safe-area-inset-bottom)))`
   (числа дублируются в `src/lib/bottomNav.ts`). Контент — `.page-above-nav`, главный ряд
   кнопок — `.cta-above-nav` (sticky над меню). Липким держать только актуальный ряд.
8. **Правка CSS считается сделанной только после замера в живом браузере**:
   `getComputedStyle` + `getBoundingClientRect` при 2–3 `scrollY` (тест читает текст файла,
   а не layout).
9. **LaTeX запрещён** — формулы юникод-подстрочными, структуры чипами `[chem:SMILES|Название]`,
   эффекты `{{eff:key}}`.
10. **Глобальные правила печати/скрытия — в обычный `.css`**, не в `.module.css`
    (`next build` падает `Selector … is not pure`).
11. **Новая хардкод-палитра запрещена (У-172).** Сырые классы Tailwind (`bg-blue-500`,
    `text-slate-700`…) и цветовые литералы (`#fff`, `rgb()`, `hsl()`) в `src/**` — только
    уменьшать: храповик `test/design-contract.test.mjs` → «хардкод-палитра во всём src не
    растёт (У-172)» (baseline 4076 классов / 276 hex / 40 rgb|hsl на 20.12.2026; счёт
    считается по тексту файлов, включая комментарии). ESLint (`eslint.config.mjs`,
    `medbiohim/no-raw-palette-class` и `medbiohim/no-color-literal`, уровень `warn`)
    показывает каждое вхождение в редакторе и в логе `npm run lint`; ошибок он не даёт,
    жёсткий гейт — тест.
12. **Светлые подложки в `src/app` и `src/components` (У-174).** Литеральный
    `bg-<цвет>-50/100/200` без `dark:`-пары и не перекрашенный слоем `.dark :where(...)`
    из `globals.css` — дефект тёмной темы. `test/dark-theme-surfaces.test.mjs` держит
    список файлов-исключений с причиной (`LIGHT_SURFACE_BASELINE`, счёт-храповик) и
    `INLINE_COLOR_BASELINE` для hex/rgb в `style={{…}}`: новый файл в список не попадёт —
    сначала токены (`--status-*-bg/fg`, `--primary-soft`, `--surface*`).

## 4. Clinical clarity — слой `.cl-*` и производные токены (волна 54+)

Определены в `src/app/globals.css` (`@layer components`, с ~1602). Начало переноса на
разделы — волна 60: `/library` (`src/components/library/**`, `src/app/library/page.tsx`).
Остальной сайт ещё на старых утилитах — переносить по разделам, не глобально.

| Класс | Что это | Геометрия |
|---|---|---|
| `.cl-card` | поверхность-карточка: `--card`, граница `--hairline` | радиус 1rem (16) |
| `.cl-panel` | акцентная панель: `--surface-raised`, граница `--primary-line` | 1rem |
| `.cl-sunk` | утопленный блок: `--surface-sunk`, граница `--hairline` | 0.75rem (12) |
| `.cl-btn` + `.cl-btn-primary`, `.cl-btn-secondary`, `.cl-btn-quiet` | действие | min-height 44px, 12px |
| `.cl-link` | текстовая ссылка-действие (тап 44px, `--on-primary-soft`) | — |
| `.cl-eyebrow` | метка-надзаголовок блока (строчная, `--muted`, 12px/600) | — |

Производные токены (`:root` + 6 тем явно; `aero-glass` наследует через `:root`):

| Токен | Значение |
|---|---|
| `--hairline` / `--hairline-strong` | `--text` 12% / 24% |
| `--surface-sunk` / `--surface-raised` | `--background` 60% + `--card` / `--card` 88% + `--primary-soft` |
| `--track` | `--text` 12% |
| `--primary-line` | `--primary` 38% |

Стеклянные темы: `aurora-glass`, `medical-glass`, `crystal-glass` и `aero-glass` дают
`.cl-card/.cl-panel/.cl-sunk` `backdrop-filter` (у `aero-glass` — свой набор 691–695).
Тест: `test/clinical-clarity.test.mjs` (классы определены, aero-blur, `/library` без
сырой палитры и на `.cl-card`, документ знает `.cl-*` и `--hairline`).

## 5. Где смотреть дальше

- Общие компоненты: `docs/architecture/SHARED-COMPONENT-REGISTRY.md`, `docs/architecture/registry/components.json`.
- Макеты: `docs/design/STITCH-SCREENS.md` + `stitch-*.png`.
- Карта страниц: `docs/design/PAGE_SPECIFICATIONS.md`, `PROJECT-MAP.md`.
- Чек-лист приёмки: `docs/design/DESIGN_CHECKLIST.md`.
