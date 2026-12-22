# OS-AUTOMATION — инкремент 1 (волна 29, pack-273)

**Дата:** 22.12.2026.
**Дизайн-источник:** `docs/OS-AUTOMATION-DESIGN-2026-12-21.md` (инкремент 0, pack-241).
**Статус:** код, миграция-черновик и тесты готовы. Миграция **НЕ применена**; `workers/api/src/index.ts` **не менялся** (строки ниже — для координатора).

---

## 1. Что сделано

| Файл | Что это |
|---|---|
| `database/migrations/20261222draft_automation_rules.sql` | черновик схемы `public.automation_rules` + `public.automation_runs`: колонки §2, грубые CHECK формы jsonb, 1–5 действий, `max_runs_per_day` 1–200, индексы, уникальный `(rule_id, dedupe_key)`, RLS «только владелец» + admin-select, `begin; … rollback;`, preflight/postflight только на чтение, идемпотентно (`if not exists` / `drop policy if exists`). Не применять. |
| `workers/api/src/lib/automation-rules.ts` | чистый модуль без сети/БД: словари `TRIGGERS`, `ACTIONS`, `CONDITION_FIELDS`, `HREF_WHITELIST`, `CONDITION_OPERATORS`; `validateRule(input) → {ok, errors}`; `evaluateConditions`; `buildFacts`; `pickRulesForTrigger`; `dedupeKey(ruleId, triggerCode, objectId, localDate)`; `planActions(rule, facts, policy)`; `renderTemplate`; `isMissingTableError`; календарь Владивостока (`vladivostokDay`, `localDateVladivostok`, `localTimeVladivostok`, `localWeekdayVladivostok`). Новых npm-зависимостей нет. |
| `workers/api/src/jobs/automation-engine.ts` | движок §4/§7: `runAutomationSweep(env, deps)`. Читает активные правила (лимит 200), проверяет коды по белому списку, собирает факты (`time.daily_at` — время Владивостока; `event.test_attempt_completed` — `activity_events` kind=`test_finished` за 2 ч, лимит 5000), проверяет условия, захватывает объект через `automation_runs` (уникальный `(rule_id, dedupe_key)`), исполняет `notify.inapp` (insert в `notifications`, kind=`automation`, `payload={rule_id, run_id, key}`) и `srs.create_card` (insert в `srs_cards`, `source_type='personal'`, `source_id=null`, `subject_slug=tag`), пишет `result`/`status`/`error`, обновляет `last_run_at`. Лимиты: `max_runs_per_day` → `skipped: limit_exceeded`, 3 карточки/сутки → `skipped: srs_card_limit`, 1000 действий/тик. Ошибки таблиц (42P01/PGRST205) — тихий выход `{skipped:true, reason:"table_missing"}` с логом. |
| `workers/api/src/routes/automations.ts` | API §5/§8 на Hono: `GET /`, `POST /`, `GET /runs`, `GET /:id`, `PATCH /:id`, `DELETE /:id`, `POST /:id/preview`, `GET /:id/runs`. `requireAuth` на каждом маршруте; свои правила по `owner_id = user.id`, чужое → 404; `scope ≠ self` — только `teacher`/`admin` (иначе 403); `validateRule` → 422 с перечнем разрешённых кодов; лимит 20 активных → 422 `RULE_LIMIT`; `PATCH` поднимает `version`; таблицы нет → 503 `DB_UNAVAILABLE`. `moduleGate` не применяется (как у `notifications`). |
| `workers/api/test/automation-rules.test.js` | 14 тестов: словари, `validateRule`, все 6 операторов `evaluateConditions`, `dedupeKey`/Владивосток, `buildFacts`, `pickRulesForTrigger`, `planActions`, `isMissingTableError`. |
| `workers/api/test/automations.test.js` | 13 тестов API на фейковой БД + стаб `requireAuth`: список, создание валидного/невалидного, >5 действий, чужой scope, лимит 20, чужое 404, PATCH только владелец, журнал, 503 без таблицы, 401, preview без записи. |
| `workers/api/test/automation-engine.test.js` | 9 тестов движка на фейковой БД: выключатель, service_role, 42P01, `time.daily_at` (повтор → duplicate), выключенное правило/условие, `event.test_attempt_completed`, `max_runs_per_day`, лимит 3 карточек, адресат scope. |
| `docs/architecture/registry/loc-budgets.json` | в `unreachableRoutes` добавлен `workers/api/src/routes/automations.ts` (маршрут ещё не смонтирован в `index.ts`). **После монтирования строку убрать.** |

---

## 2. Словари (этап 1)

Взяты ровно из дизайна, новые коды не выдумывались.

**Триггеры (`TRIGGERS`, usable только stage 1):**

| Код | Этап | Параметры | Поля фактов |
|---|---|---|---|
| `time.daily_at` | **1 (вкл)** | `at` `HH:MM`, `days` ⊆ `[1..7]` | `weekday`, `date` |
| `event.test_attempt_completed` | **1 (вкл)** | `min_questions?` | `percent`, `score`, `max_score` |
| `event.question_checked` | 2 (выкл) | — | `question_id` |
| `event.deadline_in_hours` | 2 (выкл) | `hours_before`, `kinds` | `homework_id`, `hours_left`, `subject` |
| `event.srs_due` | 2 (выкл) | `min_overdue_days` | `due_count`, `oldest_overdue_days` |
| `event.exam_date_soon` | 2 (выкл) | `days_before` | `exam_date`, `days_left` |
| `webhook.inbound` | 3 (выкл) | `token`, `field_map` | `event`, `object_id` |
| `event.sync_completed` | 0 (не планируется) | — | — |

**Действия (`ACTIONS`, usable только stage 1):**

| Код | Риск | Этап | Параметры |
|---|---|---|---|
| `notify.inapp` | R0 | **1 (вкл)** | `title` ≤120, `body` ≤500, `href` из `["/", "/today", "/srs", "/homework", "/tests", "/automation"]` |
| `srs.create_card` | R1 | **1 (вкл)** | `front`/`back` ≤1000, `tag?` `[a-z0-9_-]{1,40}`, `max_cards` 1–3 |
| `notify.telegram` | R1 | 2 (выкл) | `text`, `parse_mode` |
| `task.create` | R1 | 2 (выкл) | `title`, `due_in_days`, `kind` |
| `mark.label` | R0 | 2 (выкл) | `label` |

`email.send` отсутствует принципиально (в Worker нет почтового провайдера, §4 дизайна).

**Операторы условий:** `eq`, `ne`, `gte`, `lte`, `in`, `contains`. Условия — данные, не код; неизвестное поле/оператор/отсутствующий факт → ошибка 422 или `false` в движке (fail-closed). Шаблоны — только `{переменная}` из полей фактов триггера; неизвестный плейсхолдер → 422.

**Лимиты (§6):** 20 активных правил на владельца; 5 действий в правиле; `max_runs_per_day` 20 по умолчанию, потолок 200; 3 карточки `srs.create_card` в сутки на владельца; 200 правил и 1000 действий за тик; глобальный выключатель `AUTOMATIONS_ENABLED === "1"`.

---

## 3. Формат правила

```json
{
  "title": "Напоминание после теста",
  "trigger": { "code": "event.test_attempt_completed", "params": { "min_questions": 5 } },
  "conditions": [{ "field": "percent", "op": "lte", "value": 60 }],
  "actions": [
    {
      "type": "notify.inapp",
      "params": { "title": "Тест: {percent}%", "body": "Балл {score} из {max_score}", "href": "/tests" }
    },
    {
      "type": "srs.create_card",
      "params": { "front": "Ошибка в тесте: {percent}%", "back": "Балл {score}", "max_cards": 1 }
    }
  ],
  "scope": { "kind": "self" },
  "max_runs_per_day": 20,
  "is_active": true
}
```

`scope.kind`: `self` | `group:<uuid>` | `student:<uuid>` (не `self` — только `teacher`/`admin`).
`dedupe_key`: `rule <rule_id>:<trigger_code>:<object_id>:<день по Владивостоку>`, например `rule c1…:time.daily_at:2026-12-22:2026-12-22`.

---

## 4. Таблица тестов (выполнено 22.12.2026)

| Проверка | Команда | Результат |
|---|---|---|
| Типы Worker | `cd workers/api && npx tsc --noEmit -p tsconfig.json` | exit 0, ошибок нет |
| Валидатор/условия | `cd workers/api && node --test test/automation-rules.test.js` | tests 14, pass 14, fail 0 |
| API `/automations` | `cd workers/api && node --test test/automations.test.js` | tests 13, pass 13, fail 0 |
| Движок | `cd workers/api && node --test test/automation-engine.test.js` | tests 9, pass 9, fail 0 |
| Два файла из брифа (вместе) | `cd workers/api && node --test test/automations.test.js test/automation-rules.test.js` | tests 27, pass 27, fail 0 |
| Архитектура/идемпотентность | из корня: `node --test test/architecture-fitness.test.mjs test/migration-idempotency.test.mjs` | tests 9, pass 8, fail 1 — единственный fail: `src/components/workspaces/WorkspacesDashboard.tsx: 637 > 600` (чужой непроведённый файл другой задачи; наш `automations.ts` 359 ≤ 400, `automation_runs`/`rules` в `unreachableRoutes` учтены); `migration-idempotency` — 3/3 pass |
| SQL-синтаксис | `python3.13` + `pglast.parse_sql(20261222draft_automation_rules.sql)` | OK, 47 statements |

---

## 5. Строки для `workers/api/src/index.ts` (чужой файл, НЕ менялся)

1) Импорт рядом с `import notifications from "./routes/notifications";` (район строки 67):
```ts
import automations from "./routes/automations";
```

2) Монтирование рядом с `v1.route("/notifications", notifications);` (район строки 313):
```ts
v1.route("/automations", automations);
```

3) Cron-вызов в почасовом блоке `if (isHourly) { … }` рядом с `runHomeworkReminderSweep` (район строк 481–493):
```ts
ctx.waitUntil(
  (async () => {
    // OS-AUTOMATION: движок автоматизаций (правила → условия → действия).
    const { runAutomationSweep } = await import("./jobs/automation-engine");
    const result = await runAutomationSweep(env);
    console.log("[automation-engine] результат", JSON.stringify(result));
  })()
);
```

4) После монтирования маршрута убрать `"workers/api/src/routes/automations.ts"` из `unreachableRoutes` в `docs/architecture/registry/loc-budgets.json` (иначе architecture-fitness скажет «этот маршрут снова смонтирован»).

5) **Обязательная настройка (чужой файл):** `AUTOMATIONS_ENABLED = "1"` в `[vars]` `workers/api/wrangler.toml` (и/или `Env` в `workers/api/src/env.ts`). Без `"1"` движок по §6 fail-closed возвращает `{skipped:true, reason:"disabled"}` — правило сработает только после включения флага. В `env.ts` поле не добавлялось (не мой файл), движок читает его через `(env as any).AUTOMATIONS_ENABLED`.

---

## 6. Что осталось / риски

- Миграцию `20261222draft_automation_rules.sql` **не применять** до ревью; после применения заменить `rollback;` на `commit;` и сверить postflight (2 таблицы, RLS ×2, 7 политик, 7 индексов, уникальный `automation_runs_rule_dedupe_uidx`).
- Строки 1–4 раздела 5 в `index.ts` и `loc-budgets.json` — за координатором (этап 1, пак B).
- `AUTOMATIONS_ENABLED=1` — отдельное решение владельца/инфраструктуры (wrangler.toml, чужой файл).
- `event.question_checked`, `event.exam_date_soon`, `webhook.inbound`, `event.sync_completed` — в каталоге, но выключены (источники не подтверждены / этапы 2–3).
- Чистка `automation_runs` старше 90 дней (`AUTOMATION_RUN_RETENTION_DAYS = 90`) — этап 2 (по образцу `jobs/activity-prune.ts`).
- `notify.telegram`, `task.create` (после OS-109), `mark.label` — этап 2.
- UI раздела «Автоматизации» до применения миграции не показывать (§9 дизайна).
