# SEC-GRANTS-INVENTORY-2026-12-26 — инвентарь SECURITY DEFINER, RLS и EXECUTE grants (прод-БД, read-only)

Волна 50, пак 356. Только чтение кода и дампов координатора (26.12, прод-БД pg 8.23, `.env.local`).
Код, миграции и прод-БД не менялись. Все числа ниже — из дампов; где данных в дампе нет, сказано прямо.

## 1. Замер 26.12 (источник — дампы координатора)

Полные пути дампов:
`C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/wave50/secdef.json`,
`.../wave50/views.json`, `.../wave50/rls_off.json`, `.../wave50/secdef_views.json`.

| Показатель | Значение | Откуда |
|---|---|---|
| SECURITY DEFINER функций схемы public | **69** | secdef.json (длина массива 69) |
| из них EXECUTE у `anon` | **20** (все 20 — также у `authenticated`) | secdef.json, поле `anon:true` |
| из них EXECUTE у `authenticated` | **48** (20 anon+authn, 28 только authenticated) | secdef.json, поле `authn:true` |
| EXECUTE у `service_role` | 69 из 69 | secdef.json, поле `svc:true` |
| без pinned `search_path` (`proconfig` пуст/нет) | **0** | secdef.json |
| таблиц public с выключенным RLS | **3**: `case_questions`, `cases`, `diagnosticum_feedback_backup_20261205` | rls_off.json |
| views public | **2**: `test_curriculum_map` (`reloptions: null`), `trainer_feed_cards_public` (`security_barrier=true`) | views.json |
| views с `security_definer` в reloptions | **0** (файл пуст) | secdef_views.json |
| `medbiohim_build_test_variants`: anon=false, authenticated=true, service_role=true | подтверждено | secdef.json (строка 31 по порядку дампа) |
| последняя запись migration ledger | `20261220100000`; миграции `20261225120000` в ledger нет | docs/MIGRATION-LEDGER-2026-12-20.md:172 (ledger-документ от 20.12) |

Варианты `search_path` в дампе: `""` (строгий), `pg_catalog`, `pg_catalog, public`, `pg_catalog, public, pg_temp`, `public`, `public, pg_temp`, `public, auth`, `public, auth, pg_temp`.

## 2. Что закрыто / подтверждено по дампу

- **SEC-006 (search_path) — закрыт**: `proconfig` непуст у всех 69 (0 пустых). Пять имён из скана SEC-006 (`app.current_user_id`, `app.is_service_user`, `caption_points_touch`, `medbiohim_question_text_key`, `tests_fill_variant_number`) в дампе 69 SECURITY DEFINER не встречаются — в дампе их нет.
- **SEC-005 (views)**: `security_definer` в reloptions нет (secdef_views.json `[]`); при этом обычный view в Postgres исполняется от владельца, т.е. де-факто definer-семантика, `security_invoker=true` не выставлен ни у одной. `test_curriculum_map` — предмет/модуль/тема + счётчики published-вопросов и тестов (20261026000000_add_test_curriculum_map_view.sql:20+; читает workers/api/src/routes/tests/01-catalog.ts:135). `trainer_feed_cards_public` — публичная проекция карточек без ответов (20261009120000_secure_trainer_feed_answers.sql:5, 20261126_trainer_card_v2.sql:86), `security_barrier=true`; читают integrations/cloudflare-api/src/{trainer-feed.js:191, supabase-auth.js:809, trainer-file.js:58}. SQL-определений views в дампе нет — фильтры проверены по файлам миграций. Оба — публичные проекции; исключение задокументировать (SEC-005 allowlist).
- **Причина anon-грантов**: у ряда функций миграция делает только `revoke ... from public` (например 20261214210000_cases.sql:49, 20261214232000_confidence_levels.sql:49), а в прод-БД `anon=true` — снимать надо явным `revoke ... from anon` (дефолтные привилегии Supabase на функции). У `me_today`/`me_streak`/`questions_topic_progress`/`questions_topic_closed_counts` миграции дают grant только `service_role`, а в дампе `anon=true, authn=true` — прод-гранты шире файлов.

## 3. SEC-004 — 69 функций: класс, grants и кто реально зовёт

Классы: **RLS-predicate/helper** — вызывается из RLS-политик/SQL; **trigger-only**; **user-scoped** — внутри `auth.uid()`; **user-param** — принимает `p_user`/`p_user_id`/`p_actor_id`, сверки с `auth.uid()` нет; **service-only** — админ/джобы/строители.

### 3.1 Функции с EXECUTE у `anon` (20). Ни одна не вызывается от anon: в коде нет ни одного anon-вызова

| Функция (args) | grants | класс | кто зовёт (file:line) | риск / действие |
|---|---|---|---|---|
| `medbiohim_group_library_can_manage(uuid,uuid)` | anon+authn | RLS-predicate | database/migrations/20261217120000_group_library.sql:319,320,347,360,365 — `USING/WITH CHECK (… (select auth.uid()))` | оставить authenticated, revoke anon |
| `medbiohim_group_library_can_manage_access(uuid,uuid)` | anon+authn | RLS-predicate | 20261217120000:375,376,381,386,387 | то же |
| `medbiohim_group_library_can_upload(uuid,uuid)` | anon+authn | RLS-predicate | 20261217120000:341 | то же |
| `medbiohim_group_library_can_view(uuid,uuid)` | anon+authn | RLS-predicate | 20261217120000:309,334,370 | то же |
| `medbiohim_group_library_drop_blocked_manager()` | anon+authn | trigger-only | 20261217120000:132 (триггер) | клиенту EXECUTE не нужен → revoke anon+authenticated |
| `medbiohim_group_library_guard_owner()` | anon+authn | trigger-only | 20261217120000:104 (триггер) | revoke anon+authenticated |
| `medbiohim_is_active_group_member(uuid,uuid)` | anon+authn | RLS-helper | внутри 20261217120000:274,294 | оставить authenticated, revoke anon |
| `medbiohim_is_group_starosta(uuid,uuid)` | anon+authn | RLS-helper | внутри 20261217120000:219,245 | то же |
| `medbiohim_is_staff(uuid)` | anon+authn | RLS-helper | внутри 20261217120000:212,240,293,328 | то же |
| `medbiohim_workspace_can_edit(uuid,uuid)` | anon+authn | RLS-predicate | 20261221draft_workspaces.sql:299,300,305,315,320,321,326 | то же |
| `medbiohim_workspace_can_view(uuid,uuid)` | anon+authn | RLS-predicate | 20261221draft_workspaces.sql:282,310 | то же |
| `medbiohim_workspace_is_group_member(uuid,uuid)` | anon+authn | RLS-helper | 20261221draft_workspaces.sql:250,292 | то же |
| `medbiohim_workspace_is_staff(uuid)` | anon+authn | RLS-helper | 20261221draft_workspaces.sql:246,268,291 | то же |
| `me_streak(p_user uuid)` | anon+authn | **user-param**, сверки нет | workers/api/src/routes/me-next-step.ts:66 (клиент `createServiceClient ?? supabase`, me-next-step.ts:48) | anon/authenticated читают серию любого `user_id` прямым PostgREST; миграция 20261213220000_streak.sql:37 — grant только service_role. Действие: revoke anon,authenticated + сверка auth.uid() |
| `me_today(p_user uuid)` | anon+authn | **user-param**, сверки нет | workers/api/src/routes/me-next-step.ts:62 | то же; миграция 20261213200000_daily_target_xp.sql:65 — только service_role |
| `medbiohim_confidence_levels(p_user uuid, p_topic uuid)` | anon+authn | **user-param**, сверки нет | вызовов в репозитории нет (только 20261214232000:9,49,50) | revoke anon+authenticated (или удалить); миграция 20261214232000:49-50 даёт grant только authenticated, anon в дампе всё равно true |
| `medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)` | anon+authn | **user-param**, сверки нет | workers/api/src/routes/subjects.ts:156 — user-клиент `c.get("supabase")` (subjects.ts:115), `p_user_id: user.id` | любой authenticated подставит чужой `p_user_id` (счётчики решённых чужого студента) + anon; действие: сверка auth.uid() в функции, revoke anon |
| `questions_topic_progress(p_subject uuid, p_user uuid)` | anon+authn | **user-param**, сверки нет | workers/api/src/lib/question-progress.ts:15 (из workers/api/src/routes/questions.ts:164, `readDb = createServiceClient ?? supabase`, questions.ts:129) | миграция 20261213160000_topic_progress.sql:31 — только service_role; revoke anon,authenticated + auth.uid() |
| `medbiohim_cases_for_questions(p_question_ids uuid[])` | anon+authn | data RPC, фильтр `c.is_published` (20261214210000:44) | workers/api/src/lib/cases.ts:28 | ответов/условий неопубликованных кейсов не отдаёт; anon не нужен → revoke anon |
| `questions_topic_closed_counts(p_subject uuid)` | anon+authn | data RPC, только счётчики published-вопросов (20261213180000:9) | workers/api/src/routes/me-next-step.ts:183 | revoke anon; миграция 20261213180000:26 — только service_role |

### 3.2 Только `authenticated` (28): сверка `auth.uid()` — по `head` дампа (≤400 символов) или по миграции

| Функция | класс / сверка | кто зовёт (file:line) | риск / действие |
|---|---|---|---|
| `community_quarantine_if_threshold(uuid,int)` | moderation; в head `auth.role()='service_role'` → `p_threshold` учитывается только service, иначе порог 3 | workers/api/src/routes/community/03-moderation.ts:87 (user-клиент `c.get("supabase")`) | authenticated может звать напрямую: порог жёстко 3; допустимо, лучше service-only (impl уже service-only) |
| `create_my_telegram_link_token(text)` | user-scoped, `auth.uid()` в head | workers/api/src/routes/settings/telegram.ts:27 | ok |
| `get_my_telegram_account()` | user-scoped, `auth.uid()` | workers/api/src/routes/settings/telegram.ts:7 | ok |
| `histology_training_answer(uuid,int,text,boolean)` | user-scoped, `auth.uid()` (+`_histology_training_has_access`) | workers/api/src/routes/trainings.ts:95 | ok |
| `histology_training_cancel(uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/trainings.ts:123 | ok |
| `histology_training_complete(uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/trainings.ts:110 | ok |
| `histology_training_create(jsonb)` | user-scoped, `auth.uid()` | workers/api/src/routes/trainings.ts:56 | ok |
| `histology_training_get(uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/trainings.ts:69 | ok |
| `histology_training_list(text)` | user-scoped, `auth.uid()` | workers/api/src/routes/trainings.ts:41 | ok |
| `is_group_starosta(uuid)` | RLS-helper, `auth.uid()` | политики 20260918_homework_policy_action_split.sql:10-17; 20261030_rls_consolidation.sql:106,110,120; grant 20261030:157 | оставить authenticated |
| `is_student()` | RLS-helper, `auth.uid()` | политики 20261030_rls_consolidation.sql:54; grant :156 | оставить authenticated |
| `medbiohim_account_deletion_status()` | user-scoped, `auth.uid()` | workers/api/src/routes/export/02-deletion.ts:11 | ok |
| `medbiohim_apply_match_grades(uuid,jsonb)` | user-scoped, `v_user_id := auth.uid()` в head | workers/api/src/routes/tests/04-attempts.ts:82 | ok |
| `medbiohim_build_test_variants(…, p_actor_id uuid, …)` | **staff RPC, сверка только по `p_actor_id`**; `auth.uid()` в head НЕТ (head обрывается на сигнатуре) | workers/api/src/routes/admin/tests.ts:120 (serviceDb, гейт CONTENT_MODERATORS — tests.ts:92, fail-closed 503 — tests.ts:118-119) | **SEC-001 открыт**: см. §5(а) |
| `medbiohim_cancel_account_deletion()` | user-scoped, `auth.uid()` | workers/api/src/routes/export/02-deletion.ts:55 | ok |
| `medbiohim_finish_test_attempt(uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/tests/04-attempts.ts:188; integrations/cloudflare-api/src/test-attempts.js:390 | ok |
| `medbiohim_get_student_subject_plan(text,int,int)` | user-scoped, `auth.uid()` в head | workers/api/src/routes/plans.ts:174 | ok |
| `medbiohim_question_provenance_counts(uuid)` | admin/stat RPC, user-параметра нет | вызовов нет (только 20261207_question_provenance.sql:94,116,117) | лишний authenticated → revoke authenticated (оставить service_role) |
| `medbiohim_request_account_deletion(text)` | user-scoped, `auth.uid()` | workers/api/src/routes/export/02-deletion.ts:39 | ok |
| `medbiohim_revoke_other_sessions()` | user-scoped, `auth.uid()` | workers/api/src/routes/settings/04-sessions.ts:81 | ok |
| `medbiohim_revoke_session(uuid)` | user-scoped, `auth.uid()` в head | workers/api/src/routes/settings/04-sessions.ts:53 | ok |
| `medbiohim_save_test_answer(uuid,uuid,text)` | user-scoped, `auth.uid()` | workers/api/src/routes/tests/04-attempts.ts:170; integrations/cloudflare-api/src/test-attempts.js:356 | ok |
| `medbiohim_start_retest_attempt(uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/tests/06-retest.ts:273 | ok |
| `medbiohim_start_test_attempt(uuid,uuid)` | user-scoped, `auth.uid()` | workers/api/src/routes/tests/04-attempts.ts:123; integrations/cloudflare-api/src/test-attempts.js:332 | ok |
| `medbiohim_tests_catalog_snapshot(uuid)` | снимок каталога published-тестов; user-параметра нет, `auth.uid()` в head не видно | workers/api/src/routes/tests/catalog-snapshot.ts:225 (вызов :235), `readDb = service ?? user` (01-catalog.ts:59) | grant authenticated добавлен 20261225170000_tests_catalog_snapshot_authenticated.sql:18; утечки ответов нет — допустимо |
| `medbiohim_user_sessions()` | user-scoped; head обрезан, `auth.uid()` — 20261029_user_sessions.sql:33 | workers/api/src/routes/settings/04-sessions.ts:23 | ok |
| `submit_trainer_feed_answer(…)` | user-scoped; head обрезан, `v_user_id := auth.uid()` — 20261009120000:103 | workers/api/src/routes/trainers/02-answer.ts:69 | ok |
| `unlink_my_telegram_account()` | user-scoped, `auth.uid()` | workers/api/src/routes/settings/telegram.ts:51 | ok |

### 3.3 Только `service_role` (21) — клиенту недоступны, ок

| Функция(и) | класс | кто зовёт (file:line) |
|---|---|---|
| `_histology_training_has_access()`, `_histology_training_normalize_answer(text)`, `_histology_training_review_snapshot(jsonb)`, `_histology_training_sanitize_json(jsonb,boolean,text)` | внутренние helper'ы | только из `histology_training_*`: 20261015120000:145,407,495,638,713,752; revoke из 20261015120000:785 |
| `admin_exec_sql(text)` | admin SQL | workers/api/src/routes/admin-database.ts:291; scripts/p0/admin-database-writes.snippet.ts:134 |
| `admin_import_content_atomic(jsonb,uuid,boolean)` | админ-импорт | вызовов нет |
| `community_quarantine_if_threshold_impl(uuid,int)` | impl | из `community_quarantine_if_threshold` (20261220100000:28) |
| `confirm_telegram_account_link(text,bigint,text,text)` | привязка Telegram | workers/api/src/routes/telegram.ts:66 (admin-клиент) |
| `current_group_ids()`, `is_group_member(uuid)`, `is_member_of_group(uuid)`, `is_staff()`, `is_starosta_of_group(uuid)` | RLS-хелперы (private-копии) | 20260918_rls_policy_and_rpc_hardening.sql:64-67 (revoke from public,anon,authenticated) |
| `handle_new_user()` | auth-триггер | integrations/cloudflare-api/src/index.js:1769 (комментарий) |
| `import_legacy_sql(text)` | ops | tools/diag/apply_sql.py:32, tools/diag/sql.py:34 (REST, service-ключ) |
| `medbiohim_ai_call_stats(int)` | админ-статистика | workers/api/src/routes/admin-ai-usage.ts:104 |
| `medbiohim_due_account_deletions(int)` | джоба удаления | workers/api/src/jobs/account-deletion.ts:84; workers/api/src/routes/admin-account.ts:84 |
| `medbiohim_mark_account_deletion_executed(uuid)` | джоба | workers/api/src/jobs/account-deletion.ts:116 |
| `medbiohim_rollover_group_courses()` | джоба | workers/api/src/jobs/course-rollover.ts:41 |
| `medbiohim_week_leaderboard(timestamptz,int)` | лидерборд | workers/api/src/lib/study-overview.ts:285; workers/api/src/routes/league.ts:40 |
| `user_preparations_guard_submission()` | триггер | 20261127140000_user_preparation_submissions.sql:68-71 |

## 4. SEC-003 — таблицы без RLS (rls_off.json)

| Таблица | Кто ходит в коде | вывод |
|---|---|---|
| `cases` | только админ-роуты воркера: workers/api/src/routes/admin/cases.ts:19,45,55,73 — через `c.get("supabase")`, это **пользовательский** клиент (workers/api/src/middleware/auth.ts:26,70), не service | RLS выключен → доступ решает table grants (грантов таблиц **в дампе нет**); риск — прямой PostgREST с anon/authenticated-ключом. Включение RLS без политик сломает админ-роут → политика для staff (`medbiohim_is_staff(auth.uid())`) либо перевод роута на service-клиент |
| `case_questions` | admin/cases.ts:52 (тот же user-клиент); студенческое чтение — только через SECURITY DEFINER RPC `medbiohim_cases_for_questions` (workers/api/src/lib/cases.ts:28) | то же; миграция с `enable row level security` для cases/case_questions в database/migrations отсутствует (grep `on public.cases`/`case_questions` — только 20261214210000_cases.sql:29-31, индексы) |
| `diagnosticum_feedback_backup_20261205` | в workers/api/src, integrations, src не упоминается (0) | миграция 20261216140000_diagnosticum_answer_leak_guard.sql:31-32 (enable RLS + revoke all from anon, authenticated) **в ledger не применена** (docs/MIGRATION-LEDGER-2026-12-20.md:163) — применить; доступ только service/оператор |

## 5. Что готово к решению владельца

**(а) SEC-001 — подтверждено (обход staff-гейта возможен).** В прод-БД `medbiohim_build_test_variants`: anon=false, authenticated=**true**, service_role=true (secdef.json). Внутренняя проверка роли (`database/migrations/20261029_atomic_test_variant_builder.sql:45-55`) — `EXISTS (SELECT 1 FROM public.user_roles ur JOIN public.roles r … WHERE ur.user_id = p_actor_id AND lower(r.code) IN ('admin','moderator','teacher'))`; `auth.uid()` не используется. Тело функции в `head` дампа не попало (усечение на сигнатуре), поэтому вывод — по определению в миграции. Итог: любой вошедший может вызвать `/rest/v1/rpc/medbiohim_build_test_variants` с чужим `p_actor_id` (любой UUID staff) и обойти гейт. Маршрут уже готов: `gate(c, CONTENT_MODERATORS)` (admin/tests.ts:92) → `createServiceClient` (tests.ts:118), при отсутствии ключа 503 (tests.ts:119), RPC с `p_actor_id: user.id` (tests.ts:120-121). **Решение:** применить `database/migrations/20261225120000_secure_test_variant_builder_rpc.sql` (revoke public,anon,authenticated; grant service_role), затем записать миграцию в ledger (последняя запись — `20261220100000`).

**(б) SEC-004 — таблица действий.** (1) `revoke execute … from anon` у всех 20 функций из §3.1 — ни один вызов в коде не идёт от anon. (2) `revoke … from authenticated` у trigger-only `medbiohim_group_library_drop_blocked_manager`, `medbiohim_group_library_guard_owner` и у лишних без вызовов `medbiohim_confidence_levels`, `medbiohim_question_provenance_counts`. (3) 5 user-param (`me_streak`, `me_today`, `medbiohim_confidence_levels`, `medbiohim_subject_outline`, `questions_topic_progress`): либо сверка `auth.uid()` внутри, либо service-only — но тогда убрать fallback `createServiceClient(e) ?? supabase` в me-next-step.ts:48, questions.ts:129, subjects.ts:115 (иначе revoke сломает легальный путь). (4) 11 RLS-хелперов из §3.1 (group_library_*, workspace_*, medbiohim_is_*) оставить authenticated как есть — они вызываются из политик. (5) `community_quarantine_if_threshold` — по желанию перевести на service-only (impl уже service-only).

**(в) SEC-003 — RLS на 3 таблицах.** Применить 20261216140000 (backup, закрывает anon/authenticated). Для `cases`/`case_questions` — написать миграцию: enable RLS + политики (staff через `medbiohim_is_staff(auth.uid())`; чтение опубликованного — только через RPC `medbiohim_cases_for_questions`), и либо перевести admin/cases.ts на service-клиент, либо оставить user-клиент под staff-политику.

## 6. Осталось / нужны решения владельца

- Применить `20261225120000_secure_test_variant_builder_rpc.sql` (SEC-001) + запись в ledger — решение владельца.
- Применить `20261216140000_diagnosticum_answer_leak_guard.sql` (RLS backup-таблицы) — решение владельца.
- Написать и применить миграцию RLS на `cases`/`case_questions` (+ политика staff или service-клиент в admin/cases.ts).
- Написать и применить миграцию SEC-004 (revoke anon у 20, revoke authenticated у 4) после выбора по 5 user-param (auth.uid() внутри или service-only + убрать fallback).
- В дампе нет: table grants на `cases`/`case_questions`/`diagnosticum_feedback_backup_20261205`, SQL-определения views `test_curriculum_map`/`trainer_feed_cards_public`, полные тела функций с длинной сигнатурой (`head` ≤ 400 символов) — для них вывод сделан по файлам миграций.
