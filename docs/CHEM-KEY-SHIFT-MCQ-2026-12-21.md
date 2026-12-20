# CHEM-KEY-SHIFT-MCQ-2026-12-21 — 18 mcq `chem-part1` и 4 строки `dvgmu-2016-p1`

Дата: **2026-12-21** · pack-216 (волна 22) · `main` @ `3293d4d46ca858b5950e74c42537fb901479eac7`.
Прод-БД **только чтение** (`SELECT`), миграция — черновиком, **не применялась**.
Основание: `docs/CHEM-KEY-SHIFT-2026-12-20.md` §4.1/§4.2 (18 mcq-строк черновика `chem-part1`
и 4 строки боевой семьи `dvgmu-2016-p1`).

## 0. Коротко

| Вопрос | Ответ |
|---|---|
| 18 `mcq`-строк `chem-part1` | **fixed** в SQL-черновике: `options` (с `correct`) + `answer` заново из JSON-исходника |
| Из них 15 — `options`+`answer` от другого задания | `t3_1-q024/q025`, `t3_2-q023–025`, `t3_4-q017/030/032/050`, `t3_5-q017/q026–029/q038/q039/q041` (всего 15) |
| Из них 3 — мелкие отличия | `t3_4-q017` (4→5 вар.), `t3_5-q014` (J→I в вар. 4–5), `t3_5-q041` (4→5 вар.) |
| 4 строки `dvgmu-2016-p1` | **fixed** в SQL-черновике: только `answer` (строки `open`) |
| JSON-исходник `data/chemistry/part1-collection-2026-11.json` | **не менялся, 0 правок**: эталон уже верен (18 mcq + ответы для 4 dvgmu совпадают) |
| Черновик SQL | `database/migrations/20261221draft_chem_mcq_options_fix.sql` (166 строк), в конце `rollback;` |
| Проверки | `JSON.parse` ok; `chemistry-part1` 5/5; `portal-content` 11/11; pglast 14 stmts; preflight SELECT 18/18 + 4/4 |

## 1. Источники и метод

| Источник | Что взято |
|---|---|
| `docs/methodichki/metodichka-1-zadaniya/otvety.md` | ключи кафедры: стр. 115 (3.1), 116 (3.2), 117 (3.4, 3.5), 121 (3.12) |
| `docs/methodichki/metodichka-1-zadaniya/tema-3-{1,2,4,5}.md`, `tema-3-12.md` | формулировки и наборы вариантов заданий (сверка JSON) |
| `data/chemistry/part1-collection-2026-11.json` | оцифровка «Части I»: `options`, `answerIndexes`, `answer`; эталон для `options`/`answer` |
| прод-БД, `public.questions` (`SELECT`, read-only) | `source_key, type, text, options, answer, is_published` по 22 строкам (снимок 2026-12-21) |
| `tools/chem/import_chemistry_to_db.mjs:123-137` | правило импорта: `options = {id: a.., label, correct}`, `answer` = текст правильного варианта по `answerIndexes` |

В JSON-исходнике у `mcq` поле `answer` — номер правильного варианта (1-based), а `answerIndexes` —
массив номеров; поэтому целевой `answer` в БД (текст варианта) вычислен как
`options[answerIndexes[0] - 1]`, а `correct=true` поставлен тому же варианту. В БД
`public.questions` отдельной колонки `correct` нет — флаг хранится внутри `options[].correct`,
поэтому `UPDATE options` обновляет и его.

## 2. 18 `mcq` черновика `chem-part1`

Все 18 строк: `type = mcq`, `is_published = false` (кроме `t3_5-q014` — `true`, не менялся).
Полные старые и новые `options` (JSON) — в `database/migrations/20261221draft_chem_mcq_options_fix.sql:43-60`;
ниже — ключевые значения и ключ сборника.

| `source_key` | JSON (тема:№) | вопрос (коротко) | в БД было (`answer`; вариантов) | эталон JSON (ответ; №, вариантов) | ключ `otvety.md` | вердикт |
|---|---|---|---|---|---|---|
| `chem-part1-t3_1-q024` | 3.1:46 | Общая формула алканов | «Вюрца»; 5 вар. | «CₙH₂ₙ₊₂»; №2, 5 вар. | `otvety.md:142` | fixed |
| `chem-part1-t3_1-q025` | 3.1:47 | Общая формула циклоалканов | «Вюрца»; 5 вар. | «CₙH₂ₙ»; №1, 5 вар. | `otvety.md:143` | fixed |
| `chem-part1-t3_2-q023` | 3.2:36 | Класс соединений из реакции Вагнера | «CH₂=CH-OCH₃»; 5 вар. | «алкандиолы»; №2, 5 вар. | `otvety.md:174` | fixed |
| `chem-part1-t3_2-q024` | 3.2:37 | Учёный — правило образования алкенов | «CH₂=CH-COCH₃»; 5 вар. | «Зайцев»; №4, 5 вар. | `otvety.md:157` | fixed |
| `chem-part1-t3_2-q025` | 3.2:38 | Учёный — правило присоединения HX к алкенам | «CH₂=CH-NO₂»; 5 вар. | «Марковников»; №3, 5 вар. | `otvety.md:158` | fixed |
| `chem-part1-t3_4-q017` | 3.4:29 | 1,4-дибромпентен-3 + Br₂ (диен) | «CH₂=CH-CH=CH-CH₃»; 4 вар. | «CH₂=CH-CH=CH-CH₃»; №1, 5 вар. | `otvety.md:216` | fixed |
| `chem-part1-t3_4-q030` | 3.4:44 | CH₃-CHCl-CH(CH₃)₂ + NaOH(спирт.) | «3-хлорпропаналь»; 5 вар. | «2-метилбутен-2»; №3, 5 вар. | `otvety.md:211` | fixed |
| `chem-part1-t3_4-q032` | 3.4:50 | Хладоноситель в холодильниках | «2-хлорбутан»; 5 вар. | «CF₂Cl₂»; №2, 5 вар. | `otvety.md:217` | fixed |
| `chem-part1-t3_4-q050` | 3.4:70 | Мономер для поливинилхлорида | «CF2Cl2»; 5 вар. | «CH₂=CHCl»; №3, 5 вар. | `otvety.md:217` | fixed |
| `chem-part1-t3_5-q014` | 3.5:30 | Расщепление метилпропилового эфира (HI, холод) | «CH₃J + CH₃-CH₂-CH₂-OH»; 5 вар. | «CH₃J + CH₃-CH₂-CH₂-OH»; №2, 5 вар. | `otvety.md:242` | fixed |
| `chem-part1-t3_5-q017` | 3.5:33 | Гидролиз 1,2-дихлорэтана | «пропан»; 5 вар. | «CH₂(OH)-CH₂(OH)»; №4, 5 вар. | `otvety.md:245` | fixed |
| `chem-part1-t3_5-q026` | 3.5:59 | Диэтиловый эфир получают из | «CH₃-CH(CH₃)-O-CH(CH₃)-CH₃»; 5 вар. | «HOC₂H₅»; №4, 5 вар. | `otvety.md:251` | fixed |
| `chem-part1-t3_5-q027` | 3.5:60 | Метилэтиловый эфир получают из | «CH₃-CH(CH₃)-O-OC-CH₂-CH₃»; 5 вар. | «CH₃ONa + ClC₂H₅»; №1, 4 вар. | `otvety.md:252` | fixed |
| `chem-part1-t3_5-q028` | 3.5:61 | Муравьинометиловый эфир получают из | «пропанол-1 и метилпропановая кислота»; 5 вар. | «CH₃OH + HCOOH»; №4, 4 вар. | `otvety.md:233` | fixed |
| `chem-part1-t3_5-q029` | 3.5:62 | Метилфениловый эфир получают из | «бутановая кислота и метиловый спирт»; 5 вар. | «C₆H₅ONa + (CH₃O)₂SO₂»; №2, 4 вар. | `otvety.md:234` | fixed |
| `chem-part1-t3_5-q038` | 3.5:73 | CH₃OH + CH₃COOH | «(H₃C-CO)₂O»; 5 вар. | «метилэтаноат»; №1, 5 вар. | `otvety.md:245` | fixed |
| `chem-part1-t3_5-q039` | 3.5:74 | Этерификация CH₃-CH₂-COOH + HO-C₂H₅ | «CH₃CH(CH₃)CH₂OH»; 5 вар. | «этилпропаноат»; №1, 5 вар. | `otvety.md:246` | fixed |
| `chem-part1-t3_5-q041` | 3.5:77 | Межмолекулярная дегидратация пропанола | «1-пропоксипропан»; 4 вар. | «1-пропоксипропан»; №4, 5 вар. | `otvety.md:249` | fixed |

Примечания по трём «мелким» строкам:

- `t3_4-q017` (3.4:29): правильный вариант и `answer` уже совпадали, но в БД было 4 варианта
  (`a–d`) вместо 5 из JSON/`tema-3-4.md`; в JSON/методичке 5-й вариант (как и 3-й) —
  `CH₂=CH-CH₂-CH=CH₂`. SQL восстанавливает 5 вариантов и флаги `correct`.
- `t3_5-q014` (3.5:30): порядок вариантов и ключ (№2) совпадали; в JSON варианты 4–5 записаны
  с `I` (`CH₃-CH₂-CH₂-I + CH₃OH`, `2CH₃-CH₂-CH₂-I`), в БД — с `J`; в `tema-3-5.md:200-204`
  напечатано `J` у всех. SQL приводит `options` к JSON-эталону буквально (правит `J→I` в вар. 4–5
  и выставляет `id`/`correct`). Это тот же элемент (иод), обозначение `I`/`J` — не сдвиг ключа.
- `t3_5-q041` (3.5:77): правильный вариант и `answer` совпадали, но в БД было 4 варианта вместо 5;
  в JSON и `tema-3-5.md` 5-й вариант (как и 2-й) — `бутен-2`. SQL восстанавливает 5 вариантов.

## 3. 4 строки `dvgmu-2016-p1` (боевая семья, `open`)

| `source_key` | тема:№ | вопрос (коротко) | в БД было (`answer`) | стало (`answer`, из JSON/ключа) | ключ `otvety.md` | вердикт |
|---|---|---|---|---|---|---|
| `dvgmu-2016-p1-3.4:49` | 3.4:49 | Хлороформ на свету → … и … | «A<sub>E</sub>» | «фосген и хлороводород» | `otvety.md:216` («Фосген и хлороводород») | fixed |
| `dvgmu-2016-p1-3.5:18` | 3.5:18 | CH₂(OH)-CH(OH)-CH(OH)-CH₃ (название) | «2-этоксиметилпропан» | «бутантриол-1,2,3 (в ключе напечатана цифра «4»)» | `otvety.md:250` (ключ «4»; по номенклатуре — бутантриол-1,2,3) | fixed |
| `dvgmu-2016-p1-3.5:23` | 3.5:23 | CH₃-CH₂-O-C(CH₃)₃ (название) | «Пентанпентол-1,2,3,4,5» | «2-этокси-2-метилпропан (в ключе: «2-этоксиметилпропан»)» | `otvety.md:235` («2-этоксиметилпропан») | fixed |
| `dvgmu-2016-p1-3.12:43` | 3.12:43 | Кислота в основе тубазида | «пиридин» | «изоникотиновая» | `otvety.md:463` («изоникотиновая») | fixed |

Все 4 строки — `type = open`, `options = []`; правится только `answer`. Целевые значения
совпадают с `answer` соответствующих заданий в `data/chemistry/part1-collection-2026-11.json`
(3.4:49 — «фосген и хлороводород»; 3.5:18 — «бутантриол-1,2,3 (в ключе напечатана цифра «4»)»;
3.5:23 — «2-этокси-2-метилпропан (в ключе: «2-этоксиметилпропан»)»; 3.12:43 — «изоникотиновая»).
`dvgmu-2016-p1-3.4:49` имеет `is_published = true` (не менялся).

## 4. JSON-исходник: правок нет (`already-done`)

`data/chemistry/part1-collection-2026-11.json` проверен по всем 18 mcq: `options` соответствуют
`tema-3-*.md` (с учётом OCR-записи формул), `answerIndexes` совпадают с ключом `otvety.md`
для каждого задания (3.1:46/47, 3.2:36–38, 3.4:29/44/50/70, 3.5:30/33/59–62/73/74/77).
Сдвиг был только в БД. По 4 строкам `dvgmu-2016-p1` эталонные ответы также уже стоят в JSON
у соответствующих заданий `chem-part1`. Поэтому JSON **не менялся** (0 строк).

## 5. Черновик SQL

`database/migrations/20261221draft_chem_mcq_options_fix.sql` — **не применялся**:

1. `begin;`
2. `_chem_mcq_options_fix` (18 строк): `source_key, old_answer, old_options, new_answer, new_options`
   (JSON из `data/chemistry/part1-collection-2026-11.json`; `old_*` — снимок SELECT 2026-12-21).
3. `_chem_dvgmu_key_shift` (4 строки): `source_key, old_answer, new_answer`.
4. PREFLIGHT-SELECT: ожидается `mcq total=18, to_fix=18, already_new=0, missing=0, conflicts=0`;
   `dvgmu total=4, to_fix=4, already_new=0, missing=0, conflicts=0`.
5. UPDATE `public.questions` для 18 mcq: `options = new_options` (включая `correct`), `answer = new_answer`;
   guard: `q.source_key = b.source_key and q.type::text = 'mcq' and q.answer = b.old_answer
   and q.options = b.old_options` — чужие/новые правки не затираются.
6. UPDATE для 4 dvgmu: только `answer = new_answer`; guard по `old_answer` и `type = 'open'`.
7. POSTFLIGHT-SELECT: ожидается `mcq total=18, fixed=18, still_old=0, missing=0, other=0`;
   `dvgmu total=4, fixed=4, still_old=0, missing=0, other=0`.
8. `drop table` обеих временных таблиц → `rollback;`.

## 6. Чем проверено

```
$ node -e "JSON.parse(require('fs').readFileSync('data/chemistry/part1-collection-2026-11.json','utf8')); console.log('JSON ok')"
JSON ok
$ node --test test/chemistry-part1.test.mjs
# pass 5, fail 0
$ node --test test/portal-content.test.mjs
# pass 11, fail 0
$ python3 -c "import pglast; s=open('database/migrations/20261221draft_chem_mcq_options_fix.sql',encoding='utf-8').read(); print('pglast ok, stmts=',len(pglast.parse_sql(s)))"
pglast ok, stmts= 14
```

- SELECT 2026-12-21 (read-only, `node` + `pg`, строка подключения не логировалась):
  сняты 22 строки по `source_key`; preflight-сверка с зашитыми `old_options`/`old_answer`:
  `mcq_preflight {"total":"18","to_fix":"18","already_new":"0","missing":"0","conflicts":"0"}`;
  `dvgmu_preflight {"total":"4","to_fix":"4","already_new":"0","missing":"0","conflicts":"0"}`.
- `workers/api/src/index.ts`, `package.json`, `package-lock.json` не менялись; чужие
  незакоммиченные правки в рабочем дереве не трогались.
