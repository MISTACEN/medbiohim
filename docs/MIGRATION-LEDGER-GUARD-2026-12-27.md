# DATA-001 — журнал миграций: сверка с прод-БД, применённые хвосты и CI-страж (27.12.2026)

**Статус:** выполнено и проверено на прод-БД (read-only сверка + аддитивные миграции + запись 13 строк в ledger).
**Источник:** `docs/MEDOS-REMEDIATION-PLAN-2026-12-25.md` §DATA-001 (P1/P0-6) — дрейф migration ledger, CI guard от дублей/подмены/пропусков.

## 1. Что было

- `scripts/check-migration-ledger.mjs` смотрел только `database/migrations`, не видел `supabase/migrations`, не проверял дубли/хэши, не был подключён к CI.
- Remote ledger: **288** строк; локально (оба каталога) — **303** версии (без 72 черновиков).
- **15 версий расходились**:
  - **10 уже применены** в прод-БД, но не записаны в `supabase_migrations.schema_migrations`: `20261216140000`, `20261216140200`, `20261217120000`, `20261225120000`, `20261225160000`, `20261225170000`, `20261226060000`, `20261226120000`, `20261226130000`, `20261226130100`.
  - **2 не применены** (аддитивные, подготовлены ранее): `20261217130000_api_error_log.sql`, `20261217140000_subject_active_slug_unique.sql`; ещё **1** — `20261209130000_disputed_question_queue.sql` (нужен маршруту `routes/ai/disputed.ts:88-132`, таблица отсутствовала → 503 DB_ERROR).
  - **2 осознанно оставлены неприменёнными** (`KNOWN_PENDING`): `20261107150000_labs_public_api_views.sql` (views без user-scope — нужно решение владельца), `20261209120000_questions_rls_answer_grants.sql` (устарело, заменено SEC-002).

## 2. Что сделано

### 2.1 Применены неприменённые аддитивные миграции (27.12, prod-БД)
- `20261217130000_api_error_log.sql` — таблица `api_error_log`, индексы, RLS; перед применением ужесточено: `api_error_log_prune()` → `security definer, set search_path = ''`, `REVOKE ALL` у public/anon/authenticated, `GRANT EXECUTE/SELECT/INSERT` только `service_role`.
- `20261217140000_subject_active_slug_unique.sql` — уникальный индекс `subjects_one_active_per_slug` (предварительно: активных дублей slug **0**, активных строк 18).
- `20261209130000_disputed_question_queue.sql` (из `supabase/migrations`) — таблица + 4 RLS-политики; `auth.uid()` обёрнут в `(select auth.uid())` (raw 0), добавлен `REVOKE ALL ... FROM public, anon` (Supabase default privileges давали таблице anon SELECT).
- Все три: dry-run rollback `exit 0` → apply `psql -1` `exit 0`.

### 2.2 Верификация прод-БД (SQL-пробы)
- `api_error_log` exists=true, RLS=true, anon/auth SELECT=false, service_role SELECT/INSERT=true; `api_error_log_prune` exists, `proconfig={"search_path=\"\""}`, anon/auth EXECUTE=false, service_role EXECUTE=true.
- `subjects_one_active_per_slug` exists=true.
- `disputed_question_queue` exists=true, RLS=true, policies=4, raw `auth.uid()`=0, authenticated SELECT/INSERT=true, anon SELECT=false.

### 2.3 Ledger repair (INSERT 13 строк, бэкап снят)
- Бэкап ledger (288 строк) → `…/cache/scratch/ledger_backup_20261227.csv`.
- В `supabase_migrations.schema_migrations` добавлены **13** версий (12 из `database/migrations` + `20261209130000`) с `created_by='ledger-reconcile-2026-12-27'`, `ON CONFLICT (version) DO NOTHING`.
- Итог: remote ledger **301** строк; сверка с объединением каталогов — расходятся только две `KNOWN_PENDING` версии.

### 2.4 CI-страж `scripts/migration-ledger-guard.mjs` (DATA-001)
- Offline (CI, без БД): собирает версии из обоих каталогов, исключает черновики (`/^\d{8,14}draft/`, 72 файла); запрещает новые дубли версий (3 исторических дубля `database/migrations` — allowlist) и разные копии между каталогами; сверяет sha256 всех 327 версионных файлов с `database/migrations/ledger-manifest.json` (защита от тихой правки применённой миграции) → exit 1 при расхождении.
- `--remote` (нужен `DB_URL`, только SELECT): сверяет объединение каталогов с ledger; `remote_only`/неизвестные `local_only` → exit 1; две `KNOWN_PENDING` печатаются как warnings.
- Подключены: `package.json` (`migrations:guard`, `migrations:guard:remote`), шаг `Migration ledger guard (DATA-001, offline)` в `.github/workflows/code-check.yml`, тест `test/migration-ledger-guard.test.mjs` (2/2).

## 3. Проверки (27.12)

| Команда | Результат |
|---|---|
| `node scripts/migration-ledger-guard.mjs --update-manifest` | exit 0, manifest: versions **303**, files_versioned **327**, drafts_ignored **72**, legacy ignored **194** |
| `node scripts/migration-ledger-guard.mjs` | exit 0, `ok:true`, errors **0** |
| `node scripts/migration-ledger-guard.mjs --remote` | exit 0, `ok:true`, `remote_ledger_rows:301`, errors **0**, warnings — 3 известных дубля + 2 known pending |
| `node --test test/migration-ledger-guard.test.mjs` | **2/2** |
| `npx eslint scripts/migration-ledger-guard.mjs test/migration-ledger-guard.test.mjs` | 0 ошибок |
| YAML `code-check.yml` | parse OK |
| CI на `25f01cad` | code checks **success** (включая шаг Migration ledger guard), Deploy API **success**, smoke **success**, Package **success**; до этого `d7c08b22` был красным: manifest хэшировал CRLF-байты (исправлено канонизацией LF) и `ai-disputed.test.js` ждал сырой `auth.uid()` после обёртки `(select auth.uid())` |

- **OMH round-end:** `scripts/check-migration-ledger.mjs` превращён в обёртку над `migration-ledger-guard.mjs --remote` (больше не даёт расходящийся отчёт «только database/migrations»); `scripts/repair-migration-ledger.mjs` исключает черновики (`/^\d{8,14}draft/i`). Проверено: `npm run migrations:guard` exit 0, `node scripts/check-migration-ledger.mjs` → `ok:true`, ledger 301; `node --check repair`; `eslint` 0 errors (2 warnings); тесты guard 2/2.
## 4. Rollback

- Данные не удалялись/не переписывались. Откат новых объектов: `drop table public.api_error_log; drop function public.api_error_log_prune(); drop index public.subjects_one_active_per_slug; drop table public.disputed_question_queue;` (после подтверждения, что функции не используются).
- Ledger: удалить 13 строк с `created_by='ledger-reconcile-2026-12-27'` (или восстановить из `ledger_backup_20261227.csv`); ранее строки не менялись.
- Код/CI: revert коммита guard/manifest/теста/шага workflow.

## 5. Остаётся владельцу

- `20261209120000` — не применять (устарела; SEC-002 уже закрыл ответы).
- `20261107150000` (labs public views) — не применять без ревью: `lab_sessions_public`/`laboratory_results_public` отдают `user_id` всех пользователей через definer-view; нужны user-scoped views/RLS или security_invoker.
- CI `--remote` требует `DB_URL` в окружении job (сейчас только offline-страж; live-сверка запускается вручную/across releases).
