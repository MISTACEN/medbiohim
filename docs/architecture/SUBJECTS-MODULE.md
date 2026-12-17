# Модуль `subjects` — каркас и описание (У-272)

Статус: **каркас** (описание + машиночитаемые данные `src/modules/subjects/skeleton.ts`)
и перенесённый манифест предмета (У-275, `manifest.ts`/`resolve.ts`/`state.ts`).
Каталог, карточка и живой словарь вкладок пока не переносились — перенос идёт по
частям, как в [MODULE-ARCHITECTURE.md](MODULE-ARCHITECTURE.md) §12.

## Пять частей модуля

| Часть | Что делает | Где сейчас | Куда переедет | Перенесено |
|---|---|---|---|---|
| `catalog` | Каталог предметов: фильтры, карточки входа | `src/app/subjects/page.tsx`, `src/components/subjects/catalog/*` | `src/modules/subjects/catalog/` | нет |
| `card` | Карточка предмета: шапка, вкладки, панели, загрузка | `src/app/subjects/[id]/page.tsx`, `src/components/subjects/useSubjectPage.ts`, `subject-loaders.ts`, `SubjectHeader.tsx` | `src/modules/subjects/card/` | нет |
| `tabs` | Единый словарь вкладок и порядок разделов (У-273) | `src/components/subjects/tabs-config.ts`, `SubjectTabs.tsx`, `src/lib/subjects-sections.ts` | `src/modules/subjects/tabs/` | нет |
| `manifest` | Манифест предмета: разделы, тип практики, смысл «Практики», секции, экзамен (У-275/У-277) | `src/modules/subjects/manifest.ts`, `resolve.ts`, `state.ts`; совместимый ре-экспорт `src/lib/subjects-manifest.ts` | `src/modules/subjects/manifest.ts` | **да** |
| `chemistry-submodule` | Разделы химии из реестра подмодулей | `src/modules/subjects/registry.*`, `submodules/chemistry/*` | `src/modules/subjects/submodules/chemistry/` | **да** |

## Правила каркаса

- Источник списка частей — `SUBJECTS_MODULE_PARTS` в `skeleton.ts`; тест
  `src/modules/subjects/__tests__/subjects-module-skeleton.test.tsx` проверяет,
  что каждый путь из `paths` существует, целевые пути лежат в
  `src/modules/subjects/`, а химический подмодуль доступен через реестр.
- Часть считается перенесённой только когда её пути уже в
  `src/modules/subjects/` и снаружи импортируется баррель `@/modules/subjects`
  (границы держит `test/module-boundaries.test.mjs`).
- Публичная поверхность модуля — `src/modules/subjects/index.ts`; новые
  экспорты добавляются только туда.
- Порядок переноса: `chemistry-submodule` (сделан) → `manifest` + `tabs` →
  `catalog` → `card`. Пока часть не перенесена, старые пути остаются рабочими.

## Связи

- `docs/architecture/MODULE-ARCHITECTURE.md` — общая схема модулей.
- `src/lib/subjects-manifest.ts` — манифест предмета (У-275/У-273/У-274).
- `src/components/subjects/tabs-config.ts` — живой словарь вкладок.
