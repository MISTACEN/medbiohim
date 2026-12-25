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

## 3. Что не сделано / риски

- **Worker secret `AUTOMATIONS_ENABLED=1` не задан и Worker не деплоился.** В этом окружении нет авторизации Cloudflare: `npx wrangler whoami` → `Not logged in`, токена `CLOUDFLARE_API_TOKEN` в окружении нет. Движок (`jobs/automation-engine.ts`, часовой cron) пока честно выключен (`fail-closed`): правила создаются и редактируются, но не выполняются. Нужно: `npx wrangler secret put AUTOMATIONS_ENABLED` (значение `1`) в `workers/api` после `wrangler login` — либо подтверждение, что включать движок сейчас не нужно.
- Журнал срабатываний останется пустым до включения движка — это ожидаемо.
- Живая QA страницы `/automation` на прод-хостах после деплоя фронта не выполнялась в этом отчёте (деплой запускается push в `main`).
- UI этапа 2 поддерживает одно условие и одно действие на правило (API по-прежнему принимает до 5 действий); добавление нескольких — следующий инкремент.
- Комментарий-шапка `workers/api/src/routes/automations.ts` всё ещё говорит «черновик, не применён / маршрут не зарегистрирован» — устарел; файл Worker не менялся осознанно (чтобы push не запускал деплой Worker без необходимости).
