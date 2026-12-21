# OS-AUTOMATION — Дизайн автоматизаций (триггеры, условия, действия)

**Дата:** 21.12.2026 (Волна 24, pack-241).
**Статус:** Дизайн-документ (инкремент 0). Код не менялся, миграции не создавались и не применялись.
**Эпик:** `docs/MEDBIOHIM-OS-EPICS-2026-12-21.md:108-114` (`OS-AUTOMATION`, P3, 6–8 паков; задачи OS-113 и далее).
**Закрывает по замыслу:** §24.4 (события запускают разрешённые процессы), §17 режим Automate, §13 (автоматизация как задача).

---

## 1. Что уже есть сегодня (факты, не предположения)

| Что | Где | Чем является | Чем НЕ является |
|---|---|---|---|
| 6 фоновых задач | `workers/api/src/jobs/account-deletion.ts`, `activity-prune.ts`, `ai-events.ts`, `course-rollover.ts`, `exam-agent.ts`, `homework-reminders.ts` | разовые джобы под фиксированные сценарии | не пользовательские правила |
| Cron-триггеры | `workers/api/wrangler.toml:51-52` — `crons = ["17 3 * * *", "17 * * * *"]` | ночной и почасовой тик | нет `[[queues]]`, нет других расписаний |
| Диспетчер cron | `workers/api/src/index.ts:426-495`: `Object.assign(app, { scheduled })`, `controller.cron` → `isNightly` / `isHourly`, каждая джоба в своём `ctx.waitUntil` с динамическим `import` | единая точка запуска джоб | не конфигурируется данными |
| Реестр джоб | `workers/api/src/routes/jobs-status/registry.ts` — 6 описаний (`account-deletion`, `course-rollover`, `activity-prune`, `ai-events`, `exam-agent`, `homework-reminders`) | наблюдаемость джоб в `/admin` | не триггеры |
| Напоминания о ДЗ | `workers/api/src/jobs/homework-reminders.ts`: почасовой тик, лимиты `REMINDER_SWEEP_LIMIT = 200`, `REMINDER_MEMBERS_LIMIT = 500` (:44-46), идемпотентность через `notifications.payload.key` (`contains("payload", { key })`, :261-281), Telegram только привязанному `telegram_accounts` (:285-296) | по сути одна «вшитая» (hardcoded) автоматизация: срок → уведомление | не настраивается пользователем |
| Канал уведомлений | `notifications` (`database/migrations/20261031_workshop_and_governance.sql:152-161`: `user_id, kind, title, body, href, payload jsonb, read_at`), пишет только service-role (`lib/notifications.ts:1-17`), читает владелец (`routes/notifications.ts`: `GET /`, `GET /unread`, `POST /read`) | готовый транспорт in-app | не правило |
| Telegram-доставка | паттерн `sendTelegramReminder` (`jobs/homework-reminders.ts:90-115`): `TELEGRAM_NOTIFY_URL` + секрет (`TELEGRAM_INTERNAL_SECRET` / `TELEGRAM_WEBHOOK_SECRET`), service binding `TELEGRAM_BOT`; `env.ts` — `TELEGRAM_NOTIFY_URL?`, `TELEGRAM_BOT?` | готовый канал | нет исходящей почты: в Worker нет ни одного почтового провайдера (см. §9) |
| Лента событий | `lib/activity.ts:11-20` — `ACTIVITY_KINDS` (`test_finished`, `lecture_opened`, `tutor_message`, `srs_review`, `homework_marked`, `assignment_updated`, `quest_chest`, `journal_opened`), `logActivity` (:80-108) пишет в `activity_events` (`database/migrations/20261114_activity_events.sql:12-25`: `user_id, kind, subject_slug, ref_id, payload jsonb, created_at`), пишет только service-role | готовый, уже наполняемый поток фактов | не шина автоматизаций и не «подписка» |
| Завершение теста | `routes/tests/04-attempts.ts:156-179`: `POST /attempts/:id/finish` → RPC `medbiohim_finish_test_attempt` → `logActivity(kind: "test_finished", refId: id, payload: {percent, score, max_score})` | реальная точка события | — |
| Карточки SRS | `srs_cards` (`database/migrations/20261004_srs_cards.sql:2-20`; FSRS-поля — `20261115_srs_fsrs.sql:5-9`; `source_href` — `20261216030000_srs_source_href.sql`), уникальный индекс `(user_id, source_type, source_id) where source_id is not null` | готовая цель действия «создать карточку» | — |
| «Правила» доступа | `lib/module-access-rules.ts` (чистые правила `default_mode/grant`), `lib/module-access.ts` → `moduleGate`, в `index.ts:164-174` — `gatedModule(key, router)` | правила допуска к разделам | не автоматизации |
| Объявления | `routes/announcements.ts` — чтение `site_content.key='announcements'` | публикация | не триггер |
| Проверка словаря | `lib/agent-passport.ts` (словари `AGENT_ROLES`/`AGENT_DATA_SCOPES`/`AGENT_ACTION_SCOPES` + чистая валидация), миграция `20261214230000_agent_passports.sql` — образец RLS «только владелец» | образец подхода «белый список слов + RLS по owner_id» | — |
| Идемпотентность | `lib/idempotency.ts` — Redis + TTL 7 дней по `client_id` | для HTTP-повторов | не для cron: здесь идемпотентность по ключу в БД |
| Чистые модули-правила | `src/lib/adaptive-planner.ts`, `workers/api/src/lib/homework-reminders.ts` | логика отделена от сети, тестируется без БД | — |

**Вывод.** Уже есть: cron-тик, канал уведомлений, лента фактов, готовая цель (SRS-карточка), образцы RLS и валидации. Нет: сущности правила (владелец → триггер → условие → действие), реестра событий как контракта, журнала срабатываний, движка, который читает правила и пишет в те же каналы.

---

## 2. Модель данных

Две таблицы. Имена — из брифа (`automation_rules`, `automation_runs`); в эпике черновик назывался `os_automations` — соответствие: `os_automations` → `automation_rules`. Миграция-черновик (этап 1, пак A): `database/migrations/20261221draft_automation_rules.sql`, по конвенции `20261221draft_workspaces.sql`: `begin;` … `rollback;`, preflight/postflight только на чтение, **не применять**.

### 2.1. `public.automation_rules`

| Колонка | Тип | Смысл |
|---|---|---|
| `id` | `uuid pk default gen_random_uuid()` | — |
| `owner_id` | `uuid not null references auth.users(id) on delete cascade` | владелец правила (как в `agent_passports`) |
| `title` | `text not null` | человеческое имя, 1–120 символов, проверяется кодом |
| `trigger` | `jsonb not null` | `{"code":"time.daily_at","params":{"at":"09:00","days":[1,2,3,4,5]}}` |
| `conditions` | `jsonb not null default '[]'` | массив предикатов `[{"field":"percent","op":"lte","value":60}]`; пустой — без условий |
| `actions` | `jsonb not null` | массив `[{"type":"notify.inapp","params":{...}}]`, 1–5 штук |
| `scope` | `jsonb not null default '{"kind":"self"}'` | адресат действия: `self` \| `group:<id>` \| `student:<id>`; не `self` — только `teacher`/`admin` (§6) |
| `is_active` | `boolean not null default true` | выключатель без удаления |
| `max_runs_per_day` | `integer not null default 20 check (between 1 and 200)` | потолок срабатываний правила в сутки (по Владивостоку) |
| `disabled_reason` | `text` | почему выключено (`unknown_action`, `limit_exceeded`, `owner_scope_lost`) |
| `last_run_at` | `timestamptz` | для UI «последнее срабатывание» |
| `version` | `integer not null default 1` | растёт при правке; движок пишет версию в журнал |
| `created_at` / `updated_at` | `timestamptz not null default now()` | — |

Индексы: `(owner_id, is_active)`, `(is_active)` (выборка движком).

Ограничения в БД — только грубые (форма jsonb, `jsonb_typeof(trigger)='object'`, `jsonb_typeof(actions)='array'`, `jsonb_array_length(actions) between 1 and 5`). Словари — в коде (`validateRule`), как в `agent-passport.ts`.

**RLS** (по образцу `agent_passports`):
- `automation_rules_own_select/insert/update/delete` — `to authenticated`, `owner_id = (select auth.uid())`;
- admin-чтение для аудита: политика `for select` с `private.has_app_role((select auth.uid()), 'admin')` (тот же вид, что в `20261031_workshop_and_governance.sql` для `workshop_settings`);
- служебная запись (`disabled_reason`, `last_run_at`) идёт service-role и под RLS не попадает.

### 2.2. `public.automation_runs` (журнал срабатываний)

| Колонка | Тип | Смысл |
|---|---|---|
| `id` | `uuid pk default gen_random_uuid()` | — |
| `rule_id` | `uuid not null references automation_rules(id) on delete cascade` | — |
| `owner_id` | `uuid not null` | дублируется, чтобы журнал читался без join и переживал удаление правила (запись остаётся по `on delete set null` — см. ниже) |
| `rule_version` | `integer not null default 1` | версия правила на момент срабатывания |
| `trigger_code` | `text not null` | `time.daily_at` и т.п. |
| `object_type` / `object_id` | `text` / `text` | `test_attempt` / `attempt:<uuid>`, `srs_card` / `card:<uuid>`, `day` / `2026-12-21` |
| `dedupe_key` | `text not null` | ключ идемпотентности: `rule <id>:<code>:<object_id>:<день по Владивостоку>` |
| `status` | `text not null check in ('done','partial','skipped','failed')` | итог прогона |
| `result` | `jsonb not null default '{}'` | итог по каждому действию: `[{"type":"notify.inapp","ok":true,"ref":"<notification id>"}]` |
| `error` | `text` | код/сообщение; без персональных данных и без тел чужих сообщений |
| `started_at` / `finished_at` | `timestamptz` | — |

Индексы: **уникальный** `(rule_id, dedupe_key)` — это и есть идемпотентность «правило × объект × день» (из эпика, п. 3); `(owner_id, created_at desc)`; `(created_at)` для чистки.

Про `on delete`: `rule_id references automation_rules(id) on delete set null` (колонка nullable) — журнал переживает удаление правила. Тогда `owner_id` остаётся единственной связью с владельцем, поэтому он `not null` и без FK на `auth.users` с каскадом (иначе удаление аккаунта стирает историю до `account-deletion`; допустимо и с каскадом — решение за ревью, в черновике миграции отметить).

**RLS:** владелец `select` своих (`owner_id = auth.uid()`), admin `select` всех; `insert/update/delete` для `authenticated` **нет** — пишет только service-role из движка. Журнал нельзя подделать через API (тот же принцип, что у `activity_events`, `lib/activity.ts:1-6`).

**Хранение:** 90 дней, затем чистка ночной джобой (этап 2, по образцу `jobs/activity-prune.ts`; константа `AUTOMATION_RUN_RETENTION_DAYS = 90`).

---

## 3. Каталог триггеров (белый список)

`trigger.code` — только из таблицы. Неизвестный код → правило не создаётся (422), а уже существующее правило с неизвестным кодом движок не исполняет: `status='skipped'`, `error='unknown_trigger'` (fail-closed). Условия (`conditions[].field`) — только поля из колонки «Факты».

| Код | Тип | Параметры | Источник фактов (реальный) | Факты для условий | Этап |
|---|---|---|---|---|---|
| `time.daily_at` | время | `at` `HH:MM` (Asia/Vladivostok), `days` — подмножество `[1..7]` | тик `17 * * * *` (каждый час в :17 UTC); «наступило» = локальное время владельца ≥ `at` и с прошлого тика не срабатывало | `weekday`, `date` | **1** |
| `event.test_attempt_completed` | событие | `min_questions?` | `activity_events` где `kind='test_finished'` (`routes/tests/04-attempts.ts:156-179`), `payload.percent`, `payload.score`, `payload.max_score`, `ref_id`=attempt id | `percent`, `score`, `max_score` | **1** |
| `event.question_checked` | событие | — | **Готового единого источника нет.** Кандидаты: `question_fixes` (черновик `20261220draft_question_fixes.sql`, статус `open`), `questions.provenance_checked_at` (`20261207_question_provenance.sql`). Выбор — после применения `question_fixes`; до этого триггер в каталоге есть, но выключен в UI и движком не подхватывается | `question_id` | 2 (report) |
| `event.deadline_in_hours` | событие | `hours_before` 1–168, `kinds`: `homework` | `homeworks.due_at` (та же выборка по окну, что `jobs/homework-reminders.ts:206-215`), для участников группы | `homework_id`, `hours_left`, `subject` | 2 |
| `event.srs_due` | событие | `min_overdue_days` 0–30 | `srs_cards.due_at <= now()` владельца (FSRS) | `due_count`, `oldest_overdue_days` | 2 |
| `event.exam_date_soon` | событие | `days_before` | план экзамена (`routes/srs/08-exam-plan.ts`, `routes/exam-questions.ts`); точную таблицу зафиксировать при реализации — сейчас не установлена | `exam_date`, `days_left` | 2–3 (report) |
| `webhook.inbound` | webhook | `token` (секрет правила, генерируется сервером), `field_map` | `POST /api/v1/automations/hooks/:token`; авторизация — HMAC-подпись тела секретом правила; тело — фиксированные поля (`event`, `object_id`), не произвольный JSON; только admin | `event`, `object_id` | 3 |
| `event.sync_completed` | событие | — | **Нет.** Эпик прямо пишет: «OS-STORAGE-SYNC (событие „синхронизировано“ — нет)» | — | не планируется до OS-STORAGE-SYNC |

Правила определения события в этапе 1–2 — **pull (sweep)**, а не push из маршрутов:
- движок раз в тик читает `activity_events` за окно `created_at > now() - 2h` (лимит 5000 строк, индекс `activity_events_user_created_idx` уже есть) и сопоставляет с активными правилами `event.*`;
- перекрытие окна и повторные тики безопасны: повтор отсекает уникальный `(rule_id, dedupe_key)`;
- маршруты студентов (`04-attempts.ts` и др.) в этапе 1 **не трогаются**. Цена — задержка до одного тика (≤ 1 ч), она записана в риски (§10). Push-«подталкивание» (после `logActivity` вызывать дешёвый «разбудить движок») — этап 3, отдельным паком и с правкой `index.ts`/маршрутов.

---

## 4. Каталог действий (белый список, R0–R1)

Уровень риска относится к **действию**, а не к уверенности агента (§19). R3–R4 (публикация, удаление, права, оценки) в каталоге отсутствуют принципиально.

| Код | Риск | Параметры (только из словаря) | Что пишет | Этап |
|---|---|---|---|---|
| `notify.inapp` | R0 | `title` (≤120), `body` (≤500, с переменными из белого списка), `href` — **только** путь из фиксированного списка (`/`, `/today`, `/srs`, `/homework`, `/tests`, `/automation`) | `INSERT notifications(user_id=адресат, kind='automation', title, body, href, payload={rule_id, run_id, key})`; service-role | **1** |
| `srs.create_card` | R1 | `front`, `back` (шаблоны с переменными, ≤1000), `tag?` из словаря предметов владельца, `max_cards` 1–3 | `INSERT srs_cards(user_id=владелец или адресат self, source_type='personal', source_id=null, front, back, due_at=now())`; карточка — только личная, не из банка вопросов | **1** |
| `notify.telegram` | R1 | `text` (≤500), `parse_mode` фиксирован `plain` | вызов бота по паттерну `sendTelegramReminder` (`jobs/homework-reminders.ts:90-115`) **только** на `chat_id` из `telegram_accounts` адресата; нет привязки — `skipped: no_telegram` | 2 |
| `task.create` | R1 | `title`, `due_in_days` 1–30, `kind` из словаря `os_jobs` | `INSERT os_jobs(...)` — **зависит от OS-WORKFLOW-JOBS** (OS-109: черновика миграции `os_jobs` ещё нет). До применения — действия нет в whitelist | 2 (после OS-109) |
| `mark.label` | R0 | `label` (≤40, `[a-z0-9_-]`) | метка в `automation_runs.result` и в `notifications.payload.label`; объекты-источники не меняются. «Пометить сам объект» (карточку/вопрос/ДЗ) — R2, в автоматизациях не разрешается | 2 |
| `email.send` | — | — | **Нет.** В Worker нет почтового провайдера и ключа (`env.ts`: ни `RESEND_*`, ни SMTP; `resend` в `routes/settings/01-profile.ts:4` — это повтор письма смены e-mail через Supabase Auth, не канал рассылки). Письмо — отдельное решение владельца (провайдер, домен, лимиты), до него действия нет | не планируется (report) |

Итог этапа 1: **2 триггера** (`time.daily_at`, `event.test_attempt_completed`) + **2 действия** (`notify.inapp`, `srs.create_card`).

---

## 5. Почему НЕ произвольный JS (и что вместо него)

1. **Нет `eval` / `new Function` / `vm`.** Workers не даёт `vm`; динамическая генерация кода ломает бандл (`minify`, гейт размера ~8 МиБ — `wrangler.toml:37-38`), аудит и предсказуемость. Условия — **данные**, а не код: чистая функция `evaluateConditions(conditions, facts)` с фиксированным набором операторов (`eq`, `ne`, `gte`, `lte`, `in`, `contains`) и полей из белого списка триггера. Неизвестный оператор/поле → правило отвергается `validateRule` (422), а не «молча ничего».
2. **Нет пользовательского SQL, регулярных выражений и шаблонов с вычислениями.** Шаблоны `title/body/front/back` — только подстановка `{переменная}` из белого списка фактов; плейсхолдер неизвестен → 422.
3. **Нет исходящих HTTP-запросов из правил.** Никаких «вызвать URL», «отправить webhook наружу»: это SSRF, утечка секретов и обход антифишинговых правил. Единственный исходящий канал — бот Telegram через service binding `TELEGRAM_BOT` и только на `chat_id` привязанного аккаунта.
4. **Нет действий R3–R4:** публикация, удаление, изменение прав/ролей, оценок, чужого контента. Их нет в whitelist; движок сверяет код действия с whitelist ещё до записи.
5. **Нет«своей» очереди и циклов.** Движок — конечный проход по активным правилам в рамках одного тика cron с бюджетом (§7). Никаких `while`, ретраев в фоне и «бесконечных лимитов» (§30).
6. **Нет новых cron-строк и `[[queues]]` в этапе 1.** И то и другое — изменение `wrangler.toml` и инфраструктуры; для 1–2 правил на пользователя достаточно существующего почасового тика.
7. **Нет новой шины событий.** Источник фактов — уже существующая `activity_events` и таблицы-источники; отдельный «event bus» дублировал бы ленту и `ai_events`.

---

## 6. Права, whitelist и лимиты

**Кто что может.**
- Любой авторизованный пользователь (`requireAuth`) создаёт правила **только для себя**: `scope.kind='self'`, действия пишут только в свои `notifications`/`srs_cards`. Чужой `rule_id` в API → **404** (не 403), как в `routes/notifications.ts`/`workspaces`.
- `scope.kind` = `group:<id>` или `student:<id>` — только роль `teacher`/`admin` и только в пределах своей области: `lib/teacher-scope.ts` (`teacher_assignments` + `homeworks.assigned_teacher`; при отсутствии таблицы — fail-closed, пустая область). Студент создать такое правило не может (422 / 403).
- Админ видит все правила и журнал (только чтение, для аудита).
- Публичных правил и «правил для всех» нет: правило личное.

**Лимиты (задаются кодом, не пользователем).**

| Что | Значение по умолчанию | При превышении |
|---|---|---|
| активных правил на владельца | 20 | POST → 422 `RULE_LIMIT` |
| действий в правиле | 5 | `validateRule` → 422 |
| `max_runs_per_day` правила | 20 (потолок 200) | движок пишет `skipped: limit_exceeded`, правило не выключается |
| правил за тик | 200 | остальные — на следующий тик (счётчик в лог) |
| вызовов действий за тик | 1000 | остальное переносится (по `dedupe_key` не потеряется) |
| карточек `srs.create_card` в сутки на владельца | 3 | `skipped: srs_card_limit` |
| Telegram-сообщений на правило×объект×день | 1 | отсекает `dedupe_key` |
| глобальный выключатель | `AUTOMATIONS_ENABLED` (vars) — нет/не `"1"` → движок `skipped: disabled` | fail-closed |

**Проверка владельца на каждом прогоне:** движок перед действием перечитывает `automation_rules.is_active` и `scope`; если владелец потерял область (`teacher-scope`) — правило выключается с `disabled_reason='owner_scope_lost'` (действие не выполняется).

---

## 7. Движок: cron Workers, без очереди в этапе 1

**Этап 1 — `workers/api/src/jobs/automation-engine.ts`, чистый модуль + одна джоба** (по образцу `jobs/homework-reminders.ts`: `runAutomationSweep(env, deps)` с инжектируемыми `createClient`, `now`, `limit`, `log`).

Поток одного тика:
1. `service_role` нет → `{skipped: true, reason: "service_role_missing"}`; таблицы нет (`42P01`/`PGRST205`) → `{skipped: true, reason: "table_missing"}` — честный отказ, не нули (как в `homework-reminders.ts:65-66`).
2. Выбрать активные правила (`is_active = true`, лимит 200).
3. Для каждого: проверить `trigger.code` по каталогу; собрать факты из источника (только белый список полей); `evaluateConditions`; если сработало — посчитать `dedupe_key`; `INSERT automation_runs ... ON CONFLICT (rule_id, dedupe_key) DO NOTHING` (или `insert` + обработка `23505`); выигравший тик исполняет действия, у остальных `skipped: duplicate`.
4. Не более 1000 действий за тик; `last_run_at` обновить; `ctx.waitUntil` в `scheduled`.
5. Любая ошибка по правилу не валит остальные: `status='failed'`, `error` — код; лог `[automation-engine] итог {...}`.

**Регистрация в `workers/api/src/index.ts` — чужой файл, НЕ менялся.** В этапе 1 нужна одна строка в почасовом блоке (`index.ts:481-493`, рядом с `runHomeworkReminderSweep`):
```ts
const { runAutomationSweep } = await import("./jobs/automation-engine");
const result = await runAutomationSweep(env);
console.log("[automation-engine] результат", JSON.stringify(result));
```
и одна строка монтирования маршрута рядом с `v1.route("/notifications", notifications)` (`index.ts:313`): `v1.route("/automations", automations);`. Обе — предмет отдельного пака (этап 1, пак B), отчёт помечает `чужой файл`.

**Почему не Cloudflare Queues сейчас.** В `wrangler.toml` нет ни одного `[[queues]]`-биндинга; добавление продюсера/консьюмера — инфраструктурное изменение (тариф, ретраи, DLQ, наблюдаемость) без нужды на 1–2 правилах. **Очередь — этап 3**, когда появятся push-события из маршрутов и `webhook.inbound`: продюсер кладёт `{rule_id, event_code, object_id}` после записи факта, консьюмер выполняет действия с ретраями; cron-движок остаётся для `time.*` и как подстраховка (как `exam-agent`/`homework-reminders` — в одном тике, не плодя вторую систему очередей; ср. риск из OS-WORKFLOW-JOBS).

**Почему почасовой тик, а не новый cron.** Ночной `17 3 * * *` слишком редкий для «напоминания в 09:00»; почасовой `17 * * * *` уже есть и держит `homework-reminders`. Точность `time.daily_at` — «в пределах часа после `at`»; для учебных напоминаний этого достаточно. Если понадобится точность 15 минут — отдельный пак меняет `crons` в `wrangler.toml` (строка `чужой файл` в отчёте) и добавляет ветку `controller.cron` в `index.ts`.

**Часовой пояс.** `Asia/Vladivostok` — тот же, что в `lib/notifications.ts:73-88` (`homeworkDueLabel`). «День» для `dedupe_key` и `max_runs_per_day` — локальный день Владивостока.

---

## 8. API (этап 1, пак B): `workers/api/src/routes/automations.ts`

Личный раздел, `requireAuth` на всём роутере; `moduleGate` не применяется — та же причина, что у `routes/notifications.ts:7-11` (личные данные не относятся ни к одному разделу).

| Метод и путь | Что делает |
|---|---|
| `GET /api/v1/automations` | свои правила (`is_active`, `last_run_at`, `title`, `trigger.code`), счётчик активных |
| `POST /api/v1/automations` | создать: тело `{title, trigger, conditions, actions, scope}`; `validateRule` → 422 с перечнем разрешённых кодов; проверка роли для `scope ≠ self` |
| `PATCH /api/v1/automations/:id` | правка своих (чужой → 404); `version++`, `is_active` вкл/выкл |
| `DELETE /api/v1/automations/:id` | удалить своё (журнал остаётся, `rule_id = null`) |
| `POST /api/v1/automations/:id/preview` | «что изменится» (§19.2): на текущих фактах вернуть план действий **без записи**; для `srs.create_card` — текст карточки, для `notify.inapp` — заголовок/текст |
| `GET /api/v1/automations/runs?rule_id=&limit=` | свой журнал (`automation_runs`, последние 50), только свои строки |

Валидация — чистая функция `validateRule` в `workers/api/src/lib/automation-rules.ts` (словари `TRIGGERS`, `ACTIONS`, `CONDITION_FIELDS`, `HREF_WHITELIST`, операторы), по образцу `lib/agent-passport.ts`: маршрут и тест проверяют одно и то же. UI (этап 2): форма «триггер → условие → действие», карточка «что изменится и как отменить» с кнопкой «Выключить», журнал.

---

## 9. Этап 1 (1–2 пака): состав, критерии приёмки, риски

**Пак A — данные и чистая логика (1 пак).**
- `database/migrations/20261221draft_automation_rules.sql` (begin/rollback, preflight/postflight, RLS, уникальный `(rule_id, dedupe_key)`).
- `workers/api/src/lib/automation-rules.ts`: `TRIGGERS`, `ACTIONS`, `validateRule`, `evaluateConditions`, `buildFacts`, `dedupeKey(ruleId, triggerCode, objectId, localDate)`, `planActions(rule, facts, policy)` — без сети и БД.
- `workers/api/src/jobs/automation-engine.ts`: `runAutomationSweep(env, deps)` — выборка правил, дедуп, исполнение `notify.inapp` (insert в `notifications` с `payload.key`), `srs.create_card` (insert в `srs_cards`), лимиты, `skipped`-причины.
- Тесты `workers/api/test/automation-rules.test.js`, `workers/api/test/automation-engine.test.js` (node:test, фейковый клиент, `registerHooks`-обвязка как в `test/account-deletion-job.test.js:1-39`).

**Пак B — API и подключение (1 пак).**
- `workers/api/src/routes/automations.ts` (`GET/POST/PATCH/DELETE`, `preview`, `runs`).
- Две строки в `workers/api/src/index.ts` (§7) — с пометкой `чужой файл` в отчёте.

**Критерии приёмки (проверяемые).**
1. Миграция — файлом, `begin … rollback`, не применена; `grep` показывает `create table if not exists public.automation_rules` и `automation_runs`, `enable row level security`, уникальный индекс `(rule_id, dedupe_key)`.
2. `node --test test/automation-rules.test.js`: `validateRule` отвергает неизвестный код действия/триггера, неизвестное поле условия, >5 действий, `href` вне списка, плейсхолдер вне словаря; `evaluateConditions` — все 6 операторов; `dedupeKey` меняется по дню (Владивосток), объекту и правилу.
3. `node --test test/automation-engine.test.js`: два прогона движка на одних фактах → ровно одна строка `notifications` и одна `srs_cards` (второй прогон `skipped: duplicate`); выключенное правило не исполняется; `service_role` отсутствует → `{skipped:true, reason:"service_role_missing"}`; `scope ≠ self` без роли → действие не выполняется; `max_runs_per_day` соблюдён; `srs.create_card` > 3/сутки → `skipped`; запись идёт только с `user_id` владельца/адресата.
4. Маршрут на фейковой БД: без токена 401; чужой `id` → 404; `POST` с действием вне whitelist → 422; `preview` не делает записей.
5. В `wrangler.toml` новых строк нет; `[[queues]]` нет; почтового действия нет.
6. Точечный `npx tsc --noEmit` в `workers/api` (только типы; полный `npm run check` не запускать) — без новых ошибок.

**Риски.**
- Задержка события до тика (≤ 1 ч) — принято для этапа 1; закрывается очередью/пушем на этапе 3.
- Идемпотентность держится на уникальном индексе: без применённой миграции движок честно вернёт `table_missing`, а маршрут — 503 `DB_UNAVAILABLE`; до применения миграции UI раздела не показывать.
- Спам от `srs.create_card`/`notify.inapp` — лимиты §6, `max_cards ≤ 3`, правило можно выключить одним PATCH; в UI — предпросмотр «что изменится» до включения.
- Чтение `activity_events` за 2 ч (лимит 5000) на каждом тике — цена мала, но при росте ленты окно/лимит пересмотреть; индекс `(user_id, created_at desc)` фильтр по `kind` не покрывает — на объёмах этапа 1 приемлемо, при необходимости добавить индекс `(kind, created_at desc)` отдельной миграцией.
- Часовой пояс и переход на летнее время: Владивосток без DST — фиксированный UTC+10, но `dedupe_key` и «день» считать только через `Asia/Vladivostok`, не через `toISOString().slice(0,10)`.
- Лимиты бесплатного тарифа Workers (§30): бюджет тика (200 правил / 1000 действий), нет фоновых циклов.
- `event.question_checked` и `event.exam_date_soon` — источники не подтверждены (см. §3); до уточнения в каталоге не активны, чтобы не выдумывать данные.
- Telegram: ошибка бота считается `failed` по адресату и не роняет прогон (как в `homework-reminders.ts:297-300`); сообщения — plain text, HTML-экранирование не требуется.

---

## 10. Дорожная карта (соответствие эпику)

| Этап | Пакеты | Содержимое |
|---|---|---|
| 0 | этот документ (pack-241) | дизайн |
| 1 | 2 пака (A, B) | схема-черновик, `automation-rules.ts`, `automation-engine.ts`, маршрут `automations.ts`, 2 триггера + 2 действия, тесты |
| 2 | 2–3 пака | `deadline_in_hours`, `srs_due`, `notify.telegram`, `task.create` (после OS-109), `mark.label`, UI «Автоматизации» с предпросмотром и журналом, чистка `automation_runs` (90 дней), встроенные (не пользовательские) правила поверх того же движка для «повторение просрочено → Сегодня» (OS-113) |
| 3 | 2–3 пака | `webhook.inbound` (admin, HMAC), Cloudflare Queues для push-событий, AI-действие в правиле (последним, через OS-AI-ORCHESTRATION, с бюджетом `ai-usage.ts`) |

**Что НЕ делать (вне рамок):** произвольный JS/выражения/SQL/regex; исходящие HTTP-вызовы; почта до решения о провайдере; действия R3–R4; публичные/групповые шаблоны правил без модели разрешений; вторая шина событий; новый `[[queues]]` и новые cron-строки в этапе 1.

---

## 11. Проверки этого документа (выполнены)

- `git rev-parse HEAD` — `3927e85f…` (на старте пака был `278ce1923a52…`; HEAD сдвинут другим паком, чужие правки в дереве не трогались).
- Прочитаны: `docs/MEDBIOHIM-OS-EPICS-2026-12-21.md:108-114,148`; `workers/api/wrangler.toml:36-52,76-100`; `workers/api/src/index.ts:118-190,313-314,426-495`; `workers/api/src/jobs/*` (6 файлов); `workers/api/src/routes/jobs-status/registry.ts`; `workers/api/src/lib/notifications.ts`, `activity.ts`, `idempotency.ts`, `caller-roles.ts`, `permissions.ts`, `module-access-rules.ts`, `teacher-scope.ts`, `agent-passport.ts`; `workers/api/src/routes/notifications.ts`, `announcements.ts`, `question-fixes.ts`, `tests/04-attempts.ts:156-179`; миграции `20261004_srs_cards.sql`, `20261031_workshop_and_governance.sql:152-161`, `20261114_activity_events.sql`, `20261214230000_agent_passports.sql`, `20261221draft_workspaces.sql`; `src/lib/adaptive-planner.ts`; `workers/api/test/account-deletion-job.test.js`.
- Код, миграции, `package.json`, `wrangler.toml`, `workers/api/src/index.ts` — не менялись.
