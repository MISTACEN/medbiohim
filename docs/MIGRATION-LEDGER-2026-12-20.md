# Repair миграционного ledger Supabase — аудит 2026-12-20 (У-611)

Read-only аудит расхождения `supabase_migrations.schema_migrations` с файлами миграций.
В прод-БД выполнялись только `SELECT` (каталог `information_schema`/`pg_catalog` и запросы к данным
вопросов/связей); DDL и записей в `schema_migrations` не было. Единственное «исполнение» — read-only
`do`-блок черновика и `EXPLAIN` его `INSERT` (оба в транзакции без записи, §6-§7). `DB_URL` брался из
`.env.local`, в отчёт не выводится. Ничего не коммитилось.

- Base commit на старте: `3fe80378856e24ccb065d675ca803bda6299ebb5`. Пока шёл аудит, соседние паки
  коммитили вперёд: HEAD на момент записи файлов — `0dc2cb98547c4ee2ad1c74e0fd822acafa4f2800`
  (затем успел уйти на `ec2fceb0`); их правки в рабочем дереве не трогались, счётчики БД не изменились
  (скрипт перезапущен — тот же вывод).
- Дата снимка БД: 2026-12-20.
- Инструмент: `scripts/check-migration-ledger.mjs` (только чтение, смотрит в `database/migrations`) +
  разовые read-only скрипты в scratch-каталоге (`ledger106.mjs`, `probe106*.mjs`, `validate106.mjs`).
- Итоговые файлы этого пака: `docs/MIGRATION-LEDGER-2026-12-20.md`,
  `database/migrations/20261220draft_ledger_repair.sql` (черновик, не применён).

## 1. Фактический вывод скрипта

```
$ node --check scripts/check-migration-ledger.mjs && node scripts/check-migration-ledger.mjs
(без ошибок)

{
  "remote": 244,
  "local": 277,
  "remote_only": 15,
  "local_only": 48,
  "remote_only_sample": [
    "20261105090000", "20261106100000", "20261106120000", "20261107090000", "20261107130000",
    "20261108100000", "20261108120000", "20261108140000", "20261108160000", "20261124120000"
  ],
  "local_only_sample": [
    "20261206120000", "20261206180000", "20261206200000", "20261207120000", "20261207140000",
    "20261207150000", "20261207160000", "20261207170000", "20261207180000", "20261213120000"
  ]
}
```

Прошлый аудит (2026-11-28) давал `remote 228 = local 228`; с тех пор в ledger добавились 15 версий
(14 — reconcile 2026-12-05, 1 — `20261205120000_test_retest`), а в `database/migrations` — 48 версий
от 2026-12-06 и новее. Отсюда `remote 244 / local 277`.

## 2. Что лежит в каталогах и в ledger

| Хранилище | Файлов | Версий (14-значный префикс) | В ledger | Нет в ledger |
|---|---|---|---|---|
| `database/migrations` | 410 (на старте замера 408; +2 черновика от других паков) | 277 (280 файлов: у 3 версий по 2 файла) | 229 | 48 |
| `supabase/migrations` | 26 | 26 | 20 | 6 |
| объединение | 436 | 298 | 244 | 54 (48 + 6) |

Детали `database/migrations`:

- 280 файлов с 14-значным префиксом → 277 версий. Из них 168 — заглушки
  `YYYYMMDDHHMMSS_historical_marker.sql` («применено до очистки репозитория, тела нет»), 109 — реальный SQL
  (61 уже в ledger, 48 — нет: 43 применены, 5 нет).
- 117 файлов со старым форматом `YYYYMMDD_имя.sql` (например `20261207_question_match_grading.sql`) —
  версия не 14-значная, в сверке по версиям не участвуют (исторический журнал; в ledger такие
  изменения записаны 14-значными версиями прод-истории, напр. `20261115061252 clean_em_urls_uzlovoj_truncated`).
- 13 прочих без префикса: `001_interactive_labs_module.sql`, `002_tests_homework.sql`,
  `002_trainer_atlas_module.sql`, `003_seed_demo.sql`, `004_rls_basic.sql`,
  `chemical_engine_beta.sql`, `chemical_engine_beta_seed.sql` и 6 черновиков `20261220draft_*.sql`
  от других паков (`curriculum_physics_math`, `newman_explanation`, `physio_answers`, `publish_seed_tests`,
  `question_fixes`, `questions_module_id`). Плюс этот пак добавил `20261220draft_ledger_repair.sql`.

Детали `supabase_migrations`: все 26 файлов — реальный SQL с 14-значной версией; 5 версий
(`20261013171940`, `20261015113039`, `20261015113044`, `20261016160523`, `20261104140959`) дублируются
в `database/migrations` заглушками `*_historical_marker.sql` (версия в ledger одна).

Ledger (244 строки): `created_by` — `ryazansevegor@hotmail.com` 169, NULL 60,
`migrations-reconcile-2026-12-05` 14, `freebuff-agent` 1; 59 строк названы `historical_marker_*`;
`statements IS NULL` у 73 строк, `idempotency_key` заполнен у 1 строки.

## 3. Рекомендация: эталонный каталог — `database/migrations`

Основания:

1. **Покрытие ledger.** 229 из 244 ledger-версий имеют 14-значный файл в `database/migrations`;
   остальные 15 — только в `supabase/migrations`, и все 15 уже отмечены в ledger (14 — reconcile
   2026-12-05, 1 — `20261205120000 test_retest`). То есть по `database/migrations` расхождение
   «файла нет» = 15 и все они объяснены; по `supabase/migrations` — 224 (см. §4.2), т.е. как эталон
   он непригоден.
2. **Живой журнал.** Все миграции с 2026-12-06 (48 версий, 49 файлов) создаются только в
   `database/migrations`; `supabase/migrations` заморожен (последние 3 файла там — `20261209120000`,
   `20261209130000`, `20261212120000`; из них реально применена одна — `20261212120000`).
3. **Документация репозитория** называет живым журналом `database/migrations`
   (`docs/AI-STUDY-ROADMAP.md:285` — «Миграции — через `apply_migration` + файл-копия в
   `database/migrations/`»; `docs/CONSOLIDATED-STATE-2026-11-27.md`: `database/migrations` — 181 файл,
   `supabase/migrations` — старый контур). `scripts/check-migration-ledger.mjs` уже смотрит в
   `database/migrations`.
4. **Практика применения.** Миграции применяются вручную/через MCP в прод, а не `supabase db push`
   (см. `database/SUPABASE_SYNC.md` — «Do not run `supabase db push` as a blind reconciliation»;
   коммит `abf61b3d` «прод: 3 миграции применены»). Ledger — производная запись об этом.

Оговорка про Supabase CLI / Supabase Preview: `supabase/config.toml` в репозитории нет, каталог
`supabase/migrations` — единственный, который видит CLI; GitHub-интеграция Supabase Preview сверяет
именно его. При эталоне `database/migrations` она всегда будет красной (224 ledger-версии без файла
в `supabase/migrations`). Поэтому:

- `supabase db push` из репозитория не запускать;
- Supabase Preview не делать обязательным чеком (или отключить);
- `supabase/migrations` считать замороженным импорт-контуром: новых файлов не добавлять, а 15
  ledger-версий, тела которых есть только там, перенести (копией) в `database/migrations`
  (и заменить 5 заглушек-маркеров реальным SQL) — отдельным решением maintainer'а;
- либо, наоборот, признать `supabase/migrations` эталоном и переложить туда все 277 версий —
  отвергаем: 168 из них существуют только заглушками, тела утеряны.

## 4. Таблица расхождений

### 4.1 missing-in-remote — файл есть, версии нет в `supabase_migrations.schema_migrations`

#### A. `database/migrations` — 48 версий (49 файлов)

Проверка применённости: из SQL каждого файла извлечены объекты (`create table`, `alter table … add column`,
`create index`, `create function`, `create type/enum`, `create view`, `create policy`) и проверены в
прод-каталоге (`to_regclass`, `information_schema.columns`, `pg_indexes`, `pg_proc`, `pg_type`, `pg_enum`,
`pg_policies`). Колонка «проверено» = найдено/проверено. Всего по 43 применённым версиям (44 файла):
139 проверок, 138 найдено (один ложный минус regex — `20261215210000`, перепроверено через
`pg_get_constraintdef`), плюс 2 файла без DDL проверены по данным.

| Версия | Файл | проверено | вердикт | примечание |
|---|---|---|---|---|
| `20261206120000` | `20261206120000_srs_card_image.sql` | 1/1 | применена → в ledger | колонка `srs_cards.image_url` есть |
| `20261206180000` | `20261206180000_colloquium_attempts.sql` | 4/4 | применена → в ledger |  |
| `20261206200000` | `20261206200000_colloquium_drawings.sql` | 3/3 | применена → в ledger |  |
| `20261206200000` | `20261206200000_krov_answer_flags.sql` | 0/0 (данные) | применена → в ledger | data-only (UPDATE 16 вопросов): все 16 сверены с БД — флаги `correct` совпадают; у №228–230 в БД подчищены мусорные подписи «(»/«((» (дрейф после применения) |
| `20261207120000` | `20261207120000_b109_answer_status.sql` | 4/4 | применена → в ledger |  |
| `20261207140000` | `20261207140000_rls_holder_tables.sql` | 18/18 | применена → в ledger |  |
| `20261207150000` | `20261207150000_b109_exclude_missing_from_score.sql` | 1/1 | применена → в ledger | функция переопределена; в `prosrc` есть `answer_status` и `missing` (маркер новой редакции) |
| `20261207160000` | `20261207160000_b264_workshop_child_policies.sql` | 2/2 | применена → в ledger |  |
| `20261207170000` | `20261207170000_diagnosticum_caption_points.sql` | 5/5 | применена → в ledger |  |
| `20261207180000` | `20261207180000_telegram_homework_drafts.sql` | 4/4 | применена → в ledger |  |
| `20261213120000` | `20261213120000_labs_public_tables.sql` | 13/13 | применена → в ledger | таблицы `public.lab_*` (4 шт.), индексы, 5 политик — есть; схема `labs` отсутствует, вьюх из 20261107150000 нет |
| `20261213160000` | `20261213160000_topic_progress.sql` | 1/1 | применена → в ledger |  |
| `20261213180000` | `20261213180000_topic_closed_counts.sql` | 1/1 | применена → в ledger |  |
| `20261213200000` | `20261213200000_daily_target_xp.sql` | 6/6 | применена → в ledger |  |
| `20261213220000` | `20261213220000_streak.sql` | 1/1 | применена → в ledger |  |
| `20261213230000` | `20261213230000_short_answer.sql` | 2/2 | применена → в ledger |  |
| `20261213233000` | `20261213233000_tests_description.sql` | 1/1 | применена → в ledger |  |
| `20261213235000` | `20261213235000_long_answer.sql` | 2/2 | применена → в ledger |  |
| `20261214010000` | `20261214010000_reference_entries.sql` | 5/5 | применена → в ledger |  |
| `20261214020000` | `20261214020000_test_variant_numbers.sql` | 4/4 | применена → в ledger |  |
| `20261214120000` | `20261214120000_own_quizzes.sql` | 3/3 | применена → в ledger |  |
| `20261214180000` | `20261214180000_subject_outline.sql` | 1/1 | применена → в ledger |  |
| `20261214210000` | `20261214210000_cases.sql` | 6/6 | применена → в ledger |  |
| `20261214220000` | `20261214220000_question_hooks.sql` | 2/2 | применена → в ledger |  |
| `20261214230000` | `20261214230000_agent_passports.sql` | 6/6 | применена → в ledger |  |
| `20261214232000` | `20261214232000_confidence_levels.sql` | 1/1 | применена → в ledger |  |
| `20261214233000` | `20261214233000_content_links_backfill.sql` | 0/0 (данные) | применена → в ledger | data-only (INSERT в `content_links`): 133 связи topic→test и 46 topic→material = ровно выборки-источники (`tests`/`materials` с `topic_id` и `is_published`) |
| `20261215000000` | `20261215000000_content_links.sql` | 4/4 | применена → в ledger |  |
| `20261215120000` | `20261215120000_question_state_confidence.sql` | 3/3 | применена → в ledger |  |
| `20261215130000` | `20261215130000_content_collections.sql` | 6/6 | применена → в ledger |  |
| `20261215190000` | `20261215190000_ai_events.sql` | 4/4 | применена → в ledger |  |
| `20261215200000` | `20261215200000_agent_passport_role.sql` | 3/3 | применена → в ledger |  |
| `20261215203000` | `20261215203000_agent_runs.sql` | 2/2 | применена → в ledger |  |
| `20261215210000` | `20261215210000_agent_runs_plan_kind.sql` | 0/1 | применена → в ledger | regex-проверка споткнулась о `add constraint` (0/1); перепроверено `pg_get_constraintdef`: `kind = ANY (ARRAY['check','explain','import','plan'])` — «plan» на месте |
| `20261215213000` | `20261215213000_agent_runs_rls_policies.sql` | 2/2 | применена → в ledger |  |
| `20261216010000` | `20261216010000_ordering_question_type.sql` | 2/2 | применена → в ledger |  |
| `20261216020000` | `20261216020000_content_versions_note.sql` | 1/1 | применена → в ledger |  |
| `20261216030000` | `20261216030000_srs_source_href.sql` | 1/1 | применена → в ledger |  |
| `20261216070000` | `20261216070000_question_snapshot_criteria.sql` | 1/1 | применена → в ledger | функция переопределена; в `prosrc` есть `solution_steps`, `'answer_pattern'`, `'difficulty'` (маркеры новой редакции) |
| `20261216140000` | `20261216140000_diagnosticum_answer_leak_guard.sql` | 0/0 (гранты) | **не применена** → не метить |  |
| `20261216140200` | `20261216140200_questions_open_answer_grants.sql` | 0/0 (гранты) | **не применена** → не метить |  |
| `20261217120000` | `20261217120000_group_library.sql` | 0/33 | **не применена** (ЧЕРНОВИК) → не метить |  |
| `20261217130000` | `20261217130000_api_error_log.sql` | 0/4 | **не применена** (ЧЕРНОВИК) → не метить |  |
| `20261217140000` | `20261217140000_subject_active_slug_unique.sql` | 0/1 | **не применена** (ЧЕРНОВИК) → не метить |  |
| `20261219120000` | `20261219120000_knowledge_shards.sql` | 3/3 | применена → в ledger |  |
| `20261219190000` | `20261219190000_app_flags.sql` | 2/2 | применена → в ledger |  |
| `20261219230000` | `20261219230000_community_quarantine.sql` | 3/3 | применена → в ledger |  |
| `20261219230100` | `20261219230100_question_text_key.sql` | 3/3 | применена → в ledger |  |
| `20261220100000` | `20261220100000_quarantine_threshold_fix.sql` | 1/1 | применена → в ledger |  |

Итого: **43 версии (44 файла) применены → 43 строки в ledger** (на версию `20261206200000` — одна
строка, оба файла применены); **5 версий не применены → не метить** (`20261216140000`, `20261216140200`,
`20261217120000`, `20261217130000`, `20261217140000`).

#### B. `supabase/migrations` — 6 версий

| Версия | Файл | проверено | вердикт |
|---|---|---|---|
| `20261016120000` | `20261016120000_homework_student_member_scope.sql` | 1/6 | применена под версией ledger `20261015164454` → **не вставлять**, переименовать файл (политики разошлись с файлом: в БД консолидированные `homework_*_authenticated`; индекс `homeworks_personal_owner_due_idx` есть) |
| `20261016130000` | `20261016130000_homework_attachments_atomic_rpc.sql` | 3/3 | применена под версией ledger `20261015165138` → **не вставлять**, переименовать файл |
| `20261107150000` | `20261107150000_labs_public_api_views.sql` | 0/4 | **не применена** (вьюх `public.lab_*_public` нет; схемы `labs` нет) → не метить |
| `20261209120000` | `20261209120000_questions_rls_answer_grants.sql` | 0/0 (гранты) | **не применена** (у `anon`/`authenticated` по-прежнему табличный `SELECT` и колоночный `SELECT` на `answer`, `options`, `explanation`, `answer_pattern`, `solution_steps`) → не метить; черновик устарел, его заменил `20261216140200` |
| `20261209130000` | `20261209130000_disputed_question_queue.sql` | 0/8 | **не применена** (таблицы `disputed_question_queue` нет) → не метить |
| `20261212120000` | `20261212120000_test_answer_ordering.sql` | 2/2 | применена (`medbiohim_*` функции упорядочивания ответов есть) → **в ledger** (44-я строка черновика) |

### 4.2 missing-local — версия в ledger есть, 14-значного файла нет

- Против объединения `database/migrations ∪ supabase/migrations`: **0** — у каждой из 244 ledger-версий
  файл есть хотя бы в одном каталоге.
- Против `database/migrations` (именно так считает `scripts/check-migration-ledger.mjs`): **15** —
  все лежат в `supabase/migrations`: `20261105090000`, `20261106100000`, `20261106120000`, `20261107090000`, `20261107130000`, `20261108100000`, `20261108120000`, `20261108140000`, `20261108160000`, `20261124120000`, `20261130120000`, `20261202000000`, `20261203210000`, `20261204001000`, `20261205120000`.
  Все 15 уже в ledger: 14 вставлены reconcile 2026-12-05, `20261205120000` — `test_retest`
  (`created_by` NULL). Это не «потерянные» версии, а файлы не в том каталоге.
- Против `supabase/migrations`: **224** версии ledger без файла в этом каталоге (п. 3).

### 4.3 Дубли версий

| Версия | Файлы (14-значный префикс) | В ledger | Что делать |
|---|---|---|---|
| `20261017153000` | `20261017153000_restore_full_histology_embryology_test.sql`, `20261017153000_restore_physiology_subject_plan.sql` | да, 1 строка | ничего не менять в ledger (PK по `version` — одна строка на версию); зафиксировать как историческую коллизию имён |
| `20261017160000` | `20261017160000_canonicalize_organic_chemistry_ticket_bank.sql`, `20261017160000_restore_histology_detailed_plan.sql` | да, 1 строка | то же |
| `20261206200000` | `20261206200000_colloquium_drawings.sql`, `20261206200000_krov_answer_flags.sql` | нет | оба применены; черновик вставляет **одну** строку на версию. Чтобы второй файл получил свою запись — переименовать один из них в свободную версию (напр. `20261206200100`) и отметить отдельно; решение maintainer'а |
| `20261013171940`, `20261015113039`, `20261015113044`, `20261016160523`, `20261104140959` | `database/migrations/…_historical_marker.sql` (заглушка, 225 Б) + `supabase/migrations/…_<имя>.sql` (реальный SQL) | да, по 1 строке | версия в ledger одна; при переезде на один каталог — заменить заглушки реальным SQL |

## 5. Не применённые — НЕ метить (доказательства)

| Версия | Файл | Что проверено | Доказательство (SELECT, 2026-12-20) |
|---|---|---|---|
| `20261216140000` | `database/migrations/20261216140000_diagnosticum_answer_leak_guard.sql` | гранты `diagnosticum_attempts`/`diagnosticum_sessions`/`diagnosticum_feedback_backup_20261205` | `authenticated` имеет `SELECT` на `guide_key`, `card_id`, `question`, `correct`, `hints`; `diagnosticum_feedback_backup_20261205` — `relrowsecurity = false` и полные права `anon`/`authenticated`; в файле прямо: «ФАЙЛ НЕ ПРИМЕНЁН» |
| `20261216140200` | `database/migrations/20261216140200_questions_open_answer_grants.sql` | табличные и колоночные гранты `public.questions` | `role_table_grants`: `anon` и `authenticated` имеют `SELECT/INSERT/UPDATE/DELETE/TRUNCATE/REFERENCES/TRIGGER` на таблицу целиком; колоночно — `SELECT` на `answer`, `options`, `explanation`, `answer_pattern`, `solution_steps`; в файле: «ФАЙЛ НЕ ПРИМЕНЁН» |
| `20261217120000` | `database/migrations/20261217120000_group_library.sql` | 33 объекта (5 таблиц, 4 индекса, 10 функций, 14 политик) | 0 из 33: `to_regclass('public.group_library_materials')` → NULL; в файле: «ЧЕРНОВИК» |
| `20261217130000` | `database/migrations/20261217130000_api_error_log.sql` | таблица, 2 индекса, функция | 0 из 4: `to_regclass('public.api_error_log')` → NULL; в файле: «ЧЕРНОВИК» |
| `20261217140000` | `database/migrations/20261217140000_subject_active_slug_unique.sql` | индекс `subjects_one_active_per_slug` | нет (`to_regclass` → NULL); в файле: «ЧЕРНОВИК» |
| `20261107150000` | `supabase/migrations/20261107150000_labs_public_api_views.sql` | 4 вьюхи `public.lab_*_public` | 0 из 4: вьюх нет (при этом таблицы `public.lab_templates/lab_sessions/laboratory_checkpoints/laboratory_results` есть — их создала `20261213120000`) |
| `20261209120000` | `supabase/migrations/20261209120000_questions_rls_answer_grants.sql` | гранты `questions` | не применён (гранты те же, см. `20261216140200`); черновик устарел — его заменил `20261216140200` |
| `20261209130000` | `supabase/migrations/20261209130000_disputed_question_queue.sql` | таблица, 3 индекса, 4 политики | 0 из 8: `to_regclass('public.disputed_question_queue')` → NULL |
| `20261016120000` | `supabase/migrations/20261016120000_homework_student_member_scope.sql` | 6 объектов | 1 из 6 (индекс есть, 5 политик из файла отсутствуют — в БД консолидированные `homework_*_authenticated`). Версия уже в ledger как `20261015164454 homework_student_member_scope` → **переименовать файл, не вставлять** |
| `20261016130000` | `supabase/migrations/20261016130000_homework_attachments_atomic_rpc.sql` | 3 объекта | 3 из 3, в ledger уже есть `20261015165138 homework_attachments_atomic_rpc` → **переименовать файл, не вставлять** |

## 6. Черновик repair-плана

Файл: `database/migrations/20261220draft_ledger_repair.sql` — **НЕ применён** (заканчивается
`rollback;`). Черновик не трогает существующие строки и не выполняет DDL.

- **Что вставляет:** 44 строки `(version, name, created_by)` в `supabase_migrations.schema_migrations`:
  43 применённые версии `database/migrations` + `20261212120000 test_answer_ordering`
  (`supabase/migrations`). `statements = NULL`, `rollback = NULL`, `idempotency_key = NULL` —
  тот же формат, что у 14 строк reconcile 2026-12-05. Метка: `created_by = 'ledger-repair-2026-12-20'`.
- **Preflight (только чтение, в `do $$ … $$`):** (1) ни одной из 44 версий ещё нет в ledger;
  (2) 13 якорей применённости на месте (`content_links`, `lab_templates`, `app_flags`, `knowledge_shards`,
  `agent_runs`, `ai_events`, `content_collections`, `community_quarantine_if_threshold_impl(uuid,integer)`,
  `srs_cards.image_url`, `srs_cards.source_href`, `questions.text_key`,
  `questions_subject_text_key_idx`, `community_posts.hidden_at`); (3) объектов неприменённых черновиков
  в БД нет (`api_error_log`, `group_library_materials`, `disputed_question_queue`). При любом
  несовпадении — `raise exception`, транзакция откатывается.
- **INSERT:** `on conflict (version) do nothing` — повторный запуск безопасен.
- **Контроль:** `select created_by, count(*) … where created_by = 'ledger-repair-2026-12-20'` → 44.
- **Применение (решает maintainer):** заменить последний `rollback;` на `commit;`, выполнить файл,
  затем `node scripts/check-migration-ledger.mjs`.

Ожидаемые числа после применения только этого черновика:

| | до | после |
|---|---|---|
| `remote` (ledger) | 244 | 288 |
| `local` (`database/migrations`, 14-значные) | 277 | 277 |
| `local_only` | 48 | 5 (неприменённые: `20261216140000`, `20261216140200`, `20261217120000`, `20261217130000`, `20261217140000`) |
| `remote_only` | 15 | 16 (те же 15 + `20261212120000`, пока его файл не перенесён в `database/migrations`) |

Если дополнительно перенести (копией) в `database/migrations`: файл `20261212120000_test_answer_ordering.sql`
и 15 файлов из §4.2 → `remote 288 / local 293 / remote_only 0 / local_only 5`.
Остаточные 5 `local_only` — честные: файлы есть, применение не подтверждено, метить нельзя.

**Rollback (после применения):**

```sql
begin;
delete from supabase_migrations.schema_migrations
 where created_by = 'ledger-repair-2026-12-20'
   and version in (44 версии из черновика — перечислены в шапке файла и в блоке отката);
-- ожидается DELETE 44
commit;
```

После отката `remote` снова 244. Других строк с меткой `ledger-repair-2026-12-20` в ledger нет
(метка новая, до запуска проверено: 0 строк).

**Проверка черновика без записи** (выполнено, см. `validate106.mjs`):

```
PREFLIGHT: PASS (no exception)          -- do-блок прогнан в begin … rollback
EXPLAIN INSERT: OK, 4 plan lines        -- EXPLAIN (без ANALYZE) разобрал и спланировал INSERT
rows with ledger-repair-2026-12-20 after validation: 0
```

## 7. Проверки

| Что | Команда | Результат |
|---|---|---|
| Синтаксис скрипта | `node --check scripts/check-migration-ledger.mjs` | без ошибок, exit 0 |
| Замер ledger | `node scripts/check-migration-ledger.mjs` | `remote 244, local 277, remote_only 15, local_only 48` (вывод в §1; после того как HEAD ушёл вперёд — тот же) |
| Каталоги | `ls database/migrations \| wc -l` → 411 (на старте замера 408; +2 черновика других паков, +этот черновик); `ls supabase/migrations \| wc -l` → 26 | — |
| Проверка применённости 54 файлов (48 db + 6 sb) | `node <scratch>/probe106.mjs` | 139 проверок / 138 найдено у 43+1 применённых; 0 у неприменённых (детали §4.1, §5) |
| Гранты/констрейнты/данные | `node <scratch>/probe106b.mjs`, `probe106e.mjs`, `probe106g.mjs`, `probe106d.mjs` | см. §5 и примечания §4.1 |
| Черновик: preflight + EXPLAIN INSERT | `node <scratch>/validate106.mjs` | PASS, записей в ledger: 0 |

## 8. Что не проверено / ограничения

1. **Проверка применённости — по наличию объектов и выборочным маркерам, не посимвольное сравнение DDL.**
   Тела функций сверялись только маркерами для трёх переопределённых (`20261207150000` — `answer_status`/`missing`;
   `20261216070000` — `solution_steps`/`'answer_pattern'`/`'difficulty'`; `20261215210000` — `plan` в check).
   У остальных функций проверено только имя в `pg_proc`. Если такую миграцию прогонят на чистой БД из
   файлов, результат может отличаться в деталях (гранты, порядок колонок, тексты политик).
2. **Дрейф после применения** зафиксирован для `20261206200000_krov_answer_flags` (13/16 jsonb равны
   файлу; у №228–230 в БД убраны мусорные подписи «(»/«((», флаги `correct` совпадают) и, возможно,
   у других — не проверялось.
3. **RLS по ролям не тестировалась** (логина под `anon`/`authenticated` не было); гранты читались из
   `information_schema`.
4. **117 файлов старого формата (`YYYYMMDD_…`) и 13+1 прочих без 14-значного префикса** с ledger по
   версиям не сверялись — у них другая схема нумерации; в ledger они попадают 14-значными версиями
   прод-истории (или не попадают вовсе). Это вне задачи У-611.
5. **CI Supabase Preview / `supabase migration list`** не запускались (CLI не вызывался);
   вывод об ошибке Preview — из `docs/MIGRATION-LEDGER-DIAGNOSIS-2026-11-28.md`, не перепроверялся.

## 9. Следующие шаги (решения maintainer'а)

1. Прочитать §3 и утвердить эталонный каталог (`database/migrations`).
2. Прогнать `20261220draft_ledger_repair.sql` (заменив `rollback;` → `commit;`) → 44 отметки.
3. Перенести в `database/migrations` копией: `20261212120000_test_answer_ordering.sql` и 15 файлов из §4.2;
   заменить 5 заглушек-маркеров реальным SQL из `supabase/migrations`.
4. Переименовать `supabase/migrations/20261016130000_*` → `20261015165138_*`; по `20261016120000_*`
   решить, канон — файл или БД (см. `docs/MIGRATIONS-RECONCILE-2026-12-05.md`), затем переименовать в `20261015164454_*`.
5. `20261209120000_questions_rls_answer_grants.sql` — устаревший черновик (заменён `20261216140200`);
   `20261107150000_labs_public_api_views.sql`, `20261209130000_disputed_question_queue.sql` — не применять до
   появления объектов/решения.
6. По 5 неприменённым `database/migrations` — отдельные решения (безопасность грантов ×2, group_library,
   api_error_log, subject_active_slug_unique); ledger их не отмечает.
7. Починить двойной каталог в политике: `supabase/migrations` — заморозить (или удалить после п.3-4);
   Supabase Preview не делать обязательным чеком.

## 10. Сделано — pack-135 (У-611b, 2026-12-20)

Файловые операции (`cp -n`), без коммита, без `git mv`, без применения миграций и записей в ledger.
Base HEAD на старте: `2f6d03ae0160865543e2f8997e905172552e2def` (`main`).

- **Скопированы в `database/migrations/` 16 файлов из `supabase/migrations/`** (все — реальный SQL,
  md5 копии = md5 источника; существующие файлы не перезаписывались, конфликтов имён не было):
  - 15 версий из §4.2: `20261105090000_teacher_assignments.sql`, `20261106100000_module_access.sql`,
    `20261106120000_teacher_catalog.sql`, `20261107090000_test_assignments.sql`,
    `20261107130000_result_detail_levels.sql`, `20261108100000_manual_grading_status.sql`,
    `20261108120000_block8_invites_sos.sql`, `20261108140000_prep_experience.sql`,
    `20261108160000_assignment_rls_recursion.sql`, `20261124120000_questions_media.sql`,
    `20261130120000_answer_match_tolerance.sql`, `20261202000000_question_type_matching.sql`,
    `20261203210000_diagnosticum_labels_mode.sql`, `20261204001000_training_labels_mode.sql`,
    `20261205120000_test_retest.sql`;
  - `20261212120000_test_answer_ordering.sql` (44-я строка черновика repair, §4.1.B).
- **Переименованы (копия под версией ledger, содержимое побайтно то же; оригиналы в `supabase/migrations`
  оставлены — их удалит координатор через `git rm`):**
  - `supabase/migrations/20261016130000_homework_attachments_atomic_rpc.sql` →
    `database/migrations/20261015165138_homework_attachments_atomic_rpc.sql` (md5 `c5000b7e18676ca10ff6587471d68332`);
  - `supabase/migrations/20261016120000_homework_student_member_scope.sql` →
    `database/migrations/20261015164454_homework_student_member_scope.sql` (md5 `e01cdb80f12a6f340bee878b5e90c77a`);
  - **коллизия версий (не перезапись):** в `database/migrations/` уже есть заглушки
    `20261015165138_historical_marker.sql` и `20261015164454_historical_marker.sql` (тела нет) — они не
    тронуты, теперь на версию по 2 файла (заглушка + реальный SQL, см. §4.3); заменить заглушку реальным
    SQL или удалить (`git rm`) — решение координатора/maintainer'а.
- **Не тронуто:** 5 неприменённых db-миграций (`20261216140000`, `20261216140200`, `20261217120000`,
  `20261217130000`, `20261217140000`), 3 sb-черновика (`20261107150000_labs_public_api_views.sql`,
  `20261209120000_questions_rls_answer_grants.sql`, `20261209130000_disputed_question_queue.sql`), 5 заглушек
  версий, дублирующих `supabase/migrations` (`20261013171940`, `20261015113039`, `20261015113044`, `20261016160523`,
  `20261104140959`).
- **`node scripts/check-migration-ledger.mjs` — до операций:** `remote 288, local 277, remote_only 16, local_only 5`
  (черновик repair уже применён до этого пака; 16 `remote_only` = 15 из §4.2 + `20261212120000`).
- **`node scripts/check-migration-ledger.mjs` — после операций (exit 0):**

```
{
  "remote": 288,
  "local": 293,
  "remote_only": 0,
  "local_only": 5,
  "remote_only_sample": [],
  "local_only_sample": [
    "20261216140000",
    "20261216140200",
    "20261217120000",
    "20261217130000",
    "20261217140000"
  ]
}
```

  Совпадает с ожиданием §6: `remote 288 / local 293 / remote_only 0 / local_only 5`; остаточные 5
  `local_only` — неприменённые (честные, метить нельзя).
- **Каталоги:** `database/migrations` — 434 файла (415 до + 18 этого пака + 1 черновик
  `20261220draft_chem_explanations.sql` от соседнего пака); 14-значных файлов 280 → 298 (277 → 293
  уникальных версий); `supabase/migrations` — 26 файлов без изменений.
- **Осталось координатору:** `git rm` 2 оригиналов в `supabase/migrations` (`20261016130000_*`,
  `20261016120000_*`) и решение по 2 заглушкам `*_historical_marker.sql` (заменить/удалить); коммит —
  не делался.
