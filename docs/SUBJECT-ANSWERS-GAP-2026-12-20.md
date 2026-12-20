# У-022: эталоны по предметам без полного покрытия (pack-109, волна 13)

**Дата:** 2026-12-20
**Репозиторий:** `medbiohim-main`, `main`; на старте `HEAD = 42e31e47115dfc2cdc7b9e1f14c74c7747d957de`
(в ходе работы другие дети закоммитили свои паки — мои файлы к ним не относятся).
**База:** прод-БД, подключение через `DB_URL` из `.env.local` node-скриптом в scratch,
**только `select`** (`set default_transaction_read_only = on`; ни одного insert/update/delete,
SQL-черновик не применялся).
**Итог:** из 172 пустых эталонов банковых JSON (числа У-022) **161 заполнимо**
(история 47, биология 114) — ответы уже есть в прод-`public.questions` и в исходниках
`data/**`; **11 без источника** (физика 7, история 3, неорганика 1) — это аудированный хвост.
Заполнены `public/content/portals/ticket-banks/{history,biology}.json` (161 ответ),
пересобран `public/content/knowledge`, подготовлен черновик
`database/migrations/20261220draft_subject_answers.sql` (161 строка `content_collection_items`
+ 3 строки `exam_questions`, `begin; … rollback;`).

---

## 1. Счётчики (SELECT)

### 1.1 `public.questions` по предметам (прод, снимок 2026-12-20)

```sql
select s.slug,
       count(*)::int as total,
       count(*) filter (where btrim(coalesce(q.answer,'')) <> '')::int as with_answer,
       count(*) filter (where btrim(coalesce(q.answer,'')) = '')::int  as empty
  from public.questions q join public.subjects s on s.id = q.subject_id
 where s.slug in ('physics','math','математический_анализ','history','biology','inorganic_chemistry')
 group by 1 order by 1;
```

| slug | всего | с эталоном | без эталона |
|---|---:|---:|---:|
| physics | 119 | 112 | **7** |
| math | 40 | 40 | 0 |
| математический_анализ | 31 | 31 | 0 |
| history | 85 | 82 | **3** |
| biology | 483 (из них `legacy_qbs:biology:*` — 180) | 483 | 0 |
| inorganic_chemistry | 161 | 160 | **1** |
| **итого** | **919** (legacy-банки 616) | 908 | **11** |

Все 11 пустых — `type = 'open'`, `is_published = true`, `archived_at is null`,
`source = 'manual'`, `source_key = legacy_qbs:<slug>:<...>`, привязаны к своим
`full:legacy_qbs:*` (у биологии `legacy_qbs` — 180 строк, все с эталоном).

### 1.2 Банковые JSON / `public.content_collection_items` (`ticket-bank:*`)

Именно эти числа совпадают с постановкой У-022: `ticket-banks/physics.json` 119,
`math.json` 71 (31 math + 31 матанализ + 9 mc), `history.json` 85, `biology.json` 180,
`inorganic_chemistry.json` 161. В прод-БД то же содержимое лежит в
`public.content_collection_items` (`collection_key = 'ticket-bank:<slug>'`,
`item_key = id` элемента; 1:1, расхождений `data->>'id' <> item_key` нет) —
его читает API `loadCollection`, JSON — статический fallback.

```sql
select collection_key, count(*)::int as total,
       count(*) filter (where btrim(coalesce(data->>'answer','')) = '')::int as empty
  from public.content_collection_items
 where collection_key in ('ticket-bank:physics','ticket-bank:math','ticket-bank:history',
                          'ticket-bank:biology','ticket-bank:inorganic_chemistry')
 group by 1 order by 1;
```

| предмет (банк) | всего | с эталоном ДО | без ДО | заполнимо | нет источника | стало после правки JSON |
|---|---:|---:|---:|---:|---:|---:|
| физика (`physics`) | 119 | 112 | 7 | 0 | **7** | 7 |
| математика (`math`, math + матанализ) | 71 | 71 | 0 | 0 | 0 | 0 |
| история (`history`) | 85 | 35 | 50 | **47** | **3** | 3 |
| биология (`biology`) | 180 | 66 | 114 | **114** | 0 | 0 |
| неорганика (`inorganic_chemistry`) | 161 | 160 | 1 | 0 | **1** | 1 |
| **итого** | **616** | **444** | **172** | **161** | **11** | **11** |

> У-022: «история 50/85, биология 114/180» — это банковые JSON / `content_collection_items`,
> а не `public.questions` (там 3/85 и 0/180): прод-`questions` по этим двум предметам был
> закрыт раньше (заливка 2026-12-04 из архива + `data/etalons-4-subjects-2026-12-05.sql`),
> а банк портала остался с пустыми `answer`. Расхождение `questions` ↔ `ticket-bank` было
> только в этих 161 строке.

### 1.3 `public.exam_questions` по этим предметам (билеты/экзамен)

```sql
select subject_slug, count(*)::int as total,
       count(*) filter (where btrim(coalesce(answer,'')) = '')::int as empty
  from public.exam_questions
 where subject_slug in ('physics','math','history','biology','inorganic_chemistry','математический_анализ')
 group by 1 order by 1;
```

| subject_slug | всего | без эталона | заполнимо | нет источника |
|---|---:|---:|---:|---:|
| physics | 22 | 7 | 0 | 7 |
| history | 24 | 4 | **1** | 3 |
| biology | 35 | 2 | **2** | 0 |
| inorganic_chemistry | 18 | 1 | 0 | 1 |
| математический_анализ | 31 | 0 | 0 | 0 |
| math | 0 (нет строк) | — | — | — |
| **итого** | **130** | **14** | **3** | **11** |

Все 14 пустых — `kind = 'ticket'`, `is_published = true`, `source = 'legacy_archive:medbiohim (14).zip'`.
3 из них (2 биологии + 1 история) имеют **дословно тот же текст** вопроса в `public.questions`
с непустым эталоном — они закрываются черновиком SQL. Остальные 11 — те же 11 тем без
источника, что и в §4 (дубль в двух таблицах: `questions` + `exam_questions`).

---

## 2. Где лежали ответы (проверка исходников `data/**`, `public/content/**`, `docs/**`)

| предмет | заполнимо | исходник в репозитории | совпадение | что сделано |
|---|---:|---|---|---|
| история | 47 из 50 | `data/content-raw/history-slides-2026-12-09.json` (слайды `08_История`, в т.ч. `Прочее/Послевоенный СССР.pptx`); текст ответа совпадает с эталоном прод-`questions` | 47/47 ответов **дословно** (нормализованный текст) | 47 ответов взяты из `questions` (ключ `legacy_qbs:history:<id>` 1:1) → JSON + SQL |
| биология | 114 из 114 | `data/biology/exam-questions-2026-12-09.json` (129 пар «вопрос+эталон», «Вопросы биология (1).xlsx»); внешняя сверка формулировок | 114/114 текстов вопросов (норм. сходство ≥ 0,94, медиана 1,0; 1 шт. 0,939 — обрезанное «…проблемы.» vs «…проблемы регенерации.») | 114 ответов взяты из `questions` (там они из «Билеты по биологии.docx», заливка 2026-12-04; в repo-файлах этих текстов нет — источник подтверждает покрытие тем, ответы другой редакции) → JSON + SQL |
| физика | 0 | — | — | 7 тем без эталона (§4) |
| математика | 0 (пустых нет) | — | — | — |
| неорганика | 0 | — | — | 1 тема без эталона (§4) |

Почему банк заполнен текстами из `public.questions`, а не из `data/biology/exam-questions-2026-12-09.json`:
ключ «вопрос → эталон» в `questions` совпадает с элементом банка 1:1
(`source_key = 'legacy_qbs:<slug>:' || item_key`, 100 %, без text-matching), и после
заливки банк портала и тестовый банк показывают один и тот же эталон. Файл
`data/biology/exam-questions-2026-12-09.json` — независимое подтверждение, что на все
114 тем эталон существует (и он же даёт ответы для 2 строк `exam_questions`, см. §5).

---

## 3. Что изменено

| файл | что |
|---|---|
| `public/content/portals/ticket-banks/history.json` | +47 `answer` (пустых 50 → 3), изменены только строки `"answer"`, `count`/порядок/состав не тронуты (`git diff --numstat`: 47/47) |
| `public/content/portals/ticket-banks/biology.json` | +114 `answer` (пустых 114 → 0), только `"answer"` (`git diff --numstat`: 114/114) |
| `public/content/knowledge/{biology/portal.json, biology/portal-2.json, history/portal.json, manifest.json}` | пересборка `node tools/knowledge/build_index.mjs` (индекс включает ответы билетных банков; `--check` → ok, 42 файла) |
| `database/migrations/20261220draft_subject_answers.sql` | черновик для прод-БД: 2 `update` по `content_collection_items` (47 history + 114 biology через `questions` по ключу, guard «answer пустой») + 1 `update` по `exam_questions` (3 строки), preflight/postflight select, `begin; … rollback;` |
| `docs/SUBJECT-ANSWERS-GAP-2026-12-20.md` | этот отчёт |

Проверки:
- `python3 -c "import pglast; pglast.parse_sql(...)"` — 8 statement'ов (`begin`, 3 `select`, 3 `update`, `rollback`), ошибок нет.
- Предикаты UPDATE проверены SELECT-ом по прод-БД: history **47**, biology **114**, exam_questions **3**.
- `node --test tools/knowledge/__tests__/portals.test.mjs` — 7/7 pass; `idempotent.test.mjs` — 3/3 pass; `node tools/knowledge/build_index.mjs --check` сразу после пересборки — `индекс актуален (42 файла, 15 145 574 байт)`. Позже (12:15) параллельный pack изменил `public/content/portals/mc-chem-book-3-*.json` (чужие незакоммиченные правки) — теперь `--check` краснеет уже по химии, к этому паку не относится; свой пересбор знаний для их правок не делал.
- `git diff -U0 public/content/portals/ticket-banks/ | grep -E '^[+-] ' | grep -v '"answer":'` — 0 строк (изменены только эталоны).

---

## 4. 11 тем без источника (аудированный хвост) — причины

Все 11 — открытые вопросы билетных банков `legacy_qbs:*` (опубликованы в `full:legacy_qbs:*`
и продублированы без эталона в `exam_questions`). Проверены `data/**`, `public/content/**`,
`docs/**` (поиск по ключевым словам + чтение контекста). Готовой пары «вопрос → эталон»
или дословного ответа нет; есть только лекционные упоминания — сборка из них была бы
генерацией, а не цитатой, поэтому в SQL не включены.

| # | предмет | source_key | вопрос | что есть в репозитории (почему не эталон) |
|---:|---|---|---|---|
| 1 | физика | `legacy_qbs:physics:physics-t-b960e4422c` | Волновая оптика. Интерференция и дифракция света. | только упоминания: `public/content/knowledge/physics/lectures.json` (`phys-oscillations` — интерференция колебаний; `phys-oscillations-composition` — «с волновой оптикой: явления интерференции и дифракции…»); `data/content-raw/physics-tasks-2026-12-10.json` — лекции по колебаниям. Отдельного ответа по волновой оптике нет |
| 2 | физика | `legacy_qbs:physics:physics-t-2125e430af` | Геометрическая оптика. Законы отражения и преломления. | в `knowledge/physics/portal.json` только тест-вопрос «Преломление описывается законом: Снеллиуса»; оптика глаза — в физиологии (другой предмет). Эталона нет |
| 3 | физика | `legacy_qbs:physics:physics-t-022862ee12` | Квантовая природа излучения. Фотоэффект. | в `knowledge/physics/portal.json` «работа выхода… эмиссия… фотоэлектронная (фотоэффект…)» — фрагмент чужого ответа про эмиссию; отдельного эталона нет |
| 4 | физика | `legacy_qbs:physics:physics-t-5fe9826282` | Основы термодинамики. Первое и второе начала термодинамики. | `lectures.json` `phys-cycles` — 1-е начало, циклы, фраза «это требование второго начала термодинамики»; `phys-surface-tension` — «частное проявление второго начала»; лекции химии — другой предмет. Связного ответа на билет нет |
| 5 | физика | `legacy_qbs:physics:physics-t-e250a2af05` | Радиоактивность. Ядерные реакции. | в физике — только сам вопрос; упоминания радиоактивных изотопов есть в неорганике/химии (⁹⁹ᵐTc, ¹³¹I, ⁹⁰Sr) — не эталон |
| 6 | физика | `legacy_qbs:physics:physics-t-6e2ce295ff` | Строение атома. Модели Резерфорда и Бора. | в физике — только сам вопрос; упоминания Резерфорда/Бора есть в неорганике (история открытия атома) — не эталон по физике |
| 7 | физика | `legacy_qbs:physics:physics-t-1856476083` | Элементы биофизики: мембранный потенциал, биотоки. | тема раскрыта в физиологии (`public/content/physiology/vozbudimye-sistemy.json`, лекции `vozbudimye`), но это другой предмет и другие формулировки |
| 8 | история | `legacy_qbs:history:history-t-6afc8a253f` | Отечественная война 1812 года. | в `data/content-raw/history-slides-2026-12-09.json` только упоминания: «Отечественная война 1812 г. (Бородино, изгнание Наполеона), заграничные походы (1813–1814)…» внутри ответа «Внешняя политика России в конце XVIII – первой четверти XIX вв.» (`история вопросы.docx`) и как пример исторического события. Отдельного ответа нет |
| 9 | история | `legacy_qbs:history:history-t-1d3b629832` | Российская Федерация в 1990-е годы. | **частично появился материал**: `history-slides-2026-12-09.json`, `08_История/Прочее/Послевоенный СССР.pptx`, слайды 60–72 — «Пути становления новой России» (шоковая терапия, ваучерная приватизация, 1993, идеология, внешняя политика 1992–1999, СНГ). Это лекционные слайды, не пара «вопрос→ответ»; решение — за maintainer'ом (сборный эталон medium-качества или оставить как есть) |
| 10 | история | `legacy_qbs:history:history-t-373ce6a07a` | Россия в XXI веке: внутренняя и внешняя политика. | только слайд 73 «Россия и вызовы XXI века» (`Послевоенный СССР.pptx`) — о вызовах/угрозах, не о внутренней/внешней политике 2000-х. Эталона нет |
| 11 | неорганика | `legacy_qbs:inorganic_chemistry:inorganic-t-a45d659e0c` | Коррозия металлов и методы защиты. | только фрагменты: `hoba-theory` (Cr/Mo/W/Au «коррозионностойкие»), `hoba-practical` (ингибиторы коррозии / цинковые покрытия / катодная защита — в контексте растворов Fe(II)), `lectures-phys` (гальваностегия — «защита от коррозии»). Раздела/эталона нет |

Дубли в `exam_questions` (11 строк без источника): те же темы —
`physics` 7 (`62aa07ca…`, `4948ba0e…`, `b1920501…`, `c8104626…`, `d2bfe19c…`, `e4c067b6…`, `e190fb07…`),
`history` 3 (`5b4e0c12…` 1990-е, `5b1a44f9…` 1812, `b9e53338…` XXI век),
`inorganic_chemistry` 1 (`d7f5e71e…` коррозия).

---

## 5. `exam_questions`: что закрывается черновиком (3 строки)

| id | subject_slug | вопрос | эталон из `public.questions` | источник |
|---|---|---|---:|---|
| `8f292438-9e07-f44d-9223-06233af4603b` | biology | Уровни организации живого. Человек в системе природы. | `biology-47f9125d81`, 2218 зн. | тот же текст вопроса дословно; подтверждён `data/biology/exam-questions-2026-12-09.json` (№1, ответ 712 зн.) |
| `b560e752-7f12-8a25-ca80-a3887e5ad54f` | biology | Гаструляция. Типы гаструляции. Гисто- и органогенез. | `biology-29d761614f`, 1117 зн. | тот же текст; `data/biology/exam-questions-2026-12-09.json` (№18, ответ 1068 зн.) |
| `ec0790e7-44a8-caab-f568-a70d59fdb5fa` | history | Эпоха дворцовых переворотов (1725-1762). | `history-t-9fbb29b030`, 289 зн. | тот же текст; ответ дословно в `history-slides-2026-12-09.json` |

Остальные 11 пустых `exam_questions` — из §4 (источника нет).

---

## 6. Осталось / что учесть

1. **11 тем без источника** (§4). Нужно решение maintainer'а: либо оставить пустыми
   (в `questions` это видно в базе вопросов, в `exam_questions` — опубликованные билеты),
   либо отдельной задачей собрать эталоны по лекциям (физика — оптика/атом/ядерная/термодинамика,
   история 1812/1990-е/XXI, неорганика — коррозия). Сейчас — только `report`.
2. **SQL-черновик не применялся** (прод только SELECT). После ревью и применения
   `database/migrations/20261220draft_subject_answers.sql` (заменить `rollback` на `commit`)
   ожидаемые счётчики: `content_collection_items` `ticket-bank:history` 50 → 3,
   `ticket-bank:biology` 114 → 0; `exam_questions` biology 2 → 0, history 4 → 3.
3. **`content_collections.source_sha256`** у `ticket-bank:history`/`ticket-bank:biology`
   в прод-БД остался от старых JSON. После мержа обновлённых JSON штатный путь —
   `node tools/content/import_collections.mjs` (dry-run по умолчанию; `--apply` — при допуске):
   он перезальёт элементы (те же значения, идемпотентно) и обновит sha/version.
4. **`knowledge_shards` в прод-БД** (41 шард) не обновлялись — пересобранные
   `public/content/knowledge/**` (42 файла) попадут в БД тем же импортом/пересборкой
   отдельным шагом.
5. Вне задачи: У-001 — 526 пустых `exam_questions` (chem 267, histology 229, physiology 16
   и т.д.); `questions` по химии (`chemistry_organic_physical`) — 421 пустой (410 open),
   это не предметы У-022.
