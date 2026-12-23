# MC-LIVE-DUP-LINKS — 3 дублирующие живые связи в новых тестах chem-archive-l4 / l6

Дата: 24.12.2026 (волна 42, pack-316). Прод-БД: только `SELECT` (скрипты в scratch, в репо не коммитились).

## Итог

В двух **новых** тестах (созданы 15.12) на трёх позициях `order_index` стоят по две связи `test_questions` —
старая каноническая строка (`chem-archive:*`) и новая `portal_mc:*`. Текст вопросов совпадает посимвольно,
ответы различаются только записью обозначений (у новой — исправленная запись катиона/ионов).
RPC старта попытки отдаёт студенту оба вопроса. Черновик миграции
`database/migrations/20261224draft_unlink_dup_live_links.sql` снимает **ровно 3 пары** в новых тестах;
старые тесты и `questions` не трогаются. Черновик **не применялся**.

## Тесты и счётчики (SELECT, 24.12.2026)

| тест | id | links_total | links_live | links_archived |
|---|---|---:|---:|---:|
| `chem-archive:l4` (старый, 30.11) | `d7071c26-9278-4234-b753-ea4c96bebf15` | 40 | 32 | 8 |
| `chem-archive:l6` (старый, 30.11) | `73fad202-1d2a-4c6e-a406-fc4fd47cb526` | 46 | 46 | 0 |
| `portal_mc_test:chem-archive-l4` (новый) | `aac86ed3-7fc2-4004-930d-a44b4955b57b` | 42 | 42 | 0 |
| `portal_mc_test:chem-archive-l6` (новый) | `32eb85a0-566e-45ef-8103-2fb134bc2d21` | 47 | 47 | 0 |

Всего `public.test_questions`: 15986 строк. Все 4 теста `is_published = true`, `archived_at is null`.

## 3 пары: что удаляется и что остаётся

| # | новый тест | удалить (question_id / source_key) | оставить (question_id / source_key) | order_index | доказательство |
|---|---|---|---|---|---|
| 1 | `aac86ed3…` (portal_mc_test:chem-archive-l4) | `ba71c150-d531-49d6-856d-071e5bfbe55e` / `chem-archive:l4:10` | `1951b6d3-6037-4412-acd6-1d55ad0cabef` / `portal_mc:chem-archive-l4:I-40` | 9 | `md5(text)` у обоих `8ff6f2b0136df9196a15304c0160e160` (`same_text: true`, len 405); `md5(answer)` `b916492d…` vs `8a7cf00b…` (`same_answer: false`); различие: `C₃H₇NH₂⁺CH₃` → `[C₃H₇NH₂CH₃]⁺` |
| 2 | `aac86ed3…` (portal_mc_test:chem-archive-l4) | `fd12349a-3c94-4e97-9364-a8060db5b7f6` / `chem-archive:l4:14` | `22fa51e5-f85c-4905-91cd-7f380044dc07` / `portal_mc:chem-archive-l4:I-44` | 13 | `md5(text)` у обоих `246038c93c4829f851ab40c98413e664` (`same_text: true`, len 158); `md5(answer)` `bc581d96…` vs `669f2871…` (`same_answer: false`); различие: `(HO)₂C₆H₃–CH(OH)–CH₂–NH₂⁺CH₃` → `[(HO)₂C₆H₃–CH(OH)–CH₂–NH₂–CH₃]⁺` |
| 3 | `32eb85a0…` (portal_mc_test:chem-archive-l6) | `30c536c0-edf0-4bb6-8f58-d553931c63d6` / `chem-archive:l6:4` | `76e0c70b-f7fe-489a-b10b-503f17de91df` / `portal_mc:chem-archive-l6:I-64` | 3 | `md5(text)` у обоих `5511a4e79e4ae17147b2a8132d2902eb` (`same_text: true`, len 439); `md5(answer)` `34602640…` vs `c0058c43…` (`same_answer: false`); различие: `43 (CH₃CO⁺), 29 (CHO⁺), 15 (CH₃⁺)` → `43 CH₃CO⁺, 29 CHO⁺, 15 CH₃⁺` |

Связи удаляемых вопросов (SELECT по `test_questions`): у каждого из 3 старых вопросов ровно 2 связи —
в старом тесте (`order_index` 9 / 13 / 3, единственная на позиции) и в новом (лишняя). В старых тестах они
остаются, фильтр `DELETE` идёт по паре `(test_id, question_id)`, поэтому старые тесты не затрагиваются.
Новые `portal_mc`-близнецы связаны только с новыми тестами.

Проверка «других дублей нет»: среди живых связей новых тестов группировка по
`(md5(lower(text)), md5(answer))` с `having count(*) > 1` даёт **0 групп**. По одному тексту
(`md5(lower(text))`) — 5 групп: три пары выше + две группы из 5 вопросов (см. ниже).

## Почему RPC не дедуплицирует

`medbiohim_start_test_attempt` (прод-функция, проверено `pg_get_functiondef`, длина 9630, а также
`database/migrations/20261216070000_question_snapshot_criteria.sql:151-175`): `question_snapshot` собирается
`jsonb_agg(...) FROM public.test_questions tq JOIN public.questions q ON q.id = tq.question_id
WHERE tq.test_id = p_test_id AND q.is_published = true AND q.archived_at IS NULL`
с `ORDER BY tq.order_index ASC, q.id ASC`. В определении нет `DISTINCT ON`, `row_number()`, `GROUP BY` —
дедупликации по тексту или ответу нет. Значит, при двух связях на одной позиции студент получает оба
вопроса (два почти одинаковых задания подряд, и оба считаются в `max_score`).

## Почему 5-группы — не дубли (не трогаем)

В `portal_mc_test:chem-archive-l4` есть две группы по 5 живых вопросов с одинаковым текстом и **разными**
ответами — это варианты одного задания с разными рядами/картинками, а не копии:

- «Укажите последовательность возрастания основных свойств аминов:» — `chem-archive:l4:31` [30] и
  `portal_mc:chem-archive-l4:II-268..271` [31..34], 5 разных `md5(answer)`;
- «Укажите ряд последовательности возрастания кислотных свойств соединений:» — `chem-archive:l4:36` [35] и
  `portal_mc:chem-archive-l4:II-323..326` [36..39], 5 разных `md5(answer)`.

Их `DELETE` не касается: в списке ровно 3 пары.

## Что делает черновик `20261224draft_unlink_dup_live_links.sql`

Файл обёрнут в `begin; … rollback;` (черновик, не применять; при применении заменить `rollback` на `commit`).
Шаги:

1. Бэкап-таблица `public._backup_test_questions_dup316_20261224 (test_id, question_id, order_index,
   backed_up_at)`: `create table if not exists` + `enable row level security` + `revoke all from anon, authenticated`;
   `insert … select` из `test_questions` ровно по 3 парам, с `not exists` (повторный прогон — 0 строк).
2. PREFLIGHT 1 — счётчики до: `pairs_now = 3`, `new_l4_live = 42`, `new_l6_live = 47`,
   `old_l4_links = 40 (live 32)`, `old_l6_links = 46 (live 46)`, `total_links_before = 15986`.
3. PREFLIGHT 2 — сверка 3 пар (6 строк): `same_text = true`, `answers_differ = true`, order_index совпадает,
   `drop_present`/`keep_present` = true.
4. PREFLIGHT 3 — у каждого удаляемого вопроса 2 связи: 1 в новом тесте, 1 в старом.
5. PREFLIGHT 4 — guard (PL/pgSQL `do`): 0 пар → `raise notice` «уже применена» и выход без изменений
   (DELETE ниже удалит 0 строк), при этом живые счётчики должны быть 40 / 46; 3 пары → проверка 42/47 и
   инварианта «текст равен, ответ различается» у всех 3 пар; любое другое число → `raise exception` до DELETE.
6. `delete from public.test_questions where (test_id, question_id) in (values …)` — ровно 3 пары; ожидаемый
   rowCount = 3 (повтор — 0).
7. POSTFLIGHT: `pairs_left = 0`, `new_l4_live = 40`, `new_l6_live = 46`, старые тесты без изменений
   (`old_l4_links = 40 / live 32`, `old_l6_links = 46 / live 46`, `old_pairs_present = 3`),
   `total_links_after = 15983`, групп с одинаковыми `(md5(lower(text)), md5(answer))` в новых тестах — 0,
   на позициях 9 / 13 / 3 остаётся по одному вопросу (близнец `portal_mc`).
8. Блок ROLLBACK в комментарии: `insert … select` из бэкап-таблицы с `on conflict (test_id, question_id) do
   nothing` (ожидается INSERT 0 3), контрольные `count` (3 / 42 / 47); запасной путь — 3 `values` вручную.

## Ожидаемые счётчики (до → после)

| что | до | после |
|---|---:|---:|
| `portal_mc_test:chem-archive-l4` живых связей | 42 | 40 |
| `portal_mc_test:chem-archive-l6` живых связей | 47 | 46 |
| `chem-archive:l4` связей (живых) | 40 (32) | 40 (32) |
| `chem-archive:l6` связей (живых) | 46 (46) | 46 (46) |
| всего `test_questions` | 15986 | 15983 |
| групп «одинаковый текст + одинаковый ответ» в новых тестах | 0* | 0 |

\* 0 уже сейчас: три пары различаются ответом, поэтому формально дедупликация «текст+ответ» их не ловит —
их ловит совпадение текста и `order_index`; после удаления остаётся один вопрос на позицию.

## Чего черновик НЕ делает

- Не трогает старые тесты `chem-archive:l4` / `l6` и их 3 связи — там эти вопросы единственные.
- Не меняет `public.questions` (ни `text`, ни `answer`, ни `is_published`, ни `archived_at`) — только слой связей.
- Не перенумеровывает `order_index` остальных связей (на 9/13/3 остаётся близнец, дыр нет).
- Не трогает 955 связей с архивными вопросами (`archived_at is not null`) — это отдельная задача
  ARCH-LINKS-APPLY по `20261224draft_unlink_archived_test_questions.sql` (pack-309).
- Не трогает группы из 5 вариантов (II-268..271 + l4:31, II-323..326 + l4:36).
- Не применён: прод-БД в рамках pack-316 не менялась (только SELECT).

## Проверка синтаксиса

`PYTHONPATH= python3.13 -c "import pglast, pathlib; …"` → 15 операторов:
`TransactionStmt, CreateStmt, AlterTableStmt, GrantStmt, InsertStmt, SelectStmt ×3, DoStmt, DeleteStmt,
SelectStmt ×5, TransactionStmt`; 412 строк, 28321 байт. `node --test test/migration-idempotency.test.mjs` —
3/3 pass (тест смотрит только файлы `2026112[01]_*.sql`, черновик 20261224 под него не попадает).
