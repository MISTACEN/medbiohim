# SEC-004-REVOKE-DRAFT-2026-12-26 — черновик revoke execute у anon (20) и authenticated (4 лишних)

Дата: 26.12.2026 · pack-368 (волна 52) · основание: `docs/SEC-GRANTS-INVENTORY-2026-12-26.md` §1, §2, §3.1, §3.2, §5(б), §6.
Задача: **только черновик + доказательства**; прод-БД не менялась (только read-only `pg_proc.proacl`).

## Файлы

- `database/migrations/20261226070000draft_sec004_revoke_grants.sql` — **ЧЕРНОВИК** (обёрнут `begin; … rollback;`, при применении заменить `rollback` на `commit`).
- `workers/api/test/sec004-grant-map.test.js` — тест-храповик (4 теста): читает §3.1 инвентаря и черновик, сверяет ровно 20 имён с `revoke execute ... from anon` и часть B (4 имени) — не больше.

## Факты замера (прод-БД, read-only, 26.12)

- `pg_proc.proacl`: у **19 из 20** функций §3.1 есть грант **PUBLIC** (`=X/postgres`), а также прямые гранты `anon`, `authenticated`, `service_role`. У `medbiohim_cases_for_questions(uuid[])` PUBLIC-гранта нет (его сняли ранее).
  → Поэтому в части A `revoke execute ... from public, anon`: одного `from anon` было бы мало — anon получает EXECUTE через PUBLIC.
  → `authenticated` и `service_role` сохраняют свои прямые гранты — RLS-политики и user-клиент не ломаются (guard 3 проверяет 17 функций).
- `medbiohim_question_provenance_counts(uuid)`: PUBLIC/anon уже сняты (`20261207_question_provenance.sql:116`), есть только `authenticated` и `service_role`.
- `pg_policies`/вызовы: ни один anon-вызов не найден (инвентарь §3.1: «Ни одна не вызывается от anon»).

## Часть A — 20 функций §3.1: `revoke execute on function public.<sig> from public, anon`

`me_streak(uuid)`, `me_today(uuid)`, `medbiohim_cases_for_questions(uuid[])`, `medbiohim_confidence_levels(uuid, uuid)`,
`medbiohim_group_library_can_manage(uuid, uuid)`, `medbiohim_group_library_can_manage_access(uuid, uuid)`,
`medbiohim_group_library_can_upload(uuid, uuid)`, `medbiohim_group_library_can_view(uuid, uuid)`,
`medbiohim_group_library_drop_blocked_manager()`, `medbiohim_group_library_guard_owner()`,
`medbiohim_is_active_group_member(uuid, uuid)`, `medbiohim_is_group_starosta(uuid, uuid)`, `medbiohim_is_staff(uuid)`,
`medbiohim_subject_outline(uuid, uuid)`, `medbiohim_workspace_can_edit(uuid, uuid)`, `medbiohim_workspace_can_view(uuid, uuid)`,
`medbiohim_workspace_is_group_member(uuid, uuid)`, `medbiohim_workspace_is_staff(uuid)`,
`questions_topic_closed_counts(uuid)`, `questions_topic_progress(uuid, uuid)`.

Безопасность: ни одна не вызывается от anon; `authenticated`/`service_role` сохраняют прямые гранты `X/postgres`.

## Часть B — 4 «лишних»: `revoke execute ... from public, authenticated` (РЕШЕНИЕ ВЛАДЕЛЬЦА)

Только после «да»: 2 trigger-only + 2 без вызовов. Проверено `rg` 26.12 по `workers/api/src`, `src`, `integrations`, `database/migrations`:
вызовов нет — только определения и триггеры.

| Функция | почему можно | где упоминается |
|---|---|---|
| `medbiohim_group_library_drop_blocked_manager()` | trigger-only; EXECUTE триггер-функции проверяется при `CREATE TRIGGER`, не при срабатывании | `20261217120000_group_library.sql:132,148` |
| `medbiohim_group_library_guard_owner()` | trigger-only | `20261217120000_group_library.sql:104,124,129` |
| `medbiohim_confidence_levels(uuid, uuid)` | вызовов нет | `20261214232000_confidence_levels.sql:9,49,50` |
| `medbiohim_question_provenance_counts(uuid)` | вызовов нет | `20261207_question_provenance.sql:94,116,117` |

У 3 из 4 (кроме provenance_counts) есть PUBLIC-грант — поэтому и `from public, authenticated`. `service_role`/postgres сохраняют EXECUTE.

## Отложено на решение владельца — 17 функций (не трогаем authenticated)

- **11 RLS-хелперов** (`medbiohim_group_library_can_*` ×4, `medbiohim_is_*` ×3, `medbiohim_workspace_*` ×4): их зовут RLS-политики от имени `authenticated` → снимать EXECUTE нельзя.
- **4 user-param без сверки `auth.uid()`**: `me_streak`, `me_today`, `medbiohim_subject_outline`, `questions_topic_progress` — service-only ломает fallback `createServiceClient(e) ?? supabase` (`me-next-step.ts:48`, `subjects.ts:115`, `questions.ts:129`); нужна сверка `auth.uid()` в функции либо перевод вызовов на service-клиент.
- **2 data-RPC**: `medbiohim_cases_for_questions`, `questions_topic_closed_counts` — после части A доступны только `authenticated`/service; фильтры `is_published` уже внутри.

## Проверки

- `python3.13 -c "import pglast; pglast.parse_sql(open(...)); print('ok')"` → `pglast ok`.
- `cd workers/api && node --test test/sec004-grant-map.test.js` → **4/4**.
- `cd workers/api && npx tsc --noEmit -p tsconfig.json` → 0; `npm run check` → 1637/1637 (+4 новых теста = 1641).
- `git status --short` — только 3 файла пака.

## Применение / откат

- Применять после «да» владельца: заменить `rollback;` на `commit;` и выполнить `psql "$DB_URL" -v ON_ERROR_STOP=1 -f database/migrations/20261226070000draft_sec004_revoke_grants.sql`; части A и B можно применять раздельно (B — только с согласия).
- Проверка после commit (ожидается 0): `select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in (<20 имён §3.1>) and has_function_privilege('anon', p.oid, 'EXECUTE');`
- Откат: готовые `grant execute ... to public, anon` (20) и `to authenticated` (+`public` где был) — в разделе ROLLBACK в конце SQL-файла.

## Осталось

- Решение владельца: применение части A и отдельно части B.
- Отдельно (вне пака): сверка `auth.uid()` для 4 user-param либо перевод на service-клиент; ревизия 11 RLS-хелперов не требуется.
