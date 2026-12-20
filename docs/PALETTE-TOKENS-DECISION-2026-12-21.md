# PALETTE-TOKENS-DECISION — дизайн-решение по (б) из PALETTE-MANUAL-REVIEW: рамки primary, статусные тона, тёмная кнопка (R4–R7 + R8) (pack-234, волна 23)

Дата: 21.12.2026. Репозиторий: `medbiohim-main`, `HEAD` = `f6514b9fab8a0ccefe3fa0437750c46667791407`. В рабочем дереве на старте и в ходе работы были чужие незакоммиченные правки (десятки файлов `data/**`, `scripts/**`, `src/**` — работа других детей волны 23, в т.ч. `PreparationSubmissions.tsx`); их не трогал.

**Только отчёт: изменён один файл — `docs/PALETTE-TOKENS-DECISION-2026-12-21.md`. `src/**`, `scripts/**`, `globals.css`, `package.json`, тесты не менялись; `--apply` не запускался; коммитов нет.** Новые токены описаны готовыми строками для `globals.css` (§3), но не добавлены: по брифу «лучше сначала отчёт», добавление токенов и правка `codemod-palette.mjs` — следующему пакету.

## 0. Сверка с брифом

| Подгруппа (б) | Бриф | Факт (разбор приложения отчёта волны 19) |
|---|---|---|
| рамки primary `border-{indigo,sky}-*` | 69 (включая 2 статусные) | **67** primary (51 мягких 100–300 + 16 сильных 400–600) + **2** статусные (`border-red-200`, `border-l-red-500`) = 69 |
| статусные `text`/`bg` (red/green/orange) | 17 (+2 рамки) | **17** (см. §2, D2) — все подтверждены как статусы |
| `bg-red-600` | 1 | **1** — на `HEAD` был в `admin/PreparationSubmissions.tsx:206`; в текущем дереве уже `bg-[var(--danger-solid)] … text-[var(--on-primary)]` (замена R3 применена параллельной работой) |
| `bg-slate-900` / `hover:bg-slate-700` / `dark:bg-slate-900` | 8 | **8** (4 + 3 + 1) |
| `accent-indigo-600` | 1 | **1** |
| **Итого (б)** | **96** | **96** = 67 + 2 + 17 + 1 + 1 + 8 ✓ |

Живая сверка `node scripts/codemod-palette.mjs --dry --json …/wave23/pack-234-codemod.json` на текущем дереве: в четырёх зонах (`admin/teacher/physiology/portals`) осталось **122 manual-review = 95 из (б) + 27 из (в)**; 96-е вхождение (`bg-red-600`) уже заменено, поэтому в manual-review не попадает. Плюс 16 `proposed` (R1–R3, ещё не применены) — они не входят в это решение. Вхождения (в) (opacity 17, градиенты 6, ring 4 = 27) этим решением **не трогаются**.

## 1. Что уже есть в `src/app/globals.css`

| Токен | Значение (classic-light) | Роль | Подходит для (б)? |
|---|---|---|---|
| `--primary` | `#2563eb` | текст-акцент, фокус (`:focus-visible`, `.layout-option[data-active]`) | **да** — сильная рамка (D1) |
| `--primary-dark` | `#1d4ed8` | активная вкладка (текст) | нет |
| `--primary-soft` | `#eff6ff` | мягкая подсветка выбора | цель R1 для `bg-indigo-50/100` |
| `--primary-solid` / `--primary-solid-hover` | `#2563eb` / `#1d4ed8` | сплошная бренд-заливка под белым текстом | — (R2) |
| `--on-primary` / `--on-primary-soft` | `#ffffff` / `#1d4ed8` | текст на сплошном / на мягком | — |
| `--danger-solid` / `--danger-solid-hover` | `#be123c` / `#9f1239` | сплошная опасная кнопка | — (R3, `bg-red-600`) |
| `--status-{ok,warn,critical,info,neutral,pending}-{fg,bg,border}` | напр. `#be123c` / `#fff1f2` / `rgba(190,18,60,.3)` | статусные пары «текст + фон + рамка» | **да** — цели R4, R6 |
| `--status-info-border` | `rgba(29,78,216,.3)` | 10 использований в `src` | **нет** для рамок primary (D1) |
| `--warning` | `#f59e0b` | иконки/графики warn в тёмных темах | **нет** для текста: на карточке 2.15:1 в classic-light (D2) |
| `--border` / `--input-border` | `rgba(15,23,42,.16)` / `.55` | нейтральная рамка / рамка полей | — |
| `--surface-muted` | `#f1f5f9` | нейтральная подложка | — |
| `--sidebar*` | `#0f172a` … | меню | **нет**: это меню, не кнопка |

Чего в `globals.css` **нет** (и без чего R5/R8 не закрыть):
1. **рамки бренда** — ни `--primary-border`, ни пары к `--primary-soft`;
2. **тёмной («чернильной») сплошной кнопки** — ни фона, ни ховера, ни цвета подписи.

`--status-info-border` для рамок primary не годится: в тёмных темах он привязан к голубому info-тону (`rgba(147,197,253,.35)`), а `--primary` в `midnight` фиолетовый (`#6366f1`) — рамка у выбранной карточки с `bg-[var(--primary-soft)]` (`#312e81`) осталась бы голубой. Нужен токен, следующий за `--primary` каждой темы.

## 2. Решение

### D1. Рамки primary — два уровня, новый токен `--primary-border`

| Что | Токен | Почему |
|---|---|---|
| мягкая рамка: `border-{indigo,blue,sky}-{50,100,200,300}`, `hover:border-…-{100,200,300}` (кроме `focus:`) | **`--primary-border`** (новый) = `--primary` в альфе 0.30 (светлые) / 0.35 (тёмные) | пар к `bg-[var(--primary-soft)]`: выбранная вкладка/карточка/пункт, `role="status"`-note, hover-рамка. По весу совпадает с исходным `border-indigo-200` (1.55:1 против 1.54:1 на белом). Несёт декор: состояние дублируется фоном `--primary-soft` и текстом `--primary`/`--on-primary-soft` |
| сильная рамка: `border-{indigo,blue,sky}-{400..600}`, `hover:border-…-{400..600}` | **`--primary`** (существующий) | выбранный вариант, активная вкладка-кнопка (`border-indigo-600` рядом с `bg-indigo-600` → в classic-light совпадает с `--primary-solid`), обводка выбранного ответа |
| **любой `focus:border-…`** (300 и 400) | **`--primary`** | индикатор фокуса по WCAG 2.4.7/1.4.11 обязан быть ≥ 3:1. `--primary` на карточке даёт **3.32–5.17:1 во всех 7 темах** ✓ (см. §6), а `--primary-border` — 1.41–1.65:1 ✗. В двух местах (`attestations/model.ts:13`, `tests-hub/model.ts:156`) `focus:border-indigo-300` идёт в паре с `focus:ring-indigo-100` (ring остаётся вне правил) — если рамку сделать мягкой, фокус почти исчезнет |

Итог по R5: 49 мягких (`--primary-border`) + 7 сильных (`--primary`) + 11 `focus:` (`--primary`) = **67**.

### D2. Статусные тона — все 17 подтверждены, правило R4

Проверен контекст каждой строки (не только имя класса):
- ошибки/алерты: `PreparationSubmissions.tsx:152` (`role="alert"`), `TrainerCardEditor.tsx:374`, `MyLectures.tsx:215`, `TestImportUpload.tsx:66–71` («Ошибка загрузки», `XCircle`);
- успех/ошибка импорта: `TestImportReview.tsx:37–38` (`bg-green-50 text-green-700` : `bg-red-50 text-red-700`);
- hover-удаление иконки-корзины: `EmCaptionsBulk.tsx:277`, `TrainerCardEditor.tsx:531,570`;
- `text-orange-500`: `AdminDatabaseConsole.tsx:491` — иконка `Server` для MySQL в паре с `Database` в `text-[var(--primary)]`: это не декор, а маркер типа драйвера.

Замены:
- `bg-{red,rose}-50` → `bg-[var(--status-critical-bg)]`; `text-{red,rose}-{500,600,700}` (+`hover:`) → `text-[var(--status-critical-fg)]` (все оттенки на одну роль: 500 — иконка, 600/700 — текст ошибки);
- `bg-green-50` → `bg-[var(--status-ok-bg)]`; `text-green-700` → `text-[var(--status-ok-fg)]`;
- `text-orange-500` → `text-[var(--status-warn-fg)]` — **не** `var(--warning)`: `#f59e0b` на карточке даёт 2.15:1 в classic-light (1.88–2.00 в glass), это ниже даже 3:1 для нетекстовой иконки; `--status-warn-fg` даёт 6.98–10.63:1 во всех темах. **Попутно: в `statusMap` (`scripts/codemod-palette.mjs:56`) `orange: text → text-[var(--warning)]` ошибочен по той же причине — для text его стоит заменить на `--status-warn-fg` (bg/ring у orange уже верные).** Это правка скрипта, не входит в мой файл.

### D3. Статусные рамки — R6 делит по толщине/насыщенности

- `border-red-200` (`MyLectures.tsx:215`, danger-кнопка с `text-red-600`) → `border-[var(--status-critical-border)]`: 1px-обводка, 1.72:1 на карточке — как исходный `border-red-200` (1.50:1).
- `border-l-red-500` (`TestImportUpload.tsx:66`, `border-l-4` у карточки ошибки на `bg-red-50`) → `border-l-[var(--status-critical-fg)]`: полоса 4px — смысловой акцент, а не тонкая обводка; `--status-critical-border` (30% альфы) на `--status-critical-bg` дал бы 1.69:1 и визуально исчезла бы. Твёрдый `--status-critical-fg` (`#be123c`) на `--status-critical-bg` = 5.72:1 ✓ и совпадает с тоном заголовка «Ошибка загрузки» в той же карточке.

### D4. `accent-indigo-600` — R7

`accent-indigo-600` (`MatchingTrainer.tsx:220`, нативный чекбокс) → `accent-[var(--primary)]`. Галочка рисуется белой по `--primary`: 3.32–5.17:1 во всех темах ≥ 3:1 (нетекстовая проверка 1.4.11). `--primary-solid` дал бы чуть больше запаса, но для чекбокса достаточно 3:1, а `--primary` — тот же тон, что у текста и рамки рядом.

### D5. Тёмная кнопка — новые токены `--ink-solid` / `--ink-solid-hover` / `--on-ink`, правило R8

Что это: вторичные сплошные действия «Сбросить» (`ChemSdf.tsx:90`), «Новый вариант» (`LegacyMCTests.tsx:364`, `MatchingTrainer.tsx:142`), «Печать» (`VariantBuiltList.tsx:54`, `dyn`) — все `bg-slate-900 … text-white hover:bg-slate-700`. Роль — «чернильная» (инверсная) вторичная кнопка: не primary (рядом стоят настоящие primary-кнопки) и не `--sidebar` (это меню, в glass-темах это светлая полупрозрачная панель).

Почему нужен токен, а не «оставить»: в тёмных темах `#0f172a` на карточке даёт **1.01:1** (classic-dark `#111827`, midnight `#1a1430`) — заливки не видно, кнопка читается только по белой подписи; граница элемента управления по 1.4.11 не проходит 3:1. Решение: в светлых темах — текущий тёмный тон, в тёмных — инверсия (светлая заливка + тёмная подпись), по образцу ролей `--primary-solid`/`--on-primary`:

| Тема | `--ink-solid` | `--ink-solid-hover` | `--on-ink` | подпись на заливке | заливка/карточка | подпись на hover |
|---|---|---|---|---|---|---|
| classic-light | `#0f172a` | `#334155` | `#ffffff` | 17.85:1 | 17.85:1 | 10.35:1 |
| classic-dark | `#e5e7eb` | `#cbd5e1` | `#0b1220` | 15.12:1 | 14.33:1 | 12.61:1 |
| midnight | `#ede9fe` | `#ddd6fe` | `#0f0a1a` | 16.40:1 | 14.91:1 | 14.02:1 |
| aurora-glass | `#0f172a` | `#334155` | `#ffffff` | 17.85:1 | 17.59:1 | 10.35:1 |
| medical-glass | `#0f172a` | `#334155` | `#ffffff` | 17.85:1 | 17.65:1 | 10.35:1 |
| crystal-glass | `#0f172a` | `#334155` | `#ffffff` | 17.85:1 | 17.82:1 | 10.35:1 |
| aero-glass | `#0f172a` | `#334155` | `#ffffff` | 17.85:1 | 17.48:1 | 10.35:1 |

Все пары ≥ 7:1 (AAA для текста), граница кнопки ≥ 14:1. Имена — по образцу `--danger-solid` / `--on-primary`.

Сопутствующее:
- `text-white` в тех же `className` (4 места: `ChemSdf:90`, `LegacyMCTests:364`, `MatchingTrainer:142`, `VariantBuiltList:54`) → `text-[var(--on-ink)]`; одиночный `text-white` вне этих мест не трогать (как и в R2/R3).
- `dark:bg-slate-900` (`ArchiveLectures.tsx:122`, контейнер поиска `… border-[var(--border)] bg-white px-3 py-2 dark:bg-slate-900`): это не кнопка, а поверхность «чуть темнее карточки» в тёмной теме. Решение: **`bg-white dark:bg-slate-900` → `bg-[var(--background)]`** (снять `dark:`-вариант). В светлых темах `--background` — светлый тон темы вместо чистого белого, в тёмных — `#0b1220`/`#0f0a1a`/`#0f0a19`, ровно роль «на тон ниже карточки». Проверено по собранному CSS (`.next/static/css/58f8240f76ed55d3.css`): `dark\:bg-slate-900:is(.dark *)` имеет специфичность (0,2,0) и **перекрывает** `.dark :where(.bg-white)` (0,1,0), т.е. простое удаление `dark:bg-slate-900` дало бы в тёмной теме `--card` (слияние с карточкой) — поэтому нужен именно `bg-[var(--background)]`, а не удаление.

### Не трогаем из (б)
Ничего не оставлено «как есть»: все 96 получают токен. 27 из (в) (opacity/градиенты/ring) остаются вне решения, как и в волне 19.

## 3. Новые токены: готовые строки для `src/app/globals.css`

Не добавлены (только отчёт). Вставить в каждый блок темы; `--primary-border` — рядом с `--primary-soft`, `--ink-*` — рядом с `--danger-solid*`.

```css
/* classic-light (:root, html[data-theme="classic-light"]) — после --on-primary-soft / --danger-solid-hover */
  /* PALETTE-DECISION R5: мягкая бренд-рамка = --primary, 30% (35% в тёмных темах). */
  --primary-border: rgba(37, 99, 235, 0.30);
  /* PALETTE-DECISION R8: «чернильная» вторичная сплошная кнопка (бывшая bg-slate-900). */
  --ink-solid: #0f172a;
  --ink-solid-hover: #334155;
  --on-ink: #ffffff;

/* classic-dark */
  --primary-border: rgba(59, 130, 246, 0.35);
  --ink-solid: #e5e7eb;
  --ink-solid-hover: #cbd5e1;
  --on-ink: #0b1220;

/* midnight */
  --primary-border: rgba(99, 102, 241, 0.35);
  --ink-solid: #ede9fe;
  --ink-solid-hover: #ddd6fe;
  --on-ink: #0f0a1a;

/* aurora-glass */
  --primary-border: rgba(22, 140, 255, 0.30);
  --ink-solid: #0f172a;
  --ink-solid-hover: #334155;
  --on-ink: #ffffff;

/* medical-glass */
  --primary-border: rgba(43, 116, 232, 0.30);
  --ink-solid: #0f172a;
  --ink-solid-hover: #334155;
  --on-ink: #ffffff;

/* crystal-glass */
  --primary-border: rgba(25, 143, 231, 0.30);
  --ink-solid: #0f172a;
  --ink-solid-hover: #334155;
  --on-ink: #ffffff;

/* aero-glass */
  --primary-border: rgba(8, 127, 232, 0.30);
  --ink-solid: #0f172a;
  --ink-solid-hover: #334155;
  --on-ink: #ffffff;
```

Проверка после добавления (для следующего пакета): `node scripts/check-contrast.mjs` (новые токены он не считает — проверяет только `--status-*` и `--input-border`; прогон нужен, чтобы убедиться, что парсер тем не сломан и статусы по-прежнему 0 провалов) и `node --test test/design-contract.test.mjs` (храповик по `src/**`; `globals.css` в него не входит). Значения выше проверены скриптом §6.

Опционально (отдельным паком): в `check-contrast.mjs` добавить проверки `--on-ink` на `--ink-solid`/`--ink-solid-hover` ≥ 4.5 и `--primary` на `--card` ≥ 3.0 — тогда решение станет гейтом.

## 4. Правила R4–R8 для `scripts/codemod-palette.mjs`

Regex — в JS-синтаксисе (без именованных групп; `[1]` = варианты `hover:`/`focus:`/`dark:`/…, `[2]` = `!`). Применяются к извлечённому токену (после проверки `alpha`: всё с `/NN` остаётся manual-review). Порядок: **R2/R3 → R4 → R5 → R6 → R7 → R8 → существующие ветки (`statusMap`, нейтральные, fallback)**. R4 обязан идти раньше `if (isStatus && (isText || isBg))`; R8 — раньше ветки `if (isBg && isNeutral)` (иначе `bg-slate-900` уйдёт в `--card` как manual-review).

| # | Regex (JS) | Замена | Срабатываний |
|---|---|---|---|
| R4 | `^((?:[a-z][a-z-]*:)*)(!?)(text\|bg)-(red\|rose\|green\|emerald\|amber\|orange\|yellow)-(50\|[1-9]00)$` | `fam ∈ red\|rose → critical`, `green\|emerald → ok`, `amber\|orange\|yellow → warn`; `u=bg → {u}-[var(--status-{s}-bg)]`, `u=text → {u}-[var(--status-{s}-fg)]`; исключение `orange && u=text → text-[var(--status-warn-fg)]` | **17** (+ `bg-red-600`, который раньше забирает R3) |
| R5 | `^((?:[a-z][a-z-]*:)*)(!?)(border(?:-(?:t\|b\|l\|r\|x\|y))?)-(?:indigo\|blue\|sky)-(50\|[1-9]00)$` | `pre` содержит `focus:` → `{u}-[var(--primary)]`; иначе shade ≤ 300 → `{u}-[var(--primary-border)]`; shade ≥ 400 → `{u}-[var(--primary)]` | **67** (49 мягких + 7 сильных + 11 focus) |
| R6 | `^((?:[a-z][a-z-]*:)*)(!?)(border(?:-(?:t\|b\|l\|r\|x\|y))?)-(?:red\|rose)-(50\|[1-9]00)$` | shade ≤ 300 → `{u}-[var(--status-critical-border)]`; shade ≥ 400 → `{u}-[var(--status-critical-fg)]` | **2** |
| R7 | `^((?:[a-z][a-z-]*:)*)(!?)accent-indigo-600$` (обобщение: `accent-(?:indigo\|blue\|sky)-(?:[1-9]00)`) | `{pre}{bang}accent-[var(--primary)]` | **1** |
| R8a | `^((?:[a-z][a-z-]*:)*)(!?)bg-(?:slate\|gray\|zinc\|neutral\|stone)-(700\|800\|900)$`, **только** если в `pre` нет `dark:`, а в том же `className` есть отдельный токен `text-white` (`\btext-white\b(?!\/)`) | `hover:` + shade 700 → `{pre}{bang}bg-[var(--ink-solid-hover)]`; иначе → `{pre}{bang}bg-[var(--ink-solid)]` | **7** (4 + 3) |
| R8b | `^dark:!?bg-(?:slate\|gray\|zinc\|neutral\|stone)-(?:800\|900)$` | **не автоматизировать**: manual-review. Точечно (руками) `ArchiveLectures.tsx:122`: `bg-white … dark:bg-slate-900` → `bg-[var(--background)]` (снять `dark:`-вариант) | **1** (вручную) |

Примечания к внедрению:
- **Область R8a (проверено по всему `src`, `--dry`)**: `bg-slate-900` всего 23 (21 из них с `text-white` — те же «чернильные» кнопки/чипы/активные вкладки в трейнерах, `own-quiz`, `attestations`, `extension`, `questions`, `tests-hub`; без `text-white` — только `trainers/TrainerCardRunner.tsx:40` (подложка под изображение) и `trainers/TrainerCardPicker.tsx:53` (подпись `text-white/90` над препаратом) — они остаются manual-review: не кнопка); `hover:bg-slate-700` всего 6, все с `text-white` на `bg-slate-900`. Т.е. R8a с условием `text-white` безопасен и за пределами моих 4 зон.
- **Область R8b**: `dark:bg-slate-900` в `src` — **41 вхождение** (в 35 строках рядом `bg-white`, в 6 — многострочный `className` с `bg-slate-50`/`bg-white`): безусловная замена `dark:bg-slate-900 → bg-[var(--background)]` сломала бы светлую полярность (там первый класс даёт белый/`--surface-muted`), поэтому в правило она **не** входит — только вручную и только там, где поверхность должна быть `--background` в обеих полярностях (как `ArchiveLectures.tsx:122`). Остальные 40 — отдельное решение о «тёмной поверхности» (роль `dark:bg-slate-900`/`dark:bg-slate-800`), вне этого списка.
- **R3 важнее порядка**: `bg-red-600` уже обработан R3 (`scripts/codemod-palette.mjs:127–134`, `--danger-solid`) и в дереве заменён, поэтому в R4 он не попадёт (проверено `--dry`, §6).
- **Динамические строки**: среди 96 их 5 (`AdminNav.tsx:179`, `GroupsMembersSection.tsx:43`, `ToolsPanel.tsx:100`, `WorkshopQueue.tsx:46`, `VariantBuiltList.tsx:54`). Отчёт волны 19 рекомендует пропускать `hit.dynamic`; но во всех пяти `${…}` — в другом месте `className`, а сам палитровый токен — статичный литерал (`border-indigo-200`, `border-indigo-600`, `bg-slate-900`). Решение: их можно менять тем же правилом (подстановка только токена, не строки) либо оставить на ручную правку — это 5 строк, перечислены в §5 с пометкой `dyn`.
- **`text-white`** — точечно в тех же `className`, где был `bg-slate-900` (4 места), → `text-[var(--on-ink)]`. Отдельным правилом не трогать.
- **Не менять**: всё с `/NN`, `from-/via-/to-`, `ring-*`, `border-white`, `accent-*` до R7.
- Ожидаемый эффект в четырёх зонах после `--apply` R4–R8 (R1–R3 уже применены): manual-review 122 → **27** (только (в)).

### Сводка замен по правилам

**R4 — статусные пары (17)**

| Класс | Вхождений | Замена |
|---|---|---|
| `bg-red-50` | 4 | `bg-[var(--status-critical-bg)]` |
| `text-red-700` | 4 | `text-[var(--status-critical-fg)]` |
| `hover:text-red-600` | 3 | `hover:text-[var(--status-critical-fg)]` |
| `text-red-600` | 2 | `text-[var(--status-critical-fg)]` |
| `bg-green-50` | 1 | `bg-[var(--status-ok-bg)]` |
| `text-green-700` | 1 | `text-[var(--status-ok-fg)]` |
| `text-orange-500` | 1 | `text-[var(--status-warn-fg)]` |
| `text-red-500` | 1 | `text-[var(--status-critical-fg)]` |

**R5 — мягкие рамки primary (49)**

| Класс | Вхождений | Замена |
|---|---|---|
| `hover:border-indigo-300` | 19 | `hover:border-[var(--primary-border)]` |
| `border-indigo-200` | 17 | `border-[var(--primary-border)]` |
| `border-indigo-300` | 6 | `border-[var(--primary-border)]` |
| `border-indigo-100` | 3 | `border-[var(--primary-border)]` |
| `hover:border-indigo-200` | 3 | `hover:border-[var(--primary-border)]` |
| `border-sky-200` | 1 | `border-[var(--primary-border)]` |

**R5 — сильные рамки primary (7)**

| Класс | Вхождений | Замена |
|---|---|---|
| `border-indigo-600` | 3 | `border-[var(--primary)]` |
| `border-indigo-400` | 2 | `border-[var(--primary)]` |
| `border-indigo-500` | 1 | `border-[var(--primary)]` |
| `hover:border-indigo-400` | 1 | `hover:border-[var(--primary)]` |

**R5 — focus-рамки primary (11)**

| Класс | Вхождений | Замена |
|---|---|---|
| `focus:border-indigo-400` | 9 | `focus:border-[var(--primary)]` |
| `focus:border-indigo-300` | 2 | `focus:border-[var(--primary)]` |

**R6 — статусные рамки (2)**

| Класс | Вхождений | Замена |
|---|---|---|
| `border-l-red-500` | 1 | `border-l-[var(--status-critical-fg)]` |
| `border-red-200` | 1 | `border-[var(--status-critical-border)]` |

**R7 — accent (1)**

| Класс | Вхождений | Замена |
|---|---|---|
| `accent-indigo-600` | 1 | `accent-[var(--primary)]` |

**R8 — чернильная кнопка/поверхность (8)**

| Класс | Вхождений | Замена |
|---|---|---|
| `bg-slate-900` | 4 | `bg-[var(--ink-solid)]` |
| `hover:bg-slate-700` | 3 | `hover:bg-[var(--ink-solid-hover)]` |
| `dark:bg-slate-900` | 1 | `bg-[var(--background)]` |

**R3 — уже применено (1)**

| Класс | Вхождений | Замена |
|---|---|---|
| `bg-red-600` | 1 | `bg-[var(--danger-solid)]` |

## 5. Полный список 96 вхождений (по отчёту волны 19, построчно)

Формат: `строка: класс [dyn] → замена [правило]`. Все строки сверены с текущими файлами (кроме отмеченного `bg-red-600`).

**src/components/admin/AdminDatabaseConsole.tsx** (5)

- L488: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]
- L491: `text-orange-500` → `text-[var(--status-warn-fg)]` [R4]
- L543: `border-indigo-600` → `border-[var(--primary)]` [R5 (strong)]
- L552: `border-indigo-100` → `border-[var(--primary-border)]` [R5 (soft)]
- L689: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/AdminNav.tsx** (1)

- L179: `border-indigo-600` `dyn` → `border-[var(--primary)]` [R5 (strong)]

**src/components/admin/AdminSearch.tsx** (1)

- L183: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/admin/EmCaptionsBulk.tsx** (2)

- L277: `hover:text-red-600` → `hover:text-[var(--status-critical-fg)]` [R4]
- L287: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/ModerationHub.tsx** (3)

- L61: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]
- L72: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]
- L83: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/PreparationGuideEditor.tsx** (1)

- L196: `hover:border-indigo-200` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/PreparationSubmissions.tsx** (3)

- L152: `bg-red-50` → `bg-[var(--status-critical-bg)]` [R4]
- L152: `text-red-700` → `text-[var(--status-critical-fg)]` [R4]
- L206: `bg-red-600` → `bg-[var(--danger-solid)]` [R3 (уже)]

**src/components/admin/SrsImagesPanel.tsx** (1)

- L129: `hover:border-indigo-400` → `hover:border-[var(--primary)]` [R5 (strong)]

**src/components/admin/TrainerCardEditor.tsx** (7)

- L313: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L374: `bg-red-50` → `bg-[var(--status-critical-bg)]` [R4]
- L374: `text-red-700` → `text-[var(--status-critical-fg)]` [R4]
- L425: `hover:border-indigo-200` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L531: `hover:text-red-600` → `hover:text-[var(--status-critical-fg)]` [R4]
- L570: `hover:text-red-600` → `hover:text-[var(--status-critical-fg)]` [R4]
- L601: `hover:border-indigo-200` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/VariantBuiltList.tsx** (1)

- L54: `bg-slate-900` `dyn` → `bg-[var(--ink-solid)]` [R8]

**src/components/admin/attestations/AttestationEditorPanel.tsx** (2)

- L186: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L199: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/attestations/StageItemEditor.tsx** (1)

- L136: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/attestations/model.ts** (1)

- L13: `focus:border-indigo-300` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/admin/attestations/page.tsx** (1)

- L41: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/panels/AccessPanel.tsx** (1)

- L48: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/panels/GroupsMembersSection.tsx** (1)

- L43: `border-indigo-200` `dyn` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/panels/ModerationNotifications.tsx** (1)

- L20: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/panels/ToolsPanel.tsx** (1)

- L100: `border-indigo-600` `dyn` → `border-[var(--primary)]` [R5 (strong)]

**src/components/admin/panels/WorkshopQueue.tsx** (1)

- L46: `border-indigo-200` `dyn` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/panels/model.ts** (1)

- L189: `border-sky-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/tests-hub/AdminTestBuilder.tsx** (2)

- L37: `border-indigo-100` → `border-[var(--primary-border)]` [R5 (soft)]
- L78: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/admin/tests-hub/TestImportReview.tsx** (4)

- L37: `bg-green-50` → `bg-[var(--status-ok-bg)]` [R4]
- L37: `text-green-700` → `text-[var(--status-ok-fg)]` [R4]
- L38: `bg-red-50` → `bg-[var(--status-critical-bg)]` [R4]
- L38: `text-red-700` → `text-[var(--status-critical-fg)]` [R4]

**src/components/admin/tests-hub/TestImportUpload.tsx** (7)

- L32: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L32: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L66: `bg-red-50` → `bg-[var(--status-critical-bg)]` [R4]
- L66: `border-l-red-500` → `border-l-[var(--status-critical-fg)]` [R6]
- L68: `text-red-500` → `text-[var(--status-critical-fg)]` [R4]
- L70: `text-red-700` → `text-[var(--status-critical-fg)]` [R4]
- L71: `text-red-600` → `text-[var(--status-critical-fg)]` [R4]

**src/components/admin/tests-hub/model.ts** (1)

- L156: `focus:border-indigo-300` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/physiology/PhysiologyPractice.tsx** (12)

- L269: `border-indigo-100` → `border-[var(--primary-border)]` [R5 (soft)]
- L281: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L288: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L302: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L334: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L381: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L496: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L555: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L566: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L775: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L815: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L897: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/physiology/StudyItem.tsx** (1)

- L78: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/physiology/TestRunner.tsx** (2)

- L290: `border-indigo-500` → `border-[var(--primary)]` [R5 (strong)]
- L291: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/portals/ArchiveLectures.tsx** (1)

- L122: `dark:bg-slate-900` → `bg-[var(--background)]` [R8b, вручную]

**src/components/portals/ChemSdf.tsx** (3)

- L57: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L90: `bg-slate-900` → `bg-[var(--ink-solid)]` [R8]
- L90: `hover:bg-slate-700` → `hover:bg-[var(--ink-solid-hover)]` [R8]

**src/components/portals/HobaPortal.tsx** (1)

- L169: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/portals/LatinRecipes.tsx** (1)

- L61: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/portals/LegacyMCTests.tsx** (8)

- L250: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L267: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]
- L286: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L292: `border-indigo-400` → `border-[var(--primary)]` [R5 (strong)]
- L315: `border-indigo-300` → `border-[var(--primary-border)]` [R5 (soft)]
- L364: `bg-slate-900` → `bg-[var(--ink-solid)]` [R8]
- L364: `hover:bg-slate-700` → `hover:bg-[var(--ink-solid-hover)]` [R8]
- L383: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]

**src/components/portals/MatchingTrainer.tsx** (6)

- L103: `hover:border-indigo-300` → `hover:border-[var(--primary-border)]` [R5 (soft)]
- L109: `border-indigo-400` → `border-[var(--primary)]` [R5 (strong)]
- L142: `bg-slate-900` → `bg-[var(--ink-solid)]` [R8]
- L142: `hover:bg-slate-700` → `hover:bg-[var(--ink-solid-hover)]` [R8]
- L220: `accent-indigo-600` → `accent-[var(--primary)]` [R7]
- L403: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/teacher/CreateTest.tsx** (1)

- L110: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/teacher/MyLectures.tsx** (3)

- L157: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L215: `border-red-200` → `border-[var(--status-critical-border)]` [R6]
- L215: `text-red-600` → `text-[var(--status-critical-fg)]` [R4]

**src/components/teacher/MyQuestionBank.tsx** (3)

- L157: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]
- L257: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]
- L314: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]

**src/components/teacher/OpenAnswersReview.tsx** (1)

- L68: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/teacher/TestAssignments.tsx** (1)

- L238: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/teacher/preview/PreviewFinished.tsx** (1)

- L15: `border-indigo-200` → `border-[var(--primary-border)]` [R5 (soft)]

**src/components/teacher/preview/PreviewQuestionCard.tsx** (1)

- L88: `focus:border-indigo-400` → `focus:border-[var(--primary)]` [R5 (focus)]


## 6. Доказательства

```
$ git rev-parse HEAD
f6514b9fab8a0ccefe3fa0437750c46667791407
$ git status --short | wc -l     # чужие правки других детей волны 23, не трогал
(десятки M в data/**, scripts/**, src/**; среди них src/components/admin/PreparationSubmissions.tsx)
$ node scripts/codemod-palette.mjs --dry --json .../wave23/pack-234-codemod.json
=== codemod-palette (У-173) — --dry ===
Файлов просканировано: 1271 | файлов с попаданиями: 361
Классов-палитры: 3121 (уникальных имён: 260) | hex: 276 | rgb/hsl: 40
Предлагается авто-замену: 2362 | manual-review: 759 | динамических строк: 62
JSON-отчёт записан: .../wave23/pack-234-codemod.json
# разбор JSON по зонам admin/teacher/physiology/portals:
manual-review в 4 зонах: 122  (95 из (б) + 27 из (в)); proposed: 16
# проверка области R8 по всему src (JSON):
bg-slate-900: 23 (с text-white 21, без — TrainerCardRunner.tsx:40, TrainerCardPicker.tsx:53)
hover:bg-slate-700: 6 (все с text-white); dark:bg-slate-900: 41 (в 35 строках рядом bg-white)
$ node scripts/check-contrast.mjs | tail -4
[crystal-glass] pending: 6.48:1 ✓
[crystal-glass] input-border: 4.00:1 ✓

Тем проверено: 6; провалов: 0
$ node --test test/design-contract.test.mjs | tail -9
✔ радиусы: только 2xl (карточка), xl (контрол), full (чип)
✔ сырая палитра в переведённых разделах не растёт (храповик)
✔ заголовки блоков идут через .section-title
✔ хардкод-палитра во всём src не растёт (У-172)
ℹ tests 4
ℹ pass 4
ℹ fail 0
```

Контраст предложенных токенов (скрипт `…/wave23/pack-234-contrast.mjs`, WCAG-формула как в `check-contrast.mjs`, фон карточки смешан с фоном темы; `--primary-border` — альфа-смесь с карточкой):

```
theme          | card     | --primary на card | --primary-border | ink fg/bg | ink/card | hover fg/bg
classic-light  | #ffffff  | 5.17              | #bed0f9 1.55:1   | 17.85:1   | 17.85:1  | 10.35:1
classic-dark   | #111827  | 4.82              | #203d6f 1.65:1   | 15.12:1   | 14.33:1  | 12.61:1
midnight       | #1a1430  | 3.96              | #343174 1.55:1   | 16.40:1   | 14.91:1  | 14.02:1
aurora-glass   | #fafeff  | 3.32              | #b6dcff 1.41:1   | 17.85:1   | 17.59:1  | 10.35:1
medical-glass  | #fcfeff  | 4.36              | #bdd5f8 1.48:1   | 17.85:1   | 17.65:1  | 10.35:1
crystal-glass  | #feffff  | 3.42              | #b9ddf8 1.42:1   | 17.85:1   | 17.82:1  | 10.35:1
aero-glass     | #fafdff  | 3.95              | #b1d7f8 1.47:1   | 17.85:1   | 17.48:1  | 10.35:1
альтернатива для classic-dark/midnight (оставить #0f172a/#334155/#fff): подпись 17.85:1,
но заливка/карточка 1.01:1 — граница кнопки не проходит 1.4.11 (нужно ≥ 3:1)

status-fg на карточке (R4-текст): ok 5.40–9.23 | warn 6.98–10.63 | critical 6.19–6.41 | --warning 1.88–2.15 (светлые) ✗
--status-critical-border на карточке: 1.72:1 (как border-red-200 1.50:1);
--status-critical-fg на --status-critical-bg: 5.72:1 ✓; на карточке 6.29:1
--primary-border на --primary-soft (active tab, classic-light): 1.52:1; к карточке 1.65:1 — декор (состояние дублируется фоном)
```

Симуляция R4–R8 по 96 токенам (`…/wave23/pack-234-regex-sim.mjs`, `--apply` не запускался):

```
всего токенов: 96 | покрыто: 96 | не покрыто: 0 []
по правилам: {"R5":67,"R4":18,"R8":8,"R6":2,"R7":1}   # R4 включает bg-red-600, который в codemod раньше забирает R3
ложные срабатывания на (в): 0
```

## 7. Наблюдения (вне задачи, не менял)

- `html[data-theme="aero-glass"]` в `globals.css` не содержит `--status-*` и `--input-border` (в отличие от остальных 6 тем) — `check-contrast.mjs` проверяет 6 тем; `--primary`/`--primary-border`/`--ink-*` для aero посчитаны в §6.
- `statusMap.orange.text = text-[var(--warning)]` (`scripts/codemod-palette.mjs:56`) для текста/иконок на светлой карточке не проходит 3:1 (2.15:1); предложено `--status-warn-fg`.
- `dark:bg-slate-900` (41 в `src`) и `dark:bg-slate-800*` (ещё ~50) — массовая роль «тёмная поверхность в тёмной теме» (`bg-white dark:bg-slate-900` в `home/**`, `lectures/**`, `study/**`); в это решение не входит (R8b — только ручная правка одного места). Если вводить роль, то отдельным токеном вида `--surface-inverse`/`--surface-dark`, а не `--background`.
- В `globals.css:540–548` glass-темы перекрашивают `bg-indigo-600`/`text-indigo-600` и `:where(.border-indigo-100) → var(--border)` по литеральным классам; после `--apply` правило для `border-indigo-100` станет мёртвым (селектор по литеральному классу) — можно удалить отдельным паком. Для `bg-indigo-600`/`text-indigo-600` (R2/R1) — то же самое, вне этого решения.

## Результат

- Изменён только `docs/PALETTE-TOKENS-DECISION-2026-12-21.md`; `globals.css`, `scripts/**`, `src/**`, тесты, `package.json` не менялись; `--apply` не запускался; коммитов нет.
- Решение: R4 (17, все статусы подтверждены; `orange` → `--status-warn-fg`), R5 (67: 49 → новый `--primary-border`, 18 → `--primary`, из них 11 `focus:`), R6 (2: `border-red-200` → `--status-critical-border`, `border-l-red-500` → `--status-critical-fg`), R7 (1 → `accent-[var(--primary)]`), R8a (7: `bg-slate-900`/`hover:bg-slate-700` с `text-white` → новые `--ink-solid`/`--ink-solid-hover`/`--on-ink`; условие `text-white` делает правило безопасным и вне 4 зон: 21 + 6 вхождений по `src`), R8b (1: `dark:bg-slate-900` в `ArchiveLectures.tsx:122` → `bg-[var(--background)]` вручную; остальные 40 `dark:bg-slate-900` — вне решения), R3 (`bg-red-600`) уже применён. Все 96 покрыты разбором и симуляцией (96/96), 27 из (в) не трогаются.
- Новые токены: 4 переменные × 7 тем, готовые строки в §3, все пары проверены (WCAG AA/AAA, 1.4.11 ≥ 3:1).

осталось:
- следующему пакету: добавить 4 токена × 7 тем в `src/app/globals.css` (строки §3), затем `node scripts/check-contrast.mjs` и `node --test test/design-contract.test.mjs`;
- внедрить R4–R8 в `scripts/codemod-palette.mjs` (порядок §4): R8a — только `bg-slate-900`/`hover:bg-slate-700` с отдельным `text-white` в том же `className`, R8b (`dark:bg-slate-900`) не автоматизировать; поправить `statusMap.orange.text` → `--status-warn-fg`, прогнать `--dry` (ожидается 122 → 27 manual-review в 4 зонах), затем `--apply` и точечно `text-white` → `text-[var(--on-ink)]` в 4 местах (`ChemSdf.tsx:90`, `LegacyMCTests.tsx:364`, `MatchingTrainer.tsx:142`, `VariantBuiltList.tsx:54`), а также вручную `ArchiveLectures.tsx:122` (`bg-white dark:bg-slate-900` → `bg-[var(--background)]`);
- 5 динамических строк (список §4) — тем же правилом либо вручную;
- при добавлении `--ink-*` проверить в браузере тёмную кнопку в classic-dark/midnight (осознанная смена облика: светлая заливка) и active-tab рамку в midnight.

чужой файл: `scripts/codemod-palette.mjs` — добавить R4–R8 в `suggest()` до веток `isStatus`/`isNeutral` и поправить `orange` (строка 56); `src/app/globals.css` — 28 строк токенов из §3 (файл формально допустим по брифу, но по решению «сначала отчёт» не менялся); `src/components/{admin,teacher,physiology,portals}/**` — применение правил (зона pack-221, не трогал).
