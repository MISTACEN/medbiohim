# Сверка 17 миграций без отметки в ledger (2026-12-05)

Read-only сверка `supabase/migrations/*.sql` с живой схемой Supabase. В базу ничего
не писалось: только `SELECT` по `information_schema`, `pg_proc`, `pg_policies`,
`pg_constraint`, `pg_enum`, `pg_indexes`. Скрипт отметок подготовлен, но **не выполнен**.

- Base commit: `26693d190ba6ebed0ea9b80af084bec6af57a98d` (`docs: проверки гистологии, QA-аккаунтов и посева тестов`), рабочая копия была чистая на момент старта.
- Источник схемы: `DB_URL` из `.env.local`, сессия `psql` с `PGSSLMODE=require` (пароль только в `PGPASSWORD`, в вывод не попадал).
- Дата снимка: 2026-12-05.

## Итог

| Категория | Файлов |
|---|---|
| Уже отмечены в ledger (не входят в 17) | 5 из 22 |
| **Подтверждено применено → INSERT в ledger** | **14** |
| Применено, но под другой версией ledger (файл переименован/переиздан) | 2 |
| **Действительно не применено** | **1** |

Ledger: 229 строк (170 именованных + 59 `historical_marker_*`), локально 22 файла.
Проверено 99 объектов, найдено 88. Тела 13 функций сверены с файлами посимвольно
(после нормализации пробелов и регистра) — совпали все 13.

## Методика

1. Версия файла = 14-значный префикс; 17 версий отсутствуют в
   `supabase_migrations.schema_migrations` (229 записей).
2. Из текста каждого файла собран список объектов: таблицы, колонки, индексы,
   функции (с сигнатурой), политики, check-констрейнты, значения enum, seed-строки.
3. Каждый объект проверен в каталоге (`to_regclass`, `to_regprocedure`,
   `information_schema.columns`, `pg_indexes`, `pg_policies`, `pg_constraint`,
   `pg_enum`).
4. Для функций дополнительно сравнивалось тело: `prosrc` против `$$…$$` из файла.
5. Отдельно сверялись имена миграций в ledger с именами файлов — так нашлись две
   миграции, применённые под более ранними версиями.

## Таблица по 17 файлам

| # | Файл | Что создаёт | Проверено | Вердикт | Риск |
|---|---|---|---|---|---|
| 1 | `20261016120000_homework_student_member_scope` | 5 политик на `homeworks` (insert group/personal, read/update/delete personal) + частичный индекс `homeworks_personal_owner_due_idx` | 1/6 | Индекс есть, политик с такими именами нет. В ledger уже есть одноимённая запись **20261015164454**; в базе живут консолидированные `homework_{insert,select,update,delete}_authenticated` с той же семантикой | Средний: поведение есть, текст политик разошёлся с файлом |
| 2 | `20261016130000_homework_attachments_atomic_rpc` | 2 политики `homework_attachments`, функция `create_homework_with_attachments(jsonb,uuid[])` | 3/3 | Всё есть, тело функции идентично. В ledger уже есть **20261015165138** с тем же именем | Низкий (только дубль версии) |
| 3 | `20261105090000_teacher_assignments` | `teacher_assignments` (+2 check, 2 частичных unique, 3 индекса), `homeworks.assigned_teacher`, 4 политики, 3 функции `private.*` | 14/14 | Применено, тела функций идентичны | Низкий |
| 4 | `20261106100000_module_access` | `app_modules`, `user_module_access`, `group_module_access`, `access_audit_log`, 3 индекса, 2 политики, 15 seed-строк | 24/24 | Применено, все 15 разделов на месте | Низкий |
| 5 | `20261106120000_teacher_catalog` | `tests.created_by`, `tests.teacher_visible`, `teacher_subjects`, 4 индекса, 4 политики, `private.teacher_subject_ids` | 12/12 | Применено, тело функции идентично | Низкий |
| 6 | `20261107090000_test_assignments` | `test_assignments`, `test_assignment_students`, 4 индекса, 2 политики `*_v1` | 6/8 | Таблицы и индексы есть. Политики `*_v1` заменены на `*_v2` миграцией 20261108160000 — ожидаемо, она тоже проверена | Низкий |
| 7 | `20261107130000_result_detail_levels` | `teacher_assignments.detail_level` int default 4 check 1..4 | 1/1 | Применено | Низкий |
| 8 | `20261107150000_labs_public_api_views` | 4 вьюхи `public.lab_*_public` над схемой `labs` | 0/4 | **Не применено.** Схемы `labs` в базе нет вообще (нет ни одной `labs.*` таблицы) | Средний: раздел `/labs` отдаёт «готовится», но не падает |
| 9 | `20261108100000_manual_grading_status` | 2 check-констрейнта с `'manual'` (`test_answers`, `test_preparation_results`) | 2/2 | Применено | Низкий |
| 10 | `20261108120000_block8_invites_sos` | `group_invites`, `group_join_requests`, `sos_reports`, 2 индекса, 5 политик | 10/10 | Применено; часть колонок позже расширена другими миграциями (см. «Дрейф») | Низкий |
| 11 | `20261108140000_prep_experience` | `test_preparation_sessions.experience` default `'prepare'` | 1/1 | Применено | Низкий |
| 12 | `20261108160000_assignment_rls_recursion` | `private.can_read_test_assignment(uuid)`, 2 политики `*_v2` | 3/3 | Применено, тело функции идентично | Низкий |
| 13 | `20261124120000_questions_media` | `questions.media` jsonb default `'[]'` | 1/1 | Применено | Низкий |
| 14 | `20261130120000_answer_match_tolerance` | 5 функций (`medbiohim_levenshtein`, `..._answer_squash`, `..._answer_variants`, `..._answer_matches`, `..._save_test_answer`) | 5/5 | Применено, все 5 тел идентичны | Низкий |
| 15 | `20261202000000_question_type_matching` | значение enum `question_type = 'matching'` | 1/1 | Применено (sort 6, в конце списка) | Низкий |
| 16 | `20261203210000_diagnosticum_labels_mode` | 2 check-констрейнта с `'labels'` (`diagnosticum_attempts.mode`, `trainings.label_mode`) | 2/2 | Применено | Низкий |
| 17 | `20261204001000_training_labels_mode` | `histology_training_create(jsonb)`, `histology_training_answer(uuid,int,text,bool)` | 2/2 | Применено, оба тела идентичны | Низкий |

## Действительно не применено

### `20261107150000_labs_public_api_views.sql` — не применять как есть

Файл создаёт `public.lab_templates_public`, `public.lab_sessions_public`,
`public.laboratory_checkpoints_public`, `public.laboratory_results_public` поверх
`labs.lab_templates` / `labs.lab_sessions` / `labs.laboratory_checkpoints` /
`labs.laboratory_results`. В базе **нет схемы `labs`** (в `pg_namespace` её нет,
в `information_schema.tables` ни одной `labs.*` таблицы), поэтому первый же
`CREATE VIEW` упадёт с `42P01`. Легаси-DDL схемы лежит в
`database/migrations/001_interactive_labs_module.sql` и в Supabase не применялся.

Риски:

- Функциональный: `GET /api/v1/labs/templates` (Worker `routes/labs/*`) получает
  `42P01`, обрабатывает его как `MISSING_RELATION` и отдаёт пустой каталог с
  `available:false` — страница не падает, но раздел пуст. Это осознанное
  поведение, заложенное в коде.
- Операционный: если запускать файл по statement-ам в SQL-редакторе без
  транзакции, после создания схемы `labs` возможна частично применённая миграция
  (часть вьюх создана, часть нет). Запускать только одной транзакцией.
- Ledger: версию **не отмечать**, пока объекты не появятся.

Решение вне этой задачи: принять решение, нужен ли раздел лабораторных; если да —
сначала применить `database/migrations/001_interactive_labs_module.sql`
(или его актуальную версию), затем `20261107150000`.

## Применено под другой версией ledger

Две миграции уже записаны в ledger, но под версиями на день раньше имени файла —
файлы переименованы/переизданы после применения:

| Файл | Версия в ledger | Имя в ledger | Состояние объектов |
|---|---|---|---|
| `20261016120000_homework_student_member_scope.sql` | `20261015164454` | `homework_student_member_scope` | индекс есть, 5 политик из файла отсутствуют (в базе консолидированные `homework_*_authenticated`) |
| `20261016130000_homework_attachments_atomic_rpc.sql` | `20261015165138` | `homework_attachments_atomic_rpc` | всё есть, тело функции идентично |

Вставлять вторые версии (`20261016120000`, `20261016130000`) **не нужно**: это
создало бы две «применённые» записи одного изменения. Чистое решение —
переименовать файлы под версии ledger (или наоборот, но тогда придётся
разбираться с 229 записями). Для второго файла переименование безопасно; для
первого — только вместе с решением, какой текст считать каноном, потому что
текущий файл и база разошлись по устройству политик.

## Дрейф схемы (не блокирует отметки, но зафиксировать)

Объекты, созданные этими миграциями, позже менялись другими (в основном
именованными) миграциями. Это не признак неприменения, но означает, что файл —
не полное описание текущего состояния:

- `group_join_requests`: в базе `message`, `reviewed_by`, `reviewed_at`,
  `resolution_note`, уникальность `(group_id, user_id, status)`; в файле —
  `decided_by`, `decided_at`, `unique (group_id, user_id)`.
- `sos_reports`: добавлена колонка `category` (в ledger есть
  `20261113161707 20261114_sos_reports_category`).
- `app_modules`: у роли `authenticated` есть `INSERT`, хотя миграция выдавала
  только `SELECT`. RLS-политики на insert нет, поэтому запись всё равно
  отклоняется; но грант шире задуманного.
- `homeworks`: четыре консолидированные политики вместо пяти из файла №1.
- `teacher_assignments`: `detail_level` пришёл отдельной миграцией №7 — ожидаемо.

## Скрипт отметок

`.tmp/migrations-reconcile.sql` (каталог в `.gitignore`), **не выполнен**.

- `BEGIN` → preflight `DO`-блок: проверяет 14 якорных объектов, при любом
  отсутствии падает и не пишет ничего → `INSERT … ON CONFLICT (version) DO NOTHING`
  (14 строк) → контрольный `SELECT count(*)` → `COMMIT`.
- Пишутся только `version`, `name`, `created_by = 'migrations-reconcile-2026-12-05'`;
  `statements` = `NULL`, потому что DDL в этой сессии не выполнялся.
- Откат: `delete from supabase_migrations.schema_migrations where created_by = 'migrations-reconcile-2026-12-05';`
- Проверено без записи: `pglast` разобрал файл (5 операторов: BEGIN, DO, INSERT,
  SELECT, COMMIT); preflight прогнан в транзакции с `ROLLBACK` — прошёл без
  исключений; все 14 версий сейчас в ledger отсутствуют.

## Риски и что не проверено

1. **Отметка ≠ доказательство идентичного DDL.** Для 14 файлов подтверждено
   наличие объектов (и для 13 функций — совпадение тел), но не посимвольное
   совпадение всех операторов. Если такую миграцию когда-нибудь прогонят на
   чистой базе из файлов, результат может отличаться от текущей схемы в деталях
   (гранты, порядок колонок, тексты политик).
2. RLS проверена по факту наличия политик, а не по поведению под ролями:
   `authenticated`/`anon` не логинились, runtime-доступ не тестировался.
3. Не проверялось, какие ещё 204 версии ledger не имеют файлов и не сломается ли
   `supabase db push` на них.
4. Не проверялось состояние production-деплоя Worker/Vercel — только схема БД.
5. Каталог миграций в репозитории двойной: `database/migrations` (350 файлов,
   README называет его живым журналом) и `supabase/migrations` (22 файла,
   README называет замороженным, но последние 5 коммитов добавляют файлы именно
   туда). Это системная причина расхождений; перед следующим `db push` нужно
   выбрать один каталог и починить `scripts/check-migration-ledger.mjs`
   (сейчас он смотрит в `database/migrations`).

## Следующие шаги

1. Ревью и запуск `.tmp/migrations-reconcile.sql` maintainer-ом (14 отметок).
2. Переименовать `20261016130000_*` → `20261015165138_*` (файл уже применён).
3. По `20261016120000_*`: решить, канон — файл или база; затем либо переименовать
   в `20261015164454_*`, либо переиздать файл, либо оставить как есть и не метить.
4. По лабораторным: решить судьбу раздела и схемы `labs`; до этого
   `20261107150000` не отмечать.
5. Привести README/скрипты к одному каталогу миграций.
