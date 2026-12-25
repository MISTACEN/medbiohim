# OS-AUTOMATION — этап 2: UI автоматизаций и применение миграции (25.12.2026)

**Дата:** 25.12.2026.
**База:** `main` на `9c5bfc0b15aaa1e937e88e5b09431528a7a370de` (рабочая копия чистая).
**Режим:** владелец дал полное разрешение (код, тесты, деплой); прод-БД — только нужные таблицы OS, существующие данные не менялись.
**Дизайн:** `docs/OS-AUTOMATION-DESIGN-2026-12-21.md` §8 (UI этапа 2: форма «триггер → условие → действие», карточка «что изменится и как отменить» с кнопкой «Выключить», журнал).

## 1. Что сделано

| Файл / объект | Что |
|---|---|
| Прод-БД: `automation_rules`, `automation_runs` | **Применена** миграция `database/migrations/20261222draft_automation_rules.sql` (раннер заменил финальный `rollback;` на `commit;`). Сверка: таблицы созданы, RLS включена у обеих, политик 5 + 2 = 7, индексов 3 + 4 = 7, уникальный `automation_runs_rule_dedupe_uidx` на месте, строк 0/0. Контрольные числа существующих таблиц до/после совпали: `notifications` 2, `srs_cards` 182. |
| `src/lib/endpoints.ts` | Группа `endpoints.automations`: список/создание, деталь, предпросмотр, журнал (`runs?rule_id=`), журнал правила. |
| `src/lib/api/automations.ts` | Клиент API: `listAutomations`, `createAutomation`, `getAutomation`, `updateAutomation`, `deleteAutomation`, `previewAutomation`, `listAutomationRuns`, `listAutomationRuleRuns`; типы строк/входа/предпросмотра. |
| `src/components/automations/model.ts` | Подписи и словари этапа 1 (`time.daily_at`, `event.test_attempt_completed`; `notify.inapp`, `srs.create_card`), `buildRulePayload`, `formFromRule`, `apiErrorLines`, `describeTrigger/Conditions/Actions`, `formatPreview`, `formatStamp`. |
| `src/components/automations/RuleForm.tsx` | Форма правила: название, триггер (время/минимум вопросов), одно условие (поле из белого списка триггера, оператор, значение), действие (уведомление: заголовок/текст/href из белого списка — или карточка: лицо/обратно/тег), лимит в сутки, вкл/выкл. Ошибки 422 показываются списком. |
| `src/components/automations/AutomationsDashboard.tsx` | Экран: список своих правил, счётчик активных из 20, «Выключить/Включить» (PATCH `is_active`), «Что изменится» (POST preview, `writes:false`), удаление с подтверждением, журнал срабатываний (GET runs), гость видит приглашение войти и правила не грузятся. |
| `src/app/automation/page.tsx` | Страница `/automation` (путь совпадает с whitelist href уведомлений движка). |
| `src/lib/navigation-manifest.ts`, `src/lib/navigation-map.ts` | Пункт «Автоматизации» → `/automation`. |
| `test/fixtures/page-contracts.json` | Контракт `/automation`: `auth: user`, `maxRequests: 6`, `status: contract`. |
| `src/components/automations/__tests__/automation.test.tsx` | 8 тестов: сборка payload (время+уведомление; тест+условие lte+карточка SRS), roundtrip `formFromRule`, подписи и предпросмотр, гость, список, предпросмотр без записи, журнал. |

## 2. Проверки (выполнены)

| Команда | Результат |
|---|---|
| `npx tsc --noEmit -p tsconfig.json` | exit 0 |
| `npx vitest run src/components/automations` | 8 / 8 passed |
| `node --test test/endpoints-registry.test.mjs test/page-contracts.test.mjs test/nav-integrity.test.mjs test/design-contract.test.mjs test/architecture-fitness.test.mjs` | 21 / 21 passed |
| `npx eslint src/components/automations src/app/automation/page.tsx src/lib/api/automations.ts` | exit 0 |

Замечание по бюджету: `src/lib/endpoints.ts` держится ровно в лимите 600 строк (новая группа записана одной строкой, одна пустая строка убрана).

## 3. Деплой и живая проверка (выполнены)

| Что | Результат |
|---|---|
| Коммиты в `main` | `377271c9` (OS-AUTOMATION этап 2), `bec215b4` (иконка навигации + бюджет запросов), `de56d8f5` (передача `AUTOMATIONS_ENABLED` в секрет Worker). |
| CI `MEDBIOHIM code checks` | success на `bec215b4` (704 теста в корневом наборе; первая попытка упала на бюджете запросов `/automation` 9 > 6 и на сборке без иконки навигации — исправлено `bec215b4`). |
| Деплой фронта `Deploy MEDBIOHIM Frontend` | success; `X-Medbiohim-Build: bec215b4…` на `https://medbiohim.vercel.app/api/v1/health`. |
| Страница `/automation` (Vercel) | 200; без входа API `GET /api/v1/automations` → 401. |
| Smoke `node tools/ops/smoke.mjs --base=https://medbiohim.vercel.app` | 5/5 OK. |
| Worker `Deploy MEDBIOHIM API to Cloudflare` | success на `de56d8f5`; в логе `✨ Success! Uploaded secret AUTOMATIONS_ENABLED`. Переменная репозитория `AUTOMATIONS_ENABLED=1` задана через `gh variable set`; workflow ставит секрет только когда она не пуста. |
| Живая API-проверка через прокси Vercel под `SMOKE_EMAIL` | `login` 200 → `list` 200 (0 правил) → `create` 201 (v1) → `preview` 200 (`writes:false`, 1 действие) → `patch` 200 (`is_active:false`, v2) → невалидное правило 422 `VALIDATION_ERROR` → `delete` 200 → правило исчезло из списка. Тестовое правило удалено, следов в БД нет. |

## 4. Что не сделано / риски

- **Layero отстаёт.** `https://medbiohim.layero.app/automation` → 404, `X-Medbiohim-Build: local`. В репозитории нет workflow/скрипта деплоя Layero и нет токена Layero в окружении — обновить второй обязательный хост из этой сессии нечем. Нужен деплой Layero штатным способом (внешняя интеграция/владелец).
- Движок автоматизаций (`jobs/automation-engine.ts`, часовой cron `17 * * * *`) включён секретом, но его срабатывание на живом правиле не наблюдалось: таблица правил пуста, ближайший cron — после отчёта. Журнал срабатываний заполнится при первом срабатывании правила.
- UI этапа 2 поддерживает одно условие и одно действие на правило (API принимает до 5 действий); добавление нескольких — следующий инкремент.
- Комментарий-шапка `workers/api/src/routes/automations.ts` всё ещё говорит «черновик, не применён / маршрут не зарегистрирован» — устарел; файл Worker не менялся (деплой Worker шёл из-за workflow-правки).
