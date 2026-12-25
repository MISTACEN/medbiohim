# OS-HOME-LAUNCHER — пак 1: зоны «Недавнее» и «Состояние платформы» (25.12.2026)

**Дата:** 25.12.2026.
**База:** `main` на `ce3dc2ee` (рабочая копия чистая, новых коммитов на remote не было).
**Режим:** владелец дал полное разрешение (код, тесты, деплой).
**ТЗ:** `docs/MEDBIOHIM-OS-EPICS-2026-12-21.md`, эпик OS-HOME-LAUNCHER, пак 1.

## 1. Что сделано

| Файл | Что |
|---|---|
| `src/lib/home-layout.ts` | В `HOME_WIDGET_IDS` добавлены id `recent` и `platformState` (после `note`), подписи и подсказки в `HOME_WIDGET_LABELS` / `HOME_WIDGET_HINTS`. `DEFAULT_LAYOUT` не менялся (10 id): старые сохранённые раскладки остаются валидными, новые зоны пользователь добавляет в «Добавить блок». `parseLayout`, `sanitizeLayout`, `migrateLayout` не тронуты. |
| `src/components/home/HomeLauncherWidgets.tsx` | Новый файл (лимит компонента 600 строк соблюдён): `RecentWidget` — лента последних 5 учебных событий через `getRecentActivity(5)` (тот же `GET /activity`, что в «Учёбе»), переиспользует готовый `RecentActivity`; при отказе показывает честное сообщение, пустых выдумок нет. `PlatformStateWidget` — без новых запросов: состояние синхронизации (`useSyncStatus`, `SYNC_STATE_LABELS`), полнота данных главной (`degraded` / `degraded_sources`), транспорт API (`apiTransport.source`, признак резервного), ссылки на `/status` и `/automation`. Только токены темы (`--primary`, `--muted`, `--border`, `--status-*`), сырых классов палитры нет. |
| `src/components/home/HomeWidgets.tsx` | В `homeWidgets(page)` добавлены ключи `recent: <RecentWidget />` и `platformState: <PlatformStateWidget page={page} />`. |
| `src/lib/__tests__/home-layout.test.ts` | Обновлена проверка `hiddenWidgetIds` (палитра теперь `tests, note, recent, platformState`); добавлен тест: `parseLayout` принимает `recent` и `platformState`, старые раскладки без новых зон валидны и `migrateLayout` их не меняет. |
| `src/components/home/__tests__/launcher-widgets.test.tsx` | 4 теста: `RecentWidget` показывает событие «Тест завершён» с `80%` и вызывает `getRecentActivity(5)`; при `ACTIVITY_NOT_MIGRATED` показывает честное сообщение; `PlatformStateWidget` показывает «полные», «Синхронизировано», `cloudflare · основной`; при деградации — «частично недоступны», список `schedule, tests`, «Ждёт подключения к сети · не отправлено: 2», `proxy · резервный`. |

## 2. Проверки (выполнены)

| Команда | Результат |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run src/components/home src/lib/__tests__/home-layout.test.ts` | 39 / 39 passed (8 файлов) |
| `node --test test/page-contracts.test.mjs test/page-request-budget.test.mjs test/design-contract.test.mjs test/architecture-fitness.test.mjs test/nav-integrity.test.mjs` | 21 / 21 passed |
| `npx eslint src/components/home/HomeLauncherWidgets.tsx src/components/home/HomeWidgets.tsx src/lib/home-layout.ts src/components/home/__tests__/launcher-widgets.test.tsx src/lib/__tests__/home-layout.test.ts` | exit 0 (только старые предупреждения о сырой палитре в `HomeWidgets.tsx`, новых нет) |

Бюджет главной: поверхность запросов `/` выросла с 27 до 28 (`misc` — группа `GET /activity`), это ровно `maxRequests: 28` из `test/fixtures/page-contracts.json`; контракт не менялся. «Состояние платформы» запросов не добавляет.

## 3. Деплой и живая проверка

Заполняется после push и CI.

## 4. Что не сделано / риски

- Следующие зоны OS-HOME-LAUNCHER («Мои приложения», «Мои агенты», «Слабые места», плотность) — не начаты; для «Мои приложения» и «Мои агенты» понадобятся новые запросы (`GET /apps`, `GET /agents`) и пересмотр бюджета главной.
- Новые зоны не входят в `DEFAULT_LAYOUT`: на главной по умолчанию они не видны, пока пользователь не добавит их через «Добавить блок» (сознательно, чтобы старые раскладки не менялись).
- Layero по-прежнему отстаёт (нет механизма деплоя в репозитории).
