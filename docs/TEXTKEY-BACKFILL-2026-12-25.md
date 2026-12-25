# TEXTKEY-BACKFILL — формула `text_key` и черновик бэкфила 63 живых вопросов (pack-341)

- **Дата:** 25.12.2026, волна 48, pack-341.
- **Репозиторий:** `medbiohim-main`, ветка `main`, общая копия дерева (рядом — чужие незакоммиченные правки; не трогались).
- **Инструменты:** `file` + `terminal` (`python3.13`, `pglast` v8.9, `git`).
- **Файлы этого пака (только они):** этот отчёт + черновик `database/migrations/20261225draft_backfill_text_key.sql`.
- **Прод-БД не менялась.** Код, `seeds/`, чужие миграции и документы — не трогались; `git commit/push`, `checkout/reset/clean` не запускались.
- **Вход:** `docs/DUP-IN-TEST-Q-2026-12-25.md` (§6.3, `:37`), замер координатора по прод-БД 25.12 (63 живых `text_key is null`, из них 54 `portal_mc:chem-book-%`) и данные репозитория (`seeds/content/portals/*.json`, снимки БД в `scratch/`).

## 1. Итог

- Формула `text_key` в репозитории одна: `public.medbiohim_question_text_key(text)` — `database/migrations/20261219230100_question_text_key.sql:18-35` (NFKC → регистр через `translate` → `ё→е` → `regexp_replace(..., '[^0-9a-zа-я]', '', 'g')`), 1:1 с `questionTextKey` (`src/shared/questions/question-key.ts:16-23`) и с `KEY_EXPR` в `tools/questions/backfill_text_key.mjs:30-40`. `text_key` — нормализованный **текст**, не хэш; `md5(text_key)` — только в индексе (`:47-48`).
- Формула воспроизведена в Python 1:1 к SQL-функции и сверена: **12/12** кейсов теста `question-key.test.ts:11-40` и **9788/9788** реальных строк снимка БД `scratch/cycle33/questions-all.json` (плюс 9772/9772 в `scratch/pack-258/db-questions.json`) — хранимый `text_key` совпал с расчётом у всех, расхождений **0** (§4).
- **Кандидатный список 63** найден в репозитории: это ровно 63 «ok»-вопроса из `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md:52-66,69-146` (54 chem-book + 6 organic + 2 chem-archive-l4 + 1 chem-archive-l6 = 63; chem-book 54 = 14+11+11+11+7) — арифметика совпала с замером координатора 63/54. Список — гипотеза по документам, не по прод-БД: сверочный SELECT — §5.2.
- **11 вопросов §6.3** (5 «ложных» групп) — в списке, их ключи посчитаны: все 11 ключей разные (§5.1), т. е. `md5(NULL)`-склейка после бэкфила исчезает сама.
- Черновик `database/migrations/20261225draft_backfill_text_key.sql`: `begin; … rollback;` (шапка «ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ»), бэкап `public._backup_textkey_341` (RLS + revoke), PREFLIGHT 1–4, guard 63|0 (`raise exception` до UPDATE), UPDATE по id из бэкапа и `text_key is null`, POSTFLIGHT 1–4 (новые дубли — `warning`, не `exception`), ROLLBACK в комментариях. **18 операторов, `pglast` 8.9 парсит все 18** (§6, §9).
- ⚠️ **Прогноз-предупреждение:** по снимку 22.12 (`scratch/cycle33/questions-all.json`, 7750 живых строк) после бэкфила возможно появление **до 7 групп** дублей по `(md5(text_key), btrim(answer), media)` среди живых — 8 пар «бэкфилл ↔ уже живая строка» (§7). Это не ошибка формулы, а пересечение нового сборника с уже залитыми `dvgmu-2016-p1-3.*`/`chem-part1-*`; поэтому в SQL это `warning`, а не `exception`. Координатору — сверить на прод-БД (§8).

## 2. Формула `text_key` (дословно, `file:line`)

`database/migrations/20261219230100_question_text_key.sql:18-35` (миграция применена — `docs/MIGRATION-LEDGER-2026-12-20.md:171`):

```sql
create or replace function public.medbiohim_question_text_key(t text)
returns text
language sql
immutable
parallel safe
as $$
  select regexp_replace(
    replace(
      translate(
        normalize(coalesce(t, ''), NFKC),
        'ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ',
        'abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюя'
      ),
      'ё', 'е'
    ),
    '[^0-9a-zа-я]', '', 'g'
  );
$$;
```

Шаги: **NFKC** → нижний регистр только латиницы A–Z и кириллицы А–ЯЁ (`translate`, чтобы не зависеть от локали/коллации) → **ё→е** → удалить всё, кроме `[0-9a-zа-я]`. Следствия, важные для 63 строк:

- `NFKC`: подстрочные/надстрочные цифры и буквы сворачиваются (`Sₑ` → `se`, `POCl₃` → `pocl3`, `H₂SO₄` → `h2so4`);
- HTML **не** снимается: `A<sub>E</sub>` в тексте даёт `asubesub` (пример из снимка: `dvgmu-2017-p2:168` «…в реакциях S<sub>E</sub>» → `…вреакцияхssubesub`);
- греческие буквы и любые знаки вне `[0-9a-zа-я]` выбрасываются (`γ-пиколин` и `β-пиколин` дают **один** ключ — см. §7).

Где ещё закреплена та же формула:

| место | что |
|---|---|
| `src/shared/questions/question-key.ts:16-23` | `questionTextKey` — тот же алгоритм на JS |
| `src/shared/questions/__tests__/question-key.test.ts:5-40` | паритет (10 кейсов `it.each` + регистр/ё + идемпотентность + пустой текст); в шапке — «сверено запросом к БД, см. отчёт pack-43» |
| `tools/questions/backfill_text_key.mjs:29-40` | `KEY_EXPR` — то же выражение для `q.text` (dry-run и `--apply`, `:187-188`) |
| `database/migrations/20261222draft_chem_b277b_add.sql:101` | вставка вопросов сразу с `public.medbiohim_question_text_key(b.text)` |
| `database/migrations/20261219230100_question_text_key.sql:40-42` | бэкфил 19.12: `update public.questions set text_key = ... where text_key is null` |
| `database/migrations/20261219230100_question_text_key.sql:47-48` | индекс `questions_subject_text_key_idx on (subject_id, (md5(text_key)))` — длинный ключ не влезает в btree (там же `:44-46`: «index row requires 11112 bytes») |

Триггера/дефолта/генерируемой колонки на `text_key` нет: `grep text_key database/migrations/*.sql | grep -i 'trigger\|generated\|default\|always as'` — пусто; колонка добавлена как обычный `text` (`:16`).

## 3. Откуда взялись 63 NULL (механизм по репозиторию)

1. Колонка и функция появились 19.12.2026 (`20261219230100`), бэкфил тогда прошёл по всем существовавшим строкам.
2. Импортёры пишут вопросы **без** `text_key` (общего триггера нет):
   - `tools/content/import_mc_tests.mjs:254-259` — `insert into public.questions (subject_id, type, text, answer, options, explanation, media, is_published, source, source_key, answer_status)` — `text_key` не передаётся; именно он льёт `seeds/content/portals/mc-*.json` (`:58`, файлы `mc-*.json`) и даёт `source_key = 'portal_mc:<fileId>:<qid>'` (`:192`), т. е. `portal_mc:chem-book-%`;
   - `tools/chem/import_archive_db.mjs:230-231` — то же;
   - `tools/chem/add_missing_from_methodichka.py:105-107` — то же;
   - `tools/chem/apply_methodichki_gaps.mjs:151-154` — то же;
   - `tools/content/add_missing_chem.py:120-122` — то же;
   - `tools/portals/import_questions_to_supabase.mjs:92`, `tools/portals/import_ticks_to_supabase.mjs:104` — то же.
3. Сборник ДВГМУ дозаливали после бэкфила: проверка ответов 71 нового вопроса — `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md` (дата 24.12), заливка через `import_mc_tests` 23–24.12 (`docs/CHEM-BOOK-SEEDS-312-2026-12-23.md`, `docs/CHEM-BOOK-312-BADANS-2026-12-24.md`), правка `20261224draft_chem_book312_fix_42_47.sql`. В снимке БД `scratch/cycle33/questions-all.json` (созданные до 2026-12-22) `portal_mc:chem-book-*` всего 34 строки, и ни одной из 11 §6.3 там нет — т. е. эти строки появились после 22.12, уже после бэкфила 19.12.

Вывод (подтверждается координатором, см. §8): 63 NULL = строки, вставленные импортёрами 23–24.12.2026 без `text_key`. Лечение — дозаполнить ключ (этот черновик), а не удалять связи (это `pack-332`).

## 4. Воспроизводимый расчёт (проверка формулы)

**Реплика SQL-функции на Python** (в точности `translate`+`replace`+`regexp_replace`):

```python
import unicodedata, re
UP='ABCDEFGHIJKLMNOPQRSTUVWXYZАБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯ'
LO='abcdefghijklmnopqrstuvwxyzабвгдеёжзийклмнопрстуфхцчшщъыьэюя'
def sql_key(t):
    s = unicodedata.normalize('NFKC', t or '').translate(str.maketrans(UP, LO)).replace('ё','е')
    return re.sub(r'[^0-9a-zа-я]', '', s)
```

1) **Паритет с тестом** `src/shared/questions/__tests__/question-key.test.ts:11-40`: 10 кейсов `it.each` (`:12-21`) + `Транспорт O₂ и CO₂ через мембрану!` (`:32-34`, ожидание `транспортo2иco2черезмембрану`) + пустой `"   ...  "` (`:39`) → **12/12** совпало (примеры: `"  Ёмкость, МЕМБРАНЫ! "` → `емкостьмембраны`; `"H₂SO₄"` → `h2so4`; `"ＡＢＣ １２３"` → `abc123`; `"   ...  "` → `""`).

2) **Паритет с реальной БД** (заведомо заполненные строки): снимок `scratch/cycle33/questions-all.json` — 9788 строк, `created_at` до 2026-12-22, `text_key` непустой у всех 9788; сравнение `stored text_key == sql_key(text)` → **9788/9788**, расхождений **0**. Второй снимок `scratch/pack-258/db-questions.json` — 9772 строки, тоже 0 расхождений. То есть формула воспроизводит хранимые значения байт-в-байт.

3) **Три примера расчёта** (из того же снимка; `md5` — то, что стоит в индексе `questions_subject_text_key_idx`):

| source_key | text | хранимый `text_key` (= расчёт) | md5(`text_key`) |
|---|---|---|---|
| `portal_mc:physiology-physio-respiration:pr20` | «Объём вентиляции при физической нагрузке увеличивается главным образом за счёт:» | `объемвентиляцииприфизическойнагрузкеувеличиваетсяглавнымобразомзасчет` (69) | `aca0fea0d9f85f8e04f5e8561a594900` |
| `chem-archive:l8:4` | «Укажите ряд возрастания активности соединений в реакциях Sₑ:» | `укажитерядвозрастанияактивностисоединенийвреакцияхse` (52) | `23fa6a89fade03028408d4a93a31a61a` |
| `dvgmu-2016-p1-3.3:25` | «Заместитель, являющийся ориентантом I рода в ароматических соединениях» | `заместительявляющийсяориентантомiродавароматическихсоединениях` (62) | `91c62615e913a6730e19a1a3e5278909` |

(Первый пример показывает `ё→е` и удаление `:`/пробелов; второй — NFKC-сворачивание `ₑ→e` и регистр; третий — римскую `I` и запятую.)

Расчёт для 63 кандидатов (по текстам seeds) — в таблице §5.1: `md5` = `md5(public.medbiohim_question_text_key(text))`; на прод-БД координатор сверяет тем же `md5(...)` до применения.

## 5. 63 вопроса: список

### 5.1. 11 из §6.3 (5 «ложных» групп) — посчитаны по seeds

| source_key | ответ (эталон) | длина ключа | md5(ключ) | ключ (нормализованный текст) |
|---|---|---:|---|---|
| `portal_mc:chem-book-3-4:B34-33` | `A<sub>E</sub>` | 48 | `6fc2a7f4d615bd745a19cc053a637698` | `реакциягалоидированияалкеновпротекаетпомеханизму` |
| `portal_mc:chem-book-3-4:B34-34` | `A<sub>E</sub>` | 57 | `6a80b020933a80a136b17c310fef8a54` | `реакциягидрогалогенированияалкадиеновпротекаетпомеханизму` |
| `portal_mc:chem-book-3-10:30` | `213` | 94 | `3019c46a0acba4e87c02993efeaa42ad` | `укажитерядпоследовательностивозрастаниякислотныхсвойствсоединений1фенол2этанол3молочнаякислота` |
| `portal_mc:chem-book-3-10:33` | `213` | 122 | `48e4b8f665c5029c966852f2c444a89c` | `укажитерядпоследовательностивозрастаниякислотныхсвойствсоединений1бензойнаякислота2пметоксибензойная3пхлорбензойнаякислота` |
| `portal_mc:chem-book-3-11:39` | `Пиррол` | 52 | `df46a158bf34831250fb0c1419e854cc` | `названиегетероциклалежащеговосновеаминокислотыпролин` |
| `portal_mc:chem-book-3-11:40` | `Пиррол` | 55 | `3b6f1c23479fdff7e8817d3b3746c3ac` | `названиегетероциклалежащеговосновеаминокислотытриптофан` |
| `portal_mc:chem-book-3-12:21` | `лактим-лактамная` | 66 | `c4fd9933d14f2255ba309575c3b56234` | `названиетаутомериихарактернойдлятимина24дигидрокси5метилпиримидина` |
| `portal_mc:chem-book-3-12:22` | `лактим-лактамная` | 61 | `23f908f3539297bc231f7b40606fc075` | `названиетаутомериихарактернойдляурацила24дигидроксипиримидина` |
| `portal_mc:chem-book-3-12:23` | `лактим-лактамная` | 59 | `deaa8668fe1da3a5055d2693945f05d7` | `названиетаутомериихарактернойдля55диэтилбарбитуровойкислоты` |
| `portal_mc:chem-book-3-13:48` | `1,2,3,4` | 218 | `35c9dd66cbd2eced594742ca66a6fb1a` | `приведенныесвойствасогласуютсясосвойствамипапаверина1реакцииseпротекаютпобензольномукольцу…` (полностью — 218 знаков) |
| `portal_mc:chem-book-3-13:51` | `1,2,3,4` | 102 | `2bbad130ec4157149bed85cacc9c2fe8` | `креагентамдлякачественногообнаруженияалкалоидовотносятся1танин2пикриноваякислота3j2вbij44концhno35naoh` |

Все **11 md5 различны** — после бэкфила ни одна из пар не остаётся «склейкой» по `md5(NULL)`; склейка была артефактом `md5(NULL) = NULL` при одинаковом ответе (ответы в группах совпадают, тексты — нет).

### 5.2. Остальные 52 и полный список 63

В репозитории есть кандидатный полный список: **63 «ok»-вопроса** из `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md:52-66` (сводка по банкам: chem-book-3-13 — 14, chem-book-3-4 — 11, chem-book-3-12 — 11, chem-book-3-11 — 11, chem-book-3-10 — 7, organic-part1-enantiomeriya-diastereomeriya-st — 6, chem-archive-l4 — 2, chem-archive-l6 — 1; итого 63 = 54 chem-book + 9 прочих). Это ровно та заливка 23–24.12, что объясняет NULL (§3); арифметика 63/54 совпадает с замером координатора.

**Список — кандидатный** (из документа, не из прод-БД 25.12). Сверка на прод-БД (read-only) до применения:

```sql
-- все 63 строки (это же — список для ручного отката, сохранить вывод ДО применения)
select q.id, q.source_key, q.is_published, (q.archived_at is not null) as archived,
       q.created_at, left(q.text, 80) as text_head
  from public.questions q
 where q.text_key is null
 order by q.source_key nulls last, q.id;
-- ожидается 63 строки; 54 с source_key like 'portal_mc:chem-book-%'
-- (контроль: chem-book-3-13 — 14, -3-4 — 11, -3-12 — 11, -3-11 — 11, -3-10 — 7)
```

Кандидатные 63 по банкам (источник — `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md:69-146`, где у каждого есть вердикт ok и доказательство; **§6.3** — вопрос из 5 «ложных» групп отчёта-источника; `md5` и длина ключа посчитаны по `seeds/content/portals/mc-<bank>.json` и тексту `text`):

| source_key | ответ | длина | md5(ключ) |
|---|---|---:|---|
| `portal_mc:chem-book-3-13:1` | 3 | 37 | `4eeace7dd01e7d0e34717c0fa05a6511` |
| `portal_mc:chem-book-3-13:33` | POCl₃ | 75 | `5afda99183805586c24ee6d99d1dd0f1` |
| `portal_mc:chem-book-3-13:42` | 1,2,4 | 89 | `416c333a15892730e1dffd436bb125a9` |
| `portal_mc:chem-book-3-13:45` | 2,3,4,5 | 213 | `a5eea0d6785087627c234fa8e4cc437e` |
| `portal_mc:chem-book-3-13:46` | 1,2,3 | 89 | `35e466be6ca6ef5de9a1af1ec53bb183` |
| `portal_mc:chem-book-3-13:47` | 1,2,3,4,5 | 135 | `f0fd3dae8c17b56e24d72e65726cdd57` |
| `portal_mc:chem-book-3-13:48` **§6.3** | 1,2,3,4 | 218 | `35c9dd66cbd2eced594742ca66a6fb1a` |
| `portal_mc:chem-book-3-13:49` | 1,3 | 128 | `5e416e3e10539e521fe891e77ff8e85d` |
| `portal_mc:chem-book-3-13:51` **§6.3** | 1,2,3,4 | 102 | `2bbad130ec4157149bed85cacc9c2fe8` |
| `portal_mc:chem-book-3-13:52` | 1,2,3 | 110 | `a98530e2a51d0b970d891aed923c75b1` |
| `portal_mc:chem-book-3-13:54` | 1,2,3,4,5 | 139 | `fbca763c20ae3b8f44a72251ff54fd8f` |
| `portal_mc:chem-book-3-13:55` | 1,2,3,4 | 126 | `3506b7b2ed263273ef176b9afe9a8fa0` |
| `portal_mc:chem-book-3-13:56` | обесцвечивание бромной воды | 42 | `ab052fefc4248c9cc5097bee7a2ee33c` |
| `portal_mc:chem-book-3-13:69` | 1,2,3,5 | 208 | `0552ca65ca206d2d8c37c68552da39e9` |
| `portal_mc:chem-book-3-4:B34-28` | CH₂=C(CH₃)-CH=CH₂ | 66 | `86d3068b193c0166f65c4b3164177632` |
| `portal_mc:chem-book-3-4:B34-33` **§6.3** | A<sub>E</sub> | 48 | `6fc2a7f4d615bd745a19cc053a637698` |
| `portal_mc:chem-book-3-4:B34-34` **§6.3** | A<sub>E</sub> | 57 | `6a80b020933a80a136b17c310fef8a54` |
| `portal_mc:chem-book-3-4:B34-35` | E | 63 | `d6fa22fe4916a65429f73b28f217c012` |
| `portal_mc:chem-book-3-4:B34-36` | 4 | 72 | `828ab973d8c8c8c82b405de40308dfa1` |
| `portal_mc:chem-book-3-4:B34-43` | бутен-2 | 73 | `ae4968233eb7020dea6e735d372df6d4` |
| `portal_mc:chem-book-3-4:B34-44` | 2-метилбутен-2 | 77 | `e6efecb0d0946429a71910f939e307c2` |
| `portal_mc:chem-book-3-4:B34-50` | CF2Cl2 | 58 | `879ef1a88f4aa2691d2e4b360d506f74` |
| `portal_mc:chem-book-3-4:B34-61` | -Br | 42 | `6d8d26b61cd858bd979b0a65a173df2f` |
| `portal_mc:chem-book-3-4:B34-64` | CHJ3 | 16 | `65657e7771b6e4675ed2ffbeaddaf377` |
| `portal_mc:chem-book-3-4:B34-65` | CHCl3 | 17 | `57a34912b5495a9b8e502d5d14afa287` |
| `portal_mc:chem-book-3-12:21` **§6.3** | лактим-лактамная | 66 | `c4fd9933d14f2255ba309575c3b56234` |
| `portal_mc:chem-book-3-12:22` **§6.3** | лактим-лактамная | 61 | `23f908f3539297bc231f7b40606fc075` |
| `portal_mc:chem-book-3-12:23` **§6.3** | лактим-лактамная | 59 | `deaa8668fe1da3a5055d2693945f05d7` |
| `portal_mc:chem-book-3-12:24` | 2-аминохинолин | 48 | `f35475640bbaa2f41eaa37c1d448ff73` |
| `portal_mc:chem-book-3-12:26` | 2-аминопиридин | 48 | `ca024183d2bc6e815d9fb306dbfb8095` |
| `portal_mc:chem-book-3-12:29` | изоникотиновая | 47 | `61e40ae280231b7af9af2c66a48fc1a3` |
| `portal_mc:chem-book-3-12:30` | никотиновая | 47 | `61e40ae280231b7af9af2c66a48fc1a3` |
| `portal_mc:chem-book-3-12:31` | 3 | 37 | `4eeace7dd01e7d0e34717c0fa05a6511` |
| `portal_mc:chem-book-3-12:36` | пиридин | 78 | `13af1a0e858d8a8541120c62c5137e98` |
| `portal_mc:chem-book-3-12:37` | 3 | 28 | `a2c81657d2e9f0e3eefe812592e951aa` |
| `portal_mc:chem-book-3-12:41` | 3 | 30 | `1e5ceebdf87cb3e8549e802d63854c9f` |
| `portal_mc:chem-book-3-11:14` | Амфотерность | 82 | `e950b13a1a28cf200266de4fb932c2df` |
| `portal_mc:chem-book-3-11:15` | диен | 73 | `a876c1c8d1d2deb04693c7e7b50207c3` |
| `portal_mc:chem-book-3-11:16` | диенофил | 74 | `43397d1b1cb80f73228a274faae9288b` |
| `portal_mc:chem-book-3-11:18` | пиррол | 76 | `a8d695201900dec9e3626b9e0fc54aec` |
| `portal_mc:chem-book-3-11:27` | 27 — Д; 28 — А | 67 | `2c28507d84351899f3edd62c55ee7794` |
| `portal_mc:chem-book-3-11:29` | 29 — А; 30 — Г | 70 | `a9e4c8e919e606b4fef1a8f05363c5eb` |
| `portal_mc:chem-book-3-11:37` | Пиразола | 64 | `ef6b29a9a7a79352588ee1a68e66020e` |
| `portal_mc:chem-book-3-11:39` **§6.3** | Пиррол | 52 | `df46a158bf34831250fb0c1419e854cc` |
| `portal_mc:chem-book-3-11:40` **§6.3** | Пиррол | 55 | `3b6f1c23479fdff7e8817d3b3746c3ac` |
| `portal_mc:chem-book-3-11:7` | 231 | 71 | `b99a5627457286de584ecf8fb7346694` |
| `portal_mc:chem-book-3-11:8` | 123 | 70 | `0d6933d1475d7941edc3c2cf4fa364d7` |
| `portal_mc:chem-book-3-10:29` | 123 | 123 | `a67cca24787ff80d98cbbcf1bf286498` |
| `portal_mc:chem-book-3-10:30` **§6.3** | 213 | 94 | `3019c46a0acba4e87c02993efeaa42ad` |
| `portal_mc:chem-book-3-10:31` | 231 | 109 | `99207fa431ee6bf3cd1f16246815a89e` |
| `portal_mc:chem-book-3-10:33` **§6.3** | 213 | 122 | `48e4b8f665c5029c966852f2c444a89c` |
| `portal_mc:chem-book-3-10:34` | 312 | 121 | `154131a291b97363d217ca08bc3af240` |
| `portal_mc:chem-book-3-10:49` | молочная кислота | 40 | `6f6ef6bd35a9b1e255de5dd8153c5199` |
| `portal_mc:chem-book-3-10:74` | этилидрофумарат | 88 | `6a7626e5351243dba070272c6b9d9180` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:19` | Г | 81 | `596c978a2f5e4a7726a57803852db891` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:21` | Д | 95 | `22b09c1c0c1e901e371a1b967571b269` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:23` | Б | 85 | `c16c3b661d3ce3f2ae636de02cd877cd` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:27` | Б | 101 | `e945ec34ca62a16412d978a423c1dda9` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:29` | В | 101 | `07428fe7014c9784d190c9ae9eb60f9e` |
| `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:31` | Б | 101 | `81f4ddbdbd2478cef851a8ad2cdb9fde` |
| `portal_mc:chem-archive-l4:I-40` | π-Основания — алкены, арены, карбонильные со… | 338 | `c333b1755062ff4aebb5ed470c99e4a6` |
| `portal_mc:chem-archive-l4:I-44` | Формула: (HO)₂C₆H₃–CH(OH)–CH₂–NH–CH₃. Более … | 134 | `626dfa55884d6f2696c8d3289f939dfb` |
| `portal_mc:chem-archive-l6:I-64` | В масс-спектре молекулярный ион даёт пик M⁺,… | 319 | `136a11c83a75610156475cbb285f1377` |

Итого по таблице: 63 строки, 54 `portal_mc:chem-book-*`, 9 прочих (6 organic + 2 chem-archive-l4 + 1 chem-archive-l6); `md5(ключ)` различны у **61** из 63 — две пары делят ключ: `chem-book-3-12:29` и `:30` (γ- и β-пиколин — греческие буквы выброшены; ответы разные) и `chem-book-3-12:31` ↔ `chem-book-3-13:1` (одинаковый текст «Структуре хинолина соответствует формула», ответ «3», разные media — `m1-p101-t31.png` и `m1-p103-t1.png`). Подробности — §7.

## 6. Черновик SQL `database/migrations/20261225draft_backfill_text_key.sql`

`begin; … rollback;`, шапка «ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ», **18 операторов** (порядок): `begin` → `create table` → `alter table` (RLS) → `revoke` → `insert` (бэкап) → 4 × `select` (PREFLIGHT 1–4) → `do` (guard) → `update` → 2 × `select` (POSTFLIGHT 1, 2) → `do` (2b, warning) → 3 × `select` (2c, 3, 4) → `rollback`.

| шаг | что делает | ожидание |
|---|---|---|
| 0. БЭКАП | `create table if not exists public._backup_textkey_341 (id uuid primary key, old_text_key text, new_text_key text, backed_up_at timestamptz not null default now())`; `enable row level security`; `revoke all … from anon, authenticated` (как в `20261225draft_unlink_dup_in_test_questions.sql:216-217`); `insert … select q.id, q.text_key, public.medbiohim_question_text_key(q.text) from public.questions q where q.text_key is null on conflict (id) do nothing` | `INSERT 0 63` (повтор — `0`) |
| PREFLIGHT 1 | `null_total / null_live / null_chem_book / null_empty_text / backup_rows / backup_old_null / backup_empty_key` | `63 / 63 / 54 / 0 / 63 / 63 / 0` |
| PREFLIGHT 2 | те же 63 по префиксу `source_key` (chem-book — по банкам) | chem-book-* = 54 суммарно + прочие префиксы |
| PREFLIGHT 3 | список 63: `id, source_key, is_published, archived, created_at, new_text_key, md5(new_text_key), text_head` | 63 строки; сохранить вывод |
| PREFLIGHT 4 | группы живых дублей по `(md5(text_key), btrim(answer), media)` ДО (критерий — как `20261225draft_unlink_dup_in_test_questions.sql:322,329`, без привязки к тесту) | число «до» — сравнить с POSTFLIGHT 2 |
| GUARD (`do $$`) | `to_regprocedure('public.medbiohim_question_text_key(text)') is null` → exception; `n_null = 0` → notice + `return`; `n_null <> 63` → exception; живых среди null ≠ 63 → exception; в бэкапе ≠ 63 → exception; есть null-строка не из бэкапа → exception; пустой `new_text_key` у кого-то из 63 → exception. **До UPDATE** | 63 или 0; иначе `raise exception` |
| 1. UPDATE | `update public.questions q set text_key = public.medbiohim_question_text_key(q.text) from public._backup_textkey_341 b where q.id = b.id and q.text_key is null` | `UPDATE 63` (повтор — `0`) |
| POSTFLIGHT 1 | `null_left / backup_with_key / key_not_formula / chem_book_with_key / backup_rows` | `0 / 63 / 0 / 54 / 63` |
| POSTFLIGHT 2 | группы живых дублей ПОСЛЕ + `new_dup_groups_with_backfilled`, `new_dup_rows` (группа считается «новой», если в ней есть хотя бы одна из 63 бэкапленных строк: до бэкфила у них был NULL и в группы они попадать не могли) | 0; по снимку 22.12 прогноз — 7 групп (§7) |
| POSTFLIGHT 2b (`do $$`) | если новые группы есть — `raise warning` (НЕ exception), иначе `raise notice` | warning / notice |
| POSTFLIGHT 2c | состав новых групп поимённо: `tk, ans, med, rows_in_group, n_backfilled, members` | 0 строк (прогноз — 7 строк §7) |
| POSTFLIGHT 3 | справочно: у 63 есть ли близнец по `text_key` — живой / архивный / черновой / нет никого (категории не взаимоисключающие) | без ассерта |
| POSTFLIGHT 4 | `backup_rows_after`, `backup_old_null`, `backup_old_not_null` | `63 / 63 / 0` |
| ROLLBACK (коммент.) | `update public.questions q set text_key = b.old_text_key from public._backup_textkey_341 b where q.id = b.id and q.text_key is not distinct from b.new_text_key` (ожидается UPDATE 63); или, если бэкапа нет, — `set text_key = null where id in (…63 id из PREFLIGHT 3…)` (старый ключ у всех 63 был NULL); плюс `drop table public._backup_textkey_341` отдельным шагом после сверки | — |

Идемпотентность: бэкап `if not exists` + `on conflict (id) do nothing`; guard допускает 63 (первый прогон) и 0 (уже применено → `notice` + `return`); UPDATE — строго по id из бэкапа и только при `text_key is null`, повторно даёт `UPDATE 0`.

Что НЕ трогается: `text, answer, options, media, is_published, archived_at, source_key, subject_id/topic_id/module_id`; `text_key` непустых строк не пересчитывается; `test_questions`/`tests` не меняются (5 «ложных» групп из `pack-332` после бэкфила перестают быть ложными, но их разбор — не в этом файле); код и `seeds/**` не меняются.

## 7. Прогноз: пересечения ключей с уже залитыми строками (по снимку 22.12)

Проверка по `scratch/cycle33/questions-all.json` (7750 живых строк на 22.12; `text_key` у всех заполнен): из 63 кандидатов **31** ключ уже встречается среди 9788 строк снимка (чаще всего — общие стемы `dvgmu-2016-p1-3.4:*`, `chem-part1-t3_*`). Точное совпадение по критерию `(text_key, btrim(answer), media)` с **живой** строкой даёт **8 пар в 7 группах** — это и есть прогноз POSTFLIGHT 2:

| кандидат | ответ | живая строка-близнец (снимок 22.12) |
|---|---|---|
| `portal_mc:chem-book-3-4:B34-61` | `-Br` | `dvgmu-2016-p1-3.4:61` |
| `portal_mc:chem-book-3-4:B34-35` | `E` | `dvgmu-2016-p1-3.4:35` |
| `portal_mc:chem-book-3-12:29` | `изоникотиновая` | `dvgmu-2016-p1-3.12:29` и `chem-archive:t-geterotsikly:22` (группа 3 строки) |
| `portal_mc:chem-book-3-12:30` | `никотиновая` | `dvgmu-2016-p1-3.12:30` |
| `portal_mc:chem-book-3-11:16` | `диенофил` | `dvgmu-2016-p1-3.11:16` |
| `portal_mc:chem-book-3-11:18` | `пиррол` | `dvgmu-2016-p1-3.11:18` |
| `portal_mc:chem-book-3-10:49` | `молочная кислота` | `chem-part1-t3_10-q019` |

Оговорки: (а) снимок 22.12 — не прод 25.12: часть этих живых строк могла уйти в архив/черновики или наоборот; (б) ответы и media у 63 взяты из seeds (в прод-БД они совпадают по замеру импорта, но проверяет координатор); (в) это **не дубли по вине бэкфила**: ключ у 63 был NULL, т. е. без миграции студент их и не видел в группах; после миграции `(text_key, btrim(answer), media)` станут одинаковы у пар — это материал для отдельного разбора (как `pack-332`), а не блокер.

Коллизии ключей **без** совпадения ответа/медиа (не дубли; перечислены, чтобы не пугаться `twin_live` в POSTFLIGHT 3): `chem-book-3-12:29` + `:30` (один ключ — разные ответы), `chem-book-3-12:31` + `chem-book-3-13:1` (один ключ и ответ «3», разные media), `chem-book-3-13:33` (`POCl₃`) ↔ живой `portal_mc:chem2-alkaloids:18` (`POCl3` — ответ набран иначе), `chem-book-3-11:18` (`пиррол`) ↔ живой `portal_mc:chem-archive-t-geterotsikly:II-413` (`Пиррол.`), `chem-book-3-4:B34-33/34` (`A<sub>E</sub>`) ↔ `dvgmu-2016-p1-3.4:33`/`methodichka:3.4:34` (`A_E`) — ответы различаются по записи, поэтому по `btrim(answer)` группы не возникает; `chem-archive-l4:I-40` ↔ `chem-archive:l4:10`, `chem-archive-l4:I-44` ↔ `chem-archive:l4:14`, `chem-archive-l6:I-64` ↔ `chem-archive:l6:4` — известные пары «старая/новая запись ответа» (`docs/CHEM-SEEDS-DB-DIFF-2026-12-24.md`), по `btrim(answer)` различаются. `chem-book-3-4:B34-61` — особый: его ключ (`ортопараориентантомвбензольномядреявляется`) делят 28 строк разных тем; из них с ответом `-Br` живая одна (`dvgmu-2016-p1-3.4:61`) — она и есть прогноз-группа.

## 8. Что координатор должен сверить на прод-БД до применения (read-only)

1. **Счётчики null** — `select count(*) filter (where text_key is null) as null_total, count(*) filter (where text_key is null and is_published and archived_at is null) as null_live, count(*) filter (where text_key is null and source_key like 'portal_mc:chem-book-%') as null_chem_book from public.questions;` → ожидается `63 / 63 / 54`. (Это же даст PREFLIGHT 1.)
2. **Список 63** — запрос §5.2: сверить, что это ровно 63 кандидата из таблицы §5.2 (54 chem-book + 9 прочих) и что среди них все 11 из §5.1. Если список другой (напр. 63/54 совпало, но другие id) — сверить, какие именно; `guard` упадёт только на числе, поэтому состав важно проверить глазами. Сохранить вывод PREFLIGHT 3 (ручной откат).
3. **Функция на месте** — `select to_regprocedure('public.medbiohim_question_text_key(text)');` → не null (`20261219230100` применена, `MIGRATION-LEDGER:171`).
4. **Пустой/пробельный текст** — `select count(*) from public.questions where text_key is null and (btrim(coalesce(text,'')) = '' or public.medbiohim_question_text_key(text) = '');` → ожидается `0`. Если > 0 — guard остановит до UPDATE (писать `text_key = ''` нельзя), решить вручную.
5. **Живые ли все 63** — `select count(*) from public.questions where text_key is null and is_published and archived_at is null;` → 63 (иначе guard остановит).
6. **Базовая линия дублей** — выполнить PREFLIGHT 4 (в файле): запомнить `dup_groups_live_before` / `links_in_dup_groups_before`; после UPDATE ожидается прирост на 7 групп / 8 строк (§7) — POSTFLIGHT 2/2c должны выдать именно это (или 0, если живых близнецов уже нет). Если прирост другой — разобрать список 2c.
7. **Коллизии 3-12:29/30 и 3-12:31↔3-13:1** — убедиться, что в БД у 3-12:31 и 3-13:1 разные `media` (в seeds `m1-p101-t31.png` и `m1-p103-t1.png`): если в прод-БД `media` у них одинаковые — это будет ещё одна «новая» группа в POSTFLIGHT 2c (увидеть в выводе).
8. **Почему NULL** — для контроля гипотезы §3: `select count(*) filter (where created_at > '2026-12-19') as created_after_backfill from public.questions where text_key is null;` — ожидается 63; и `select count(*) from public.questions where text_key is null and source_key in ('portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:19','…:21','…:23','…:27','…:29','…:31','portal_mc:chem-archive-l4:I-40','portal_mc:chem-archive-l4:I-44','portal_mc:chem-archive-l6:I-64');` → 9 (список 9 прочих — в §5.2; полные source_key там: `portal_mc:organic-part1-enantiomeriya-diastereomeriya-st:<19|21|23|27|29|31>`).
9. **После применения** (rollback→commit): сверить POSTFLIGHT 1 (`0 / 63 / 0 / 54 / 63`), 2c (ожидание §7), 4 (`63 / 63 / 0`); `public._backup_textkey_341` не удалять до сверки; `drop table` — отдельным шагом.
10. **Долг (не в этом файле):** добавить `text_key` в импортёры (`tools/content/import_mc_tests.mjs:254-259` и остальные из §3) или триггер `before insert or update of text on public.questions` — иначе следующая заливка снова даст NULL. Код в этом паке не менялся (запрет брифа).

## 9. Что проверено → результат

| проверка | команда | результат |
|---|---|---|
| `pglast` парсит черновик | `python3.13 -c "import pglast, pathlib; print(len(pglast.parse_sql(pathlib.Path('database/migrations/20261225draft_backfill_text_key.sql').read_text(encoding='utf-8'))))"` | **18** (> 0): `TransactionStmt`×2, `CreateStmt`, `AlterTableStmt`, `GrantStmt`, `InsertStmt`, `SelectStmt`×9, `DoStmt`×2, `UpdateStmt` |
| шапка «ЧЕРНОВИК. НЕ ПРИМЕНЯТЬ», `begin` первым, `rollback;` последним, нет `commit;` вне комментариев | python-проверка по файлу | все 4 проверки ok |
| бэкап-таблица, RLS/revoke, бэкап только `text_key is null` | grep/python по файлу | ok (`_backup_textkey_341`, 4 колонки, `enable row level security`, `revoke all … from anon, authenticated`, `where q.text_key is null`) |
| guard 63\|0, `raise exception` до UPDATE | python: `s.index('if n_null <> 63') < s.index('update public.questions q')` | ok |
| UPDATE по id из бэкапа и `text_key is null`; формула — `public.medbiohim_question_text_key(q.text)` | python по файлу | ok |
| POSTFLIGHT: `null_left`, новые дубли считаются, `warning` (не `exception`) в 2b | python по файлу | ok (`raise warning` в блоке 2b; `raise exception` там нет) |
| ROLLBACK-инструкция в комментариях (из бэкапа + `null` по списку) | python по файлу | ok |
| паритет формулы с тестом `question-key.test.ts` | python-реплика SQL, 12 кейсов | **12/12** |
| паритет формулы с хранимыми `text_key` снимка БД | `scratch/cycle33/questions-all.json` (9788), `scratch/pack-258/db-questions.json` (9772) | **9788/9788** и **9772/9772**, расхождений **0** |
| 11 из §6.3: ключи различны | python по seeds | 11 md5, все разные |
| кандидатный список 63 = 54 chem-book + 9 | `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md:52-66` | 14+11+11+11+7+6+2+1 = 63; chem-book 54 |
| 63 кандидата разрешаются в seeds (`mc-<bank>.json`, id есть, ключ считается) | python | 63/63, 54 chem-book; 61 различный md5 |
| пересечения с живыми строками снимка 22.12 | python по `scratch/cycle33/questions-all.json` | 31 ключ встречается; прогноз 8 пар / 7 групп (§7) |
| литеральные `text_key`-хеши в repo (для сверки байт-в-байт по документу) | `grep -rE "text_key\s*=?\s*'[0-9a-f]{20,}'" database/migrations docs` | пусто — поэтому сверка по снимкам `scratch/` (§4) |
| в снимке 22.12 нет 11 строк §6.3 и всего 34 `portal_mc:chem-book-*` | python | 11 «НЕТ в снимке»; chem-book 34, max created 2026-12-15 |
| `git status --short` | `git status --short` | мои два файла: `?? database/migrations/20261225draft_backfill_text_key.sql`, `?? docs/TEXTKEY-BACKFILL-2026-12-25.md`; остальное — чужие правки соседних паков (`.agent-system/state/TASK_QUEUE.json`, `workers/api/**`, `docs/DRAFT-READS-AUDIT-2026-12-25.md`, `docs/HIST-ANSWER-PHOTO-2026-12-25.md`, `docs/QA-WAVE48-LIVE-2026-12-25.md`, тесты `workers/api/test/*`), не трогались |

Полные наборы тестов не запускались (бриф: только точечные команды); код не менялся — запускать `npm test`/`vitest` было не для чего.

## 10. Осталось / строки report

- **apply** черновика — координатор, после §8 (файл не применён, прод-БД не менялась).
- **report:** прогноз 7 новых групп дублей по снимку 22.12 (§7) — решение, что с ними делать (разбор/склейка/оставить как есть), за владельцем; это не блокер бэкфилла.
- **report:** долг кода — `text_key` в импортёрах (`tools/content/import_mc_tests.mjs:254-259`, `tools/chem/import_archive_db.mjs:230-231`, `tools/chem/add_missing_from_methodichka.py:105-107`, `tools/chem/apply_methodichki_gaps.mjs:151-154`, `tools/content/add_missing_chem.py:120-122`, `tools/portals/import_questions_to_supabase.mjs:92`, `tools/portals/import_ticks_to_supabase.mjs:104`) или триггер; код в этом паке не менялся (запрет).
- **report:** после бэкфила 5 «ложных» групп из `docs/DUP-IN-TEST-Q-2026-12-25.md:37` перестают быть ложными сами (ключи у 11 различаются) — пересчёт дублей (без фильтра `text_key is not null`) стоит повторить после применения; это задача координатора, не этого файла.
- **Примечание к формуле:** `text_key` терпим к потере греческих букв и HTML-тегов (`γ`/`β` → один ключ, `A<sub>E</sub>` → `asubesub`) — это свойство У-749, менять только вместе с `questionTextKey` и тестом; в этом паке формула использована дословно.
