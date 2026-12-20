# AUDIT-AUTH — маршруты воркера без авторизации/guard (read-only)

Волна 19 · pack-183 · 21.12.2026

- Репозиторий: `medbiohim-main`; аудит выполнен на коммите `31a043ff03545c1ea2de0ed16551e81e64d80320`.
- На момент сдачи `workers/api/src/**` и `workers/api/test/**` не отличаются от этого коммита (`git diff --stat 31a043ff HEAD -- workers/api/src workers/api/test` — пусто); HEAD ушёл вперёд только по `docs/`.
- Область: `workers/api/src/routes/**` — только изменяющие маршруты `POST/PUT/PATCH/DELETE` (`.all(` и `GET` не входят). Код не менялся; создан только этот отчёт.

## 1. Методика

1. Из `workers/api/src/index.ts` разобраны все `v1.route(prefix, expr)` (99 вызовов; 41 `gatedModule`, 14 `studentOnly`, 4 `authorOnly`, 40 raw-монтирований) и 6 алиасов-обработчиков (`v1.get/v1.post`).
2. В `workers/api/src/routes/**` извлечены все вызовы `.(post|put|patch|delete)(` на Hono-роутерах (по объявлению `new Hono` / типу параметра `*Router|*App|*Env|*Hono`; ложные срабатывания на `.put()`/`.delete()` хранилищ — `storage.ts`, `files.ts`, `mentor/store.ts`, `tests/assignment-gate.ts` — исключены).
3. Для каждого маршрута собрана цепочка: mount-wrapper из `index.ts` → файловый `.use(...)` → inline-middleware → проверка роли в обработчике (`gate/hasRole/isAdmin/isModerator/callerRoles/requireAdminRole/requireContentOwnership/...`).
4. Проверен порядок/тени: полные пути всех монтирований сопоставлены попарно (ранний паттерн против позднего пути) — пересечений/теней нет; дублей `(метод, полный путь)` нет.

## 2. Сводка

- Всего изменяющих маршрутов: **299** в 148 файлах: POST 193, PATCH 50, DELETE 41, PUT 15.
- По типу монтирования: `gatedModule` — 118, `studentOnly` — 21, `authorOnly` — 11, raw — 149.
- Inline-middleware: `requireAuth` — 265, `requireAdmin` — 10, без inline-middleware — 27 (из них файловый `.use("*", requireAuth)` в `agents.ts`, `colloquium.ts`, `colloquium/attempts.ts`, `colloquium/drawings.ts`, `own-quiz.ts`, `trainer-atlas.ts`; остальные — публичные/секретные, §5).
- Без авторизации в mount/file-use/inline вообще: **16** маршрутов — все проверены вручную, все с собственным guard'ом или осознанно публичные (§5).
- Маршрутов под `/api/v1/admin/*`: 68 (POST 35, PATCH 12, PUT 9, DELETE 12); у всех `requireAuth` + проверка роли: `gate()/hasRole()/isAdmin()/requireAdminRole()` в обработчике — 64, `requireAdmin`-middleware — 1 (`admin-ai-events.ts:16`), файловый `use("*", requireAdmin)` — 1 (`trainer-atlas.ts` на `/admin/atlas`), делегированный `setLectureStatus → gate` — 2 (`admin/lectures.ts:159-160`).

## 3. Критично — 0

Маршрутов, где изменяющее действие доступно анонимному пользователю без секрета/подписи/rate limit'а, **не найдено**. 16 маршрутов без `requireAuth` в цепочке — либо auth-by-design, либо прикрыты собственным секретом/HMAC (таблица §5).

## 4. Стоит посмотреть

### 4.1. Деструктивные админ-DELETE без `checkDestructiveAdmin` (У-464/У-464b закрыли только часть)

Guard `checkDestructiveAdmin` (`lib/admin-guards.ts`: fail-closed 403 `DESTRUCTIVE_ADMIN_BLOCKED`, если `ALLOW_DESTRUCTIVE_ADMIN != 1` и `APP_ENV` не dev) стоит на 7 маршрутах: `admin-account.ts:48`, `admin-attestations.ts:138`, `admin-database.ts:224`, `admin-database.ts:260`, `admin-parity/audit.ts:113`, `admin-schedule/04-rollback.ts:9`, `admin-schedule/06-entry-delete.ts:9`.

**Жёсткие/необратимые по эффекту — без guard'а:**

| файл:строка | метод | путь | что делает | риск | рекомендация |
|---|---|---|---|---|---|
| `admin-parity/homeworks.ts:135` | DELETE | `/homeworks/:id` | жёсткий DELETE строки `homeworks` после проверки активности (ответы/прогресс/вложения) и владения: `gate(c, MANAGERS)` + `requireContentOwnership` | средний | жёсткое удаление homeworks без checkDestructiveAdmin — добавить guard У-464 |
| `admin/announcements.ts:85` | DELETE | `/announcements/:id` | удаление объявления перезаписью `site_content.announcements`: `gate(c, STRICT_ADMINS)` | средний | удаление объявления перезаписью site_content без checkDestructiveAdmin — добавить guard У-464 |
| `admin/lectures.ts:180` | DELETE | `/lectures/:id` | удаление лекции из стора (`readLectures`/`writeLectures`) + снятие с публикации в `histology_lectures`: `gate(c, MANAGERS)` + `requireContentOwnership` | средний | удаление лекции перезаписью стора без checkDestructiveAdmin — добавить guard У-464 |
| `admin/questions.ts:64` | DELETE | `/questions/:id` | жёсткий DELETE строки `exam_questions` (пользовательский RLS-клиент), `gate(c, CONTENT_MODERATORS)` | средний | жёсткое удаление exam_questions без checkDestructiveAdmin — добавить guard У-464 |
| `admin/trainer-cards.ts:333` | DELETE | `/trainer-cards/:id/images/:imageId` | жёсткий DELETE `trainer_card_images` сервисным ключом (`createServiceClient(c.env) ?? supabase`), `gate(c, STRICT_ADMINS)` | средний | жёсткое удаление trainer_card_images сервисным ключом без checkDestructiveAdmin — добавить guard У-464 |

**Мягкие (soft-delete/reject/unpublish) — guard не обязателен, но в реестре У-464b не отмечены:**

| файл:строка | метод | путь | эффект |
|---|---|---|---|
| `admin-parity/community.ts:55` | DELETE | `/community/:id` | soft (is_deleted=true) — guard не обязателен |
| `admin-parity/materials.ts:117` | DELETE | `/materials/:id` | soft (is_published=false) — guard не обязателен |
| `admin-parity/materials.ts:139` | DELETE | `/materials/file/:id` | soft (status=deleted, binary остаётся) — guard не обязателен |
| `admin/telegram.ts:204` | DELETE | `/telegram/drafts/:id` | rejectHomeworkDraft (смена состояния черновика) — guard не обязателен |

### 4.2. `/auth/refresh` — единственный `/auth/*` без rate limit

`workers/api/src/routes/auth/01-session.ts:106` — `POST /auth/refresh` разбирает `refresh_token` и зовёт `supabase.auth.refreshSession` без `rateLimit(...)` (у `/login` 20/60, `/register` 10/3600, `/recover` 5/3600 по IP). Риск низкий (токен высокоэнтропийный), но онлайн-перебор ничем не ограничен на уровне воркера; рекомендация — добавить `rateLimit(c.env, "auth:refresh:${ip}", ...)`.

### 4.3. `gatedModule` fail-open (осознанно, но важно для оценки остаточного риска)

`moduleGate` (`workers/api/src/lib/module-access.ts:169-238`) пропускает запрос дальше (`next()`), если: (а) `catch` на любом шаге (ошибка БД/RLS) — `console.error` + `next()`; (б) не сконфигурирован сервисный клиент → `allowed = {"*"}`; (в) таблицы `app_modules`/`user_module_access`/`group_module_access` не применены → `missing: true` → `allowed = {"*"}`. `teacherBlock` (`lib/module-access.ts:248-274`) на `catch` тоже вызывает `next()` — то есть при недоступной БД teacher попадёт в студенческий маршрут (роль не пересчитана). Это задокументировано в шапке `module-access.ts` ("нельзя закрыть весь сайт из-за отсутствующей миграции"), но это не fail-closed; если требуется жёсткий режим — возвращать 503 в `catch` (либо хотя бы для `teacherBlock`).

### 4.4. Модули, которые не гейтятся `moduleGate`

`gatedModule` используется для 13 ключей: `subjects` (23 монтирования), `academic` (3), `schedule` (3), `tutor` (2), `library` (2), `assignments`, `attestations`, `calculators`, `community`, `group`, `progress`, `search`, `workshop` (по 1).

- В `app_modules` (миграция `20261106100000_module_access.sql:32`) есть ещё ключи `university` и `atlas` — ни один маршрут их не проверяет (`atlas` — `/admin/atlas` закрыт `requireAdmin`; `university` не встречается в коде воркера).
- `studentOnly` = `requireAuth + teacherBlock` (без `moduleGate`): dashboard, groups, lesson-plan, curriculum, homeworks/homework, topics, planner, attendance, my, favorites, notes, activity, sessions — т.е. 21 маршрут доступен любому вошедшему (включая студента без выданных прав на раздел), teacher отсечён. Это дизайн, а не дыра, но Access Control эти разделы не покрывает.
- `authorOnly` = `requireAuth` (без `moduleGate`): submissions, my-lectures, my-tools, my-questions — 11 маршрутов; изоляция данных по `user.id`/`author_id` в обработчиках. В `submissions` проверка роли `teacher.submissions.grade` внутри обработчика (см. комментарий в `index.ts`).
- Raw-монтирования: 40 (149 маршрутов) — от `requireAuth`-только доступа до специальных guard'ов; полный перечень — §6.

### 4.5. Прочее

- `colloquium.ts` (createColloquiumRouter) навешивает `requireAuth` через динамический `import("../middleware/auth.ts")` с расширением `.ts` (`colloquium.ts:73-76`, `colloquium/attempts.ts:193-196`, `colloquium/drawings.ts:127-130`) — на рантайме воркера работает (есть тесты), но это не типичный для бандла динамический импорт; при смене сборщика/резолвера может отвалиться. В отчёте — как наблюдение, не как дефект авторизации.
- Внешние алиасы из `index.ts` (`v1.post("/files/upload")`, `v1.post("/bookmarks/toggle")`, `v1.get("/plans")`, `v1.get("/auth/me")`, `v1.get("/bookmarks")`, `v1.get("/subjects-catalog")`) вызывают `router.fetch(rewriteRequest(...))` в обход mount-wrapper'ов, но попадают в собственные inline-`requireAuth` целевого файла: `storage.ts:33`, `favorites.ts:89`, `curriculum.ts:37`, `me.ts:9`, `favorites.ts:76`, `plans.ts:44` — проверено по коду; тесты `contracts.test.js` проходят.

## 5. Осознанно публично: изменяющие маршруты без `requireAuth`

16 маршрутов (все — без `requireAuth` в mount/file-use/inline; проверены по обработчику):

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/auth/login` (`auth/01-session.ts:10`) | POST | — (публичный, см. §5) | осознанно (вход) | rateLimit 20/60 по IP; оставить |
| `/api/v1/auth/register` (`auth/01-session.ts:49`) | POST | — (публичный, см. §5) | осознанно (регистрация) | rateLimit 10/3600 по IP + HIBP; оставить |
| `/api/v1/auth/refresh` (`auth/01-session.ts:106`) | POST | — (публичный, см. §5) | низкий | единственный /auth/* без rateLimit — добавить лимит по IP как у /login |
| `/api/v1/auth/logout` (`auth/01-session.ts:130`) | POST | — (публичный, см. §5) | осознанно | logout best-effort, verifyBearer опционально; оставить |
| `/api/v1/auth/recover` (`auth/01-session.ts:145`) | POST | — (публичный, см. §5) | осознанно (сброс пароля) | rateLimit 5/3600 по IP; ответ всегда sent:true; оставить |
| `/api/v1/auth/telegram/webapp` (`auth/02-telegram.ts:11`) | POST | — (публичный, см. §5) | осознанно (Telegram-вход) | проверка initData (HMAC) + rateLimit 20/60; оставить |
| `/api/v1/auth/telegram/widget` (`auth/02-telegram.ts:85`) | POST | — (публичный, см. §5) | осознанно (Telegram-вход) | проверка подписи widget + rateLimit 20/60; оставить |
| `/api/v1/external-platforms/click` (`external-platforms.ts:23`) | POST | — (публичный, см. §5) | низкий (осознанно публичный) | rateLimit по IP 60/60 уже есть; оставить |
| `/api/v1/mentor/documents/access` (`mentor/documents.ts:165`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyDocumentRequest + rateLimit; fail-closed без BRIDGE_SECRET; оставить |
| `/api/v1/mentor/sso/exchange` (`mentor/index.ts:158`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyBridgeSignature + rateLimit 60/60; fail-closed; оставить |
| `/api/v1/mentor/results` (`mentor/results.ts:111`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyBridgeSignature; fail-closed; оставить |
| `/api/v1/telegram/ingest` (`telegram-ingest/02-ingest.ts:12`) | POST | — (публичный, см. §5) | низкий (секрет вебхука) | verifyIngestRequest constant-time / делегированный verifier + per-IP лимит; fail-closed 503; оставить |
| `/api/v1/telegram/internal/trainer/review` (`telegram-trainer/02-review.ts:9`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/internal/trainer/challenge/check` (`telegram-trainer/03-challenge.ts:94`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/internal/trainer/prefs` (`telegram-trainer/04-prefs.ts:49`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/account-link/confirm` (`telegram.ts:14`) | POST | — (публичный, см. §5) | низкий (осознанно: секрет бота) | constantTimeEqual по TELEGRAM_WEBHOOK_SECRET/TELEGRAM_INTERNAL_SECRET; fail-closed 503 |

## 6. Монтирование и порядок в `index.ts`

- Всего `v1.route(...)`: 99. Wrap-обёртки: `gatedModule(moduleKey, router[, {denyRoles}])` — 41; `studentOnly(router)` — 14; `authorOnly(router)` — 4; прямой `v1.route(prefix, router)` — 40.
- Порядок: все `v1.route(...)` регистрируются до `v1.all("/profile", 404)` и `v1.all("*", 501)`; древовидного перехвата нет. Проверка теней (ранний `:param`-паттерн против позднего пути в том же методе) — 0 совпадений; дублей `(метод, полный путь)` — 0.
- Монтирования с общим префиксом: `/me` (gatedModule me-next-step → raw me), `/questions` (7 роутеров: questionsPractice, questionOfDay, questionsConfidence, questionTraps, questions, questionComments, questionFixes), `/tests` (preparation → tests), `/schedule` ×3, `/telegram` ×4, `/admin` ×8, `/` (block8, flags, plans), `/homework` и `/homeworks` (один и тот же `homework`), `/ai` и `/ai/config` — пересечений путей нет.
- Алиасы-обработчики `v1.get/v1.post` (6 шт.) не добавляют новых изменяющих поверхностей: `/files/upload` → `storage.ts:33` (`requireAuth`), `/bookmarks/toggle` → `favorites.ts:89` (`requireAuth`); остальные — GET.
- `v1.route("/admin", adminRoutes)` и `v1.route("/admin", ...)` ×8: все 68 изменяющих маршрутов имеют `requireAuth` + проверку роли (64 — `gate()` в обработчике, 1 — `requireAdmin`-middleware, 1 — файловый в `trainer-atlas.ts`, 2 — `setLectureStatus → gate`); `admin-schedule` проверяет `isAdmin(c)` в обработчиках (`admin-schedule/shared.ts:7-12`), `admin-database` — `requireAdmin` из `lib/permissions`, `admin-account` — `requireAdminRole`, `admin-workshop-convert` — `isModerator`/`hasCapability("workshop.moderate")`, `trainer-atlas` (`/admin/atlas`) — `trainerAtlas.use("*", requireAuth, requireAdmin)`.

## 7. Полная таблица изменяющих маршрутов (299)

Столбцы: полный маршрут (`файл:строка`) | метод | middleware (mount + файловый `.use` + inline + роль в обработчике) | риск | рекомендация.


### mount: `/auth[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/auth/login` (`auth/01-session.ts:10`) | POST | — (публичный, см. §5) | осознанно (вход) | rateLimit 20/60 по IP; оставить |
| `/api/v1/auth/register` (`auth/01-session.ts:49`) | POST | — (публичный, см. §5) | осознанно (регистрация) | rateLimit 10/3600 по IP + HIBP; оставить |
| `/api/v1/auth/refresh` (`auth/01-session.ts:106`) | POST | — (публичный, см. §5) | низкий | единственный /auth/* без rateLimit — добавить лимит по IP как у /login |
| `/api/v1/auth/logout` (`auth/01-session.ts:130`) | POST | — (публичный, см. §5) | осознанно | logout best-effort, verifyBearer опционально; оставить |
| `/api/v1/auth/recover` (`auth/01-session.ts:145`) | POST | — (публичный, см. §5) | осознанно (сброс пароля) | rateLimit 5/3600 по IP; ответ всегда sent:true; оставить |
| `/api/v1/auth/telegram/webapp` (`auth/02-telegram.ts:11`) | POST | — (публичный, см. §5) | осознанно (Telegram-вход) | проверка initData (HMAC) + rateLimit 20/60; оставить |
| `/api/v1/auth/telegram/widget` (`auth/02-telegram.ts:85`) | POST | — (публичный, см. §5) | осознанно (Telegram-вход) | проверка подписи widget + rateLimit 20/60; оставить |

### mount: `/subjects[gatedModule(subjects)]` — Глобальный каталог предметов (создание, переименование, архив) меняет только администратор: преподаватель работает со с…

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/subjects/` (`subjects.ts:334`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/subjects/:id` (`subjects.ts:351`) | PATCH | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/subjects/:id` (`subjects.ts:369`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/groups[studentOnly]` — Запись групп и членства — только администратор (план §10): преподаватель не создаёт группы и не назначает себе студенто…

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/groups/` (`groups.ts:102`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/groups/:id` (`groups.ts:116`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/groups/:id` (`groups.ts:149`) | DELETE | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/groups/:id/members` (`groups.ts:225`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/groups/:id/members/:userId` (`groups.ts:264`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/groups/:id/members/:userId` (`groups.ts:296`) | DELETE | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |

### mount: `/schedule[gatedModule(schedule)]` — Персональный iCal-фид → личные события студента.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/schedule/ical` (`schedule-ical.ts:116`) | POST | gatedModule(schedule)→requireAuth+moduleGate(schedule) ; requireAuth | — | — |
| `/api/v1/schedule/ical/:id` (`schedule-ical.ts:266`) | DELETE | gatedModule(schedule)→requireAuth+moduleGate(schedule) ; requireAuth | — | — |

### mount: `/homeworks[studentOnly] , /homework[studentOnly]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/homeworks/smart-parse` (`homework/01-create.ts:12`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/homeworks/` (`homework/01-create.ts:82`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/homeworks/:id/submit` (`homework/02-submit.ts:10`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/homeworks/:id/progress` (`homework/02-submit.ts:121`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/homeworks/:id` (`homework/04-edit.ts:10`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/homeworks/:id` (`homework/04-edit.ts:106`) | DELETE | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |

### mount: `/assignments[gatedModule(assignments)]` — Личный трекер отработок («что сдано, что отрабатывать»).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/assignments/` (`assignments.ts:79`) | POST | gatedModule(assignments)→requireAuth+moduleGate(assignments) ; requireAuth | — | — |
| `/api/v1/assignments/:id` (`assignments.ts:116`) | PATCH | gatedModule(assignments)→requireAuth+moduleGate(assignments) ; requireAuth | — | — |
| `/api/v1/assignments/:id` (`assignments.ts:166`) | DELETE | gatedModule(assignments)→requireAuth+moduleGate(assignments) ; requireAuth | — | — |

### mount: `/topics[studentOnly]` — Прогресс по темам программы: «сдано / не сдано / отработка» на уровне каждой темы предмета.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/topics/:id/progress` (`topics.ts:25`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/topics/:id/pyramid` (`topics.ts:89`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth ; +роль в обработчике | — | — |

### mount: `/submissions[authorOnly]` — Область проверки работы.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/submissions/:id/grade` (`submissions.ts:60`) | POST | authorOnly→requireAuth ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/submissions/:id/return` (`submissions.ts:127`) | POST | authorOnly→requireAuth ; requireAuth ; +роль в обработчике | — | — |

### mount: `/academic[gatedModule(academic)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/academic/sync` (`academic.ts:14`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/academic/state` (`academic.ts:186`) | PUT | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/academic/ai-plan` (`academic.ts:235`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |

### mount: `/study-prep[gatedModule(academic)]` — GET /study-prep/summary — дневная сводка для виджета на /study: серия дней, цель по вопросам и XP за сегодня.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/study-prep/goal` (`study-prep/daily-goal-routes.ts:133`) | PATCH | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/micro-session` (`study-prep/micro-session-routes.ts:202`) | PATCH | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/plan` (`study-prep/plan/01-plan.ts:77`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/plan/:id` (`study-prep/plan/01-plan.ts:163`) | PATCH | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/plan/:id/compress` (`study-prep/plan/01-plan.ts:233`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/agent` (`study-prep/plan/02-agent.ts:11`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/agent/report` (`study-prep/plan/02-agent.ts:134`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/quests/chest` (`study-prep/quest-routes.ts:28`) | POST | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |
| `/api/v1/study-prep/agent/items/:id` (`study-prep/quest-routes.ts:188`) | PATCH | gatedModule(academic)→requireAuth+moduleGate(academic) ; requireAuth | — | — |

### mount: `/attendance[studentOnly]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/attendance/:entryId` (`attendance.ts:11`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |

### mount: `/lectures[gatedModule(subjects)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/lectures/:id/cloze` (`lectures/01-cloze.ts:34`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/lectures/:id/cheatsheet` (`lectures/03-media.ts:14`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/lectures/:id/podcast` (`lectures/03-media.ts:100`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/lectures/:id/slides` (`lectures/04-slides.ts:13`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/my-lectures[authorOnly]` — Авторские занятия: обычный пользователь видит, правит и публикует только свои лекции.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/my-lectures/` (`my-lectures.ts:99`) | POST | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-lectures/:id` (`my-lectures.ts:136`) | PATCH | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-lectures/:id` (`my-lectures.ts:173`) | DELETE | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-lectures/:id/publish` (`my-lectures.ts:193`) | POST | authorOnly→requireAuth ; requireAuth | — | — |

### mount: `/my-tools[authorOnly]` — Инструменты автора: извлечение текста из PDF и OCR сканов.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/my-tools/extract-pdf` (`my-tools.ts:38`) | POST | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-tools/ocr` (`my-tools.ts:59`) | POST | authorOnly→requireAuth ; requireAuth | — | — |

### mount: `/my-questions[authorOnly]` — Личный банк вопросов автора.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/my-questions/` (`my-questions.ts:100`) | POST | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-questions/:id` (`my-questions.ts:133`) | PATCH | authorOnly→requireAuth ; requireAuth | — | — |
| `/api/v1/my-questions/:id` (`my-questions.ts:159`) | DELETE | authorOnly→requireAuth ; requireAuth | — | — |

### mount: `/materials[gatedModule(library)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/materials/:id/open` (`materials/04-open.ts:8`) | POST | gatedModule(library)→requireAuth+moduleGate(library) ; requireAuth | — | — |

### mount: `/tests[gatedModule(subjects)]` — FA11: дедлайн попытки = started_at + tests.time_limit_sec (если лимит задан).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/tests/:id/preparation/start` (`preparation.ts:97`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/preparation/:id` (`preparation.ts:149`) | PATCH | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/preparation/:id/finish` (`preparation.ts:255`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/preparation/:id/retry-grading` (`preparation.ts:296`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/preparation/:id/ai-review` (`preparation.ts:317`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/:id/start` (`tests/04-attempts.ts:103`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/:id/attempts` (`tests/04-attempts.ts:105`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/attempts/:id/answers` (`tests/04-attempts.ts:107`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/attempts/:id/finish` (`tests/04-attempts.ts:132`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/attempts/:id/cards` (`tests/04-attempts.ts:167`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/attempts/:attemptId/answers/:questionId/regrade` (`tests/04-attempts.ts:299`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/:id/drill` (`tests/05-drill.ts:18`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/tests/retest` (`tests/06-retest.ts:238`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/tickets[gatedModule(subjects)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/tickets/generate` (`tickets.ts:100`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/questions[gatedModule(subjects)]` — Комментарии к вопросам «Базы вопросов» (перенос фичи старого физического портала: обсуждение под каждым вопросом, роли …

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/questions/:questionId/comments` (`question-comments.ts:60`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/questions/comments/:commentId` (`question-comments.ts:108`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/questions/:id/suggest-fix` (`question-fixes.ts:22`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/questions/answer` (`questions-practice.ts:243`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/questions/mini-quiz/check` (`questions.ts:257`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/questions/:id/report` (`questions.ts:364`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/agents[gatedModule(subjects)]` — «Паспорт агента» (Том IV): явная договорённость студента со своим ИИ-агентом.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/agents/` (`agents.ts:140`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; use("*",requireAuth) | — | — |
| `/api/v1/agents/:id` (`agents.ts:188`) | PATCH | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; use("*",requireAuth) | — | — |
| `/api/v1/agents/:id` (`agents.ts:282`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; use("*",requireAuth) | — | — |

### mount: `/content-links[gatedModule(subjects)]` — Названия и адреса для связей: граф хранит только id, но интерфейсу нужен человеческий заголовок.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/content-links/` (`content-links.ts:84`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAdmin | — | — |

### mount: `/favorites[studentOnly]` — Пакетно подтягивает названия и ссылки целей: страница закладок без N+1.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/favorites/toggle` (`favorites.ts:89`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |

### mount: `/notes[studentOnly]` — Personal notes attached to questions (and future targets).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/notes/:id` (`notes.ts:77`) | DELETE | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/notes/` (`notes.ts:107`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |

### mount: `/trainings[gatedModule(subjects)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/trainings/` (`trainings.ts:50`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainings/:id/answer` (`trainings.ts:78`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainings/:id/complete` (`trainings.ts:106`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainings/:id/cancel` (`trainings.ts:119`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/trainers[gatedModule(subjects)]` — Пространство ключей идемпотентности именно для ответов тренажёров.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/trainers/feed/answer` (`trainers/02-answer.ts:16`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainers/feed/mine` (`trainers/04-mine.ts:138`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainers/feed/mine/:id{[0-9a-fA-F-]{36}}` (`trainers/04-mine.ts:209`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainers/feed/mine/:id{[0-9a-fA-F-]{36}}` (`trainers/04-mine.ts:242`) | PATCH | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/trainers/feed/mine/:id{[0-9a-fA-F-]{36}}/submit` (`trainers/04-mine.ts:339`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/activity[studentOnly]` — GET /activity?limit=10 — лента учебных событий студента (Фаза 5).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/activity/open` (`activity.ts:52`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |

### mount: `/srs[gatedModule(subjects)]` — Ф3-03: адрес изображения микропрепарата из медиа вопроса-источника.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/srs/ensure` (`srs/01-summary.ts:40`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/cards` (`srs/02-cards.ts:35`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/trainer` (`srs/02-cards.ts:103`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/review` (`srs/03-review.ts:91`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/:id/review` (`srs/03-review.ts:111`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/cards/:id` (`srs/04-delete.ts:9`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/cards/:id/image` (`srs/07-admin-images.ts:54`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/srs/exam-plan` (`srs/08-exam-plan.ts:108`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/card-packs[gatedModule(subjects)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/card-packs/` (`card-packs/02-crud.ts:8`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/card-packs/:id` (`card-packs/02-crud.ts:46`) | PATCH | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/card-packs/:id` (`card-packs/02-crud.ts:76`) | DELETE | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/card-packs/:id/import` (`card-packs/03-import.ts:8`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |
| `/api/v1/card-packs/ai-generate` (`card-packs/04-ai.ts:12`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; requireAuth | — | — |

### mount: `/sessions[studentOnly]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/sessions/` (`sessions.ts:49`) | POST | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |
| `/api/v1/sessions/:id` (`sessions.ts:102`) | PATCH | studentOnly→requireAuth+teacherBlock ; requireAuth | — | — |

### mount: `/settings[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/settings/` (`settings/01-profile.ts:13`) | PATCH | requireAuth | — | — |
| `/api/v1/settings/profile` (`settings/01-profile.ts:29`) | PATCH | requireAuth | — | — |
| `/api/v1/settings/email/resend` (`settings/01-profile.ts:31`) | POST | requireAuth | — | — |
| `/api/v1/settings/password` (`settings/01-profile.ts:33`) | POST | requireAuth | — | — |
| `/api/v1/settings/preferences` (`settings/01-profile.ts:35`) | PUT | requireAuth | — | — |
| `/api/v1/settings/identities/link` (`settings/02-identities.ts:7`) | POST | requireAuth | — | — |
| `/api/v1/settings/identities/unlink` (`settings/02-identities.ts:9`) | POST | requireAuth | — | — |
| `/api/v1/settings/telegram/link-start` (`settings/03-telegram.ts:9`) | POST | requireAuth | — | — |
| `/api/v1/settings/telegram/unlink` (`settings/03-telegram.ts:11`) | POST | requireAuth | — | — |
| `/api/v1/settings/sessions/:sessionId` (`settings/04-sessions.ts:45`) | DELETE | requireAuth | — | — |
| `/api/v1/settings/sessions/revoke-others` (`settings/04-sessions.ts:78`) | POST | requireAuth | — | — |

### mount: `/notifications[raw]` — Уведомления — личные для каждого пользователя и не относятся ни к одному модулю.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/notifications/read` (`notifications.ts:60`) | POST | requireAuth | — | — |

### mount: `/account[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/account/deletion` (`export/02-deletion.ts:20`) | POST | requireAuth | — | — |
| `/api/v1/account/deletion` (`export/02-deletion.ts:52`) | DELETE | requireAuth | — | — |

### mount: `/telegram[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/telegram/ingest` (`telegram-ingest/02-ingest.ts:12`) | POST | — (публичный, см. §5) | низкий (секрет вебхука) | verifyIngestRequest constant-time / делегированный verifier + per-IP лимит; fail-closed 503; оставить |
| `/api/v1/telegram/internal/trainer/review` (`telegram-trainer/02-review.ts:9`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/internal/trainer/challenge/check` (`telegram-trainer/03-challenge.ts:94`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/internal/trainer/prefs` (`telegram-trainer/04-prefs.ts:49`) | POST | — (публичный, см. §5) | низкий (внутренний секрет) | guardInternal: x-medbiohim-internal constant-time, fail-closed; оставить |
| `/api/v1/telegram/account-link/confirm` (`telegram.ts:14`) | POST | — (публичный, см. §5) | низкий (осознанно: секрет бота) | constantTimeEqual по TELEGRAM_WEBHOOK_SECRET/TELEGRAM_INTERNAL_SECRET; fail-closed 503 |

### mount: `/presence[raw]` — «Сейчас на сайте N» — только агрегат, без имён и списков.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/presence/heartbeat` (`presence.ts:9`) | POST | requireAuth | — | — |

### mount: `/community[gatedModule(community)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/community/posts` (`community/01-posts.ts:75`) | POST | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/posts/:id/comments` (`community/02-comments.ts:47`) | POST | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/posts/:id/comments/:commentId` (`community/02-comments.ts:86`) | PATCH | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/posts/:id/comments/:commentId` (`community/02-comments.ts:124`) | DELETE | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/posts/:id` (`community/03-moderation.ts:8`) | PATCH | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/posts/:id/report` (`community/03-moderation.ts:42`) | POST | gatedModule(community)→requireAuth+moduleGate(community) ; requireAuth | — | — |
| `/api/v1/community/admin/reports/:id` (`community/04-admin-reports.ts:57`) | PATCH | gatedModule(community)→requireAuth+moduleGate(community) ; requireAdmin | — | — |
| `/api/v1/community/admin/posts/:id/unhide` (`community/04-admin-reports.ts:91`) | PATCH | gatedModule(community)→requireAuth+moduleGate(community) ; requireAdmin | — | — |

### mount: `/staff[gatedModule(group)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/staff/groups/:id` (`staff/01-groups.ts:83`) | PATCH | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/groups/:id/members/:userId` (`staff/01-groups.ts:115`) | PATCH | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/groups/:id/homeworks/:homeworkId` (`staff/01-groups.ts:149`) | PATCH | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/groups/:id/join-requests` (`staff/01-groups.ts:179`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/groups/:id/join-requests/:requestId` (`staff/01-groups.ts:211`) | PATCH | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/requests` (`staff/02-requests.ts:11`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/staff/requests/:id` (`staff/02-requests.ts:50`) | PATCH | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/fixes/preview` (`staff/03-fixes.ts:11`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/staff/fixes/apply` (`staff/03-fixes.ts:38`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/fixes/:id/revert` (`staff/03-fixes.ts:94`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth ; +роль в обработчике | — | — |
| `/api/v1/staff/topics/merge` (`staff/04-topics.ts:11`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |
| `/api/v1/staff/notifications/read` (`staff/05-notifications.ts:20`) | POST | gatedModule(group)→requireAuth+moduleGate(group) ; requireAuth | — | — |

### mount: `/teacher[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/teacher/test-assignments` (`teacher/assigned-tests/01-create.ts:11`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/test-assignments/:id` (`teacher/assigned-tests/03-delete.ts:10`) | DELETE | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/assignments` (`teacher/assignments.ts:68`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/assignments/:id` (`teacher/assignments.ts:117`) | DELETE | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/assignments/:id/detail` (`teacher/assignments.ts:139`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/subjects` (`teacher/core.ts:204`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/review/open-answers` (`teacher/review.ts:172`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/tests` (`teacher/tests.ts:96`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/tests/:id` (`teacher/tests.ts:205`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/tests/:id` (`teacher/tests.ts:258`) | DELETE | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/tests/:id/owner` (`teacher/tests.ts:284`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/teacher/tests/:id/visibility` (`teacher/tests.ts:321`) | PATCH | requireAuth ; +роль в обработчике | — | — |

### mount: `/access[raw]` — Управление доступом к разделам (концепция §5).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/access/admin/modules/:key` (`access.ts:107`) | PATCH | requireAdmin | — | — |
| `/api/v1/access/admin/grants` (`access.ts:196`) | POST | requireAdmin | — | — |
| `/api/v1/access/admin/grants/:id` (`access.ts:244`) | DELETE | requireAdmin | — | — |

### mount: `/calculators[gatedModule(calculators)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/calculators/:id/compute` (`calculators.ts:18`) | POST | gatedModule(calculators)→requireAuth+moduleGate(calculators) ; requireAuth | — | — |

### mount: `/own-quiz[gatedModule(subjects)]` — «Свой документ → тест» (идея из разбора Квизли).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/own-quiz/` (`own-quiz.ts:66`) | POST | gatedModule(subjects)→requireAuth+moduleGate(subjects) ; use("*",requireAuth) | — | — |

### mount: `/ai[gatedModule(tutor)]` — Полный разбор тестового вопроса — один на вопрос, а не на студента.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/ai/breakdown` (`ai/breakdown.ts:200`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/chat` (`ai/chat.ts:29`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/oral-evaluate` (`ai/chat.ts:160`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/check-answer` (`ai/chat.ts:259`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/conversations` (`ai/conversations.ts:100`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/conversations/:id` (`ai/conversations.ts:159`) | DELETE | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/conversations/:id/messages` (`ai/conversations.ts:173`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/disputed` (`ai/disputed.ts:19`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/explain` (`ai/explain.ts:59`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/notes-from-file` (`ai/notes.ts:35`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/oral-check` (`ai/oral-check.ts:159`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/transcribe` (`ai/transcribe.ts:50`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |

### mount: `/ai/config[gatedModule(tutor)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/ai/config/` (`ai-config.ts:50`) | PUT | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/config/` (`ai-config.ts:119`) | DELETE | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |
| `/api/v1/ai/config/test` (`ai-config.ts:134`) | POST | gatedModule(tutor)→requireAuth+moduleGate(tutor) ; requireAuth | — | — |

### mount: `/storage[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/storage/upload` (`storage.ts:33`) | POST | requireAuth | — | — |
| `/api/v1/storage/histology-import` (`storage.ts:101`) | POST | requireAuth | — | — |
| `/api/v1/storage/object` (`storage.ts:208`) | DELETE | requireAuth | — | — |
| `/api/v1/storage/avatar` (`storage.ts:246`) | POST | requireAuth | — | — |
| `/api/v1/storage/avatar` (`storage.ts:361`) | DELETE | requireAuth | — | — |

### mount: `/files[raw]` — Личный файл из `users/<id>/…` читают только владелец и его группа.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/files/upload` (`files.ts:138`) | POST | requireAuth | — | — |

### mount: `/admin[raw]` — SA6: ручной запуск исполнения запросов на удаление аккаунта.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/admin/account-deletion/sweep` (`admin-account.ts:48`) | POST | requireAuth ; +роль в обработчике ; +checkDestructiveAdmin | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/ai-events/run` (`admin-ai-events.ts:16`) | POST | requireAdmin | — | — |
| `/api/v1/admin/attestations/:subject/:slug` (`admin-attestations.ts:102`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/attestations/:subject/:slug` (`admin-attestations.ts:138`) | DELETE | requireAuth ; +checkDestructiveAdmin ; +роль в обработчике | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/db/audit/:id/rollback` (`admin-parity/audit.ts:113`) | POST | requireAuth ; +роль в обработчике ; +checkDestructiveAdmin | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/community/:id` (`admin-parity/community.ts:34`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/community/:id` (`admin-parity/community.ts:55`) | DELETE | requireAuth ; +роль в обработчике | низкий | soft (is_deleted=true) — guard не обязателен |
| `/api/v1/admin/question-reports/:id` (`admin-parity/content.ts:7`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/site` (`admin-parity/content.ts:29`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/content/archive` (`admin-parity/content.ts:57`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/content/move` (`admin-parity/content.ts:78`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/homeworks` (`admin-parity/homeworks.ts:78`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/homeworks/:id` (`admin-parity/homeworks.ts:135`) | DELETE | requireAuth ; +роль в обработчике | средний | жёсткое удаление homeworks без checkDestructiveAdmin — добавить guard У-464 |
| `/api/v1/admin/materials` (`admin-parity/materials.ts:42`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/materials/:id` (`admin-parity/materials.ts:77`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/materials/:id` (`admin-parity/materials.ts:117`) | DELETE | requireAuth ; +роль в обработчике | низкий | soft (is_published=false) — guard не обязателен |
| `/api/v1/admin/materials/file/:id` (`admin-parity/materials.ts:139`) | DELETE | requireAuth ; +роль в обработчике | низкий | soft (status=deleted, binary остаётся) — guard не обязателен |
| `/api/v1/admin/problem-center/work` (`admin-parity/problem-center.ts:44`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/problem-center/work/:id` (`admin-parity/problem-center.ts:73`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/schedule/save` (`admin-schedule/03-save.ts:8`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/schedule/rollback/:scheduleId/:targetVersion` (`admin-schedule/04-rollback.ts:9`) | POST | requireAuth ; +роль в обработчике ; +checkDestructiveAdmin | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/schedule/entries/:id` (`admin-schedule/05-entry-update.ts:8`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/schedule/entries/:id` (`admin-schedule/06-entry-delete.ts:9`) | DELETE | requireAuth ; +checkDestructiveAdmin ; +роль в обработчике | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/workshop-questions/:itemId/convert` (`admin-workshop-convert.ts:76`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/workshop-questions/:itemId/reject` (`admin-workshop-convert.ts:151`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/announcements` (`admin/announcements.ts:31`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/announcements/:id` (`admin/announcements.ts:51`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/announcements/:id` (`admin/announcements.ts:85`) | DELETE | requireAuth ; +роль в обработчике | средний | удаление объявления перезаписью site_content без checkDestructiveAdmin — добавить guard У-464 |
| `/api/v1/admin/cases` (`admin/cases.ts:27`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/cases/:id` (`admin/cases.ts:61`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/content/import` (`admin/content.ts:13`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/content/package/import` (`admin/content.ts:164`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/diagnosticum-sets/:id` (`admin/diagnosticum-sets.ts:38`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/files/:id/process-image` (`admin/files.ts:119`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/lectures/generate` (`admin/lectures.ts:54`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/lectures/:id` (`admin/lectures.ts:139`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/lectures/:id/publish` (`admin/lectures.ts:159`) | POST | requireAuth ; +роль в обработчике (setLectureStatus → `gate(c, ["admin","moderator"])`) | — | — |
| `/api/v1/admin/lectures/:id/reject` (`admin/lectures.ts:160`) | POST | requireAuth ; +роль в обработчике (setLectureStatus → `gate(c, ["admin","moderator"])`) | — | — |
| `/api/v1/admin/lectures/:id` (`admin/lectures.ts:180`) | DELETE | requireAuth ; +роль в обработчике | средний | удаление лекции перезаписью стора без checkDestructiveAdmin — добавить guard У-464 |
| `/api/v1/admin/preparation-guides/:key` (`admin/preparation-guides.ts:119`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/preparation-submissions/:id/approve` (`admin/preparation-submissions.ts:166`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/preparation-submissions/:id/reject` (`admin/preparation-submissions.ts:295`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/questions` (`admin/questions.ts:39`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/questions/:id` (`admin/questions.ts:50`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/questions/:id` (`admin/questions.ts:64`) | DELETE | requireAuth ; +роль в обработчике | средний | жёсткое удаление exam_questions без checkDestructiveAdmin — добавить guard У-464 |
| `/api/v1/admin/question-bank/:id` (`admin/questions.ts:75`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/schedule` (`admin/schedule.ts:41`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/schedule/import` (`admin/schedule.ts:150`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/telegram/chats/:chatId/bind` (`admin/telegram.ts:56`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/telegram/messages/:id/publish` (`admin/telegram.ts:92`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/telegram/drafts/:id/confirm` (`admin/telegram.ts:183`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/telegram/drafts/:id` (`admin/telegram.ts:204`) | DELETE | requireAuth ; +роль в обработчике | низкий | rejectHomeworkDraft (смена состояния черновика) — guard не обязателен |
| `/api/v1/admin/telegram/set-webhook` (`admin/telegram.ts:223`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/tests/build-variants` (`admin/tests.ts:87`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/trainer-cards` (`admin/trainer-card-create.ts:33`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/trainer-cards/:id` (`admin/trainer-cards.ts:166`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/trainer-cards/:id/images` (`admin/trainer-cards.ts:237`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/trainer-cards/:id/images/:imageId` (`admin/trainer-cards.ts:289`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/trainer-cards/:id/images/:imageId` (`admin/trainer-cards.ts:333`) | DELETE | requireAuth ; +роль в обработчике | средний | жёсткое удаление trainer_card_images сервисным ключом без checkDestructiveAdmin — добавить guard У-464 |
| `/api/v1/admin/users/roles` (`admin/users.ts:79`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/users/:id/academic` (`admin/users.ts:114`) | PUT | requireAuth ; +роль в обработчике | — | — |

### mount: `/labs[raw]` — Тип шага сценария → тип контрольной точки в БД.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/labs/start` (`labs/02-start.ts:49`) | POST | requireAuth | — | — |
| `/api/v1/labs/checkpoints/submit` (`labs/04-checkpoints.ts:9`) | POST | requireAuth | — | — |
| `/api/v1/labs/:sessionId/finish` (`labs/05-finish.ts:9`) | POST | requireAuth | — | — |

### mount: `/integrations[raw]` — Manual imports from external study portals (EIOS, NeoFamily, Sechenov school).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/integrations/imports` (`integrations.ts:124`) | POST | requireAuth | — | — |
| `/api/v1/integrations/imports/:id` (`integrations.ts:181`) | DELETE | requireAuth | — | — |
| `/api/v1/integrations/fesmu/import` (`integrations.ts:217`) | POST | requireAuth | — | — |
| `/api/v1/integrations/fesmu/dedup` (`integrations.ts:227`) | POST | requireAuth | — | — |

### mount: `/external-platforms[raw]` — Счётчик переходов на внешние учебные платформы (NEOFAMILY Lab, Школа Сеченова и будущие).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/external-platforms/click` (`external-platforms.ts:23`) | POST | — (публичный, см. §5) | низкий (осознанно публичный) | rateLimit по IP 60/60 уже есть; оставить |

### mount: `/[raw]` — У-768: feature flags в БД (`app_flags`).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/admin/flags/:key` (`admin-flags.ts:78`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/groups/:id/invites` (`block8/01-invites.ts:9`) | POST | requireAuth + requireAdmin | — | — |
| `/api/v1/admin/groups/invites/:inviteId` (`block8/01-invites.ts:62`) | DELETE | requireAuth + requireAdmin | — | — |
| `/api/v1/invites/:token/join` (`block8/02-invite-accept.ts:56`) | POST | requireAuth | — | — |
| `/api/v1/groups/join-requests/:id/decide` (`block8/03-join-requests.ts:54`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/sos` (`block8/04-sos.ts:9`) | POST | requireAuth | — | — |
| `/api/v1/admin/sos/:id/close` (`block8/04-sos.ts:70`) | POST | requireAuth + requireAdmin | — | — |

### mount: `/mentor[raw]` — Document Bridge: MEDBIOHIM отдаёт PdfMentor содержимое файла.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/mentor/documents/access` (`mentor/documents.ts:165`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyDocumentRequest + rateLimit; fail-closed без BRIDGE_SECRET; оставить |
| `/api/v1/mentor/sso` (`mentor/index.ts:68`) | POST | requireAuth | — | — |
| `/api/v1/mentor/sso/exchange` (`mentor/index.ts:158`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyBridgeSignature + rateLimit 60/60; fail-closed; оставить |
| `/api/v1/mentor/context` (`mentor/index.ts:230`) | POST | requireAuth | — | — |
| `/api/v1/mentor/results` (`mentor/results.ts:111`) | POST | — (публичный, см. §5) | низкий (HMAC bridge) | verifyBridgeSignature; fail-closed; оставить |

### mount: `/diagnosticum[raw]` — Ф3-02: координаты подписей на снимках диагностикума.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/diagnosticum/captions/:cardKey/points` (`diagnosticum/caption-points.ts:99`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/diagnosticum/start` (`diagnosticum/index.ts:132`) | POST | requireAuth | — | — |
| `/api/v1/diagnosticum/hint` (`diagnosticum/session.ts:36`) | POST | requireAuth | — | — |
| `/api/v1/diagnosticum/answer` (`diagnosticum/session.ts:142`) | POST | requireAuth | — | — |
| `/api/v1/diagnosticum/sessions` (`diagnosticum/sessions.ts:38`) | POST | requireAuth | — | — |
| `/api/v1/diagnosticum/sessions/:id/finish` (`diagnosticum/sessions.ts:302`) | POST | requireAuth | — | — |

### mount: `/colloquium[raw]` — Коллоквиум по физиологии: маршруты grade / explain / draw-check.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/colloquium/grade` (`colloquium.ts:129`) | POST | use("*",auth) | — | — |
| `/api/v1/colloquium/explain` (`colloquium.ts:201`) | POST | use("*",auth) | — | — |
| `/api/v1/colloquium/draw-check` (`colloquium.ts:239`) | POST | use("*",auth) | — | — |
| `/api/v1/colloquium/attempts` (`colloquium/attempts.ts:206`) | POST | use("*",deps.auth ?? defaultGuard) | — | — |
| `/api/v1/colloquium/drawings` (`colloquium/drawings.ts:140`) | PUT | use("*",deps.auth ?? defaultGuard) | — | — |
| `/api/v1/colloquium/drawings/:questionId` (`colloquium/drawings.ts:243`) | DELETE | use("*",deps.auth ?? defaultGuard) | — | — |

### mount: `/practice[raw]` — Проверка свободного ответа в практикуме (физиология и другие предметы).

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/practice/grade-open` (`practice.ts:20`) | POST | requireAuth | — | — |

### mount: `/admin/database[raw]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/admin/database/connections/:id` (`admin-database.ts:36`) | PUT | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/database/connections/:id/test` (`admin-database.ts:47`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/database/:id/rows/:table` (`admin-database.ts:152`) | POST | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/database/:id/rows/:table` (`admin-database.ts:185`) | PATCH | requireAuth ; +роль в обработчике | — | — |
| `/api/v1/admin/database/:id/rows/:table` (`admin-database.ts:224`) | DELETE | requireAuth ; +checkDestructiveAdmin ; +роль в обработчике | — | checkDestructiveAdmin (У-464) |
| `/api/v1/admin/database/:id/sql` (`admin-database.ts:260`) | POST | requireAuth ; +роль в обработчике ; +checkDestructiveAdmin | — | checkDestructiveAdmin (У-464) |

### mount: `/admin/atlas[raw]` — Trainer Atlas with annotations - histology identification cards with labeled parts.

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/admin/atlas/answer` (`trainer-atlas.ts:103`) | POST | use("*",requireAuth) | — | — |

### mount: `/workshop[gatedModule(workshop)]`

| маршрут | метод | middleware | риск | рекомендация |
|---|---|---|---|---|
| `/api/v1/workshop/suggest` (`workshop/catalog.ts:35`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/settings` (`workshop/catalog.ts:68`) | PATCH | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items` (`workshop/catalog.ts:168`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items/:id` (`workshop/items.ts:19`) | PATCH | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items/:id/visibility` (`workshop/items.ts:61`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items/:id` (`workshop/items.ts:93`) | DELETE | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items/:id/versions/:versionNo/restore` (`workshop/items.ts:133`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/items/:id/report` (`workshop/items.ts:178`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/moderation/items/:id` (`workshop/moderation.ts:18`) | POST | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |
| `/api/v1/workshop/moderation/reports/:id` (`workshop/moderation.ts:79`) | PATCH | gatedModule(workshop)→requireAuth+moduleGate(workshop) ; requireAuth | — | — |

## 8. Проверка

```
$ cd workers/api && node --test test/route-guards.test.js test/contracts.test.js
ℹ tests 31
ℹ suites 0
ℹ pass 31
ℹ fail 0
ℹ cancelled 0
ℹ skipped 0
ℹ todo 0
```

Дата прогона: 2026-12-21, node v26.8.1. Все 31 тест прошли (в т.ч. `каждый файл маршрутов упоминает guard-хелпер или в allowlist` — `test/route-guards.test.js`).

## 9. Чужой файл / регистрация

Новые маршруты не добавлялись; `workers/api/src/index.ts` не изменялся — регистрация не требовалась. Все 99 монтирований `v1.route(...)` уже на месте (строки 231–368), 6 алиасов — строки 226, 227, 245, 290, 291, 365; `v1.all("/profile", 404)` — 374, `v1.all("*", 501)` — 379.

