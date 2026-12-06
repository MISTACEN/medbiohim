# Матрица прав MEDBIOHIM

> **Снимок на дату 2026-12-06**, база `e98c2e3e`. Документ описывает код и миграции
> на этот коммит. Источник истины — `main`; при расхождении прав код.

Сгенерировано `tools/permissions-matrix.mjs` из кода и миграций. Блоки между
маркерами `<!-- gen:... -->` перезаписываются; текст вне маркеров — ручной.

Обновить: `node tools/permissions-matrix.mjs`. Проверить в CI: `node tools/permissions-matrix.mjs --check`.

## Сводка

<!-- gen:summary:start -->
- Ролей: **4** (admin, teacher, student, moderator).
- Capability в серверной модели: **14** (`workers/api/src/lib/permissions.ts:22-36`).
- Проверок прав в маршрутах Worker: **62** в 22 файлах, покрывают **58** маршрутов.
- RLS-политик (итоговое состояние после drop/create): **225** на 104 таблицах; из них с явной ролью или групповой функцией: **51**.
- Миграций просмотрено: **393** (database/migrations, supabase/migrations, backend/database/migrations).
- Capability, которые где-либо передаются в проверку по имени: **3** из 14.
<!-- gen:summary:end -->

## 1. Модель: роль → capability

Серверная модель — `workers/api/src/lib/permissions.ts`; клиентский реестр
(`src/shared/permissions/index.ts`) нужен только чтобы не показывать недоступное и
решением не является. `workers/api/test/permissions.test.js` — 14 **статических**
проверок: `assert.match` по тексту исходников (`test/permissions.test.js:48-54`),
а не HTTP-запросы. Модель они фиксируют, поведение middleware и RLS — нет.

<!-- gen:matrix:start -->
| capability | admin | teacher | student | moderator | вызовов проверки | кому выдана |
| --- | --- | --- | --- | --- | --- | --- |
| `admin.users.manage` | да | — | — | — | 0 | admin |
| `admin.roles.manage` | да | — | — | — | 0 | admin |
| `admin.groups.manage` | да | — | — | — | 0 | admin |
| `admin.subjects.manage` | да | — | — | — | 0 | admin |
| `admin.modules.manage` | да | — | — | — | 0 | admin |
| `admin.settings.manage` | да | — | — | — | 0 | admin |
| `admin.audit.view` | да | — | — | — | 0 | admin |
| `teacher.content.manage` | да | да | — | — | 10 | admin, teacher |
| `teacher.tests.publish` | да | да | — | — | 1 | admin, teacher |
| `teacher.results.view` | да | да | — | — | 9 | admin, teacher |
| `teacher.submissions.grade` | да | да | — | — | 0 | admin, teacher |
| `workshop.publish` | да | — | да | да | 0 | admin, student, moderator |
| `workshop.moderate` | да | — | — | да | 0 | admin, moderator |
| `personal.homework.manage` | да | да | да | — | 0 | admin, teacher, student |
<!-- gen:matrix:end -->

## 2. Где именно проверяется

Каждая строка — реальный вызов в обработчике Worker, с путём после прокси
(`/api/v1` + путь роутера) и гейтом модуля из `workers/api/src/index.ts`.

Два важных ограничения чтения таблицы:

- «Гейт модуля» — это то, что стоит **до** обработчика (`studentOnly` +
  `teacherBlock`, `gatedModule`, `authorOnly`). Именно гейт, а не capability,
  решает судьбу запроса преподавателя в §7.1.
- Часть teacher-маршрутов работает service-клиентом (`createServiceClient`),
  поэтому указанный рядом RLS-слой в этом пути не применяется; проверка живёт
  в коде обработчика.

<!-- gen:enforcement:start -->
| capability | маршрут | гейт модуля | где проверяется | функция проверки |
| --- | --- | --- | --- | --- |
| `admin.users.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.roles.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.groups.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.subjects.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.modules.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.settings.manage` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `admin.audit.view` | `14` вызовов `requireAdmin`; напр. `POST /groups` | — | `workers/api/src/routes/groups.ts:104` + ещё 13 | роль `admin` (capability по имени не проверяется) |
| `teacher.content.manage` | POST `/teacher/test-assignments` | requireAuth (внутри) | `workers/api/src/routes/teacher/assigned-tests/01-create.ts:13` | `requireTeachingCapability` |
| `teacher.content.manage` | DELETE `/teacher/test-assignments/:id` | requireAuth (внутри) | `workers/api/src/routes/teacher/assigned-tests/03-delete.ts:12` | `requireTeachingCapability` |
| `teacher.content.manage` | GET `/teacher/assignments` | requireAuth (внутри) | `workers/api/src/routes/teacher/assignments.ts:22` | `requireTeachingCapability` |
| `teacher.content.manage` | GET `/teacher/subjects` | requireAuth (внутри) | `workers/api/src/routes/teacher/core.ts:170` | `requireTeachingCapability` |
| `teacher.content.manage` | POST `/teacher/review/open-answers` | requireAuth (внутри) | `workers/api/src/routes/teacher/review.ts:174` | `requireTeachingCapability` |
| `teacher.content.manage` | GET `/teacher/tests` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:26` | `requireTeachingCapability` |
| `teacher.content.manage` | POST `/teacher/tests` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:98` | `requireTeachingCapability` |
| `teacher.content.manage` | PATCH `/teacher/tests/:id` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:207` | `requireTeachingCapability` |
| `teacher.content.manage` | DELETE `/teacher/tests/:id` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:260` | `requireTeachingCapability` |
| `teacher.content.manage` | GET `/tests/preview/:id` | gatedModule("subjects") | `workers/api/src/routes/tests/03-banks.ts:15` | `requireTeachingCapability` |
| `teacher.tests.publish` | PATCH `/teacher/tests/:id` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:238` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/test-assignments` | requireAuth (внутри) | `workers/api/src/routes/teacher/assigned-tests/02-list.ts:24` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/test-assignments/:id/analytics` | requireAuth (внутри) | `workers/api/src/routes/teacher/assigned-tests/04-analytics.ts:12` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/test-assignments/:id/export` | requireAuth (внутри) | `workers/api/src/routes/teacher/assigned-tests/05-export.ts:12` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/overview` | requireAuth (внутри) | `workers/api/src/routes/teacher/core.ts:22` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/submissions` | requireAuth (внутри) | `workers/api/src/routes/teacher/core.ts:86` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/review/open-answers` | requireAuth (внутри) | `workers/api/src/routes/teacher/review.ts:84` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/students` | requireAuth (внутри) | `workers/api/src/routes/teacher/students.ts:18` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/students/:id/attempts` | requireAuth (внутри) | `workers/api/src/routes/teacher/students.ts:111` | `requireTeachingCapability` |
| `teacher.results.view` | GET `/teacher/students/:id/test/:testId/answers` | requireAuth (внутри) | `workers/api/src/routes/teacher/students.ts:205` | `requireTeachingCapability` |
| `teacher.submissions.grade` | — | — | — | **нет проверки по имени capability** (держатели: admin, teacher) |
| `workshop.publish` | — | — | — | **нет проверки по имени capability** (держатели: admin, student, moderator) |
| `workshop.moderate` | — | — | — | **нет проверки по имени capability** (держатели: admin, moderator) |
| `personal.homework.manage` | — | — | — | **нет проверки по имени capability** (держатели: admin, teacher, student) |
<!-- gen:enforcement:end -->

### 2a. Проверки, которые не названы capability

Роль, область и владение проверяются отдельными функциями. Именно они реально
ограничивают преподавателя, поэтому матрица без них была бы неверной.

<!-- gen:roleChecks:start -->
| тип | кого пускает | маршрут | гейт модуля | где проверяется |
| --- | --- | --- | --- | --- |
| владение | `автор или admin/moderator` | DELETE `/admin/homeworks/:id` | requireAuth (внутри) | `workers/api/src/routes/admin-parity/homeworks.ts:147` |
| владение | `автор или admin/moderator` | DELETE `/admin/materials/file/:id` | requireAuth (внутри) | `workers/api/src/routes/admin-parity/materials.ts:150` |
| владение | `автор или admin/moderator` | PATCH `/admin/lectures/:id` | requireAuth (внутри) | `workers/api/src/routes/admin/lectures.ts:150` |
| владение | `автор или admin/moderator` | DELETE `/admin/lectures/:id` | requireAuth (внутри) | `workers/api/src/routes/admin/lectures.ts:187` |
| роль | `admin` | POST `/groups` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:104` |
| роль | `admin` | PATCH `/groups/:id` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:119` |
| роль | `admin` | DELETE `/groups/:id` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:152` |
| роль | `admin` | GET `/groups/:id/members` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:210` |
| роль | `admin` | POST `/groups/:id/members` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:228` |
| роль | `admin` | PATCH `/groups/:id/members/:userId` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:268` |
| роль | `admin` | DELETE `/groups/:id/members/:userId` | studentOnly + teacherBlock | `workers/api/src/routes/groups.ts:300` |
| область | `область преподавателя` | GET `/homeworks/:id/submissions` | studentOnly + teacherBlock | `workers/api/src/routes/homework/03-submissions.ts:36` |
| область | `область преподавателя` | PATCH `/homeworks/:id` | studentOnly + teacherBlock | `workers/api/src/routes/homework/04-edit.ts:65` |
| область | `область преподавателя` | DELETE `/homeworks/:id` | studentOnly + teacherBlock | `workers/api/src/routes/homework/04-edit.ts:142` |
| область | `область преподавателя` | — (помощник `submissions.ts`) | authorOnly | `workers/api/src/routes/submissions.ts:19` |
| область | `область преподавателя` | — (помощник `submissions.ts`) | authorOnly | `workers/api/src/routes/submissions.ts:37` |
| область | `область преподавателя` | POST `/submissions/:id/grade` | authorOnly | `workers/api/src/routes/submissions.ts:98` |
| область | `область преподавателя` | POST `/submissions/:id/return` | authorOnly | `workers/api/src/routes/submissions.ts:159` |
| роль | `admin` | POST `/teacher/assignments` | requireAuth (внутри) | `workers/api/src/routes/teacher/assignments.ts:70` |
| роль | `admin` | DELETE `/teacher/assignments/:id` | requireAuth (внутри) | `workers/api/src/routes/teacher/assignments.ts:119` |
| роль | `admin` | PATCH `/teacher/assignments/:id/detail` | requireAuth (внутри) | `workers/api/src/routes/teacher/assignments.ts:141` |
| роль | `admin` | GET `/teacher/candidates` | requireAuth (внутри) | `workers/api/src/routes/teacher/core.ts:123` |
| роль | `admin` | PUT `/teacher/subjects` | requireAuth (внутри) | `workers/api/src/routes/teacher/core.ts:206` |
| роль | `admin` | PATCH `/teacher/tests/:id/owner` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:286` |
| роль | `admin` | PATCH `/teacher/tests/:id/visibility` | requireAuth (внутри) | `workers/api/src/routes/teacher/tests.ts:323` |
| роль | `moderator\|admin` | GET `/workshop/settings` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/catalog.ts:60` |
| роль | `moderator\|admin` | GET `/workshop/items` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/catalog.ts:90` |
| роль | `moderator\|admin` | GET `/workshop/items/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/catalog.ts:152` |
| роль | `moderator\|admin` | POST `/workshop/items` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/catalog.ts:172` |
| владение | `автор или staff` | PATCH `/workshop/items/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:26` |
| роль | `moderator\|admin` | PATCH `/workshop/items/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:42` |
| владение | `автор или staff` | POST `/workshop/items/:id/visibility` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:71` |
| владение | `автор или staff` | DELETE `/workshop/items/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:99` |
| владение | `автор или staff` | GET `/workshop/items/:id/versions` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:114` |
| владение | `автор или staff` | POST `/workshop/items/:id/versions/:versionNo/restore` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:141` |
| роль | `moderator\|admin` | GET `/workshop/items/:id/files/:fileId` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/items.ts:211` |
| роль | `moderator\|admin` | GET `/workshop/moderation/queue` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/moderation.ts:9` |
| роль | `moderator\|admin` | POST `/workshop/moderation/items/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/moderation.ts:29` |
| роль | `moderator\|admin` | GET `/workshop/moderation/reports` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/moderation.ts:71` |
| роль | `moderator\|admin` | PATCH `/workshop/moderation/reports/:id` | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/moderation.ts:81` |
| владение | `автор или staff` | — (помощник `shared.ts`) | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/shared.ts:156` |
| роль | `moderator\|admin` | — (помощник `shared.ts`) | gatedModule("workshop") + denyRoles | `workers/api/src/routes/workshop/shared.ts:157` |
<!-- gen:roleChecks:end -->

## 3. RLS: политики на таблицах, которых касаются capability

Политики вычислены по файлам миграций: `drop policy` снимает предыдущую,
`create policy` добавляет; итог — на `e98c2e3e`. Колонка «роли в политике» —
то, что явно написано в `has_app_role(...)`; `владелец / authenticated` значит,
что политика роль не различает и опирается на `auth.uid()`.

<!-- gen:rls:start -->
| таблица | политика | операция | роли в политике | источник |
| --- | --- | --- | --- | --- |
| `group_memberships` | — | — | — | **политик в миграциях нет** |
| `groups` | `groups_read_all` | select | владелец / authenticated | `database/migrations/004_rls_basic.sql:16` |
| `homework_submissions` | `homework_submissions_delete` | delete | admin, moderator, teacher | `database/migrations/20260918_runtime_contract_security_reconcile.sql:30` |
| `homework_submissions` | `homework_submissions_insert` | insert | владелец / authenticated | `database/migrations/20260918_runtime_contract_security_reconcile.sql:23` |
| `homework_submissions` | `homework_submissions_select` | select | admin, moderator, teacher | `database/migrations/20260918_runtime_contract_security_reconcile.sql:20` |
| `homework_submissions` | `homework_submissions_update` | update | admin, moderator, teacher | `database/migrations/20260918_runtime_contract_security_reconcile.sql:26` |
| `homework_submissions` | `submissions_own` | all | владелец / authenticated | `database/migrations/004_rls_basic.sql:19` |
| `homeworks` | `homework_delete_authenticated` | delete | группа (староста/член) | `database/migrations/20261030_rls_consolidation.sql:115` |
| `homeworks` | `homework_insert_authenticated` | insert | владелец / authenticated | `database/migrations/20261030_rls_consolidation.sql:78` |
| `homeworks` | `homework_select_authenticated` | select | владелец / authenticated | `database/migrations/20261030_rls_consolidation.sql:64` |
| `homeworks` | `homework_update_authenticated` | update | группа (староста/член) | `database/migrations/20261030_rls_consolidation.sql:101` |
| `homeworks` | `homeworks_select_teacher_scope` | select | teacher | `database/migrations/20261207140000_rls_holder_tables.sql:273` |
| `moderation_actions` | `moderation_actions_staff_read` | select | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:291` |
| `moderation_actions` | `moderation_actions_staff_update` | update | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:299` |
| `moderation_actions` | `moderation_actions_staff_write` | insert | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:295` |
| `my_assignments` | `my_assignments_delete_own` | delete | владелец / authenticated | `database/migrations/20261028_my_assignments.sql:50` |
| `my_assignments` | `my_assignments_insert_own` | insert | владелец / authenticated | `database/migrations/20261028_my_assignments.sql:35` |
| `my_assignments` | `my_assignments_select_own` | select | владелец / authenticated | `database/migrations/20261028_my_assignments.sql:28` |
| `my_assignments` | `my_assignments_update_own` | update | владелец / authenticated | `database/migrations/20261028_my_assignments.sql:42` |
| `questions` | `questions_select_author_teacher` | select | admin, moderator, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:184` |
| `questions` | `questions_write_admin` | all | admin | `database/migrations/20261207140000_rls_holder_tables.sql:201` |
| `roles` | — | — | — | **политик в миграциях нет** |
| `site_content` | `site_content_admin_dashboard_insert` | insert | admin | `supabase/migrations/20261015113039_admin_site_content_access.sql:28` |
| `site_content` | `site_content_admin_dashboard_update` | update | admin | `supabase/migrations/20261015113039_admin_site_content_access.sql:38` |
| `site_content` | `site_content_select_authenticated` | select | admin | `database/migrations/20261030_rls_consolidation.sql:50` |
| `subjects` | `subjects_read_all` | select | владелец / authenticated | `database/migrations/004_rls_basic.sql:15` |
| `teacher_assignments` | `teacher_assignments_delete_admin_v1` | delete | admin | `supabase/migrations/20261105090000_teacher_assignments.sql:89` |
| `teacher_assignments` | `teacher_assignments_insert_admin_v1` | insert | admin | `supabase/migrations/20261105090000_teacher_assignments.sql:68` |
| `teacher_assignments` | `teacher_assignments_select_scope_v2` | select | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:211` |
| `teacher_assignments` | `teacher_assignments_update_admin_v1` | update | admin | `supabase/migrations/20261105090000_teacher_assignments.sql:78` |
| `teacher_subjects` | `teacher_subjects_delete_admin_v1` | delete | admin | `supabase/migrations/20261106120000_teacher_catalog.sql:82` |
| `teacher_subjects` | `teacher_subjects_insert_admin_v1` | insert | admin | `supabase/migrations/20261106120000_teacher_catalog.sql:61` |
| `teacher_subjects` | `teacher_subjects_select_scope_v2` | select | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:224` |
| `teacher_subjects` | `teacher_subjects_update_admin_v1` | update | admin | `supabase/migrations/20261106120000_teacher_catalog.sql:71` |
| `test_answers` | `test_answers_owner_after_submit` | select | владелец / authenticated | `database/migrations/20261207_question_match_grading.sql:5` |
| `test_answers` | `test_answers_select_own_or_teacher` | select | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:138` |
| `test_answers` | `test_answers_write_own` | all | владелец / authenticated | `database/migrations/20261207140000_rls_holder_tables.sql:165` |
| `test_assignment_students` | `test_assignment_students_select_own_v2` | select | владелец / authenticated | `supabase/migrations/20261108160000_assignment_rls_recursion.sql:38` |
| `test_assignment_students` | `test_assignment_students_teacher_write` | all | teacher | `database/migrations/20261207140000_rls_holder_tables.sql:250` |
| `test_assignments` | `test_assignments_select_teacher_or_group_v2` | select | владелец / authenticated | `supabase/migrations/20261108160000_assignment_rls_recursion.sql:30` |
| `test_assignments` | `test_assignments_teacher_write` | all | teacher | `database/migrations/20261207140000_rls_holder_tables.sql:235` |
| `test_attempts` | `attempts_own` | all | владелец / authenticated | `database/migrations/004_rls_basic.sql:18` |
| `test_attempts` | `test_attempts_insert_own` | insert | владелец / authenticated | `database/migrations/20261207140000_rls_holder_tables.sql:124` |
| `test_attempts` | `test_attempts_select_own_or_teacher` | select | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:103` |
| `test_attempts` | `test_attempts_update_own` | update | владелец / authenticated | `database/migrations/20261207140000_rls_holder_tables.sql:129` |
| `test_preparation_results` | — | — | — | **политик в миграциях нет** |
| `test_questions` | `test_questions_select_published_or_author` | select | admin | `database/migrations/20261207140000_rls_holder_tables.sql:70` |
| `test_questions` | `test_questions_write_author_teacher` | all | teacher | `database/migrations/20261207140000_rls_holder_tables.sql:82` |
| `tests` | `tests_delete_author_teacher` | delete | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:59` |
| `tests` | `tests_insert_author_teacher` | insert | teacher | `database/migrations/20261207140000_rls_holder_tables.sql:39` |
| `tests` | `tests_read_published` | select | владелец / authenticated | `database/migrations/004_rls_basic.sql:17` |
| `tests` | `tests_select_catalog_or_author` | select | admin | `database/migrations/20261207140000_rls_holder_tables.sql:30` |
| `tests` | `tests_update_author_teacher` | update | admin, teacher | `database/migrations/20261207140000_rls_holder_tables.sql:47` |
| `user_roles` | `user_roles_delete_admin_v1` | delete | admin | `supabase/migrations/20261016160523_admin_user_directory_rls.sql:47` |
| `user_roles` | `user_roles_insert_admin_v1` | insert | admin | `supabase/migrations/20261016160523_admin_user_directory_rls.sql:38` |
| `user_roles` | `user_roles_select_authenticated` | select | admin | `database/migrations/20261030_rls_consolidation.sql:38` |
| `user_topic_progress` | — | — | — | **политик в миграциях нет** |
| `users` | `users_read_own` | select | владелец / authenticated | `database/migrations/004_rls_basic.sql:13` |
| `users` | `users_select_authenticated` | select | admin | `database/migrations/20261030_rls_consolidation.sql:13` |
| `users` | `users_update_authenticated` | update | admin | `database/migrations/20261030_rls_consolidation.sql:23` |
| `users` | `users_update_own` | update | владелец / authenticated | `database/migrations/004_rls_basic.sql:14` |
| `workshop_item_files` | `workshop_item_files_author_write` | all | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:205` |
| `workshop_item_files` | `workshop_item_files_read` | select | владелец / authenticated | `database/migrations/20261031_workshop_and_governance.sql:202` |
| `workshop_item_questions` | `workshop_item_questions_author_write` | all | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:221` |
| `workshop_item_questions` | `workshop_item_questions_read` | select | владелец / authenticated | `database/migrations/20261031_workshop_and_governance.sql:218` |
| `workshop_items` | `workshop_items_author_write` | all | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:196` |
| `workshop_items` | `workshop_items_read` | select | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:187` |
| `workshop_reports` | `workshop_reports_insert_own` | insert | владелец / authenticated | `database/migrations/20261031_workshop_and_governance.sql:258` |
| `workshop_reports` | `workshop_reports_staff` | all | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:261` |
<!-- gen:rls:end -->

### 3a. Все политики с явной ролью (доказательная база)

<!-- gen:rolePolicies:start -->
| таблица | политика | операция | роли | групповая функция | источник |
| --- | --- | --- | --- | --- | --- |
| `community_reports` | `community_reports_select_admin` | select | admin | — | `database/migrations/20261030_community_comments_reports.sql:73` |
| `community_reports` | `community_reports_update_admin` | update | admin | — | `database/migrations/20261030_community_comments_reports.sql:79` |
| `group_join_requests` | `group_join_requests_starosta` | all | admin | да | `database/migrations/20261031_workshop_and_governance.sql:273` |
| `homework_submissions` | `homework_submissions_delete` | delete | admin, moderator, teacher | — | `database/migrations/20260918_runtime_contract_security_reconcile.sql:30` |
| `homework_submissions` | `homework_submissions_select` | select | admin, moderator, teacher | — | `database/migrations/20260918_runtime_contract_security_reconcile.sql:20` |
| `homework_submissions` | `homework_submissions_update` | update | admin, moderator, teacher | — | `database/migrations/20260918_runtime_contract_security_reconcile.sql:26` |
| `homeworks` | `homework_delete_authenticated` | delete | — | да | `database/migrations/20261030_rls_consolidation.sql:115` |
| `homeworks` | `homework_update_authenticated` | update | — | да | `database/migrations/20261030_rls_consolidation.sql:101` |
| `homeworks` | `homeworks_select_teacher_scope` | select | teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:273` |
| `moderation_actions` | `moderation_actions_staff_read` | select | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:291` |
| `moderation_actions` | `moderation_actions_staff_update` | update | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:299` |
| `moderation_actions` | `moderation_actions_staff_write` | insert | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:295` |
| `questions` | `questions_select_author_teacher` | select | admin, moderator, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:184` |
| `questions` | `questions_write_admin` | all | admin | — | `database/migrations/20261207140000_rls_holder_tables.sql:201` |
| `schedule_entries` | `schedule_entries_read_v3` | select | admin, moderator, teacher | — | `database/migrations/20260918_rls_policy_and_rpc_hardening.sql:41` |
| `schedules` | `schedules_read_v3` | select | admin, moderator, teacher | — | `database/migrations/20260918_rls_policy_and_rpc_hardening.sql:55` |
| `site_content` | `site_content_admin_dashboard_insert` | insert | admin | — | `supabase/migrations/20261015113039_admin_site_content_access.sql:28` |
| `site_content` | `site_content_admin_dashboard_update` | update | admin | — | `supabase/migrations/20261015113039_admin_site_content_access.sql:38` |
| `site_content` | `site_content_select_authenticated` | select | admin | — | `database/migrations/20261030_rls_consolidation.sql:50` |
| `staff_requests` | `staff_requests_admin` | all | admin | — | `database/migrations/20261031_workshop_and_governance.sql:285` |
| `teacher_assignments` | `teacher_assignments_delete_admin_v1` | delete | admin | — | `supabase/migrations/20261105090000_teacher_assignments.sql:89` |
| `teacher_assignments` | `teacher_assignments_insert_admin_v1` | insert | admin | — | `supabase/migrations/20261105090000_teacher_assignments.sql:68` |
| `teacher_assignments` | `teacher_assignments_select_scope_v2` | select | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:211` |
| `teacher_assignments` | `teacher_assignments_update_admin_v1` | update | admin | — | `supabase/migrations/20261105090000_teacher_assignments.sql:78` |
| `teacher_subjects` | `teacher_subjects_delete_admin_v1` | delete | admin | — | `supabase/migrations/20261106120000_teacher_catalog.sql:82` |
| `teacher_subjects` | `teacher_subjects_insert_admin_v1` | insert | admin | — | `supabase/migrations/20261106120000_teacher_catalog.sql:61` |
| `teacher_subjects` | `teacher_subjects_select_scope_v2` | select | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:224` |
| `teacher_subjects` | `teacher_subjects_update_admin_v1` | update | admin | — | `supabase/migrations/20261106120000_teacher_catalog.sql:71` |
| `test_answers` | `test_answers_select_own_or_teacher` | select | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:138` |
| `test_assignment_students` | `test_assignment_students_teacher_write` | all | teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:250` |
| `test_assignments` | `test_assignments_teacher_write` | all | teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:235` |
| `test_attempts` | `test_attempts_select_own_or_teacher` | select | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:103` |
| `test_questions` | `test_questions_select_published_or_author` | select | admin | — | `database/migrations/20261207140000_rls_holder_tables.sql:70` |
| `test_questions` | `test_questions_write_author_teacher` | all | teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:82` |
| `tests` | `tests_delete_author_teacher` | delete | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:59` |
| `tests` | `tests_insert_author_teacher` | insert | teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:39` |
| `tests` | `tests_select_catalog_or_author` | select | admin | — | `database/migrations/20261207140000_rls_holder_tables.sql:30` |
| `tests` | `tests_update_author_teacher` | update | admin, teacher | — | `database/migrations/20261207140000_rls_holder_tables.sql:47` |
| `user_roles` | `user_roles_delete_admin_v1` | delete | admin | — | `supabase/migrations/20261016160523_admin_user_directory_rls.sql:47` |
| `user_roles` | `user_roles_insert_admin_v1` | insert | admin | — | `supabase/migrations/20261016160523_admin_user_directory_rls.sql:38` |
| `user_roles` | `user_roles_select_authenticated` | select | admin | — | `database/migrations/20261030_rls_consolidation.sql:38` |
| `users` | `users_select_authenticated` | select | admin | — | `database/migrations/20261030_rls_consolidation.sql:13` |
| `users` | `users_update_authenticated` | update | admin | — | `database/migrations/20261030_rls_consolidation.sql:23` |
| `workshop_item_files` | `workshop_item_files_author_write` | all | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:205` |
| `workshop_item_questions` | `workshop_item_questions_author_write` | all | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:221` |
| `workshop_item_versions` | `workshop_item_versions_author_write` | insert | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:234` |
| `workshop_item_versions` | `workshop_item_versions_read` | select | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:243` |
| `workshop_items` | `workshop_items_author_write` | all | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:196` |
| `workshop_items` | `workshop_items_read` | select | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:187` |
| `workshop_reports` | `workshop_reports_staff` | all | admin, moderator | — | `database/migrations/20261031_workshop_and_governance.sql:261` |
| `workshop_settings` | `workshop_settings_admin_write` | all | admin | — | `database/migrations/20261031_workshop_and_governance.sql:181` |
<!-- gen:rolePolicies:end -->

## 4. Расхождения

Найдены скриптом по коду и миграциям. Ничего здесь не исправлено: это документ фазы.

Что означает каждый список:

- **A** — capability существует в модели, но ни один маршрут не вызывает
  проверку с её именем. Последняя колонка показывает, что реально ограничивает
  доступ в том же домене.
- **B** — таблица, в которую пишут маршруты этой capability, не имеет ни одной
  политики, где упомянута роль-держатель (admin не считается: он проходит
  везде). Значит, на уровне БД эти записи не отделены ролью — только кодом
  обработчика.
- **C** — обратное: политика различает роль, а capability под эту роль в коде
  нет. Такие места держатся на строковом сравнении роли, а не на модели прав.

<!-- gen:gaps:start -->
### A. Capability без проверки по имени

| capability | держатели | что фактически проверяется в её домене |
| --- | --- | --- |
| `admin.users.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.roles.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.groups.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.subjects.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.modules.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.settings.manage` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `admin.audit.view` | admin | роль `admin`: 14 вызовов `requireAdmin`, напр. `workers/api/src/routes/groups.ts:104`; гранулярность capability не применяется |
| `teacher.submissions.grade` | admin, teacher | в файлах, читающих `homework_submissions`: `requireContentOwnership`, `isWithinTeachingScope`, `canReviewSubmission`, `requireAdmin` — напр. `workers/api/src/routes/admin-parity/homeworks.ts:147` |
| `workshop.publish` | admin, student, moderator | в файлах, читающих `workshop_items`: `isStaff`, `authorOrStaff` — напр. `workers/api/src/routes/workshop/catalog.ts:60` |
| `workshop.moderate` | admin, moderator | в файлах, читающих `workshop_items`: `isStaff`, `authorOrStaff` — напр. `workers/api/src/routes/workshop/catalog.ts:60` |
| `personal.homework.manage` | admin, teacher, student | в файлах, читающих `homeworks`: `requireContentOwnership`, `isWithinTeachingScope`, `canReviewSubmission`, `requireAdmin` — напр. `workers/api/src/routes/admin-parity/homeworks.ts:147` |

### B. Capability без RLS-политики, где упомянута роль-держатель

| capability | таблица без политики с ролью-держателем | держатели |
| --- | --- | --- |
| `personal.homework.manage` | `my_assignments` | teacher, student |

### C. RLS с ролью без соответствующей capability в коде

| таблица | политика | операция | роли | источник |
| --- | --- | --- | --- | --- |
| `schedule_entries` | `schedule_entries_read_v3` | select | admin, moderator, teacher | `database/migrations/20260918_rls_policy_and_rpc_hardening.sql:41` |
| `schedules` | `schedules_read_v3` | select | admin, moderator, teacher | `database/migrations/20260918_rls_policy_and_rpc_hardening.sql:55` |
| `workshop_item_versions` | `workshop_item_versions_author_write` | insert | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:234` |
| `workshop_item_versions` | `workshop_item_versions_read` | select | admin, moderator | `database/migrations/20261031_workshop_and_governance.sql:243` |
<!-- gen:gaps:end -->

## 5. Клиент vs сервер

<!-- gen:clientDiff:start -->
| роль | capability | расхождение |
| --- | --- | --- |
| teacher | `workshop.publish` | есть на клиенте, нет на сервере |
<!-- gen:clientDiff:end -->

## 6. Кабинет преподавателя: маршрут → действие → проверка на сервере

Инвентарь `src/app/teacher` + `src/components/teacher/useTeacherWorkspace.ts`.
«Область» = `teacher_assignments` (группа/студент) плюс авторство и
`homeworks.assigned_teacher` (`workers/api/src/lib/teacher-scope.ts:60-78`).

| Что видит/делает преподаватель | Маршрут | Действие | Проверка на сервере |
|---|---|---|---|
| KPI и обзор области | `GET /teacher/overview` | читает | `teacher.results.view` + область (`teacher/core.ts:22,30-33`) |
| Очередь работ на проверку | `GET /teacher/submissions?status=submitted` | читает | `teacher.results.view` + `scopedSubmissions` (`teacher/core.ts:86,97-99`) |
| Оценка работы | `POST /submissions/:id/grade` | меняет | роль staff + `canReviewSubmission` (`submissions.ts:86-105`) |
| Возврат на доработку | `POST /submissions/:id/return` | меняет | роль staff + `canReviewSubmission` (`submissions.ts:147-166`) |
| Состав групп и успеваемость | `GET /teacher/students`, `/students/:id/attempts`, `/students/:id/test/:testId/answers` | читает | `teacher.results.view` + область (`teacher/students.ts:18,111,205`) |
| Открытые ответы: очередь | `GET /teacher/review/open-answers` | читает | `teacher.results.view` + область (`teacher/review.ts:84,89-90`) |
| Открытые ответы: оценка | `POST /teacher/review/open-answers` | меняет | `teacher.content.manage` + область (`teacher/review.ts:174,193-194`) |
| Свои тесты: список/создание/правка/удаление | `/teacher/tests` | меняет | `teacher.content.manage`, не-admin фильтр `created_by` (`teacher/tests.ts:26,98,207,240,254,263`) |
| Смена владельца теста, видимость | `PATCH /teacher/tests/:id/owner`, `/:id/visibility` | меняет | только admin (`teacher/tests.ts:280,317`) |
| Назначения тестов: список | `GET /teacher/test-assignments` | читает | `teacher.results.view` (`assigned-tests/02-list.ts:24`) |
| Назначения тестов: создать/удалить | `/teacher/test-assignments` | меняет | `teacher.content.manage` (`01-create.ts:13`, `03-delete.ts:12`) |
| Аналитика и выгрузка | `GET /teacher/test-assignments/:id/analytics|export` | читает | `teacher.results.view` (`04-analytics.ts:12`, `05-export.ts:12`) |
| Предметы преподавателя | `GET /teacher/subjects` | читает | `teacher.content.manage` (`teacher/core.ts:170`) |
| Набор предметов преподавателя | `PUT /teacher/subjects` | меняет | только admin (`teacher/core.ts:206`) |
| Кандидаты в преподаватели и группы | `GET /teacher/candidates` | читает | только admin (`teacher/core.ts:123`) |
| Назначения преподавателей | `/teacher/assignments` | меняет | admin (`assignments.ts:70,119,141`), список — capability (`assignments.ts:22`) |
| Публикации, банк вопросов, импорт теста | `/my-lectures`, `/my-questions`, `/my-tools` | меняет | `authorOnly` + владение автором, без `teacherBlock` (`index.ts:125-132`) |

Автоматическая сверка того же списка с кодом (каждая проверка с файлом и строкой):

<!-- gen:teacherRoutes:start -->
| маршрут | гейт модуля | проверка в обработчике | где |
| --- | --- | --- | --- |
| GET `/api/v1/teacher/assignments` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/assignments.ts:22` |
| POST `/api/v1/teacher/assignments` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/assignments.ts:70` |
| DELETE `/api/v1/teacher/assignments/:id` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/assignments.ts:119` |
| PATCH `/api/v1/teacher/assignments/:id/detail` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/assignments.ts:141` |
| GET `/api/v1/teacher/candidates` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/core.ts:123` |
| GET `/api/v1/teacher/overview` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/core.ts:22` |
| GET `/api/v1/teacher/review/open-answers` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/review.ts:84` |
| POST `/api/v1/teacher/review/open-answers` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/review.ts:174` |
| GET `/api/v1/teacher/students` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/students.ts:18` |
| GET `/api/v1/teacher/students/:id/attempts` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/students.ts:111` |
| GET `/api/v1/teacher/students/:id/test/:testId/answers` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/students.ts:205` |
| GET `/api/v1/teacher/subjects` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/core.ts:170` |
| PUT `/api/v1/teacher/subjects` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/core.ts:206` |
| GET `/api/v1/teacher/submissions` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/core.ts:86` |
| GET `/api/v1/teacher/test-assignments` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/assigned-tests/02-list.ts:24` |
| POST `/api/v1/teacher/test-assignments` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/assigned-tests/01-create.ts:13` |
| DELETE `/api/v1/teacher/test-assignments/:id` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/assigned-tests/03-delete.ts:12` |
| GET `/api/v1/teacher/test-assignments/:id/analytics` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/assigned-tests/04-analytics.ts:12` |
| GET `/api/v1/teacher/test-assignments/:id/export` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.results.view` | `workers/api/src/routes/teacher/assigned-tests/05-export.ts:12` |
| GET `/api/v1/teacher/tests` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/tests.ts:26` |
| POST `/api/v1/teacher/tests` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/tests.ts:98` |
| DELETE `/api/v1/teacher/tests/:id` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/tests.ts:260` |
| PATCH `/api/v1/teacher/tests/:id` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.content.manage` | `workers/api/src/routes/teacher/tests.ts:207` |
| PATCH `/api/v1/teacher/tests/:id` | requireAuth (внутри) | `requireTeachingCapability` → `teacher.tests.publish` | `workers/api/src/routes/teacher/tests.ts:238` |
| PATCH `/api/v1/teacher/tests/:id/owner` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/tests.ts:286` |
| PATCH `/api/v1/teacher/tests/:id/visibility` | requireAuth (внутри) | `requireAdmin` (admin) | `workers/api/src/routes/teacher/tests.ts:323` |
<!-- gen:teacherRoutes:end -->

## 7. Найдено

> **Статус на 2026-12-07.** B-265 (§7.7), B-266 (§7.3) и B-267 (§7.8) закрыты:
> роль цели проверяется при выдаче предметов, у `teacher.tests.publish`
> появился вызов по имени, RLS-миграция на 11 таблиц написана (не применена).
> Подробности и что осталось — `docs/PERMISSIONS-FIX-2026-12-07.md`.
> Секция ниже описывает состояние на `e98c2e3e` и не переписывается.

Секция фиксирует расхождения, а не исправляет их. Ни один файл вне `docs/` и
`tools/` этой задачей не менялся. Ссылки — на базу `e98c2e3e`.

### 7.1 Оценка и возврат работы из кабинета преподавателя закрыты гейтом (высокая)

Кнопки «Оценка» и «Возврат на доработку» в кабинете идут на общий маршрут
проверки работ: `src/lib/endpoints.ts:251-254` → `POST /api/v1/submissions/:id/grade`
и `.../return` (`src/lib/api/teacher.ts:392-401`). Весь роутер `/submissions`
смонтирован внутри `studentOnly` (`workers/api/src/index.ts:227`), а эта обёртка
навешивает `teacherBlock()` (`index.ts:105-113`), который для роли `teacher`
отдаёт `403 TEACHER_STUDENT_AREA` ещё до обработчика
(`workers/api/src/lib/module-access.ts:244-270`; admin пропускается на `:258`).

Что из этого следует по коду:

| Роль | Оценка/возврат работы | Почему |
|---|---|---|
| teacher | `403 TEACHER_STUDENT_AREA` | `teacherBlock` срабатывает до обработчика (`module-access.ts:258-265`) |
| student (в т.ч. староста группы) | `403 FORBIDDEN` | `STAFF_ROLES` не содержит `student` (`submissions.ts:9,87`) |
| moderator | работает | `STAFF_ROLES` + `canReviewSubmission` |
| admin | работает | `STAFF_ROLES` + `canReviewSubmission` (`submissions.ts:26`) |

То есть маршрут, на который ходит единственный вызывающий — кабинет
преподавателя (`src/components/teacher/useTeacherWorkspace.ts:99-100`, других
вызовов `gradeSubmission`/`returnSubmission` в `src/` нет), фактически доступен
только admin и moderator. Комментарий «тот же серверный маршрут, что и в
кабинете старосты» (`src/lib/api/teacher.ts:391`) тоже не выполняется: староста
имеет роль `student` и получает 403. Проверено чтением кода, живой прогон не
делался (§8).

### 7.2 Модератор оценивает работы, хотя модель прав ему этого не даёт (средняя)

`STAFF_ROLES = [teacher, moderator, admin]` (`workers/api/src/routes/submissions.ts:9`),
и RLS `homework_submissions_update` разрешает `moderator` обновлять любую сдачу
(`database/migrations/20260918_runtime_contract_security_reconcile.sql:26-29`).
В модели прав у `moderator` только `workshop.moderate` и `workshop.publish`
(`workers/api/src/lib/permissions.ts:58`), ни `teacher.results.view`, ни
`teacher.submissions.grade` у него нет. То есть маршрут шире модели. Тест
`workers/api/test/permissions.test.js:48-54` этого не ловит: он проверяет наличие
`canReviewSubmission` в исходнике регуляркой, а не поведение и не состав
`STAFF_ROLES`.

### 7.3 Пять capability объявлены, но не проверяются нигде (средняя)

`teacher.tests.publish`, `teacher.submissions.grade`, `workshop.publish`,
`workshop.moderate`, `personal.homework.manage` не встречаются ни в одном
`requireCapability`/`requireTeachingCapability` (раздел 4A). Фактически:

| capability | что проверяется вместо неё |
|---|---|
| `teacher.tests.publish` | `teacher.content.manage`; публикация — поле `is_published` в `PATCH /teacher/tests/:id` (`teacher/tests.ts:219`) |
| `teacher.submissions.grade` | роль staff + `canReviewSubmission` (`submissions.ts:86-105`) |
| `workshop.publish` | `authorOrStaff` / `isStaff` (`workshop/items.ts:26`, `workshop/shared.ts:156-157`) и гейт модуля |
| `workshop.moderate` | `isStaff` (`workshop/moderation.ts:9,29,71,81`) |
| `personal.homework.manage` | владение и членство в группе (`homework/03-submissions.ts:34-57`) |

Плюс все семь `admin.*` проверяются только ролью `admin` через `requireAdmin`
(14 вызовов, раздел 4A): гранулярность «роль × capability» в админке не
применяется. `canManageGroups` и `canManageGlobalCatalog` вызываются только из
теста `src/lib/__tests__/file-engine.test.ts:232-238`, не из маршрутов.

### 7.4 Клиентский реестр выдаёт преподавателю `workshop.publish` (средняя)

`src/shared/permissions/index.ts:46-53` включает `workshop.publish` в
`TEACHER_CAPABILITIES`, серверная модель — нет (`permissions.ts:48-56`:
«Преподаватель в нём не участвует»), и раздел `/workshop` закрыт для teacher
двумя способами: веткой `moduleGate` (`module-access.ts:194-204`) и
`denyRoles: ["teacher"]` (`index.ts:278`). Раздел 5 показывает это как
единственное расхождение клиент/сервер. Последствие: UI может отрисовать
действие, которое сервер гарантированно отклонит 403 `MODULE_FORBIDDEN`; тест
`workers/api/test/permissions.test.js:85-105` фиксирует серверную сторону, но
читает только серверные `permissions.ts` и `module-access.ts` (`:86,95`) —
клиентский реестр не проверяется ничем.

### 7.5 RLS `homework_submissions` шире области преподавателя (средняя)

Политики `homework_submissions_select/update/delete` разрешают `teacher` и
`moderator` доступ к любой строке
(`database/migrations/20260918_runtime_contract_security_reconcile.sql:20-32`),
тогда как API сужает доступ областью: `canReviewSubmission`
(`submissions.ts:19-43`), `scopedSubmissions` (`teacher/_shared.ts`),
`isWithinTeachingScope` (`lib/teacher-scope.ts:67-78`). Пока клиент ходит
только через Worker, это defense-in-depth; прямой PostgREST-запрос с JWT
преподавателя получит больше, чем API. То же для `homeworks`: `update/delete`
разрешены старосте группы, а `insert` — члену группы
(`database/migrations/20261030_rls_consolidation.sql:78-116`).

### 7.6 Workshop-API работает под service-role, RLS в этом пути не участвует (средняя)

`dbFor()` возвращает `createServiceClient(env)` и падает на user-client только
если service-ключа нет (`workers/api/src/routes/workshop/shared.ts:14-16`).
Значит все проверки доступа workshop — только в коде (`isStaff`,
`authorOrStaff`, `moderation.ts:29-39`), а RLS защищает лишь прямой PostgREST.
При этом `workshop_item_files_read` и `workshop_item_questions_read` —
`using (true)` для `authenticated`
(`database/migrations/20261031_workshop_and_governance.sql:201-203,217-219`):
метаданные (включая `object_key`) неопубликованных материалов доступны любому
авторизованному в обход API. Эндпоинт файла при этом статус проверяет
(`workshop/items.ts:209-211`) — то есть защита есть в одном слое и отсутствует
в другом.

### 7.7 `PUT /teacher/subjects` не проверяет роль целевого пользователя (низкая)

Обработчик проверяет только `requireAdmin` и существование пользователя
(`workers/api/src/routes/teacher/core.ts:206,219-227`), комментарий там же
признаёт: «роль не навязываем — … серверная проверка роли учителями отдельно».
Отдельной проверки нет: админ может выдать набор предметов любому аккаунту,
включая студента. На доступ к данным это не влияет (таблица `teacher_subjects`
читается только кабинетом), но инвариант «предметы только у teacher» не
держится.

### 7.8 Расхождения RLS ↔ capability (низкая, сводно)

- Политики с ролью, под которую нет capability: `schedules_read_v3`,
  `schedule_entries_read_v3` (`database/migrations/20260918_rls_policy_and_rpc_hardening.sql:41,55`)
  дают teacher/moderator чтение расписания; `workshop_item_versions_*`
  (`20261031_workshop_and_governance.sql:234,243`) — moderator. См. раздел 4C.
- Таблицы, куда пишут teacher-маршруты, но где нет политики с ролью `teacher`:
  `tests`, `test_questions`, `test_assignments`, `test_attempts`, `test_answers`,
  `teacher_subjects`, `teacher_assignments` и др. (раздел 4B). Практика: эти
  маршруты ходят service-клиентом (`teacher/tests.ts:235,257`,
  `teacher/students.ts:115`), поэтому RLS там и не срабатывает.

### 7.9 Обход очереди модерации мастерской (средняя, вне прав)

Не про права, но найдено в той же поверхности и описано в
`docs/COMMUNITY-RULES-2026-12-06.md` §3.2: условие в
`workers/api/src/routes/workshop/catalog.ts:255` инвертировано, поэтому
`status: "draft"` при создании публикует материал сразу, минуя `manual`-очередь.
Здесь только ссылка: исправление — чужая область (workshop-роуты).

## 8. Что нельзя проверить без живого прогона

Всё выше — чтение кода и SQL-файлов. Следующее требует живого окружения и
поэтому не утверждается:

1. **Фактические ответы под ролями.** Нужен вход под teacher / student /
   moderator / admin и запросы к `/api/v1/*` (в первую очередь §7.1: 403 у
   teacher). Код детерминирован, но порядок middleware и поведение прокси
   `/api/v1/[...path]` вживую не проверялись.
2. **Применены ли миграции на проде.** SQL-файл не доказывает применение
   (`AGENTS.md`). Не проверено, что на production есть `teacher_assignments`,
   `test_assignments`, политики `20261031_*`, `20261030_rls_consolidation`.
   Если `teacher_assignments` нет, `loadTeacherScope` работает fail-closed
   (`lib/teacher-scope.ts:27-47`) — поведение прода в этом состоянии не
   наблюдалось.
3. **Фактические `pg_policies`.** Скрипт вычисляет итоговое состояние по
   порядку файлов (даты в именах, затем имя файла), а прод мог применять
   каталоги `database/`, `supabase/`, `backend/database/` в другом порядке.
   Расхождение «файл ≠ БД» этим документом не исключено.
4. **RLS напрямую.** Проверка политик — только PostgREST-запросом с anon-ключом
   и JWT каждой роли. `npx tsc --noEmit` и тесты Worker RLS не покрывают.
5. **Состав ролей в БД.** `callerRoles` молча игнорирует коды вне четырёх
   известных (`permissions.ts:79-84`); если в `roles` есть другие коды, они
   нигде не учитываются — это не проверялось.
6. **Поведение workshop без service-ключа.** При отсутствии
   `SUPABASE_SERVICE_ROLE_KEY` `dbFor` падает на user-client
   (`workshop/shared.ts:14-16`), и тогда начинают действовать RLS-политики —
   сценарий не прогонялся.
7. **Модерация workshop вживую.** Режимы `open`/`manual`
   (`workshop_settings`, миграция `20261031:11-19`) и очередь модератора
   (`workshop/moderation.ts`) проверялись только чтением; фактическое значение
   `moderation_mode` на проде неизвестно.
8. **PdfMentor (Ф7-05)** — вне этого документа: ждёт решения владельца.
9. **Тесты прав — статические.** 14 тестов `workers/api/test/permissions.test.js`
   читают исходники и ищут подстроки; ни один не шлёт запрос. Поэтому ни
   гейт `/submissions` (§7.1), ни RLS ими не покрыты — зелёный прогон
   (`node --test test/permissions.test.js`) не доказывает, что роль teacher
   получает 403.

