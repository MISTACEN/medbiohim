# B-265 / B-266 / B-267 — что исправлено (2026-12-07)

База: `main` @ `b212cd89`. Источник находок — `docs/PERMISSIONS-MATRIX-2026-12-06.md`
§4A (B-266), §4B (B-267), §7.7 (B-265). Матрица после правок перегенерирована
(`node tools/permissions-matrix.mjs`).

## B-265 — роль целевого пользователя при выдаче предметов

`PUT /api/v1/teacher/subjects` проверял только `requireAdmin` и существование
пользователя, поэтому набор предметов можно было записать студенту.

- `workers/api/src/lib/teacher-target.ts` (новый) — один список ролей
  `SUBJECT_TARGET_ROLES = [teacher, admin]` и предикат `canReceiveSubjects`;
  модуль без зависимостей, чтобы правило можно было проверить тестом.
- `workers/api/src/lib/permissions.ts` — `canUseTeacherWorkspace` теперь
  делегирует в тот же предикат (одно правило вместо двух).
- `workers/api/src/routes/teacher/_shared.ts` — `subjectTargetIsTeacher(db, id)`
  грузит роли цели через `callerRoles`.
- `workers/api/src/routes/teacher/core.ts` — после проверки существования
  пользователя: не teacher и не admin → `422 VALIDATION_ERROR`
  «Предметы назначаются только преподавателю». Проверка стоит до `delete`
  по `teacher_subjects`, то есть отказ не оставляет частичных изменений.
- Тест: `workers/api/test/teacher-subjects-put.test.js`, кейс
  «B-265: цель должна быть преподавателем, иначе 422» — предикат
  (teacher/admin → true; student/moderator/пусто → false; регистр и пробелы
  нормализуются) + контракт обработчика (проверка до записи, код 422).
  6/6 тестов файла проходят.

Выбран 422, а не 403: вызывающий — админ (право есть), неверен **объект**
запроса; 403 читался бы как «админу нельзя».

## B-266 — 12 capability без проверки по имени

| capability | чем закрыто | где маркер |
| --- | --- | --- |
| `admin.users.manage` | `requireAdmin` (admin — единственный держатель admin.*) | `lib/permissions.ts` |
| `admin.roles.manage` | `requireAdmin` | `lib/permissions.ts` |
| `admin.groups.manage` | `requireAdmin` | `lib/permissions.ts` |
| `admin.subjects.manage` | `requireAdmin` | `lib/permissions.ts` |
| `admin.modules.manage` | `requireAdmin` | `lib/permissions.ts` |
| `admin.settings.manage` | `requireAdmin` | `lib/permissions.ts` |
| `admin.audit.view` | `requireAdmin` | `lib/permissions.ts` |
| `teacher.tests.publish` | **добавлена проверка**: `requireTeachingCapability(c, "teacher.tests.publish")` при наличии `is_published` в `PATCH /teacher/tests/:id` | `routes/teacher/tests.ts` (на месте) |
| `teacher.submissions.grade` | `STAFF_ROLES` + `canReviewSubmission` (`routes/submissions.ts`) | только сводка: файл занят другой задачей |
| `workshop.publish` | `authorOrStaff`/`isStaff` + гейт модуля (`routes/workshop/*`) | только сводка: файл занят |
| `workshop.moderate` | `isStaff` (`routes/workshop/moderation.ts`) | только сводка: файл занят |
| `personal.homework.manage` | членство в активной группе + `created_by` (`routes/homework/01-create.ts`, `04-edit.ts`) | файлы, на месте |

Сводка-реестр `// capability: <id> — закрыто <чем>` — в `lib/permissions.ts`
над `type Ctx`. Инлайн-маркеры поставлены там, где файл не занят другой
задачей: `tests.ts` (публикация), `homework/01-create.ts`, `homework/04-edit.ts`.
Для `submissions.ts` и `workshop/*` маркеры **не** поставлены — это занятые
файлы; их «чем закрыто» зафиксировано только в сводке и в таблице выше.

Единственная содержательная правка — публикация: раньше `teacher.content.manage`
разрешал менять `is_published`, хотя модель прав даёт публикацию отдельной
capability. Теперь смена статуса публикации требует `teacher.tests.publish`;
teacher её имеет, admin проходит через `requireTeachingCapability`, moderator
не проходит (как и раньше).

Матрица: раздел A сократился с 12 до 11 строк (у `teacher.tests.publish`
появился реальный вызов).

## B-267 — RLS на таблицах без политики с ролью-держателем

`database/migrations/20261207140000_rls_holder_tables.sql` (не применена).

17 строк §4B — это 11 уникальных таблиц: `tests`, `test_questions`,
`test_assignments` (по две capability), `test_answers`, `test_attempts`
(`teacher.content.manage` + `teacher.results.view`), `questions`,
`teacher_assignments` (×2), `teacher_subjects` (×2), `test_assignment_students`,
`homeworks`, `my_assignments`.

Что сделано:

- **RLS был выключен** у `tests`, `test_questions`, `test_attempts`,
  `test_answers`, `questions` — включён, добавлены политики: чтение
  опубликованного/своего/своей области, запись — автор-преподаватель или admin.
  `questions` пишет только admin (банк), teacher читает вопросы своих тестов.
- **RLS был, но без роли**: `teacher_assignments_select_scope_v1` и
  `teacher_subjects_select_scope_v1` заменены на `*_v2`, где ветка `teacher_id`
  требует ещё и роль `teacher` (раньше хватало совпадения id). Старые имена
  удаляются `drop policy if exists`.
- **Добавлена запись автору**: `test_assignments_teacher_write`,
  `test_assignment_students_teacher_write` — teacher управляет только своими
  назначениями (`teacher_id = auth.uid()`).
- **Добавлено чтение преподавателю**: `homeworks_select_teacher_scope` — задания
  группы/студента из `teacher_assignments`, свои и назначенные ему.
- **`my_assignments` — сознательно без роли**: политики `*_own` уже строже
  (строка видна только своему `user_id`); `student` сузил бы трекер
  преподавателю, `teacher` открыл бы чужие личные записи. Поэтому одной строки
  §4B политика не касается — это записано в самой миграции.

Идемпотентность: `enable row level security` повторяем, перед каждым
`create policy` — `drop policy if exists`; имена политик новые, конфликтов с
соседними миграциями нет.

Осторожность в дизайне: публичная ветка `tests_select_catalog_or_author` —
`is_published is true` **без** `archived_at is null`, чтобы не пропали строки
тестов у старых попыток (`my.ts`, `progress.ts` читают `tests` join-ом).
Сервис-роль RLS обходит, поэтому маршруты на service-клиенте
(`teacher/tests.ts`, `teacher/students.ts`, `tests/04-attempts.ts`) не меняются.

Матрица: раздел B сократился с 17 строк до 1 (`personal.homework.manage` →
`my_assignments`, причина выше). Политик 209 → 225 на 104 таблицах (было 102).

## Проверки

| команда | результат |
| --- | --- |
| `cd workers/api && npm run check` | typecheck чисто, 1000/1000 тестов pass (включая 3 новых кейса B-265/B-266/B-267) |
| `npx tsc --noEmit` (корень) | 0 ошибок |
| `node tools/permissions-matrix.mjs` | 4 роли, 14 capability, 62 проверки, 225 политик на 104 таблицах; A 12→11, B 17→1 |

## Что не проверено

1. Миграция **не применена** ни к одной БД; синтаксис проверен только
   балансом скобок и чтением — прогон на staging нужен отдельным решением.
2. Поведение политик под живыми JWT (PostgREST-запросы за teacher/student) не
   прогонялось: `pg_policies` и фактические ответы не наблюдались.
3. Влияние на чтения через user-клиент, которых нет в матрице (например
   `topic-mastery.ts` читает `tests.topic_id` у попытки), оценено чтением кода,
   не исполнением.
4. Инлайн-маркеры в `submissions.ts` и `workshop/*` не поставлены — занятые
   файлы; после их освобождения строки из сводки нужно перенести на места.
5. Supabase linter (`0006 multiple permissive policies`) на новом наборе не
   запускался; политики добавлялись одиночными, дублей по роли+действию нет
   кроме ветки `for all` у `test_questions`/`test_answers` (select-ветка
   пересекается с отдельной select-политикой — проверить линтером).
