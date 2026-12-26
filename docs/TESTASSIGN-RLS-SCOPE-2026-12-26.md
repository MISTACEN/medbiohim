# TESTASSIGN-RLS-SCOPE — политика записи назначений не привязана к области преподавателя

Дата: 26.12.2026 · pack-365 (волна 52) · задача `TESTASSIGN-RLS-SCOPE` (P1)

## Что нашли (прод-БД, read-only, 26.12)

- Политика `test_assignments_teacher_write` (`database/migrations/20261207140000_rls_holder_tables.sql:235-244`)
  даёт `for all to authenticated using/with check (has_app_role(uid,'teacher') and teacher_id = auth.uid())` —
  **без сверки группы/студента с `public.teacher_assignments`** (там преподаватель управляет только своими группами/предметами).
  Любой authenticated с ролью teacher мог вставить себе назначение на любую группу/студента в обход кабинета.
- У роли `authenticated` в прод-БД **7 прав** на `public.test_assignments` и `public.test_assignment_students`:
  `DELETE, INSERT, REFERENCES, SELECT, TRIGGER, TRUNCATE, UPDATE` (запрос `information_schema.role_table_grants`).
  Документ `20261107090000_test_assignments.sql:95` ожидал только SELECT.
- `pg_policies`: `test_assignments_teacher_write` (ALL), `test_assignments_select_teacher_or_group_v2` (SELECT),
  `test_assignment_students_teacher_write` (ALL), `test_assignment_students_select_own_v2` (SELECT).

## Выбранный вариант — A (REVOKE записи у authenticated)

Все записи в `test_assignments` / `test_assignment_students` идут **только service-клиентом** Worker, который до
вставки проверяет область по `teacher_assignments`; пользовательский (RLS) клиент эти таблицы только читает.

| Путь | Клиент | Строки |
|---|---|---|
| `workers/api/src/routes/teacher/assigned-tests/01-create.ts` | `createServiceClient` (:45) | insert test_assignments :84-97 (группы), :104-115 (лично), insert test_assignment_students :127-128 |
| `workers/api/src/routes/teacher/assigned-tests/03-delete.ts` | `createServiceClient` (:15) | delete test_assignments :19-21 (строки студентов — `on delete cascade`, `20261107090000:35`) |
| другие `insert/update/delete` по `test_assignment*` в `workers/api/src`, `src`, `database/migrations` | — | не найдены (`rg`, 26.12) |

Чтения под RLS (SELECT) не затрагиваются: `02-list.ts`, `04-analytics.ts`, `05-export.ts`,
`routes/tests/assignment-gate.ts:85-127`, `routes/tests/02-history.ts:114-122`, `routes/telegram-digest.ts:189`.

## Изменения

- `database/migrations/20261226070000draft_test_assignments_rls_scope.sql` — **ЧЕРНОВИК, не применён**
  (обёрнут `begin; … rollback;`, при применении заменить `rollback` на `commit`):
  `revoke insert, update, delete on table public.test_assignments from authenticated;`
  `revoke insert, update, delete on table public.test_assignment_students from authenticated;`
  `grant select` остаётся; guard-блоки `do $$ … $$` проверяют 6 исходных grant'ов и их снятие + SELECT на месте.
  TRUNCATE/REFERENCES/TRIGGER у authenticated не трогаем (PostgREST их не вызывает; TRUNCATE — вне RLS, отдельное решение).
- `docs/TESTASSIGN-RLS-SCOPE-2026-12-26.md` — этот отчёт.

## Применение и откат

- Применять после решения владельца: `psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/20261226070000draft_test_assignments_rls_scope.sql`
  (предварительно заменить `rollback;` на `commit;`).
- Проверка после: `select table_name, privilege_type from information_schema.role_table_grants where table_schema='public'
  and table_name in ('test_assignments','test_assignment_students') and grantee='authenticated'
  and privilege_type in ('INSERT','UPDATE','DELETE');` → **0 строк**; SELECT → 2 строки.
- Откат: `grant insert, update, delete on table public.test_assignments to authenticated;`
  `grant insert, update, delete on table public.test_assignment_students to authenticated;`

## Проверки

- `pglast.parse_sql(...)` → `pglast ok` (SQL синтаксически валиден).
- `git status --short` — только два файла этого пака.
- `cd workers/api && npm run check` — 1629/1629 (правок кода нет, базовая линия зелёная).

## Осталось

- Решение владельца на применение черновика (прод-БД не трогали).
- Отдельным решением: снять `TRUNCATE` (и `REFERENCES`/`TRIGGER`) у `authenticated` на обе таблицы.
