# SELFCHECK-TEXT-CLEAN — вклеенное решение в 6 вопросах самопроверки физхимии (pack-302, волна 37)

Дата: 2026-12-23. Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`.
Источник находки: QA pack-299, `docs/QA-SELF-CHECK-LIVE-2026-12-23.md` §«Осталось» п. 6; сверка координатора 23.12.

**SQL не применялся.** Прод-БД читалась только `SELECT`-ом (`DB_URL` из `.env.local`, `sslmode=no-verify`, как
`tools/chem/check_answers_vs_book.mjs:108-121`); в отчёте секретов нет.

## 1. Что исправлено в seeds

Правка — только поле `text` у 5 вопросов; `count`, `topic`, `selfCheck`, `answer`, порядок и число вопросов не менялись.
Граница — по началу вклеенного решения; хвостовые пробелы срезаны (`rstrip`). Файлы побайтово остались CRLF, изменена ровно одна строка на вопрос (`git diff --numstat`: 1/1, 1/1, 2/2, 1/1).

| id | файл:строка | было знаков | стало знаков | отрезанный маркер (позиция) | head итога (80) |
|---|---|---|---|---|---|
| `PC1-30` | `seeds/content/portals/mc-physchem-selfcheck-1.json:216` | 11564 | 52 | `РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ` (индекс 53) | Каково практическое значение химического потенциала? |
| `PC2-15` | `seeds/content/portals/mc-physchem-selfcheck-2.json:111` | 14214 | 104 | `РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ` (105) | Какими экспериментальными методами можно определить константу химического равн |
| `PC3-30` | `seeds/content/portals/mc-physchem-selfcheck-3.json:216` | 9548 | 169 | `РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ` (170) | Каковы количественные характеристики экстракции? Как следует проводить экстрагир |
| `PC3-136` | `seeds/content/portals/mc-physchem-selfcheck-3.json:223` | 26192 | 289 | `Р е ш е н и е` (290; следом «Экстракция основана на законе распределения…») | Определите степень извлечения иода из водного раствора, содержащего в 0,5 л воды |
| `PC4-25` | `seeds/content/portals/mc-physchem-selfcheck-4.json:181` | 2571 | 123 | `РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ` (124) | Что такое электролиз? Каковы количественные законы электролиза? Что называют вых |

Итоговые тексты целиком:

- `PC1-30`: «Каково практическое значение химического потенциала?»
- `PC2-15`: «Какими экспериментальными методами можно определить константу химического равновесия? Приведите примеры.»
- `PC3-30`: «Каковы количественные характеристики экстракции? Как следует проводить экстрагирование, чтобы достигнуть полноты извлечения вещества с определённым объёмом растворителя?»
- `PC3-136`: «Определите степень извлечения иода из водного раствора, содержащего в 0,5 л воды 0,2 г иода, 15-тью см3 хлороформа: а) при однократном извлечении (однократной экстракцией) всем объемом 15 см3 хлороформа; б) при трехкратном извлечении (трехкратной экстракцией) порциями по 5 см3 хлороформа.»
- `PC4-25`: «Что такое электролиз? Каковы количественные законы электролиза? Что называют выходом по току, какие факторы на него влияют?»

У `PC3-136` маркера «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ» нет вовсе (`find` = −1): решение начинается разреженным «Р е ш е н и е»
на позиции 290, сразу после «…порциями по 5 см3 хлороформа.». Условие (пункты «а)… б)…») сохранено полностью.

## 2. Сверка seeds ↔ прод-БД (только SELECT)

Длины и `md5(text)` 6 строк в `public.questions` совпали 1:1 с текстом seeds **до** правки (из `git show HEAD:…`),
т.е. в БД лежит ровно тот же вклеенный текст, и guard `length(text) = <старая длина>` попадает в нужные строки.

| source_key | id (uuid) | len | md5(text) = md5 старой seeds |
|---|---|---|---|
| `portal_mc:physchem-selfcheck-1:PC1-30` | `f0332fc1-0f1f-46d2-957a-952c54a5c5b7` | 11564 | `576db66cc982e661ad5fa6c1ebd0f6e9` |
| `portal_mc:physchem-selfcheck-2:PC2-15` | `5c8b477f-b930-4f38-b957-9c70bebca27f` | 14214 | `cb3ff7fd6acef1032c0958c74e59a2b3` |
| `portal_mc:physchem-selfcheck-3:PC3-30` | `1f57fa60-4756-4667-9d7c-c673382deaf7` | 9548 | `b37b6623aee74492813d176fe712f3bc` |
| `portal_mc:physchem-selfcheck-3:PC3-136` | `8def7292-7ac5-40a3-8df2-6c1e05367ecf` | 26192 | `40aaae6644c450297babd1435cb71b71` |
| `portal_mc:physchem-selfcheck-4:PC4-25` | `f15bb85c-2f9a-4ec3-a65c-c39dce6ec775` | 2571 | `fb277eb8e00fbbe8e19687a916504ff3` |
| `portal_mc:physchem-selfcheck-4:PC4-6#2` | `4883dab0-edce-4245-a2e6-d2bce56684d5` | 18509 | `d737ee36561c6f705e8b170f77fd3816` |

Все 6: `answer_status = 'self_check'`, `is_published = true`, `archived_at is null`, `created_at` 2026-12-15T10:30–10:32Z.

Строки банков (всего / опубликовано): 1 — 30/30, 2 — 15/15, 3 — 31/31, 4 — 26/26, 5 — 39/39. Вопросов с `length(text) > 1000`
во всех пяти банках ровно 6 — это и есть список ниже.

### `PC4-6#2` — строка-артефакт

- В БД банка 4 — **26 строк**, из них две с префиксом `PC4-6`:
  - `portal_mc:physchem-selfcheck-4:PC4-6` (`43257fc1-8726-450e-80d3-8cf64caa6c11`, 258 знаков) — нормальный вопрос, **не трогаем**;
  - `portal_mc:physchem-selfcheck-4:PC4-6#2` (`4883dab0-edce-4245-a2e6-d2bce56684d5`, 18509 знаков, md5 `d737ee36…`) — сплошной кусок решения («96 4 4 … Для остальных концентраций (табл. 18)…»). Вопросом не является.
- **Источник артефакта найден в seeds:** в `seeds/content/portals/mc-physchem-selfcheck-4.json` запись `PC4-6` встречается **дважды** — индекс 5 (258 знаков, вопрос) и индекс 25 (18509 знаков, решение; `id` на строке 185, `text` на строке 188), md5 совпадает с БД (`d737ee36561c6f705e8b170f77fd3816`). Именно дубль id даёт суффикс `#2` при импорте (`tools/content/import_mc_tests.mjs:179`: `const qid = seen > 1 ? \`${rawQid}#${seen}\` : rawQid`). Обратная проверка: `count = 26`, `len(questions) = 26`, дубль один — `PC4-6`.
- Связи в БД: `test_questions` — **1** ссылка (тест `fcea1b5e-c0ff-4343-9e36-4eb8f95679a7` «Физическая химия · Самопроверка 4 — ЭЛЕКТРОХИМИЯ»); `test_answers`, `agent_runs`, `ai_events`, `case_questions`, `content_work_items`, `question_comments`, `question_reports`, `study_agent_items`, `test_preparation_results`, `user_question_hints`, `user_question_states` — по 0; в `colloquium_attempts`, `colloquium_drawings`, `training_answers` колонка `question_id` не uuid (integer/text) — запрос по uuid не проходит, отмечено как «не проверено».
- Кандидаты в SQL: `is_published = false` одной строкой достаточно — банк самопроверки отбрасывает вопросы с `is_published <> true` OR `archived_at is not null` (`workers/api/src/routes/tests/03-banks.ts:65,208`). В черновике добавлен и `archived_at = now()` — по конвенции архивации (`20261222draft_chem_u080b_unpublish.sql:22,24`; `20261223draft_chem_u080b`-применение: `archived_at` + `is_published=false`).

## 3. Проверка остальных 135 вопросов пяти банков

Скрипт: `len(text) > 2000` или маркеры `РЕШЕНИЕ`, `Р е ш е н и е`, `Т а б л и ц а`, `Таблица`, `Пример 1.1`.
Найдено: только 6 строк из §1–2 (5 текстов + дубль `PC4-6` в seeds и `PC4-6#2` в БД). Прочих вклеенных решений в банках 1–5 нет.

## 4. Черновик миграции

`database/migrations/20261223draft_selfcheck_text_cleanup.sql` — **не применён**.

- `begin;` … `rollback;` (11 операторов: TransactionStmt, Select PREFLIGHT, 5×UpdateStmt, UpdateStmt PC4-6#2, 2×Select POSTFLIGHT, TransactionStmt).
- Тексты в `update` сгенерированы скриптом из отредактированного JSON (`$q$…$q$`, маркеров `$q$` в текстах нет).
- Guard: `id = '…'::uuid and source_key = '…' and length(text) = <старая длина>`; для `PC4-6#2` дополнительно `is_published and archived_at is null`. Повторный прогон даёт 0 строк.
- PREFLIGHT: `with expected(source_key, len_old)` + `left join` → ожидается 6 строк, `len_matches = true` у всех.
- POSTFLIGHT: `with expected(source_key, len_new, md5_new)` → `len_ok`, `md5_ok`, `is_published`, `archived`; плюс сводка по банкам (после применения: банк 4 — 26 всего / 25 published / 1 archived).
- Заголовок: что, откуда, почему (QA pack-299 п. 6; координатор 23.12), rollback-инструкция.

Проверка синтаксиса (без подключения к БД), `python3.13 …/validate_sql.py`:

```
pglast statements: 11
  1. TransactionStmt   2. SelectStmt   3. UpdateStmt   4. UpdateStmt   5. UpdateStmt
  6. UpdateStmt        7. UpdateStmt   8. UpdateStmt   9. SelectStmt  10. SelectStmt  11. TransactionStmt
pglast version: v8.9
begin; count: 1
rollback; count: 1
commit present: False
$q$ count: 13        (10 в 5 update + 3 в комментарии)
update count: 6
guard length count: 6
last statement: rollback;
OK
```

## 5. Вывод команд проверки

```
$ python3 …/pack-302/verify_seeds.py
--- bank 1: count=30 len(questions)=30 expected=30 ok=True    вопросы с len>1000 или маркерами решения: []
    PC1-30: len=52 head='Каково практическое значение химического потенциала?'
--- bank 2: count=15 len(questions)=15 expected=15 ok=True    ...
    PC2-15: len=104 head='Какими экспериментальными методами можно определить константу химического равнов'
--- bank 3: count=31 len(questions)=31 expected=31 ok=True    ...
    PC3-30: len=169 head='Каковы количественные характеристики экстракции? Как следует проводить экстрагир'
    PC3-136: len=289 head='Определите степень извлечения иода из водного раствора, содержащего в 0,5 л воды'
--- bank 4: count=26 len(questions)=26 expected=26 ok=True
    вопросы с len>1000 или маркерами решения: [('PC4-6', 18509, ['Р е ш е н и е', 'Т а б л и ц а'])]
    PC4-25: len=123 head='Что такое электролиз? Каковы количественные законы электролиза? Что называют вых'
    ДУБЛИ id: ['PC4-6'] позиции: [5, 25]
--- bank 5: count=39 len(questions)=39 expected=39 ok=True    вопросы с len>1000 или маркерами решения: []
```

```
$ node --test test/architecture-fitness.test.mjs   → tests 6, pass 6, fail 0
$ node --test test/portal-content.test.mjs        → tests 11, pass 11, fail 0
$ node --test test/content-static-gate.test.mjs test/content-mirror-key.test.mjs → tests 13, pass 13, fail 0
```

`git diff --numstat` (только 4 seeds-файла): `1/1, 1/1, 2/2, 1/1`.

## 6. Осталось / на решение координатора

1. **Применить** `database/migrations/20261223draft_selfcheck_text_cleanup.sql` (заменить `rollback;` на `commit;`), сверить PREFLIGHT/POSTFLIGHT. SQL не применялся.
2. **Дубль `PC4-6` в seeds** (`seeds/content/portals/mc-physchem-selfcheck-4.json:185-190`, индекс 25, 18509 знаков): не удалён — вне разрешённой правки («только `text` у перечисленных id»), и удаление меняет счётчик банка 26→25 (сейчас `count`/длина согласованы). Пока запись остаётся в seeds, повторный импорт снова создаст `PC4-6#2` (или перезапишет заархивированную строку). Нужно решение: удалить дубль, поставить `count: 25` и перегенерировать/удалить строку в БД.
3. **Попутно (чужой файл):** `seeds/content/knowledge/chemistry/portal-3.json` — чанки 247, 272, 314, 372 (`qa:chemistry/mc-physchem-selfcheck-{1,2,3,4}:PC{1-30,2-15,3-30,4-25}`) содержат «Вопрос для самопроверки: … РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ …» (1012–1192 знака каждый, 4 из 591). Это поисковый корпус тьютора; после обрезки seeds его надо перестроить отдельно. Файл не мой — не трогал.
4. `seeds/content/portals/ticket-banks/organic_chemistry.json` проверен — чистый (`items[34]` = тот же вопрос без решения).

## 7. Файлы

- изменены: `seeds/content/portals/mc-physchem-selfcheck-1.json:216`, `-2.json:111`, `-3.json:216,223`, `-4.json:181`;
- создан: `database/migrations/20261223draft_selfcheck_text_cleanup.sql` (157 строк, не применён);
- создан: `docs/SELFCHECK-TEXT-CLEAN-2026-12-23.md` (этот файл);
- временные скрипты: `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack-302/`
  (`edit_seeds.py`, `verify_seeds.py`, `gen_sql.py`, `validate_sql.py`, `db_read.mjs`, `db_read2.mjs`, `db_md5.mjs`, `dump_artifact.mjs`, `edit_report.json`, `artifact_row.json`, `*.out.txt`).

---

## Применение (координатор, 23.12.2026 ~23:20 RTZ+10)

- PREFLIGHT по прод-БД прошёл: 6 строк, `len_matches = true` у всех, `is_published = true`, `archived_at is null`.
- Файл `database/migrations/20261223draft_selfcheck_text_cleanup.sql` применён: `rollback;` → `commit;`, тот же текст через `pg` (`DB_URL` из `.env.local`, `sslmode=no-verify`).
- POSTFLIGHT: `len_ok = true` и `md5_ok = true` у 6 из 6; PC1-30 52, PC2-15 104, PC3-30 169, PC3-136 289, PC4-25 123, `PC4-6#2` — `is_published = false`, `archived_at is not null`.
- Прод-БД после: банки `physchem-selfcheck-1..5` — 30/15/31/26 (опубликовано 25, архив 1)/39; max длина текста в банках 1–3, 5 — 213–330 знаков (было до 26192).
- Seeds: дубль `PC4-6` (вторая запись, 18509 знаков решения) из `mc-physchem-selfcheck-4.json` удалён координатором, `count` 26→25 — иначе повторный импорт снова дал бы `PC4-6#2`; `test/portal-content.test.mjs` 11/11 после правки.
