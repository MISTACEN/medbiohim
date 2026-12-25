# TEACHER-GUARD-AUDIT — серверные гейты и область данных в `routes/teacher/**`

Волна 50 · pack-357 · 26.12.2026 · аудит только чтением, код не менялся.
- Репозиторий `medbiohim-main`, ветка `main`, HEAD `ae72b662` (26.12.2026 04:25 +10). `git status --short` до работы: чужие незакоммиченные правки `src/app/api/v1/[...path]/route.ts`, `test/api-failover.test.mjs` — не тронуты.
- Область: все 25 маршрутов teacher-роутера (`core.ts`, `tests.ts`, `assignments.ts`, `students.ts`, `review.ts`, `assigned-tests/01-05`, `_shared.ts`, `index.ts`), гейты в `lib/` и `src/shared/permissions/index.ts`, RLS в `database/migrations/*.sql`, admin-роуты одним абзацем.
- Требование: `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md:271-277` (§6): «Admin-assigned groups/subjects are the only authority», «Access to student names/results requires assignment scope and audit», «All teacher routes use server-side capability guards and DB constraints».

## 1. Чем сделаны гейты

- Монтирование: `v1.route("/teacher", teacher)` — `workers/api/src/index.ts:336`, без `gatedModule`/`studentOnly`/`teacherBlock` и без файлового `.use`; значит вся авторизация на обработчиках. `requireAuth` inline есть у всех 25 маршрутов (таблица ниже), `.use(...)` в `routes/teacher/**` нет.
- Аутентификация: `requireAuth` — `workers/api/src/middleware/auth.ts:16`.
- Роли/капабилити: `callerRoles` — `workers/api/src/lib/permissions.ts:85`; `canAdminister` — `:96`; `requireAdmin` — `:135`; `requireCapability` — `:145`; `requireTeachingCapability` — `:155` (admin ИЛИ `canUseTeacherWorkspace` + `hasCapability`); `hasCapability` — `src/shared/permissions/index.ts:99`; `canUseTeacherWorkspace` — `:115`; матрица ролей — `:55-72`.
- Область данных: `loadTeacherScope` — `lib/teacher-scope.ts:34` (`teacher_assignments` по `teacher_id`, fail-closed при нет таблицы — `:41-48`); `isWithinTeachingScope` — `:67`; `loadTeacherSubjectIds` — `:84`. Фильтры в маршрутах: `scopedHomeworks`/`scopedSubmissions` — `_shared.ts:62`/`:91`; `canSeeTestResults`/`visibleResultTestIds` — `_shared.ts:167`/`:185`; `visibleTestIds`/`scopedStudentIds` — `review.ts:25`/`:42`; `sameAssignmentScope` — `assigned-tests/02-list.ts:16`.
- Запись: teacher-маршруты пишут сервис-клиентом (`createServiceClient`, RLS обходится) — `tests.ts:128`, `review.ts:95`, `students.ts:20`, `assigned-tests/01-create.ts:45`; чтение смешанное (user-JWT — `core.ts:23`, `assignments.ts:23`, `tests.ts:27`; service — `students.ts`, `review.ts`, `assigned-tests/*`).

## 2. Таблица маршрутов (25)

| метод путь | файл:строка | гейт | область данных | вердикт |
|---|---|---|---|---|
| GET /teacher/overview | `core.ts:20` | requireAuth + requireTeachingCapability(teacher.results.view) `:22` | scope → задания created_by/groups, работы по ним и по личным студентам, ростер по scope.groups `:28-43` | OK |
| GET /teacher/submissions | `core.ts:84` | то же `:86` | `scopedHomeworks`+`scopedSubmissions` по scope `:92-99` | OK |
| GET /teacher/candidates | `core.ts:121` | requireAuth + requireAdmin `:123` | admin-only, список преподавателей/групп | OK |
| GET /teacher/subjects | `core.ts:168` | teacher.content.manage `:170` | не-админ жёстко `teacher_id = userId` `:179` | OK |
| PUT /teacher/subjects | `core.ts:204` | requireAdmin `:206` | цель обязана иметь роль teacher/admin `:230` (`_shared.ts:48`) | OK |
| GET /teacher/tests | `tests.ts:24` | teacher.content.manage `:26` | не-админ `created_by = userId` `:40`, повторная сверка `:43` | OK |
| POST /teacher/tests | `tests.ts:104` | teacher.content.manage `:106` | вопросы только из своего банка `author_id === userId` `:141-146`; предмет — любой существующий `:131-134` | GAP-3 |
| PATCH /teacher/tests/:id | `tests.ts:213` | content.manage `:215` + tests.publish на `is_published` `:246` | update с `created_by = userId` у не-админа `:254` | OK |
| DELETE /teacher/tests/:id | `tests.ts:266` | content.manage `:268` | update с `created_by = userId` у не-админа `:277` | OK |
| PATCH /teacher/tests/:id/owner | `tests.ts:292` | requireAdmin `:294` | проверяется только существование пользователя `:310-314` | GAP-5 |
| PATCH /teacher/tests/:id/visibility | `tests.ts:329` | requireAdmin `:331` | admin-only, тест по id | OK |
| GET /teacher/assignments | `assignments.ts:20` | content.manage `:22` | не-админ `teacher_id = userId` `:31` | OK |
| POST /teacher/assignments | `assignments.ts:68` | requireAdmin `:70` | admin-only; цель — существующий user `:92-95`, ровно одна цель `:82` | OK |
| DELETE /teacher/assignments/:id | `assignments.ts:117` | requireAdmin `:119` | admin-only | OK |
| PATCH /teacher/assignments/:id/detail | `assignments.ts:139` | requireAdmin `:141` | admin-only, 1..4 `:149` | OK |
| GET /teacher/students | `students.ts:16` | results.view `:18` | ростер = члены scope.groups ∪ scope.students `:25-51`; попытки только по своим тестам `:65` (у админа ветки «всё» нет → пустой ростер, не дыра) | OK |
| GET /teacher/students/:id/attempts | `students.ts:109` | results.view `:111` | студент в scope (член назначенной группы или scope.students) `:120-132`; тесты created_by `:136`; detail_level fail-open = 4 `:146,166` | GAP-1 |
| GET /teacher/students/:id/test/:testId/answers | `students.ts:203` | results.view `:205` | тест created_by self `:224-228`; студент в scope `:229-237`; detail_level считается только по групповым назначениям и по умолчанию 4 `:241-263` | GAP-1 |
| GET /teacher/review/open-answers | `review.ts:91` | results.view `:93` | видимые тесты = свои `:100`; студенты scope `:103,154`; у админа без фильтра | OK |
| POST /teacher/review/open-answers | `review.ts:181` | content.manage `:183` (в реестре заявлено teacher.submissions.grade, `lib/permissions.ts:60`) | тест свой `:228-231`; студент в scope `:232-235` | GAP-4 |
| POST /teacher/test-assignments | `assigned-tests/01-create.ts:11` | content.manage `:13` | свой тест `:58-62`; группы ⊆ scope.groups `:63-66`; студенты ⊆ scope `:67-79` | OK |
| GET /teacher/test-assignments | `assigned-tests/02-list.ts:22` | results.view `:24` | не-админ `teacher_id = userId` `:35`; охват попыток по целям `:72-76` | OK |
| DELETE /teacher/test-assignments/:id | `assigned-tests/03-delete.ts:10` | content.manage `:12` | delete с `teacher_id = userId` `:20` | OK |
| GET /teacher/test-assignments/:id/analytics | `assigned-tests/04-analytics.ts:10` | results.view `:12` | назначение своё `:25-28`; `canSeeTestResults` `:34`; аудитория — только цели `:62-72`; detail_level не читается | GAP-2 |
| GET /teacher/test-assignments/:id/export | `assigned-tests/05-export.ts:10` | results.view `:12` | то же `:21-34`; цели `:36-50`; detail_level не читается | GAP-2 |

## 3. GAP (с доказательством)

**GAP-1 (средний). Fail-open `detail_level` в карточке студента.** `students.ts:146` и `:241` инициализируют уровень `4` (максимум), а `:165-166` и `:260-261` берут `Math.max(...)` по строкам `teacher_assignments` с `group_id IN coveringGroupIds` и при пустом наборе оставляют `4`; `Number(row.detail_level) || 4` превращает 0/null в 4. Личное назначение (`teacher_assignments.student_id`, без `group_id`) в выборку уровня не попадает вовсе (`:158-163`), поэтому админский `detail_level` для персонального студента игнорируется и выдаётся максимум: `student_answer` при `>=2`, `grading_feedback` и `etalon` при `>=3` (`:331,335,340`). Семантика уровней — `database/migrations/20261107130000_result_detail_levels.sql:4-10`. Правка (формулировка): в обоих местах дефолт `1` вместо `4`, `|| 1` вместо `|| 4`, и добирать уровень строк, где `teacher_id = userId AND student_id = studentId`, беря минимум покрывающих назначений; существующие тесты ждут 4 для «без ограничений» (`workers/api/test/draft-teacher-guards.test.js:220`) — их фикстура без строки уровня, т.е. тест придётся обновить под fail-closed дефолт.

**GAP-2 (средний). Экспорт и аналитика назначений не проверяют `detail_level`.** `05-export.ts:12-34` проверяет только capability и `canSeeTestResults`; чтения `teacher_assignments.detail_level` в файле нет (grep по `detail_level` в `routes/teacher/` даёт только `assignments.ts` и `students.ts`). Миграция объявляет уровень 4 как «полный отчёт: … экспорт» и «экспорт разрешён только с уровнем 4» (`20261107130000_result_detail_levels.sql:8-9`). Правка: перед сборкой CSV брать максимум `detail_level` по `teacher_assignments` преподавателя на целевую группу/студентов назначения и отдавать 403, если он < 4; для `04-analytics.ts:34` — то же условие (аналитика = уровень 4).

**GAP-3 (средний-низкий). Предмет теста не сверяется с назначенными преподавателю предметами.** `tests.ts:120` проверяет только формат `subject_id`, `:131-134` — существование предмета; `loadTeacherSubjectIds` (`lib/teacher-scope.ts:84`) в маршруте не вызывается (`teacherSubjects` в `:90` идёт лишь в ответ для UI). §6: «Admin-assigned groups/subjects are the only authority». Правка: после проверки существования — если не админ, требовать `subjectId ∈ loadTeacherSubjectIds(db, userId)`, иначе 403/422.

**GAP-4 (низкий, не дыра в доступе). Несовпадение капабилити на проверке ответов.** `review.ts:183` требует `teacher.content.manage`, тогда как реестр (`lib/permissions.ts:60`) заявляет, что `teacher.submissions.grade` закрыта в `routes/submissions.ts`; здесь же гейт проверки — по чужой капабилити (у роли teacher обе есть, поэтому фактического обхода нет). Правка: `requireTeachingCapability(c, "teacher.submissions.grade")`.

**GAP-5 (низкий). Владельцем теста можно назначить кого угодно.** `tests.ts:310-315` проверяет только существование пользователя, не роль (ср. `core.ts:230` — `subjectTargetIsTeacher`). Правка: после `users`-проверки вызывать `subjectTargetIsTeacher(db, teacherId)` и отдавать 422 «Владельцем теста может быть только преподаватель».

**Наблюдение (не GAP по коду, а невыполненный пункт §6).** Аудита доступа к именам/результатам студентов нет: в `routes/teacher/**` нет ни одного `audit`/`content-audit` вызова (grep пуст), а §6 (`MEDOS-REMEDIATION-PLAN-2026-12-25.md:274`) требует «assignment scope and audit». См. §6 ниже.

## 4. БД-ограничения (RLS) для teacher-таблиц

- `teacher_assignments`: RLS включена (`20261105090000_teacher_assignments.sql:45`, повторно `20261207140000_rls_holder_tables.sql:207`); SELECT — `teacher_id = auth.uid()` (с ролью teacher), `student_id = auth.uid()` или admin (`20261207140000:211-217`); INSERT/UPDATE/DELETE — только admin (`20261105090000:68,78,89`). Самоназначение клиентом невозможно → OK.
- `teacher_subjects`: RLS включена; SELECT — свой или admin, запись только admin (`20261106120000_teacher_catalog.sql:39,48,61,71,82`) → OK.
- `test_assignments` / `test_assignment_students`: RLS включена (`20261107090000_test_assignments.sql:49-50`); SELECT — свои/по `can_read_test_assignment` (`20261108160000_assignment_rls_recursion.sql:29-45`); политика `test_assignments_teacher_write` (`20261207140000:235-244`, `for all to authenticated`) не ограничивает `group_id`/`student_id` областью преподавателя — сейчас безвредна, т.к. у `authenticated` только `grant select` (`20261107090000:95`), но при появлении write-гранта даст назначение теста любой группе в обход Worker → NEEDS-DB-CONSTRAINT. Правка: в `with check` добавить `exists(select 1 from teacher_assignments ta where ta.teacher_id = auth.uid() and ta.group_id = test_assignments.group_id)` (или политику удалить).
- `tests`, `test_questions`, `questions`, `test_attempts`, `test_answers`, `homeworks`: политики уровня автора/области есть (`20261207140000:27-100,269-289`) — teacher-чтения через user-JWT не шире pg-политик.
- Значение по умолчанию `teacher_assignments.detail_level = 4` (`20261107130000_result_detail_levels.sql:16`) — совпадает с fail-open дефолтом в GAP-1; менять дефолт в БД или только в коде — решение владельца.

## 5. Admin-роуты — один абзац

Все 110 маршрутов смонтированных admin-роутеров (`routes/admin/*.ts`, `admin-*.ts`, `admin-schedule/*.ts`, `admin-parity/*.ts`) объявляют `requireAuth` (или `requireAdmin` — `admin-ai-usage.ts:89`, `admin-ai-events.ts:16`) inline, и в каждом обработчике после неё стоит ролевой гейт: `gate(c, STRICT_ADMINS|MANAGERS|CONTENT_MODERATORS)` или `hasRole` (`admin/shared.ts:30,36`; `admin-parity/shared.ts:38` — default `ADMIN_ONLY`), `requireAdmin` из `lib/permissions.ts` (`admin-database.ts:29,38,49,68,79,105,154,187,229,265`), `requireAdminRole` (`admin-account.ts:27,53`), `isModerator` по `workshop.moderate` (`admin-workshop-convert.ts:24-29`, вызовы `:49,82,156`), `isAdmin` (`admin-schedule/shared.ts:6`, по одному вызову в каждом из `02-07`). Плюс 4 маршрута `trainer-atlas.ts:45,73,103,158` под файловым `use("*", requireAuth, requireAdmin)` (`:41`). Маршрутов admin-консоли без гейта уровня admin/moderator не найдено. Осознанные исключения из «строгого админа»: `GET /admin/schedule/resolve-group` (`admin-schedule/01-resolve.ts:13`) — `resolveGroupHandler` + `canResolveCohort` (`admin-schedule/shared.ts:14-25`: teacher/moderator/admin или староста); `GET /flags` (`admin-flags.ts:48`) — намеренно только `requireAuth`; `admin-parity/homeworks.ts:84-119` — `gate(MANAGERS)` с веткой teacher-области (группа обязана быть в `scope.groups`). Деструктивные действия дополнительно прикрыты `checkDestructiveAdmin` (`lib/admin-guards.ts:36`; `admin-account.ts:51`, `admin-database.ts:229,265`, `admin-schedule/04-rollback.ts`, `06-entry-delete.ts`).

## 6. Что проверить на проде (read-only)

1. Реальные гранты: `select grantee, table_name, privilege_type from information_schema.role_table_grants where table_name in ('test_assignments','test_assignment_students') and grantee in ('authenticated','anon')` — должно быть только SELECT; при write-гранте GAP «self-assign any group» становится живым.
2. Что миграция `20261207140000_rls_holder_tables.sql` применена: `select tablename, policyname from pg_policies where tablename in ('teacher_assignments','teacher_subjects','test_assignments','test_assignment_students') order by 1,2` (жду: `teacher_assignments_select_scope_v2`, `teacher_subjects_select_scope_v2`, `test_assignments_select_teacher_or_group_v2`, `test_assignments_teacher_write`).
3. Есть ли функция `private.has_app_role(uuid,text)` (от неё зависят все политики выше) — иначе RLS-проверки ролей падают в ошибку.
4. Распределение `teacher_assignments.detail_level` (`select detail_level, count(*) from teacher_assignments group by 1`) и есть ли персональные назначения (`where student_id is not null`) — на них GAP-1 действует прямо сейчас.
5. Отсутствие аудит-записей на чтение ФИО/результатов (таблицы `content_audit_log`/аналог) — подтвердить, что §6 «and audit» не закрыт ничем другим.
6. Что `GET /api/v1/teacher/*` без Bearer реально отдаёт 401 (спот-чек 3–4 маршрутов из таблицы).

## 7. Осталось

- GAP-1..GAP-5 — правки в `students.ts`, `05-export.ts`/`04-analytics.ts`, `tests.ts`, `review.ts`; GAP-1 требует решения владельца: дефолт `detail_level` (1 vs 4) и поведение для персональных назначений.
- NEEDS-DB-CONSTRAINT: политика `test_assignments_teacher_write` не привязана к области преподавателя (`20261207140000:235-244`).
- Аудит доступа преподавателя к именам/результатам студентов (§6:274) не реализован — отдельная задача.
- Пункты §6 прод-проверки 1–6 выше.
