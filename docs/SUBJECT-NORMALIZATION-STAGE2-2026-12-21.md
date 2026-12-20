# SUBJ-NORMALIZE этап 2 — контент физики/математики на дисциплины (черновик SQL + план правок)

Дата: 2026-12-21 (волна 22, pack-215)
Статус: **отчёт + черновик, НЕ применять, не коммитить**
Режим: прод-БД только чтение + dry-прогон черновика в одной транзакции с `rollback;` (данные не изменены — проверено снимком до/после).

Git: на старте `661ce039253d69d02bc24b369fe5117ba61afbad`. В рабочем дереве уже были чужие незакоммиченные правки (untracked `docs/ADMIN-DESTRUCTIVE-GUARD-REVISION-2026-12-21.md`, `docs/GPT-VERIFY-2026-12-21.md`; позже другие дети/координатор изменили `seeds/content/knowledge/**`, `src/components/search/SearchResults.tsx`, `src/lib/api/admin.ts`, `src/lib/endpoints.ts`, добавили `src/app/admin/jobs/`, `src/components/jobs/`, `workers/api/src/routes/jobs-status.ts` и др.) — **не трогал**. Мои файлы: `database/migrations/20261221draft_subject_normalization_stage2.sql`, `docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md`.

Предусловие выполнено координатором (этап 1 применён): `optics` (s3, 108/3/Зачёт, id `1d0ce209…`) и `mechanics_electricity` (s2, 144/4/Экзамен, id `2771c184…`) активны, slug заданы.

---

## 1. Что сделано (итог)

| что | результат |
|---|---|
| Математика (`math` `d4094aa8…`) | 40 вопросов (18 pub open + 9 mcq + 13 archived-дублей) и 3 теста → `математический_анализ` (`9ae0d620…`, active s1), module/topic → существующие `f7e892ba…`/`24dd67f9…`; коллекции `lecture-set:math`, `ticket-bank:math` → `subject_slug='математический_анализ'`; 31 `exam_questions` и 2 `ticket_banks` → `subject_id` активной строки s1; модуль/тема контейнера погашены; контейнер `math` → `is_active=false, slug=null` (**UPDATE 1**) |
| Физика (`physics` `95a82e82…`) | 88 open с непустым `topic` + 5 mcq «Механика» → `mechanics_electricity`; 4 mcq «Оптика» → `optics`; созданы 2 модуля + 2 темы («… — банк вопросов»); тесты `portal_mc_test:physics-phys-mech` / `-optics` → к своим дисциплинам |
| 22 open без темы (общий курс, `tickets.json`) | **не переносятся — решение владельца**; остаются на контейнере `physics` вместе с `full:legacy_qbs:physics` (119, не делится этим SQL), модулем/темой `physics`, коллекциями `lecture-set:phys`/`ticket-bank:physics`, `ticket_bank` physics и 22 `exam_questions` |
| Архивация `physics` | **заблокирована гардами**: UPDATE вернул 0 строк (на контейнере 22 вопроса, 1 тест, 2 коллекции, 1 опубликованный модуль) |
| `probability` | уже нормализована (27 mcq, 1 тест, 31 пара расписания, 47 `exam_questions`, 1 gradebook) — изменений нет |
| `schedule_entries` | не трогаем: 28 пар оптики уже на `1d0ce209…`, 31 probability — на `5511de1a…`; на physics/math/mechanics/матанализе 0 пар |
| `site_content` `subject_plan:optics` | проверено: `slug/subject_slug='optics'`, 28 недель, 2 курс/3 семестр, 18 ч лекций + 57 ч практики, зачёт — совпадает со строкой s3; после этапа 1 RPC `medbiohim_get_student_subject_plan('optics')` резолвит subject. **Правка payload не нужна.** `subject_plan:mechanics_electricity` в `site_content` отсутствует (плана нет) |
| `knowledge_shards` | в SQL не меняются: 4 шарда (`physics/lectures` 96 чанков, `physics/portal` 129, `math/lectures` 64, `math/portal` 58) содержат url `/subjects/physics?...`, `/subjects/math?...` — нужна пересборка скриптом после правок кода (команды — §5) |
| `subjects.archived_at` | **колонки нет** (18 колонок: id, code, name, short_name, description, created_at, course_number, semester, control_type, lecture_hours, practice_hours, is_active, slug, self_study_hours, total_hours, credits, specialty_slug, color_hex) — архивация только `is_active=false, slug=null` (как в плане) |

---

## 2. Факты из БД (SELECT 2026-12-21, до шага)

### subjects (9 релевантных строк)

| id | slug | name | s | часы | з.е. | контроль | active |
|---|---|---|---:|---:|---:|---|---|
| `95a82e82…` | `physics` | Физика | 3 | 108 | 3.00 | Зачет | да (контейнер) |
| `d4094aa8…` | `math` | Математика | 3 | 180 | 5.00 | Экзамен | да (контейнер) |
| `5511de1a…` | `probability` | Теория вероятности и мат. статистика | 3 | 180 | 5.00 | Экзамен | да |
| `9ae0d620…` | `математический_анализ` | Математический анализ | 1 | 108 | 3.00 | Зачет | да (s1) |
| `2b1e2939…` | null | Математический анализ | 2 | 144 | 4.00 | Экзамен | нет (s2) |
| `b048d072…` | null | Механика, электричество | 1 | 108 | 3.00 | Зачет | нет (s1) |
| `2771c184…` | `mechanics_electricity` | Механика, электричество | 2 | 144 | 4.00 | Экзамен | да (s2) |
| `1d0ce209…` | `optics` | Оптика, атомная физика | 3 | 108 | 3.00 | Зачет | да (s3) |
| `b2e317b4…` | null | Оптика, атомная физика | 4 | 108 | 3.00 | Зачет | нет (s4) |

### tests / questions / modules

| subjects | тестов | вопросы | модуль/тема |
|---|---:|---|---|
| `physics` | 3: `full:legacy_qbs:physics` (119), `portal_mc_test:physics-phys-mech` (5), `…-optics` (4) | 119 = 110 open + 9 mcq | `ff6be070…` «Физика» + тема `0279f256…` «Физика — банк вопросов» (119) |
| `math` | 3: `full:legacy_qbs:math` (40), `portal_mc_test:math-math-derivatives-basic` (4), `…-vectors-basic` (5) | 40 = 18 pub open + 9 pub mcq + **13 archived unpub open** | `39e8ac50…` «Математика» + тема `4ff11299…` (40) |
| `математический_анализ` | 1: `full:legacy_qbs:математический_анализ` (31) | 31 open pub | `f7e892ba…` «Математический анализ» + тема `24dd67f9…` (31) |
| `probability` | 1 (27) | 27 mcq pub | `1248b5e5…` (27) |
| `optics` / `mechanics_electricity` | 0 / 0 | 0 / 0 | **0 модулей/тем** |

Все 8 тестов: `is_published=true`, `archived_at is null`. `questions.source_key` = `legacy_qbs:<bank>:<json id>` — сопоставление с JSON 1:1 (physics 119/119, math 40 — подмножество 71 item'ов `math.json`).

### Разбор банка physics (`seeds/content/portals/ticket-banks/physics.json`, `topic`)

| группа | n | куда в черновике |
|---|---:|---|
| open с непустым `topic` (Акустика 6, Гидродинамика 9, Колебания и волны 12, Магнетизм 6, Механика 23, Молекулярная физика 4, Общие вопросы 1, Термодинамика 2, Физика твердого тела 5, Электрические колебания 1, Электричество 16, Электромагнетизм 3) | **88** | `mechanics_electricity` — по `docs/PHYSICS-MATH-ETALONS-2026-12-05.md` §2.1 это дословно официальный список вопросов экзамена «Механика, электричество» (сем. 02); тем оптики/атомной физики среди 88 нет |
| mcq `topic='Механика'` (pm1–pm5, тест `physics-phys-mech`) | 5 | `mechanics_electricity` |
| mcq `topic='Оптика'` (po1–po4, тест `physics-phys-optics`) | 4 | `optics` |
| open с пустым `topic` (`tickets.json`, общий курс) | **22** | остаются на `physics` — **решение владельца** |

22 общих вопроса (по порядку банка): 1 Кинематика материальной точки; 2 Законы Ньютона; 3 Работа и энергия; 4 Законы сохранения импульса; 5 Динамика вращательного движения; 6 Закон всемирного тяготения; 7 Механические колебания и волны; 8 Звук; 9 Основы термодинамики; 10 Идеальный газ; 11 Электрический заряд. Закон Кулона; 12 Потенциал и разность потенциалов. Конденсаторы; 13 Законы постоянного тока; 14 Магнитное поле; 15 Электромагнитная индукция; 16 Электромагнитные колебания. Переменный ток; 17 Геометрическая оптика; 18 Волновая оптика; 19 Квантовая природа излучения. Фотоэффект; 20 Строение атома; 21 Радиоактивность. Ядерные реакции; 22 Элементы биофизики (мембранный потенциал, биотоки). Все `is_published=true`, `archived_at is null`, ответы пустые (кроме 9 mcq). По эталонам (док. §4): 21 из 22 без ключей; п.6 перекрывается с п.27 списка 1–90. Список `source_key` — в SQL-черновике §2.6 (комментарий).

### Разбор банка math и 13 дублей

- `math.json`: 71 item = 31 open `subject_slug='математический_анализ'` (`kind=ticket`, без темы) + 40 `subject_slug='math'` (31 open + 9 mcq с темами: Векторная алгебра 4 open + 5 mcq, Производная функции 3+4, Интегральное исчисление 10, Дифференциальные уравнения 3, Матрицы и определители 3, СЛАУ 2, Функции одной переменной 3, Частные производные 3).
- В БД `math` 40 строк: **18 published open** + **9 published mcq** + **13 archived (`archived_at is not null`), `is_published=false`** open.
- Эти 13 — ровно пары по `text_key` к 13 из 31 опубликованных строк `математический_анализ` (`dup_pairs=13`, `dup_published=0`, `dup_archived=13`).
- **Какие опубликованные оставить:** канон — 31 опубликованный вопрос `математический_анализ` (дословно официальный список экзамена, `docs/PHYSICS-MATH-ETALONS-2026-12-05.md` §2.1/2.3); 13 дублей не публиковать (уже archived+unpublished) — после переноса они остаются `archived`, публикация не возвращается. Из 40 строк `full:legacy_qbs:math` 13 дублей привязаны к тесту (проверено: 13 `test_questions`), но RPC `medbiohim_start_test_attempt` берёт только `is_published and archived_at is null`, поэтому в попытку попадают 27 живых (18 open + 9 mcq). Удалять 13 дублей в этом SQL нельзя (сломает 13 связей теста) — отдельная контент-задача после решения по тесту.
- Тема «вероятность/статистика» в `math.json` отсутствует → в `probability` из `math` **ничего не переносится**; `probability` уже имеет собственный банк (27 mcq).

### Прочие привязки (SELECT)

| сущность | факт | в черновике |
|---|---|---|
| `content_collections` (4) | `lecture-set:math` (13, slug math), `ticket-bank:math` (71, slug math, «Математический анализ»), `lecture-set:phys` (13, slug physics, «Медицинская и биологическая физика»), `ticket-bank:physics` (119, slug physics) | math-коллекции → `математический_анализ` (ключи не меняем, `metadata` не трогаем); physics-коллекции остаются до решения по 22/лекциям |
| `exam_questions` | physics 22 (`subject_id=physics`, `topic=''`), probability 47, математический_анализ 31 (`subject_slug` верный, но `subject_id=2b1e2939…` — неактивная s2); с `subject_slug='math'` — 0 | 31 мат.анализа → `subject_id=9ae0d620…` (чинит счётчик карточки `subjects.ts:219`); 22 physics остаются до решения |
| `ticket_banks` | `82474af9…` «Экзаменационный банк — Математика» (subject_id math, slug math); `1b49506e…` «Билеты по мат.анализу — legacy-банк» (subject_id **2b1e2939 s2**, slug математический_анализ); `1ebe2513…` «Билеты по физике — legacy-банк» (physics) | math-банк → `subject_id=9ae0d620, subject_slug/name='математический_анализ'`; legacy-банк мат.анализа → `subject_id=9ae0d620`; physics-банк остаётся (22 общих вопроса) |
| `schedule_entries` | optics 28, probability 31; physics/math/optics-s4/mechanics 0 | не трогаем |
| `site_content` | `subject_plan:optics` (slug optics, 28 недель), `subject_plan:probability` (31); physics/math/mechanics планов нет | не трогаем (проверено) |
| `knowledge_shards` | physics 2 + math 2 (4 строки; payload ссылается на `/subjects/physics?...`, `/subjects/math?...`) | пересборка скриптом, см. §5 |
| `materials` | 31 docx на `subject_id=physics` (созданы 2026-12-17; заголовки и по физике, и по математике: «Колебания…», «Математика: основное определение» и т.п.) | **не трогаем** — состав смешанный, механического правила нет; решение владельца (разнести по дисциплинам/оставить) |
| `academic_progress_history` / `student_academic_states` | physics 9/2, math 9/2 (все `percent=0`, `not_started`, `source=auto_sync`), optics 175/6, probability 178/6 | **не трогаем**: это auto_sync-снимки контейнеров; новых записей для механики/матанализа (s1) нет — заполнит auto_sync |
| `test_curriculum_map` | **VIEW** (не таблица): пересчёта не требует | — |
| прочее с `subject_id`/`subject_slug` | `study_plans`, `card_packs`, `trainings`, `user_preparations`, `user_subject_progress`, `srs_cards`, `materials`(кроме 31), `homeworks`, `cases`, `teacher_*`, `workshop_items`, `tickets`, `trainer_feed_cards`, `ai_study_plan_items`, `reference_entries` — по physics/math/optics/mechanics/матанализу/probability строк нет (кроме перечисленного выше) | — |

---

## 3. Черновик SQL: `database/migrations/20261221draft_subject_normalization_stage2.sql`

Всё в одной транзакции, в конце `rollback;`. Блоки: 0 preflight (7 SELECT), 1 математика (9 UPDATE), 2 физика (4 INSERT + 6 UPDATE), 3 postflight (7 SELECT), 4 закомментированный блок knowledge_shards. Гарды — в `WHERE` (без исключений); каждая операция помечена «ожидается N».

### Ожидаемые и фактические (dry) rowCount

| блок | операция | ожидалось | dry-прогон |
|---|---|---:|---:|
| 1.1 | `questions` math → 9ae0d620 (+module/topic) | 40 | 40 |
| 1.2 | `tests` math → 9ae0d620 (+module/topic) | 3 | 3 |
| 1.3 | `content_collections` lecture-set:math, ticket-bank:math → 'математический_анализ' | 2 | 2 |
| 1.4 | `exam_questions` мат.анализа: subject_id s2 → s1 | 31 | 31 |
| 1.5 | `ticket_banks` «Экзаменационный банк — Математика» → мат.анализ | 1 | 1 |
| 1.6 | `ticket_banks` «Билеты по мат.анализу»: subject_id s2 → s1 | 1 | 1 |
| 1.7 | тема `4ff11299…` archived, модуль `39e8ac50…` unpub | 1 / 1 | 1 / 1 |
| 1.8 | `subjects` math: is_active=false, slug=null | 1 | 1 |
| 2.1 | INSERT модуль/тема механики (id `c2150001-…01`, `c2150002-…01`), оптики (`c2150001-…02`, `c2150002-…02`) | 4 | 4 |
| 2.2 | 88 open с topic → mechanics_electricity | 88 | 88 |
| 2.3 | 5 mcq pm1–pm5 → mechanics_electricity | 5 | 5 |
| 2.4 | 4 mcq po1–po4 → optics | 4 | 4 |
| 2.5 | тесты physics-phys-mech / -optics → mechanics / optics | 1 / 1 | 1 / 1 |
| 2.7 | архивация physics (гарды) | **0** (заблокировано) | 0 |

Postflight (внутри транзакции): mechanics 93 вопроса / 1 тест / 1 модуль; optics 4 / 1 / 1; physics 22 / 1 (`full`, 119 связей) / 1; математический_анализ 71 вопрос (58 живых: 31+18+9) / 4 теста / 1 модуль; math 0 / 0 / 0 модулей опубликованных, `slug=null`, `is_active=false`; probability без изменений (27 / 1 / 1); дублей активных slug — 0; `dup_text_keys=13`, `live_dup_keys=0`, `inactive_rows=13`; `exam_questions`: 22 physics на physics, 31 мат.анализа на `9ae0d620…`; коллекции: math-коллекции на `математический_анализ`, physics-коллекции без изменений.

Идентификаторы новых модулей/тем выбраны детерминированно (`c2150001-0000-4000-8000-000000000001/2`, `c2150002-0000-4000-8000-000000000001/2`); проверено — в БД таких id нет (0 строк).

---

## 4. Проверки (команды + вывод)

```
# 1. Синтаксис парсером PostgreSQL (pglast 8.9)
python3 -c "import pglast; s=pglast.parse_sql(open('database/migrations/20261221draft_subject_normalization_stage2.sql',encoding='utf-8').read()); print(len(s))"
→ pglast OK, statements: 35
  Counter({'UpdateStmt': 15, 'SelectStmt': 14, 'InsertStmt': 4, 'TransactionStmt': 2})

# 2. Dry-прогон всего файла одной транзакцией (BEGIN … ROLLBACK), node + pg, DB_URL из .env.local
node .tmp/pack215/dryrun.mjs
→ results: 35; UPDATE rowCount: 40,3,2,31,1,1,1,1,1; INSERT 1,1,1,1; UPDATE 88,5,4,1,1; UPDATE 0 (physics)
→ SELECT #28 (postflight): mechanics 1/93/93/1, optics 1/4/4/1, physics 1/22/22/1,
  probability 1/27/27/1, мат.анализ 4/71/58/1, math 0/0/0/0 (slug=null, active=false)
→ SELECT #29 дубли активных slug: 0 строк
→ SELECT #30: mechanics open 88 + mcq 5; optics mcq 4; physics open 22;
  мат.анализ open pub 49 (31+18), mcq 9, open archived 13
→ SELECT #31: dup_text_keys=13, live_dup_keys=0, inactive_rows=13
→ SELECT #32: exam_questions physics 22 (physics), мат.анализ 31 (9ae0d620…)
→ SELECT #33: 7 тестов по дисциплинам (full physics 119 на physics; math-тесты 3 + мат.анализ на мат.анализе)
→ BEFORE {"math_tests":3,"math_q":40,"phys_q":119,"matan_q":31,"math_slug":"math","math_active":true,"new_modules":0,"shards":4}
  AFTER  {"math_tests":3,"math_q":40,"phys_q":119,"matan_q":31,"math_slug":"math","math_active":true,"new_modules":0,"shards":4}
  UNCHANGED true
```

Preflight (`#2–#8`) совпал с ожиданиями: этап 1 на месте (2 строки: optics/mechanics active); counts physics 3/119/1, math 3/40/1, probability 1/27/1, мат.анализ 1/31/1, optics/mechanics 0/0/0; дубли 13 (0 pub, 13 archived); модулей у optics/mechanics 0; коллекции 4; exam_questions 22/47/31(+s2); ticket_banks 3.

---

## 5. Что делать КОДОМ в следующем паке (после применения SQL)

### A. Критично до любого повторного запуска импортёров

| файл:строки | что |
|---|---|
| `tools/portals/import_questions_to_supabase.mjs:18-27,78-86` | `SUBJECT_IDS`: `physics → 95a82e82…`, `math → d4094aa8…` — после переноса конфликт `(subject_id, source_key)` не сработает и повторный запуск **вставит дубли 119+40 вопросов обратно в контейнеры** (`on conflict do nothing`). Обновить маппинг/source_key (или запретить физику/математику в импортёре); `:70` — спец-обработка `subject_slug==='математический_анализ'` |
| `tools/subject-tests/lib/banks.mjs:18-24` | `BANKS`: `legacy_qbs:physics → physics`, `legacy_qbs:math → math` — после переноса обновить subject/ключи (иначе `seed_subject_banks.mjs` создаст модуль/тест на контейнере или упадёт на preflight) |
| `tools/content/seed_subject_banks.mjs` | опирается на `BANKS`/`allow-duplicate-slug`; не запускать вслепую после смены slug |

### B. Фронт/воркер (ключи, slug-карты, ленты)

| файл:строки | что |
|---|---|
| `src/lib/subjectSlug.ts:11-24` | `SUBJECT_SLUG_ALIASES`: добавить `mechanics_electricity`; решить судьбу `physics`/`math` (math алиасит `математический_анализ`); после архивации physics — алиас/редирект |
| `src/lib/subjectSlug.ts:26-45` | `SUBJECT_HAS_TICKET_BANK`: `physics/math/математический_анализ` true, `optics/probability` false — пересмотреть (у механики теперь банк 93, у оптики 4) |
| `src/lib/subjectSlug.ts:55-72,90-102,104-129` | display names (`optics`, `physics`, `math`…), `CATALOG_ID_TO_SLUG`, `resolveSubjectSlug` (есть `оптик/атомн→optics`, `вероятн→probability`; добавить `механик/электричеств→mechanics_electricity`, `математ→математический_анализ`) |
| `src/lib/portalContent.ts:131-132` | `LEGACY_PORTALS`: `physics` (`lectures:"phys"`, `mcSubjectIds:["physics"]`), `math` — переназначить/оставить для контейнеров (после архивации math — не отдавать вкладку) |
| `src/lib/portalContent.ts:158-167,189-196` | комментарий про `math`/`математический_анализ` + `SUBJECTS_WITH_DB_TESTS`; `LEGACY_TEST_FEEDS` (`physics:true`, `math:true`) — обновить |
| `src/lib/learning/modules.ts:35-37,157-168,615` | ключ `physics` сейчас включает «механика, электричество» (`names`, `prefixes`), `optics` отдельно — развести на `mechanics_electricity`/`physics`/`optics` |
| `src/app/admin/questions/page.tsx:19-26` | список `SUBJECTS` админки: `physics`, `математический_анализ` (добавить `optics`, `mechanics_electricity`; убрать `physics`/`math` после архивации) |
| `workers/api/src/routes/plans.ts:149-157` | `allowedPlanSlugs`: `optics`, `probability` уже есть (этап 1 починил); при появлении плана механики — добавить `mechanics_electricity` |
| `src/components/search/model.ts:165-166` | поиск ведёт на `/subjects/math?tab=portal`, `/subjects/physics?tab=portal` — после архивации 404; заменить/добавить редирект |
| `scripts/build-lectures-search-index.mjs:16-17` | href `/subjects/math`, `/subjects/physics` — то же |

### C. Знания

| файл:строки | что |
|---|---|
| `tools/knowledge/lib/portals.mjs:55-56` | `FILE_SUBJECTS`: `lectures-math.json → math`, `lectures-phys.json → physics` → новые ключи |
| `tools/knowledge/lib/portals.mjs:65-67` | `TICKET_SUBJECTS`: `math → math`, `physics → physics` → новые ключи |
| `tools/knowledge/lib/portals.mjs:163` | `MC_PORTAL_SUBJECTS` — пересмотреть |
| `tools/knowledge/build_index.mjs:54-65` | `SUBJECT_ORDER` (`physics`, `math`, …) |
| команды пересборки | `node tools/knowledge/build_index.mjs --check` → `node tools/knowledge/build_index.mjs` → `node tools/knowledge/import_knowledge_db.mjs --dry` → `--apply`; затем (после появления новых шардов) удалить старые ключи: `delete from public.knowledge_shards where subject in ('physics','math')` (ожидается 4 строки; блок 4 в SQL закомментирован) |

### D. Тесты (точечно, не полный прогон)

`src/lib/__tests__/portal-tabs-labels.test.ts:19`; `src/lib/__tests__/portal-mc-content.test.ts:16`; `src/lib/__tests__/subject-plan-next.test.ts:122-137`; `src/components/subjects/__tests__/plans-api.test.tsx:46-116`; `src/components/subjects/__tests__/portal-db-tests-entry.test.tsx:69,114`; `src/components/subjects/catalog/__tests__/catalog-dedupe.test.tsx:5,30`; `tools/subject-tests/__tests__/seed-plan.test.mjs:44-45,116-129`; `test/subject-submodules.test.mjs:139,160-182`; `workers/api/test/curriculum-plan.test.js:164` (фикстура slug `math`); `test/lectures-content.test.mjs:12` (наборы `lectures-*.json` — не менять, если файлы лекций не переименовываются).

### E. Контент/решения владельца (не SQL)

1. **22 общих вопроса физики** (+22 `exam_questions` physics, ticket_bank physics): оставить «общей физикой» в контейнере `physics` (текущий черновик) или классифицировать вручную: п.1–16 → `mechanics_electricity`, п.17–22 → `optics`/атомная; 21 из 22 без ответа, п.6 дублирует п.27 списка 1–90. От решения зависит архивация `physics`.
2. **Тест «Физика — полный тест» (119)** разделить по дисциплинам контент-импортом (нужен новый `source_key`, напр. `full:legacy_qbs:physics_optics`); сейчас в SQL остаётся на physics и отдаёт все 119 (RPC не фильтрует по subject_id — проверено).
3. **`lecture-set:phys`** («Медицинская и биологическая физика», 13) и `ticket-bank:physics` (119) — разнести/переназначить вместе с вопросами.
4. **13 дублей math**: уже archived/unpublished и входят в 13 связей `full:legacy_qbs:math`; не публиковать; удалять или нет — отдельная задача после решения по тесту.
5. **Два ticket_bank мат.анализа** после 1.5/1.6 будут оба считать 31 `exam_questions` по slug `математический_анализ` → дубль банка в списке; дедуп/архивация — решение владельца.
6. **`materials` physics (31 docx)** и **auto_sync-снимки** `academic_progress_history`/`student_academic_states` (physics 9/2, math 9/2) остаются на контейнерах; при архивации `physics` — пересмотреть.
7. **Старые URL** `/subjects/math?...`, `/subjects/physics?...` после `slug=null` → 404 (math уже; physics после архивации) — нужен редирект/алиас или оставить контейнеры активными дольше.
8. **`subject_plan:mechanics_electricity`** в `site_content` нет; при наличии плана кафедры — добавить payload и slug в `allowedPlanSlugs`/RPC-allowlist (сейчас RPC знает только histology/physiology/organic_chemistry/chemistry_organic_physical/optics/probability/informatics).
9. **`subject_plan:optics`** — правок не требует (данные совпадают со строкой s3).
10. Индекс `20261217140000_subject_active_slug_unique.sql` (частичный уникальный индекс активного slug) в ledger/БД отсутствует; после этапа 1 дублей активных slug нет — можно включать отдельно.

---

## Формат отчёта pack-215

| id | статус | файлы:строки | доказательство (команда + вывод) |
|---|---|---|---|
| pack-215.1 | fixed | `docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md` (весь файл) | `test -f … && wc -l` — файл создан; разделы 1–5 + таблица |
| pack-215.2 | fixed | `database/migrations/20261221draft_subject_normalization_stage2.sql` (весь файл) | `pglast.parse_sql` → statements: 35 (15 UPDATE, 14 SELECT, 4 INSERT, 2 TransactionStmt), последний — `rollback;` |
| pack-215.3 | fixed | черновик, блок 0/3; `docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md` §2–§3 | `node .tmp/pack215/dryrun.mjs` → rowCount 40/3/2/31/1/1/1/1/1, INSERT 1×4, 88/5/4/1/1, physics archive 0; postflight 93/4/22/71/0; `UNCHANGED true` (снимок до/после в транзакции с ROLLBACK) |
| pack-215.4 | report | `materials` (31 physics), `academic_progress_history`/`student_academic_states` (physics 9/2, math 9/2), `subject_plan:mechanics_electricity` отсутствует, два ticket_bank мат.анализа, 22 общих вопроса физики, `full:legacy_qbs:physics` | SELECT-серии §2: physics 119 = 88+22+9; math 40 = 18+9+13 (13 archived/unpub, dup_published=0); дубли text_key 13; `subject_plan:optics` payload совпадает со s3; `subjects.archived_at` отсутствует |
| pack-215.5 | fixed | `docs/SUBJECT-NORMALIZATION-STAGE2-2026-12-21.md` §5 (A–E) | список файлов:строк для следующего пака (импортёры, subjectSlug, portalContent, learning/modules, admin/questions, plans, search, knowledge, 8 тестов) |

**осталось:**
- решение владельца по 22 общим вопросам физики (+22 `exam_questions`, ticket_bank physics, `lecture-set:phys`, `ticket-bank:physics`, `materials` physics 31) — от него зависит архивация `physics`;
- контентное разделение `full:legacy_qbs:physics` (119) на тесты дисциплин (новый `source_key`, напр. `full:legacy_qbs:physics_optics`);
- правки кода/тестов по списку §5 A–D и пересборка `knowledge_shards` (команды в §5 C);
- пометка/удаление устаревшего `20261220draft_curriculum_physics_math.sql` (не трогал);
- дедуп двух ticket_banks мат.анализа и судьба 13 archived-дублей math;
- включение уникального индекса активного slug (`20261217140000_subject_active_slug_unique.sql`) отдельной задачей.

**чужой файл:** `workers/api/src/index.ts` — изменений не требуется (новых маршрутов/импортов нет, ничего не импортировал и `v1.route(...)` не добавлял); `package.json` / `package-lock.json` не трогал.
