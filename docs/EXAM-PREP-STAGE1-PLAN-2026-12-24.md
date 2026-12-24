# Этап 1 — единый экран подготовки к зачётам и экзаменам: точный план

Дата: 2026-12-24. Основание: аудит живого MEDBIOHIM (прод на коммите `4f438423`) и PdfMentor,
концепции Obsidian «Концепция 04 — Адаптивный план подготовки» и «Спецификация 10 — Коллоквиумы и физиология»,
решения владельца `docs/OWNER-DECISIONS-2026-12-24.md`.

## 0. Цель этапа

Студент перед зачётом/экзаменом видит **один экран цели** вместо пяти несвязанных механизмов:
дата из расписания → состав из программы аттестации → серверный прогресс → что делать сегодня
на 15/30/60 минут → пробный прогон в формате события. Новых движков не строим: склеиваем
существующие (`study_plans`, `attestations`, `curriculum_items`, `tests`, `srs_cards`,
`user_topic_progress`, устный экзаменатор, PdfMentor как источник цитат).

## 1. Что уже сделано в этой волне (без изменений прод-БД)

| Что | Файлы | Проверка |
|---|---|---|
| Резолв дублей предмета: расписание ссылается на выключенную строку `subjects` без `slug` — темы ищем у активного дубля по названию | `workers/api/src/routes/study-prep/planning/readiness.ts` | `study-prep-plan-scope`, `study-prep-micro-session` (32/32) |
| Планировщик дней: убран мёртвый фолбэк; при пустых темах — маршрут из 3 шагов (программа → диагностический тест → состав аттестации); глубокие ссылки `?tab=practice&topic=…`, `?tab=tests&topic=…&start=1`, `/cards?tab=packs|review`; шаг «старт» ставится и в день прогона, если событие сегодня/завтра | `workers/api/src/routes/study-prep/planning/days.ts` | те же + `study-prep.test.js` |
| Слияние «План» + «Готовиться»: одна кнопка в ленте, один экран `PrepPlan` (план по дням из `study_plans` + «Акценты ИИ» по запросу через `PrepChecklistBody`), автосохранение черновика при первом открытии, промпт ИИ без сторонних сервисов (Anki/Quizlet) и «что взять с собой» | `AgendaTimeline.tsx`, `PrepPlan.tsx`, `PrepChecklist.tsx`, `src/app/study/page.tsx` | vitest: study (41 файл / 228 тестов), `modal-consumers` |
| Честные пустые состояния: «Слабых тем нет» только при наличии попыток; при 0 попыток — «попыток по темам ещё нет» | `src/components/physiology/colloquium/ProgressPanel.tsx` | vitest physiology |
| `/tickets`: пустые банки (0 опубликованных вопросов) не предлагаются; legacy-банк помечается пояснением; убран текст «Не карточки SRS» | `useTicketsPage.ts`, `TicketControls.tsx`, `src/app/tickets/page.tsx` | vitest tickets |
| OS-конструктор мини-приложений: страница `/apps`, редактор, рендерер 7 блоков на реальных данных, прогресс в `os_app_runs` (`GET/PUT /apps/:id/run`), пункт меню, контракт страницы | `workers/api/src/routes/apps.ts`, `src/lib/api/apps.ts`, `src/components/apps/*`, `src/app/apps/page.tsx`, `endpoints.ts`, `navigation-manifest.ts`, `nav-config.ts`, `test/fixtures/page-contracts.json` | `apps.test.js`, `apps-runs.test.js` (13/13), architecture/manifest/request-budget (19/19), tsc web+worker |
| PdfMentor: мок `exam.check` понимает плоский `expected_points` и честно падает без эталона (вместо «0 из 0»); автобилеты из разметки `GET /exam/tickets` + кнопка «Получить билет из источника»; автоопрос статуса обработки с первого тика, `router.refresh()` по завершении, статусы отсутствующих задач не «…»; обрезка карточек по границе слова/предложения | `packages/ai/src/adapters/mock.ts`, `apps/web/src/app/api/projects/[id]/exam/tickets/route.ts`, `exam/practice.tsx`, `processing-panel.tsx`, `globals.css` | `pnpm test` (33 файла / 256 тестов), `pnpm typecheck` |

## 2. Ограничения открытого дерева и очереди агентов

На момент волны в `medbiohim-main` незакоммичены файлы активных паков (`ARCH-GUARDS`,
`TEACHER-ARCHIVED-SOURCES`, `BANK-FALSE-ERROR`, `У-022b`):
`src/app/tests/bank/[id]/page.tsx`, `src/components/tests-hub/bank/useTestBank.ts`,
`workers/api/src/routes/search/sources/questions.ts`, `workers/api/src/routes/teacher/*`,
`workers/api/src/routes/tests/shared.ts`, `TASK_QUEUE.json`. Их не трогаем.
Все новые изменения — в отдельных файлах или свободных участках; прод-БД и Cloudflare не меняем.
Миграции ниже — **черновики** в формате `begin … rollback;` (защита от случайного применения).

## 3. Оставшиеся задачи Этапа 1

### S1-A. Серверный прогресс аттестаций (замена localStorage)
Сейчас прогресс `AttestationRunner` живёт в `localStorage` ключа
`attestation-progress:<userId|guest>:<subject_slug>:<slug>` (см. `src/lib/attestation-storage.ts`):
`read[]`, `correct[]`, `tasks[]`, `checked[]`, `answers{}`, `drafts{}` — на телефоне его нет.

- **Миграция (черновик):** `database/migrations/20261224draft_attestation_progress.sql` —
  таблица `public.attestation_progress` (одна строка на `user_id + subject_slug + attestation_slug`,
  jsonb `state`, `updated_at`), RLS owner-only, `grant … to authenticated`, `revoke … from anon`.
- **API:** новый домен `workers/api/src/routes/attestation-progress.ts` (или поддомен `study-prep`):
  - `GET /attestations/progress?subject_slug=…&slug=…` → `{ state }` (свой прогресс; нет строки — `{}`);
  - `PUT /attestations/progress` → upsert `{ subject_slug, slug, state }`, валидация: объект ≤ 32 КиБ,
    ключи только из белого списка (`read/correct/tasks/checked/answers/drafts`), размеры массивов ≤ 500,
    `drafts` ≤ 20 000 символов на запись; `user_id` только из сессии; `42P01` → 503 `DB_UNAVAILABLE`.
  - Монтировать в `workers/api/src/index.ts` под `gatedModule("academic", …)`.
- **Клиент:** `src/lib/api/attestationProgress.ts` + в `AttestationRunner`:
  гидратация из API при входе (сервер приоритетнее localStorage; при 401/503 — fallback на localStorage),
  запись — debounce 800 мс + `navigator.sendBeacon`/flush при `visibilitychange`; офлайн-очередь через существующий `src/lib/offline.ts`.
- **Критерии приёмки:** прогресс, поставленный в браузере, виден в другом браузере/на телефоне после входа;
  при недоступном API страница работает как раньше; `tsc` и тесты зелёные; SQL-черновик содержит preflight/postflight
  (таблица, RLS, 4 политики, гранты, 0 строк данных).

### S1-B. Бюджет времени и пересборка плана
- **Миграция (черновик):** `database/migrations/20261224draft_study_plan_daily_budget.sql` —
  `alter table public.study_plans add column if not exists daily_minutes integer not null default 30
  check (daily_minutes between 5 and 240)`; preflight — колонки нет, postflight — колонка есть, default 30.
- **Код:** `workers/api/src/routes/study-prep/planning/days.ts` — параметр `dailyMinutes` (по умолчанию 30):
  ограничивать число шагов в день (оценка минут: разбор темы 15, тест 10, карточки 10, прогон 20),
  лишние темы переносить на следующие учебные дни, не назначать больше `dailyMinutes` в день;
  `01-plan.ts` GET/POST читают `daily_minutes` из `study_plans` и `user_preferences.study_daily_minutes`;
  `PATCH /study-prep/plan/:id` принимает `{ daily_minutes }` и пересобирает `days` (с сохранением `done` по `id`/ключу шага).
- **Клиент:** `PrepPlan.tsx` — переключатель 15 / 30 / 60 мин в шапке; «Сжать повторения» уже есть.
- **Критерии приёмки:** при 810-минутной нагрузке на день (как на старом `/study`) план не превышает выбранный бюджет;
  смена бюджета не теряет отметки `done`; тесты на `buildPlanDays` (0 тем, 1 день, 20 дней, бюджет 15/60).

### S1-C. Единый вход в устный прогон
- **Проблема:** `/tests/preparation/[id]/oral` (`OralExamTrainer`) не имеет входных ссылок; голосовой
  `ExamScreen` запускается только через `SiteFocus` на `/tools?tab=tutor`.
- **Код:** в `AttestationRunner`/`AttestationsHub` и в `PrepPlan` — кнопка «Устный прогон»:
  - если у цели есть тест/подготовка — переход на `/tests/preparation/<id>/oral?topic=<topicKey>`;
  - если есть `scheduleEntryId` и `subjectSlug` — переход на `/tools?tab=tutor&exam=1&subject=<slug>&topic=<topic>`
    (расширить `useSearchParams` в `TutorWorkspace`/`SiteFocusProvider` для автозапуска `ExamScreen`);
  - зачёт по химии/физиологии: билет из 2–3 вопросов (из `exam_questions` с `for_ticket` и из тем аттестации)
    → ответ голосом/текстом → разбор пропущенных пунктов рубрики до показа эталона.
- **Критерии приёмки:** из карточки события и из аттестации ровно один клик до устного режима;
  возврат «назад» ведёт на исходный экран; тесты на наличие ссылок и query-параметров.

### S1-D. Программа аттестации как источник шагов плана
- **Проблема:** `buildPlanDays` берёт только темы `curriculum_items`; состав аттестации (3 этапа, 5 тестов, 3 задачи, порог 70)
  в план не попадает.
- **Код:** `workers/api/src/routes/study-prep/planning/readiness.ts` (или новый `attestations.ts`):
  для события `credit|exam|colloquium|control_work` искать программу аттестации по `(subject_slug, kind)` и
  добавлять в `PrepItem` шаги:
  - «Этап N: <название>» → `/subjects/<slug>/attestations/<attestation_slug>`;
  - «Тест: <название>» → `/tests?open=<testId>` (или `/subjects/<slug>?tab=tests&open=<testId>`);
  - «Задача: <название>» → соответствующая вкладка этапа.
  Тип шага — расширить `PrepItem.kind` значениями `attestation_stage|attestation_test|attestation_task` (UI уже рисует иконку по kind при желании).
- **Критерии приёмки:** у зачёта химии план содержит этапы/тесты/задачи из аттестации; клики ведут на конкретные экраны;
  старые тесты планировщика проходят (регэкспы `study-prep-plan-scope` не ломаются).

### S1-E. Блок «Допуски и долги» первым
- **Код:** новый компонент `src/components/study/PrepDebts.tsx` (данные — `getAcademicState().debts`, `useStudySources().assignments`, `planner.homeworks` с `due_date < event_date` и `my_status === "pending"`):
  список «закрыть до допуска» с ссылками (`/homework`, `/study#assignments`), сортировка: просроченные → ближайшие.
  Вставить в `PrepPlan` перед днями плана (только для `credit|colloquium|control_work`).
- **Критерии приёмки:** при наличии долгов они показываются первыми с причиной и дедлайном; при 0 долгов блок не рисуется.

### S1-F. Чистота банков перед строгим режимом
- **Код:** поверх решений владельца (`docs/OWNER-DECISIONS-2026-12-24.md`) — контрактный тест
  `workers/api/test/strict-bank-cleanliness.test.js`: в `strict`-режим (`?mode=exam`) не попадают вопросы
  с `self_check`/`missing`-эталоном и связи с архивом; SQL-черновики чистки — из решений владельца.
- **Критерии приёмки:** тест фиксирует фильтр; UI строгого режима не показывает «спорные» вопросы.

### S1-G. Пересчёт протухших планов
- **Код:** в `01-plan.ts` GET: если `saved.event_date` в прошлом или `days` содержат даты < `isoToday()`
  и `event_date >= isoToday()` — пересобрать `days` от сегодняшнего дня, сохранить `done` по совпавшим шагам.
  На `/study` блок «План подготовки» больше не показывает ноябрьские даты.
- **Критерии приёмки:** тест: план с прошлыми датами пересобирается на открытии, отметки сохраняются.

### S1-H. Четыре честных индикатора готовности
- **Код:** `readiness.ts` + `PrepPlan.tsx`: вместо одного `mastery_pct` — четыре значения:
  - «просмотрено» — `user_topic_progress.percent > 0` по темам события;
  - «узнаю в тесте» — доля верных ответов последнего полного теста по темам события;
  - «могу рассказать» — доля закрытых устных/письменных пунктов аттестации (`attestation_progress`);
  - «устойчиво через 3+ дня» — повторный верный ответ по теме после паузы ≥ 3 дней (`test_answers`/`srs_reviews`).
  Если данных нет — «не измерено» (не 0%).
- **Критерии приёмки:** UI показывает 4 индикатора с подсказкой «как измерено»; при отсутствии данных — «не измерено».

## 4. Порядок и зависимости

1. **S1-A** (миграция + API + клиент) — без зависимостей, даёт общий серверный прогресс.
2. **S1-G** и **S1-B** (пересчёт плана, бюджет) — зависят от `study_plans` (уже есть) и черновика `daily_minutes`.
3. **S1-C** (устный прогон) и **S1-D** (аттестация в плане) — независимы, дают основной сценарий зачёта.
4. **S1-E** (долги), **S1-F** (чистота), **S1-H** (индикаторы) — поверх готового экрана цели.
5. Этап 2 (симулятор экзамена, SRS по ошибкам, PdfMentor-мост) — после приёмки Этапа 1.

## 5. Проверка и откат

- Перед применением каждой миграции: `begin … rollback` → сверка preflight/postflight → только потом
  замена на `commit` отдельным осознанным действием (прод-БД в этой волне не трогается).
- Код Этапа 1 откатывается по файлам; миграции — обратными SQL в конце каждого черновика (комментарий).
- Обязательные гейты: `npm run typecheck`, `npx vitest run`, `node --test workers/api/test/*.test.js`,
  `node --test test/architecture-fitness.test.mjs test/page-contracts.test.mjs test/page-request-budget.test.mjs test/manifest-reality.test.mjs`.
- Для PdfMentor: `corepack pnpm typecheck && corepack pnpm test`.

## 6. Реализация 25.12 — S1-A…S1-H закрыты в коде

Все восемь задач реализованы. **Миграции применены к прод-БД 25.12** (транзакционно,
preflight/postflight сверены: `attestation_progress` — таблица + RLS + 4 политики,
0 строк; `study_plans.daily_minutes` — integer default 30 + check 5..240, существующим
планам проставлен дефолт). Хостед-PdfMentor проверен живьём: регистрация → вход →
проекты на https://web-mistacen1.vercel.app работают против Supabase.

| Задача | Что сделано | Файлы |
|---|---|---|
| S1-A | `GET/PUT /attestation-progress` (валидация state: только read/correct/tasks/checked/answers/drafts, ≤32 КиБ), монтирование под `gatedModule("academic")`; клиент `src/lib/api/attestationProgress.ts` + хук `src/lib/attestation-sync.ts`; AttestationRunner подмешивает серверное состояние и пишет правки с debounce 800 мс, localStorage остаётся офлайн-полкой | `workers/api/src/routes/attestation-progress.ts`, `workers/api/src/index.ts`, `src/lib/api/attestationProgress.ts`, `src/lib/attestation-sync.ts`, `src/components/attestations/AttestationRunner.tsx` |
| S1-B | `daily_minutes` (5..240) в plan-payload; `GET /plan?minutes=`, `POST {daily_minutes}`, `PATCH /plan/:id {daily_minutes}` пересобирает дни с переносом отметок (`mergeDoneDays`); `buildPlanDays` пакует шаги по бюджету (оценка минут в `estimateMinutes`); в PrepPlan — переключатель 15/30/60 | `planning/days.ts`, `plan/01-plan.ts`, `src/components/study/PrepPlan.tsx`, `src/lib/api/misc.ts` |
| S1-C | Кнопка «Устный прогон голосом» в PrepPlan (билет аттестации → `/tests/preparation/:id/oral`, иначе `siteFocusHref` в звонок тьютора) и «Отвечать устно» на странице подготовки теста | `src/components/study/PrepPlan.tsx`, `src/app/tests/preparation/[id]/page.tsx` |
| S1-D | Воркер подмешивает программу аттестации в план (`loadEventAttestation` из `site_content`, тип ↔ вид события): шаг «Состав аттестации» + «Полный проход» (`/tests?open=<test_id>`) в первый день и в финальный прогон; в PrepPlan — карточка «Программа аттестации» | `planning/attestation-plan.ts`, `plan/01-plan.ts`, `planning/days.ts`, `PrepPlan.tsx` |
| S1-E | Блок «Допуски и долги» первым: академические долги + просроченные/требующие пересдачи отработки с дедлайном не позже события | `src/components/study/PrepDebts.tsx`, `PrepPlan.tsx`, `src/app/study/page.tsx` |
| S1-F | Контрактный тест чистоты банков: архив не попадает в сборки тестов (`tests/shared.ts`), билеты — только `is_published` + `for_ticket` с честным 404, план подготовки без ИИ | `workers/api/test/strict-bank-cleanliness.test.js` |
| S1-G | Протухший план пересобирается на GET (прошлые даты при живом событии), отметки переносятся; прошедшее событие не трогается | `planning/days.ts` (`isPlanStale`), `plan/01-plan.ts` |
| S1-H | Четыре индикатора в payload (`indicators: {viewed,total,durable}`) и чипами в PrepPlan: «Просмотрено», «Узнаю в тесте», «Могу рассказать» (порог аттестации), «Устойчиво 3+ дня»; без данных — «не измерено» | `planning/days.ts` (`planIndicators`), `plan/01-plan.ts`, `PrepPlan.tsx` |

Тесты: `workers/api/test/plan-budget.test.js` (7), `attestation-progress.test.js` (3),
`strict-bank-cleanliness.test.js` (4); гейты архитектуры/контрактов/бюджета запросов — зелёные;
`tsc` web+worker — чисто. Контракт страницы аттестации поднят 11 → 12 (осознанно, S1-A).
