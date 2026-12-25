# RETEST-RPC-DRAFT-GUARD — pack-351 (волна 49, 25.12.2026)

**Черновик, НЕ применён.** Миграция: `database/migrations/20261225draft_retest_rpc_draft_guard.sql` (471 строка). Применяет координатор; в рамках pack-351 к БД не подключались, миграция не выполнялась.

> **ПРИМЕНЕНО координатором 25.12.2026 ~17:05 RTZ** (волна 49, после сверки: тело в прод-БД = b109 дословно, `prosrc` 6433 знака, md5 `20d5f7df…`; прогон в транзакции — preflight `has_draft_guard=false`, postflight `true/true/true/1`, затем `commit`). После применения: `prosrc` 7026 знаков, `pg_get_functiondef like '%qx.is_published = true%'` → true, B-109-условие на месте. Откат — текст b109 в конце файла (блок `-- ROLLBACK`).

## Что нашёл

`docs/DRAFT-READS-AUDIT-2026-12-25.md` §3 (pack-340), строка 55 → `database/migrations/20261205120000_test_retest.sql:81-91` (наследник — `20261223draft_b109_retest_self_check.sql:65-86`), вердикт **NEEDS-CODE**: RPC `public.medbiohim_start_retest_attempt` копирует `weak`-вопросы из `v_source.question_snapshot` в новый `question_snapshot` без проверки `is_published`/`archived_at` строки `public.questions`. В прод-БД 2 незавершённые попытки с 2 черновыми вопросами в снимке: повтор положит черновик в новый снимок и в `max_score`.

## База — b109, а не первичное определение

`20261223draft_b109_retest_self_check.sql:16-177` (применено 23.12.2026) = дословное тело `20261205120000_test_retest.sql:32-182` плюс одно условие B-109 / pack-296 в том же `WHERE`; взять первичное = откатить B-109. Цитата b109 `:65-86` (4 строки комментария `:76-79` опущены):

```sql
  SELECT coalesce(jsonb_agg(q.value ORDER BY q.ord), '[]'::jsonb)
    INTO v_snapshot
    FROM jsonb_array_elements(coalesce(v_source.question_snapshot, '[]'::jsonb))
         WITH ORDINALITY AS q(value, ord)
   WHERE NOT EXISTS (
     SELECT 1
       FROM public.test_answers ta
      WHERE ta.attempt_id = v_source.id
        AND ta.question_id::text = q.value ->> 'id'
        AND ta.is_correct IS TRUE
   )
    AND coalesce(
          (SELECT qa.answer_status
             FROM public.questions qa
            WHERE qa.id::text = q.value ->> 'id'),
          q.value ->> 'answer_status',
          ''
        ) NOT IN ('missing', 'self_check');
```

Заголовок до `$function$` (сигнатура `(p_source_attempt_id uuid)`, `RETURNS jsonb`, `LANGUAGE plpgsql`, `SECURITY DEFINER`, `SET search_path = pg_catalog, public, pg_temp`) равен b109 без учёта регистра ключевых слов; `revoke all … from public, anon, authenticated` + `grant execute … to authenticated` — как в `20261205120000_test_retest.sql:184-185` (`:265-266` файла; `CREATE OR REPLACE` их сохраняет, b109 их только комментировал).

## Дифф «было → стало» (единственное изменение, `:155-167`)

```diff
-        ) NOT IN ('missing', 'self_check');
+        ) NOT IN ('missing', 'self_check')
+    AND EXISTS (
+          SELECT 1
+            FROM public.questions qx
+           WHERE qx.id::text = q.value ->> 'id'
+             AND qx.is_published = true
+             AND qx.archived_at IS NULL
+        );
```

Алиас `qx`, а не `q` из брифа: `q` занят в `WITH ORDINALITY AS q(value, ord)`, одноимённый внутренний алиас затенил бы `q.value ->> 'id'`. Выражение `q.value ->> 'id'`/`id::text` взято из существующего подзапроса b109 (`:83`, `:152`). difflib по телам `$function$`: b109 → новое = ровно 12 добавленных строк (комментарий 5 + условие 7), прочее не сдвинуто. Файл: шапка `:1-63`; `begin;` `:65`; PREFLIGHT `:76-78`; `create or replace function` `:85`; тело b109 + EXISTS `:161-167`; гранты `:265-266`; POSTFLIGHT `:276-282` (`has_draft_guard`, `has_archived_guard`, `has_b109_self_check`, `has_security_definer`, `draft_guard_occurrences = 1`); `rollback;` `:287`; `-- ROLLBACK:` `:290-471`.

## Проверки

| Что | Результат |
|---|---|
| `pglast.parse_sql`, pglast 8.9 / python3.13 | **7 операторов**, без ошибок: `TransactionStmt(begin)`, `SelectStmt` (preflight), `CreateFunctionStmt`, `GrantStmt` (revoke), `GrantStmt` (grant), `SelectStmt` (postflight), `TransactionStmt(rollback)` |
| `node --test test/migration-idempotency.test.mjs` | `tests 3 / pass 3 / fail 0` (смотрит только `20261120/21`) |
| тело функции vs b109 | difflib: только добавленный блок; `$function$` — 2 рабочих вхождения (`:92`, `:258`), 2 закомментированы в откате (`:305`, `:459`) |
| блок `-- ROLLBACK:` (`:290-471`) vs b109 | совпадает с телом b109 без учёта пробелов (скрипт) |
| `git status --short` | мои два `??`-файла + чужие правки дерева (`src/components/subjects/**`), их не трогал |

## Откат

Повторный `create or replace` текстом b109 (`20261223draft_b109_retest_self_check.sql:16-177`, sha256 `aff8e39b…7062`) — приложен в файле под `-- ROLLBACK:`; гранты не меняются. Проверка после отката: `pg_get_functiondef(...) like '%qx.is_published = true%'` → `false`, `'missing', 'self_check'` → `true`. Данных миграция не касается — восстанавливать нечего.

## Что НЕ применено и почему
Не выполнялась в БД (правило пака: прод-БД не трогать, к БД не подключаться; применяет координатор после ревью). `pg_get_functiondef` в проде пока отдаёт b109 без фильтра; вживую не проверены: поведение RPC при снимке целиком из черновиков (ожидается 422 `NO_MISTAKES`) и `has_draft_guard` в проде. SQL проверен только на синтаксис (pglast); plpgsql-компилятора локально нет.

## Что осталось

| пункт | статус | файл:строка | доказательство |
|---|---|---|---|
| Черновик миграции с EXISTS-фильтром (база b109, гранты, PREFLIGHT/POSTFLIGHT, откат) | готов | `database/migrations/20261225draft_retest_rpc_draft_guard.sql:85-167`, `:265-282`, `:290-471` | 7 операторов pglast; difflib = только добавленный блок; откат = тело b109 |
| `migration-idempotency` | зелёный | `test/migration-idempotency.test.mjs` | 3/3 pass |
| Отчёт | готов | `docs/RETEST-RPC-DRAFT-GUARD-2026-12-25.md` | этот файл |

- `осталось:` применить миграцию координатором (прод-БД), после COMMIT — `pg_get_functiondef` → фильтр на месте, затем `notify pgrst, 'reload schema'`.
- `осталось:` замером в проде по 2 незавершённым попыткам подтвердить, что повтор не тянет черновики (сейчас только вывод по SQL).
- `осталось:` решить, нужен ли отдельный код ответа, когда все weak-вопросы — черновики (сейчас 422 `NO_MISTAKES`; additive-only, не менялось).
- `осталось:` (вне пака) прочие `NEEDS-CODE` из §3 аудита — `06-retest.ts:170-221`, `04-attempts.ts:258-292` и др.
