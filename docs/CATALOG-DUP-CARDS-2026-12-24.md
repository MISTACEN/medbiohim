# CATALOG-DUP-CARDS — дубли карточек каталога `chem-archive:*` ↔ `portal_mc_test:chem-archive-*` (pack-317, волна 42, 24.12.2026)

Проверено на прод-БД (только SELECT; `DB_URL` из `.env.local`, `ssl: { rejectUnauthorized: false }`,
`sslmode=` вырезан; скрипт: `cache/scratch/wave42-317/catalog-dup-check.js`,
результат — `catalog-dup-result.json`). Код: `catalog-dedupe.ts` (ветка main).

## Что показала сверка (не «по брифу», а по БД и коду каталога)

- Живых опубликованных тестов: **248**, связей `test_questions` с живыми вопросами: **14 632**.
- Пар с одинаковым `title` — **23**, не 24: legacy `chem-archive:<X>` — 23 (все живые, созданы 30.11),
  близнецов `portal_mc_test:chem-archive-<X>` — 23 (созданы 15.12); все 46 — один предмет
  `67f64120-ceac-45bf-a0cf-55d07b5379cc`. Строк `chem-archive:%` вне этих 23 нет (не живых — 0),
  живых тестов с названием «Архив заданий…» вне этих двух семейств нет.
- Каталог (`catalog-snapshot.ts:51-53`) берёт только `is_published` и `archived_at is null`, а связи
  (`catalog-snapshot.ts:79-83`) — только с `questions.is_published` и `archived_at is null`. Поэтому
  дедуп считает не по всем `test_questions`, а по **fingerprint живых вопросов**
  (`testQuestionFingerprint`, `shared.ts:36-58`).
- Числа брифа (l4 nOld 40 / 67.5%, l14 46 / 87.0% и т.д.) — это **все** связи `test_questions`,
  включая архивные/неопубликованные вопросы: у legacy их 1322 на 23+23 теста. В каталог эти вопросы
  не попадают: у `l4` живых 32 из 40, у `l8` 18 из 22, у `l14` 44 из 46, у `geterotsikly` 23 из 25.
  Итоговые проценты пересечения живых наборов — в таблице ниже.

## Как работает скрытие сейчас (до правки)

`01-catalog.ts:63` → `findDuplicateTests(items, questionSets)`; в ответе `duplicate_of`, а фронт
(`src/components/tests/TestsHub.tsx:148`) рисует только тесты без `duplicateOf`. Правило 90%:
тест-«копия» — тот, у которого ≥90% его вопросов входят в уже оставленный более крупный (не более
чем на 30%) банк (`catalog-dedupe.ts:73-78`). Порядок обхода — по убыванию размера набора, при
равном размере — порядок `items` (стабильная сортировка), а `items` идут по `order_index asc`
(`catalog-snapshot.ts:56-58`): у legacy `order_index` 91–113, у новых 505–527, значит при равном
размере первым остаётся **старый**.

Воспроизведение на выгрузке (23 пары, `%` = ∩ / меньший набор — ровно то, что проверяет правило):

| title (без «Архив заданий · ») | legacy source_key | новый source_key | n_old | n_new | ∩ | % | каталог ДО | каталог ПОСЛЕ A |
|---|---|---|---:|---:|---:|---:|---|---|
| Занятие 4. Кислотные и основные свойства | chem-archive:l4 | portal_mc_test:chem-archive-l4 | 32 | 42 | 27 | 84.4 | **две карточки** | старая скрыта → новая |
| Занятие 10. Галогенпроизводные | chem-archive:l10 | portal_mc_test:chem-archive-l10 | 8 | 8 | 7 | 87.5 | **две карточки** | старая скрыта → новая |
| Занятие 14. Альдегиды и кетоны | chem-archive:l14 | portal_mc_test:chem-archive-l14 | 44 | 46 | 40 | 90.9 | видна новая (старая скрыта) | старая скрыта → новая |
| Гетероциклы | chem-archive:t-geterotsikly | portal_mc_test:chem-archive-t-geterotsikly | 23 | 25 | 21 | 91.3 | видна новая (старая скрыта) | старая скрыта → новая |
| Занятие 6. Спектральные методы | chem-archive:l6 | portal_mc_test:chem-archive-l6 | 46 | 47 | 45 | 97.8 | видна новая (старая скрыта) | старая скрыта → новая |
| Занятие 1. Классификация, номенклатура и изомерия | chem-archive:l1 | portal_mc_test:chem-archive-l1 | 67 | 68 | 67 | 100 | видна новая (старая скрыта) | старая скрыта → новая |
| Занятие 11. Спирты, фенолы, простые эфиры | chem-archive:l11 | portal_mc_test:chem-archive-l11 | 19 | 19 | 19 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Занятие 15. Карбоновые кислоты и их производные | chem-archive:l15 | portal_mc_test:chem-archive-l15 | 42 | 42 | 42 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Занятие 2. Пространственная изомерия | chem-archive:l2 | portal_mc_test:chem-archive-l2 | 36 | 36 | 36 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Занятие 3. Химическая связь и электронные эффекты | chem-archive:l3 | portal_mc_test:chem-archive-l3 | 27 | 27 | 27 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Занятие 7. Углеводороды | chem-archive:l7 | portal_mc_test:chem-archive-l7 | 29 | 30 | 29 | 100 | видна новая (старая скрыта) | старая скрыта → новая |
| Занятие 8. Арены | chem-archive:l8 | portal_mc_test:chem-archive-l8 | 18 | 22 | 18 | 100 | видна новая (старая скрыта) | старая скрыта → новая |
| Алкалоиды | chem-archive:t-alkaloidy | portal_mc_test:chem-archive-t-alkaloidy | 16 | 17 | 16 | 100 | видна новая (старая скрыта) | старая скрыта → новая |
| Амины и азокрасители | chem-archive:t-aminy-i-azokrasiteli | portal_mc_test:chem-archive-t-aminy-i-azokrasiteli | 62 | 61 | 61 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Дикарбоновые кислоты | chem-archive:t-dikarbonovye-kisloty | portal_mc_test:chem-archive-t-dikarbonovye-kisloty | 9 | 9 | 9 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Качественные реакции | chem-archive:t-kachestvennye-reaktsii | portal_mc_test:chem-archive-t-kachestvennye-reaktsii | 7 | 7 | 7 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Липиды | chem-archive:t-lipidy | portal_mc_test:chem-archive-t-lipidy | 20 | 20 | 20 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Нуклеиновые кислоты и нуклеотиды | chem-archive:t-nukleinovye-kisloty-i-nukleotidy | portal_mc_test:chem-archive-t-nukleinovye-kisloty-i-nukleotidy | 29 | 29 | 29 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Прочие разделы | chem-archive:t-prochie-razdely | portal_mc_test:chem-archive-t-prochie-razdely | 28 | 28 | 28 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Синтез лекарственных веществ | chem-archive:t-sintez-lekarstvennyh-veschestv | portal_mc_test:chem-archive-t-sintez-lekarstvennyh-veschestv | 16 | 16 | 16 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Стероиды | chem-archive:t-steroidy | portal_mc_test:chem-archive-t-steroidy | 27 | 27 | 27 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Терпены и терпеноиды | chem-archive:t-terpeny-i-terpenoidy | portal_mc_test:chem-archive-t-terpeny-i-terpenoidy | 21 | 21 | 21 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |
| Углеводы | chem-archive:t-uglevody | portal_mc_test:chem-archive-t-uglevody | 15 | 15 | 15 | 100 | видна СТАРАЯ (новая скрыта) | старая скрыта → новая |

Итог ДО правки: **2 пары с двумя карточками** (l4 84.4%, l10 87.5% — пересечение живых наборов
ниже 90%, правило не срабатывает), у **7 пар** видна новая карточка, у **14 пар** — **видна старая
карточка, а новая скрыта** (равный размер + меньший `order_index` у legacy). Внутри предмета
(`GET /tests?subject_slug=…`) результат тот же; назначений (`test_assignments`) на эти 46 тестов нет,
поэтому гейт `visibleTestIds` картину не меняет.

## Следы студентов у legacy-тестов (цена архивации, только SELECT)

| что | сколько | где |
|---|---:|---|
| `test_attempts` по legacy | **4** | все — `chem-archive:l1` (`5b49b297-87ba-41bc-9e11-a6ad8f29729a`), один user, 2026-12-06 03:28:45…05:13:34 UTC, все `submitted`, score 0/68 |
| `test_assignments` по legacy | 0 | ни один legacy-тест не назначался |
| `test_preparation_results` | 17 | l2 — 6, t-dikarbonovye-kisloty — 6, t-uglevody/l11/l3/t-nukleinovye…/t-terpeny… — по 1 |
| `test_preparation_sessions` | 10 | l2 — 3, l11/l14/t-terpeny…/t-dikarbonovye…/l3/t-nukleinovye…/t-uglevody — по 1 |

У близнецов `portal_mc_test:chem-archive-*` попыток нет (0 по всем 23).

## Решение A (код, безопасно) — реализовано в этом pack-317

- `workers/api/src/routes/tests/catalog-dedupe.ts:27-43` — `legacyChemArchiveTwins(items)`: для каждого
  `chem-archive:<X>` в `items` ищет `portal_mc_test:chem-archive-<X>` в тех же `items` (сравнение по
  `source_key`, суффикс <X> должен совпасть; без близнеца старая карточка остаётся).
- `catalog-dedupe.ts:54-58` — найденные legacy-копии сразу получают `duplicateOf → newId` и не
  попадают в обход правила 90% (не входят в `kept`, поэтому не могут «спрятать» новую карточку).
  Правило 90% и исключение `phys_sub:`/`phys_full:` не изменены (`:59-80`).
- Тест: `workers/api/test/catalog-dedupe-legacy.test.js` (7 кейсов: старая скрыта/новая видна;
  старая крупнее новой — новая не скрывается; без близнеца старая остаётся; другой суффикс не
  скрывает; legacy без вопросов всё равно скрыт; физиология не затронута; правило 90% для не-chem
  работает). До правки тест падал (4 из 7 fail), после — 7/7 pass.
- Проверка на выгрузке прод-БД с реальной функцией (`verify-after-fix.mjs`):
  `pairs=23 oldHiddenNewShown=23 oldShownNewHidden=0 bothVisible=0 bothHidden=0 totalDuplicateIds=29`
  (было 27 = 21 chem + 6 прочих; стало 29 = 23 chem + 6 прочих — прочие не затронуты).
- Откат — реверс коммита; данные не трогаются.

## Решение B (данные, нужно слово владельца) — черновик, НЕ применять

`database/migrations/20261224draft_archive_legacy_chem_tests.sql`: бэкап-таблица
`_backup_tests_legacy_chem_317` (полный снимок 23 строк), preflight (числа + сверка 23 id/ключей +
наличие близнеца), guard (23 или 0, иначе `raise exception`), `update tests set is_published=false,
archived_at=now()` для 23 legacy (ожидается UPDATE 23, повтор — 0), postflight (legacy_live = 0,
twins_live = 23, попытки 4 и подготовка 17/10 на месте, связи 1322 не тронуты), `rollback;` и
инструкция отката из бэкапа. Строки не удаляются — попытки и подготовка остаются читаемыми.
Минус: legacy-тест перестаёт открываться (он и так скрыт кодом A); ценность B — гигиена данных,
чтобы старые копии не всплыли при откате кода или другом фильтре каталога.

## Что рекомендуется

A — сейчас (сделано, обратимо, закрывает и 2 видимых дубля, и 14 пар с «неправильной» карточкой).
B — отдельным решением владельца, после ревью черновика; цена — 4 попытки и 27 строк подготовки по
старым id остаются в истории.

## Проверки (вывод)

- `cd workers/api && node --test test/catalog-dedupe-legacy.test.js` → `ℹ tests 7 / pass 7 / fail 0`.
- `cd workers/api && npx tsc --noEmit` → exit 0 (без вывода).
- `node --test test/endpoints-registry.test.mjs` (корень) → `tests 4 / pass 4 / fail 0`.
- `node --test test/architecture-fitness.test.mjs` (корень) → `tests 6 / pass 6 / fail 0`.
- Воспроизведение/проверка на БД (только SELECT): `wave42-317/catalog-dup-check.js`, `verify-after-fix.mjs`; PREFLIGHT 1/2 черновика прогнаны вживую:
  `legacy_live 23, twins_live 23, legacy_not_live 0, attempts 4, prep 17/10, assignments 0`; сверка 23 строк — `allOk true`. DML/guard/rollback не выполнялись.
