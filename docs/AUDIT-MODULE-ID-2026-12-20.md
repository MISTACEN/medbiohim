# Аудит `questions.module_id` — У-083 и У-084 (pack-82, волна 9)

**Дата:** 2026-12-20
**База:** прод-БД PostgreSQL 17.6 (`current_database() = postgres`, снимок `now() = 2026-12-19T14:48:01.279Z`), подключение через `DB_URL` из `.env.local` node-скриптом в scratch, **только `select`** (`probe_module_id*.mjs`, 8 скриптов, ни одного `insert/update/delete`).
**Репозиторий:** `medbiohim-main`, `main`, `HEAD = fd2f32a272b185a8f19d3ed039c02fad262fb35b`; чужие правки рабочего дерева не трогались.
**Итог:** У-083 — **already-done** (в прод-БД 5 вопросов кинетики уже имеют `module_id` и `topic_id`); У-084 — цифры 1147 / 1152 **не воспроизводятся**, 738 воспроизводится, но означает другое (см. §3).

---

## 1. Как считалось (воспроизводимые `select`)

Все числа ниже — вывод `node probe_module_id3.mjs` / `probe_module_id2.mjs` / `probe_module_id7.mjs` (scratch), запросы — чистые `select`.

Глобально, `public.questions`:

| срез | всего | `module_id is not null` | `module_id is null` |
|---|---|---|---|
| все строки | **9772** | **7759** | **2013** |
| `is_published` (все статусы архива) | 7751 | — | — |
| «живые» (`is_published and archived_at is null`) | **7751** | **6177** | **1574** |

Активная химия (`subjects.id = 67f64120-ceac-45bf-a0cf-55d07b5379cc`, `slug = chemistry_organic_physical`, «Органическая и физическая химия»):

| срез | всего | с `module_id` | без `module_id` |
|---|---|---|---|
| все строки | **3293** | **2383** | **910** |
| опубликованные (`is_published`) | **2091** | **1348** | **743** |
| «живые» (`is_published and archived_at is null`) | **2091** | **1348** | **743** |

Кросс-таблица «живых» вопросов химии (2091) по `module_id`/`topic_id`:

| `module_id` | `topic_id` | живых |
|---|---|---|
| есть | есть | **1348** |
| есть | нет | 0 |
| нет | есть | **5** |
| нет | нет | **738** |

- У активной химии **ровно один модуль**: `3dfb946f-6b80-4b76-8755-7c858d6f7538` — «План занятий 2026/2027 — органическая и физическая химия» (`order_index = 1`, `is_published = true`), в нём **2383** вопроса (1348 живых опубликованных).
- В `public.topics` у этого модуля 22 темы: 21 «учебная» (order 1–21) + `8d5fc4a3-a4c0-4df4-a0a1-6e621579a684` — «Химическая кинетика и катализ» (order 22, published, `archived_at is null`), и в ней ровно **5** вопросов.
- Все 2091 живых вопроса химии имеют связь в `test_questions` (`count(distinct q.id) = 2091`), т.е. тесты держатся на `test_questions`, а не на `questions.module_id`.
- `module_id` во всей схеме `public` — только `uuid` (проверено `information_schema.columns where column_name ilike '%module%'`: `questions`, `topics`, `tests`, `materials`, `curriculum_items`, `exam_questions.plan_module_id`, `trainer_feed_cards.plan_module_id` — все `uuid`; `module_key` — `text`). **Чисел 1147/738/1152 как id модулей в БД не существует** — это счётчики, а не id.

---

## 2. У-083 — 5 вопросов `mc-orgchem-chem-kinetics`: already-done в прод-БД

`select id, source_key, subject_id, module_id, topic_id, created_at, type, is_published, archived_at from public.questions where source_key like 'spaceweb:orgchem-chem-kinetics:%'`:

| id | source_key | `module_id` | `topic_id` | создан | статус |
|---|---|---|---|---|---|
| `c7794c87-8520-4dc9-8421-cd73b7940c0e` | `spaceweb:orgchem-chem-kinetics:ck1` | `3dfb946f-6b80-4b76-8755-7c858d6f7538` | `8d5fc4a3-a4c0-4df4-a0a1-6e621579a684` | 2026-10-16 20:59:27Z | published, live, mcq |
| `f62b3c33-0cc6-4a83-b45d-1ac17c80f698` | `…:ck2` | `3dfb946f-…` | `8d5fc4a3-…` | 2026-10-16 20:59:27Z | published, live, mcq |
| `94be976a-3b07-46b8-b1a2-7163feb53bd8` | `…:ck3` | `3dfb946f-…` | `8d5fc4a3-…` | 2026-10-16 20:59:27Z | published, live, mcq |
| `50a5e3fc-39d4-4e3a-ad48-4baa5f444114` | `…:ck4` | `3dfb946f-…` | `8d5fc4a3-…` | 2026-10-16 20:59:27Z | published, live, mcq |
| `ecfd03b0-636c-4a10-b006-57d37acd1af7` | `…:ck5` | `3dfb946f-…` | `8d5fc4a3-…` | 2026-10-16 20:59:27Z | published, live, mcq |

Все 5: `subject_id = 67f64120-…`, `is_published = true`, `archived_at is null`, `answer_status = known`, `type = mcq`, связаны с тестами «Химическая кинетика» (опубликованный и черновой) через `test_questions`.

**Вывод по У-083:** привязывать нечего — `module_id` заполнен (`3dfb946f-…`, единственный модуль активной химии), тема `8d5fc4a3-…` («Химическая кинетика и катализ») существует, published. Утверждение старых документов «topic=Физхимия, module_id NULL» **устарело**: в текущем прод-состоянии `topic_id` — «Химическая кинетика и катализ» (order 22), а не «Физхимия».
- Миграция `database/migrations/20261017150000_restore_chemistry_kinetics_test.sql` вставляет эти 5 вопросов **без** `module_id/topic_id` и в `ON CONFLICT DO UPDATE` их не трогает — повторный прогон привязку не сбросит. Сама тема `8d5fc4a3-…` в репозитории не упоминается (grep по `database docs tools scripts src` — 0 совпадений), т.е. тема и привязка сделаны в БД мимо репозитория.
- В `public/content/portals/mc-orgchem-chem-kinetics.json` поля `module_id`/`topic_id` отсутствуют (только `"topic": "Физхимия"`), т.е. JSON-банк module_id не переносит — трогать контент не нужно.

---

## 3. У-084 — сверка `module_id`: 1147 vs 738/1152

### Что было в источниках
- `docs/CHEM-SUBJECT-DUPLICATES-2026-12-02.md:76-78`: «к темам привязано **738** опубликованных вопросов, к модулю — **1241**. Остальные опубликованные вопросы (**1152** из 1816) идут с `module_id IS NULL`».
- `docs/CHEM-SUBJECT-CLEANUP-PLAN-2026-12-02.md:40`: «**738** опубликованных вопросов привязаны к модулю, остальные **1152** у вопросов химии идут без модуля».
- Реестр улучшений (`.agent-system`/`improvements.json`, У-084): «`module_id`: **1147** заполнено, 5 без модуля». Ни в одном файле репозитория (docs, tasks, git-история по docs) числа **1147** нет — проверить его формулу нельзя.
- Тот же 2026-12-02 документ внутренне противоречив: 738 + 1152 = **1890** ≠ 1816 (опубликованные), а 1241 + 1152 = 2393. Два документа называют 738 то «к темам», то «к модулю».

### Что показывает прод-БД сейчас (снимок 2026-12-19/20)

| цифра | воспроизводится ли | где именно |
|---|---|---|
| **738** | **да, 1 в 1** | `chem_live` с `module_id is null and topic_id is null` = **738** |
| 1152 | **нет** | ни один срез не даёт 1152; ближайшее — chem published без `module_id` = **743** |
| 1147 | **нет** | ни один срез не даёт 1147; chem live с `module_id` = **1348**, chem с `module_id` (все) = **2383** |
| 1241 (из док. 12-02) | **нет** | chem live с `module_id` = **1348** |

Проверка совпадений: `probe_module_id5.mjs` прогнал ~20 срезов (`provenance_source`, префиксы `source_key`, `type`, `difficulty`, месяц `created_at`, `is_published/archived_at`, по предметам, тесты) и искал точные 1147/1152/738 → `HITS exact 1147/1152/738: none`. В `probe_module_id3.mjs` 738 совпало единственным способом — живые опубликованные вопросы химии с `module_id is null and topic_id is null`.

Почему цифры разошлись: 2026-12-02 у химии было 2500 вопросов / 1816 опубликованных (файл `CHEM-SUBJECT-DUPLICATES`), к 2026-12-19 — **3293 / 2091**: с 2026-12-11 по 2026-12-15 прошли импорты, добавившие **738** живых вопросов без темы и модуля (`created_at` 12-15 → 428, 12-12 → 254, 12-11 → 55, 11-17 → 1). Старые числа 1147/1152/1241 — снимок до этих импортов (и частично неверно посчитанный), в текущей БД не живут.

### Итоговая картина по химии (актуально для решений)

| что | сколько | можно ли привязать автоматически |
|---|---|---|
| живые с `module_id` (и `topic_id`) | **1348** | — уже привязано; полностью совпадает с `module 3dfb946f-…` |
| живые без `module_id`, но с `topic_id` | **5** | **да**: тема однозначно указывает на модуль `3dfb946f-…` |
| живые без `module_id` и без `topic_id` | **738** | нет — нет ни темы, ни модуля; это `portal_mc:*` импорты 11–15.12.2026, нужен маппинг «вопрос → тема» (отдельная задача) |
| химия всего с `topic_id`, но `module_id is null` (включая архив) | **105** (5 живых published + 1 живой unpublished `d73c9ba9-…` + 99 archived) | да: `module_id = topics.module_id` |

Смежное (вне скоупа, для сведения, `module_id is null and topic_id is not null`): гистология — **200** published live и 20 archived/unpublished, физиология — **3** published live. В их темах `module_id` тоже заполнен — тот же приём применим отдельной задачей.

---

## 4. Черновик SQL

Черновик: `database/migrations/20261220draft_questions_module_id.sql` — **НЕ применять**, только ревью.

Что в нём:
1. Preflight-`select` (ожидаемые числа: 2091 живых химии, 1348/5/738, 5 вопросов кинетики с `module_id`).
2. **Блок У-083** — `update public.questions … set module_id = '3dfb946f-…' where source_key like 'spaceweb:orgchem-chem-kinetics:ck%' and module_id is null` → **ожидается 0 строк** (доказательство, что фикс идемпотентен и уже сделан).
3. **Блок «5 сирот methodichka»** — `update … set module_id = '3dfb946f-…' where id in (5 uuid) and module_id is null and topic_id is not null` → **ожидается 5 строк**: `01f4ecbd-…`, `052653a3-…`, `7654f65b-…`, `fd16d80f-…`, `cedab639-…` (живые published, `topic_id` есть, `module_id is null`).
4. **Опциональный блок** — обобщённый `update … from public.topics t where q.topic_id = t.id and q.subject_id = '67f64120-…' and q.module_id is null and t.module_id is not null` → **ожидается 105 строк** (5 + 1 + 99). В драфте закомментирован как решение на усмотрение ревьюера (архивные 99 — не обязательны).
5. Postflight-`select` и `rollback;` в конце (при утверждении заменить на `commit;`).

Ожидаемые счётчики строк в черновике проверены **только `select`** (без выполнения `update`), `probe_module_id9.mjs`:

```
preflight: [{"chem_all":3293,"chem_live":2091,"live_with_module":1348,"live_without_module":743,"live_no_module_with_topic":5,"live_no_module_no_topic":738}]
block1 rows matched (expect 0): 0
block2 rows matched (expect 5): 5
block3 rows matched (expect 105): 105
topics.module_id of matched block3 distinct: [{"module_id":"3dfb946f-6b80-4b76-8755-7c858d6f7538","n":105}]
postflight baseline: [{"module_filled":2383,"live_without_module":743,"live_no_module_with_topic":5,"no_module_with_topic_all":105,"no_module_no_topic_all":805}]
foreign module rows (expect 0): 0
```

Чего в черновике **нет сознательно**: UPDATE для 738 вопросов без темы и модуля — привязка «на глаз» к модулю `3dfb946f-…` формально возможна (модуль у химии один), но эти вопросы не имеют и темы; в БД-фикс без маппинга по темам это не делается. Решение — отдельной задачей.

Риски/что учесть при применении:
- `questions.module_id` → FK `questions_module_id_fkey references modules(id) on delete cascade`; `topic_id` → FK на `topics(id)`; триггеров на `questions` нет (проверено `pg_trigger`). Индексы `questions_module_id_idx` и `questions_subject_module_topic_idx` существуют.
- Все 2091 живых вопросов химии уже в `test_questions`, поэтому `module_id` влияет только на отображение принадлежности к модулю/фильтры, а не на состав тестов.
- Модуль у активной химии один (`3dfb946f-…`), значение `module_id` для всех «сирот» однозначно выводится из `topics.module_id`.

---

## 5. Сводка

| id | статус | файлы:строки | доказательство |
|---|---|---|---|
| У-083 (5 вопросов `mc-orgchem-chem-kinetics` без `module_id`) | **already-done** | `docs/AUDIT-MODULE-ID-2026-12-20.md` §2; `database/migrations/20261220draft_questions_module_id.sql` (блок 2, ожидается 0 строк); исходник: `database/migrations/20261017150000_restore_chemistry_kinetics_test.sql:24-31` | `select id, source_key, module_id, topic_id from public.questions where source_key like 'spaceweb:orgchem-chem-kinetics:%'` → 5 строк, у всех `module_id = 3dfb946f-…`, `topic_id = 8d5fc4a3-…` |
| У-084 (`module_id`: 1147 vs 738/1152) | **report** (пересчитано; 738 воспроизводится, 1147 и 1152 — нет) | `docs/AUDIT-MODULE-ID-2026-12-20.md` §1, §3 | `select count(*) from public.questions where subject_id='67f64120-…' and is_published and archived_at is null` → 2091 = 1348 (module) + 5 (без module, с topic) + 738 (без module и topic); срезов с 1147/1152 нет |
| Новые файлы | — | `docs/AUDIT-MODULE-ID-2026-12-20.md`, `database/migrations/20261220draft_questions_module_id.sql` | оба новые, в прод-БД ничего не писалось (только `select`) |

**осталось:**
- применить `20261220draft_questions_module_id.sql` после ревью (блок 3 — 5 methodichka-вопросов, опц. блок 4 — ещё 100 с темой); в драфте в конце `rollback;` → заменить на `commit;` при утверждении;
- 738 живых вопросов химии без темы и модуля (`portal_mc:*`, импорты 2026-12-11…12-15) — отдельная задача на маппинг «вопрос → тема» (без темы `module_id` не выводится);
- при желании — тот же приём для гистологии (200 живых с темой без модуля) и физиологии (3) отдельными задачами;
- обновить устаревшие строки `docs/CHEM-SUBJECT-CLEANUP-PLAN-2026-12-02.md:40` и `docs/CHEM-SUBJECT-DUPLICATES-2026-12-02.md:76-78` (другой файл/другая задача) — «topic=Физхимия, module_id NULL» и «738 к темам / 1152 null» больше не соответствуют БД.

**чужой файл:** нет — `workers/api/src/index.ts`, `package.json` и код не менялись; скрипты-пробы лежат в scratch (`probe_module_id.mjs` … `probe_module_id8.mjs`), в репозиторий не добавлены.
