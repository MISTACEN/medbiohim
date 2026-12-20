# CURRICULUM-AUDIT: каталог предметов и что нужно для «полного каталога по учебному плану» (схема + API + UI)

- Дата: 21.12.2026, волна 20, pack-196.
- Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`.
- `git rev-parse HEAD` на старте: `81fa092315e55163463449ea37968c1b9f88295f`.
- `git status --short` на старте (чужие правки, не трогались): `M data/chemistry/part1-collection-2026-11.json`, `M docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md`, `M docs/MIGRATE-15-STATIC-GATE-2026-12-20.md`, `M docs/architecture/STATIC-FREE-PLAN-2026-12-19.md`, `?? database/migrations/20261220draft_chem_explanations_batch4.sql`, `?? docs/CHEM-EXPLANATIONS-BATCH4-2026-12-20.md`, `?? docs/PALETTE-MANUAL-REVIEW-2026-12-21.md`.
- Режим: только чтение. Прод-БД — `SELECT`-ы (`pg` из `node_modules`, `DB_URL` из `.env.local`, `sslmode` снят, строка подключения не печаталась; скрипты — `.tmp/pack196_probe*.mjs`, удалены после прогона). Код, маршруты, `package.json` не менялись; ничего не коммитилось.
- Созданы два файла: этот отчёт и `database/migrations/20261220draft_curriculum_catalog.sql` (ЧЕРНОВИК, не применялся).

## 0. TL;DR — что показал замер

| Вопрос | Факт (прод-БД, 2026-12-21) |
|---|---|
| Откуда каталог | `GET /api/v1/subjects` → `public.subjects where is_active = true`, дальше клиент склеивает дубли по названию. Хардкод-списка предметов в каталоге нет |
| Сколько видит студент | **17** карточек (все 17 активных строк — только 1–2 курс: 1/1 — 6, 1/2 — 2, 2/3 — 9). Для курсов 3–6 каталог пуст |
| Сколько в учебном плане | **106** позиций (`backend/data/curriculum_master.json`, source `план.xlsx`, 68 уникальных дисциплин, семестры 1–12) |
| Учебный план уже в БД? | **Да, целиком**: все 106 позиций есть в `public.subjects` (0 отсутствующих, часы 106/106 совпадают), но 97 строк из 114 — `is_active = false, slug = null` и каталог их не показывает |
| Покрытие плана каталогом | **15 из 106** позиций плана имеют активную строку; ещё 2 активные строки (`math` 2/3 = 180 ч/5 з.е., `physics` 2/3 = 108 ч/3 з.е.) в плане не значатся (кафедральные контейнеры, BL-3) |
| Скрывается ли предмет без контента | **Нет.** Каталог не фильтрует по контенту: 3 активных предмета полностью пустые, 1 без тестов/вопросов — и все видны. Скрывают два других условия: `is_active = false` (97 строк) и `if (!slug) continue` в `subjects.ts:86` |
| Таблицы учебного плана | `curriculum_plan` / `subject_plans` / `plan_weeks` **не существуют** (`to_regclass` → null). Есть `curriculum_items` (198 строк — календарь тем 3 предметов + по 1 контрольной точке на позицию), `site_content` ключи `subject_plan:<slug>` (6 шт.), `groups` (4 строки), `schedule_entries` (349) |
| Поток | Колонка `stream` есть **только** у `groups` и у всех 4 строк `null`; у `subjects` потока нет; `subjects.specialty_slug` заполнен у 3 строк из 114 |
| Минимальная модель | Новая таблица `public.curriculum_plan` (позиция: specialty/stream/course/semester/часы/з.е./control_type + `subject_id` → контейнер контента); черновик — 106 позиций + привязка 106/106 |

## 1. Как каталог работает сейчас (UI → API → БД)

| Звено | Файл:строка | Что делает |
|---|---|---|
| Страница | `src/app/subjects/page.tsx:9` | `useCatalogPage()` → рендер групп по категориям |
| Хук каталога | `src/components/subjects/catalog/useCatalogPage.ts:47-88` | один запрос `listSubjects(course, semester)`; `course`/`semester` по умолчанию берутся из профиля (`:19`, `:40-43`); при 0 строк и `r.ok` — сообщение «данные из основной БД недоступны» (`:77-83`) |
| Клиент API | `src/lib/api/subjects.ts:9-16` → `src/lib/endpoints.ts` (`subjects.list`) | `GET /api/v1/subjects?course=&semester=` |
| Фильтр объектов | `src/lib/guards.ts:61-64` (`isSubjectCard`) | пропускает запись, если есть `id` и `name` — по контенту не режет |
| Склейка дублей | `src/components/subjects/catalog/model.ts:71-90` (`dedupeSubjects`) | склеивает строки **по названию**, часы/з.е. добирает из заполненной |
| Категории | `src/lib/subjectCategories.ts:12-37` | категория по regex от названия/слага (в БД колонки нет) |
| Карточка | `src/components/subjects/catalog/CatalogCards.tsx:8-48` | ссылка `/subjects/<id>` (id строки `subjects`), бейдж аттестации по `control_type` и окну сессии, часы/з.е. или «часы не указаны» (`:35-37`) |
| Фильтры | `src/components/subjects/catalog/CatalogFilters.tsx:22-37` | курс 1–6, семестр 1–12 |
| Воркер | `workers/api/src/routes/subjects.ts:51-99` | `select id,name,slug,course_number,semester,color_hex,is_active,specialty_slug,control_type,credits,total_hours,lecture_hours,practice_hours,self_study_hours from subjects where is_active` (`:66-67`); `.eq(course_number/semester)` (`:68-69`); кэш Upstash `subjects:catalog` (`:65`) |
| Скрытие без слага | `workers/api/src/routes/subjects.ts:85-86` | `const slug = ...; if (!slug) continue;` — строка без слага в каталог не попадает **никогда** |
| Склейка по слагу | `subjects.ts:87-92` + `workers/api/src/routes/subjects-pick.ts:16-31` | из строк одного слага выбирается `pickBestSubjectRow`: `total_hours desc` → есть `specialty_slug` → раньше создана → id |
| Карточка предмета | `workers/api/src/routes/subjects.ts:114-168` | по UUID — `select * where id` **без фильтра `is_active`** (`:117-119`); по слагу — `in(slug, варианты) and is_active = true`; при нескольких строках — приоритет курсу/семестру профиля (`:129-149`) |
| Вкладки предмета | `src/components/subjects/tabs-config.ts:48-82` (`navIdsFor`) | всегда 8 разделов из 8; отсутствие данных — пустое состояние внутри раздела, а не скрытие вкладки (B-169) |
| Пустое состояние «Тестов» | `src/components/tests/TestsHub.tsx:579` | «Для этого предмета пока нет опубликованных тестов.» — уже есть |
| Портал: вход в БД-тесты | `src/components/subjects/SubjectPortalPanels.tsx:43-51` + `src/lib/portalContent.ts:166-200` | блок «сильный движок тестов» показывается по **захардкоженному** списку `SUBJECTS_WITH_DB_TESTS` (5 слагов) и `LEGACY_TEST_FEEDS` (5 слагов) |

Не используется каталогом: `GET /subjects-catalog` (`workers/api/src/routes/plans.ts:46-69`) — отдаёт `subjects where is_active` с `title`/`course`, клиентский тест `use-catalog-page.test.tsx:10` запрещает его звать (У-388).

## 2. `public.subjects`: схема, строки, что реально скрывает предмет

Схема (18 колонок, `information_schema.columns`): `id uuid pk`, `code text unique`, `name text not null`, `short_name text`, `description text`, `created_at timestamptz not null default now()`, `course_number smallint`, `semester smallint`, `control_type text`, `lecture_hours int`, `practice_hours int`, `self_study_hours int`, `is_active boolean not null default true`, `slug text`, `total_hours int`, `credits numeric`, `specialty_slug text`, `color_hex text`.
Индексы: `subjects_pkey`, `subjects_code_key` (unique), `subjects_slug_idx`, `subjects_specialty_slug_idx`. Уникальности по `slug` в прод-БД **нет** (черновик `20261217140000_subject_active_slug_unique.sql` в ledger не попал: последняя запись ledger — `20261220100000 quarantine_threshold_fix`).
RLS включён; политика `subjects_authenticated_read_v2` (SELECT, `authenticated`, `using (true)`); `authenticated` имеет полный набор прав на таблицу.

Строки (`SELECT id,name,slug,course_number,semester,specialty_slug,is_active,control_type,credits,total_hours,lecture_hours,practice_hours,self_study_hours`):

| Срез | Кол-во | Детали |
|---|---|---|
| Всего | 114 | 74 различных названия (норм. `lower(btrim)`) |
| `is_active = true` | 17 | у всех 17 `slug` непустой; курс/семестр заполнены у всех; 1/1 — 6, 1/2 — 2, 2/3 — 9; курсов 3–6 нет вовсе |
| `is_active = false` | 97 | у всех 97 `slug = null`; `total_hours` у 92, `credits` у 88, `control_type` у 89, `specialty_slug` у 1 (`mbh`, гистология 2/4), `code/short_name` у 4, `description` у 4 |
| Дубли по `(name, course, semester)` | 1 | «Элективные курсы по физической культуре и спорту» 2/3: `1a50a79e…` (активна, 58 ч) и `a80528cd…` (неактивна) |
| Нет в плане, есть в БД | 7 | `нг` (1/—, 1 занятие), 4 плейсхолдера `b1000000-…-0001..0004` (Биохимия, Анатомия, Физиология, Микробиология: без курса/семестра, у Биохимии 2 модуля, у Анатомии 1 модуль), `math` 2/3, `physics` 2/3 |
| Часы vs `curriculum_master.json` | 106/106 | расхождений 0 |

Активные 17 строк и контент (модули / тесты опублик. / вопросы / материалы / экзам. вопросы):

| Предмет (slug) | Курс/сем | Мод. | Тесты | Вопросы | Матер. | Экз.в. |
|---|---|---|---|---|---|---|
| Анатомия человека (`anatomy`) | 1/1 | 0 | 3 | 421 | 100 | 0 |
| Биология (`biology`) | 1/1 | 2 | 8 | 483 | 80 | 35 |
| Иностранный язык (`english`) | 1/1 | 0 | 1 | 47 | 17 | 0 |
| Информатика, мед. информатика (`informatics`) | 1/1 | 0 | **0** | **0** | 22 | 0 |
| Математический анализ (`математический_анализ`) | 1/1 | 1 | 1 | 31 | 0 | 0 |
| Неорганическая химия (`inorganic_chemistry`) | 1/1 | 1 | 1 | 161 | 0 | 18 |
| История России (`history`) | 1/2 | 1 | 2 | 85 | 47 | 24 |
| Латинский язык (`latin`) | 1/2 | 0 | 1 | 16 | 0 | 0 |
| Гистология, цитология (`histology`) | 2/3 | 18 | 46 | 1624 | 135 | 466 |
| История медицины (`history_medicine`) | 2/3 | **0** | **0** | **0** | **0** | **0** |
| Математика (`math`) | 2/3 | 1 | 3 | 40 | 0 | 0 |
| Органическая и физическая химия (`chemistry_organic_physical`) | 2/3 | 1 | 100 | 3293 | 102 | 280 |
| Первая медицинская помощь (`first_aid`) | 2/3 | **0** | **0** | **0** | **0** | **0** |
| Теория вероятности и мат. статистика (`probability`) | 2/3 | 1 | 1 | 27 | 0 | 47 |
| Физика (`physics`) | 2/3 | 1 | 3 | 119 | 31 | 22 |
| Физиология (`physiology`) | 2/3 | 7 | 78 | 3417 | 34 | 118 |
| Элективные курсы по ФКиС (`pe_electives`) | 2/3 | **0** | **0** | **0** | **0** | **0** |

Вывод по п.2 брифа: **предмет не скрывается из-за отсутствия материалов/тестов** — 3 полностью пустых предмета и 1 без тестов/вопросов видны в каталоге. Скрываются:
1. 97 строк плана — `is_active = false` (`subjects.ts:67`);
2. любая строка с `slug is null` — `subjects.ts:86` (даже если её сделать активной);
3. второй семестр той же дисциплины — склейка по слагу на сервере (`subjects.ts:87-92`) и по названию на клиенте (`model.ts:71-90`): 31 название занимает >1 курс/семестр (напр. «Анатомия человека» 1/1 и 1/2, «Гистология, цитология» 2/3 и 2/4, «Органическая и физическая химия» 1/2, 2/3, 2/4, «Общая и медицинская биофизика» 3/5, 3/6, 4/7);
4. блок «сильный движок тестов» на вкладке «Платформы» — по хардкоду `SUBJECTS_WITH_DB_TESTS` (`portalContent.ts:166-172`), счётчики в нём устарели: `chemistry 43` (в БД 100 опубл.), `physiology 72` (78), `histology 42` (46), `biology 2` (8); `LEGACY_TEST_FEEDS` (`:189-195`) — тоже жёсткий список слагов.

Побочный эффект фильтра каталога: для курса 3–6 (например, группа `МБ-301`, `course_number = 4`) `GET /subjects?course=4` возвращает `items: []`, и страница пишет «Для выбранного курса и семестра данные из основной БД недоступны. Устаревший каталог не подставляется.» (`useCatalogPage.ts:77-83`) — хотя БД доступна, просто активных строк на 4 курсе нет.

## 3. Что уже есть от учебного плана (связи)

| Сущность | Где | Объём | Как связано |
|---|---|---|---|
| `backend/data/curriculum_master.json` | репо | `version 1`, `source: план.xlsx`, `courses [1..6]`, `tracks` (органическая химия: семестры 2–4, control по семестрам, понедельный график), `items` — **106** позиций `{s, c, name, p, l, control, self}` (68 имён; total = l+p+self; credits = total/36) | источник истины по составу плана; кодом **не читается** (только скрипты импорта; см. `rg curriculum_master` — `backend/`, `tools/lectures/link_plans.mjs`) |
| `public.subjects` | БД | 114 строк = 106 позиций плана (все, 0 пропусков) + 7 лишних + 1 дубль | у 15 позиций активная строка-контейнер; у 91 — неактивная |
| `public.curriculum_items` | БД | 198 строк, 12 бакетов курс/семестр, типы: `lecture` 86, `credit` 71, `exam` 27, `other` 8, `practice` 6; `source` в основном `user:xlsx:план(1).xlsx` | это **календарь тем** (не состав плана): реальные темы только у 3 наполненных предметов 2/3 — гистология 39, орг. химия 37, физиология 19; остальные 103 бакета — по 1 записи (`credit`/`exam`) на позицию; колонки `subject_id/module_id/topic_id/course_number/semester/planned_date/item_type/source/metadata`. Читает `GET /api/v1/curriculum` (`routes/curriculum.ts:37-104`, `studentOnly`, `index.ts:243`) и алиас `v1.get("/plans")` (`index.ts:245`) |
| `site_content` `subject_plan:<slug>` | БД | 6 ключей: `histology` (15.7 КБ), `informatics` (2.2), `optics` (4.1), `organic_chemistry` (10.7), `physiology` (10.2), `probability` (3.8) | payload: `subject, subject_slug, course, semester, weeks[]` (+ `controls`, `lectures_hours/labs_hours/total` у части). Отдаёт `plans.ts:71-...` (`/subject-plans`, `/subject-plans/:slug`), UI — `src/lib/subject-plan-static.ts` (`SUBJECT_STATIC_PLANS`, `DB_FIRST_PLAN_SLUGS`). `optics` — **висячий ключ**: активного предмета со слагом `optics` в `subjects` нет; `organic_chemistry` — алиас к `chemistry_organic_physical` (`subjects.ts:16-19`) |
| `public.subject_plans`, `public.plan_weeks` | — | **не существуют** | `to_regclass → null`; «план» = `site_content` + статический JSON |
| `public.groups` | БД | 4 строки: активные `МБ-301` (4 курс, семестр null, `mbh`, stream null, членов 0), `МБХ-201` (2 курс, 3 семестр, `mbh`, stream null, членов 15); неактивные `67`, `ре` (курс/семестр/специальность null) | колонки: `id, code, name, course_number, semester, specialty_slug, stream, admission_year, academic_program_name, is_active, created_at`. Связь со студентом — `group_memberships`; у `users` только `course_number`, `semester` (ни группы, ни потока, ни специальности) |
| `public.specialties` | БД | 1 строка: `30.05.01`, «Медицинская биохимия», `slug mbh` | позиции плана → `specialty_slug` |
| `public.schedule_entries` | БД | 349 строк, 13 названий предметов, 2026-09-01…2027-01-29; активный `schedules` 1 (группа `МБХ-201`, сем. 3, версия 6) | **108 из 349** занятий ссылаются на `is_active = false` строки: «Оптика, атомная физика» 2/3 — 28, «Информатика, мед. информатика» 2/3 — 26, «Информационные технологии в здравоохранении» 2/3 — 24, «Философия» 2/3 — 26, «Орг. и физ. химия» 2/4 — 3, «нг» — 1 |
| `exam_questions` / `questions` на неактивных строках | БД | `exam_questions` 31 на «Мат. анализ» 1/2; `questions` 8 на «Анализ природных БАВ» 3/6 | контент, привязанный к неактивной строке — через каталог недостижим (по UUID открывается, см. §1) |
| `public.test_curriculum_map` | БД/представление | 17 строк (`subject_id, subject_name, unclassified_questions, modules jsonb`) | карта тем для UI «Тестов»; к плану отношения не имеет |
| `public.study_plans` | БД | 4 строки (у пользователя `56c7e1a7…`) | это ИИ-план подготовки по событию, **не** учебный план |
| `academic_years` / `academic_sessions` / `academic_calendar_periods` | БД | 2 / 9 / 12 строк | календарь: 2026/2027 `is_current`, сессия 2 курс 3 семестр `is_current` |
| `data/subjects` в `backend/data` | репо | `curriculum.json`, `subjects_catalog.json`, `curriculum_master.json` | PHP-наследие (`backend/` выводится из эксплуатации) |

Связи «как есть»: `subjects.id` ← `modules.subject_id`, `tests.subject_id`, `materials.subject_id`, `exam_questions.subject_id`, `questions.subject_id`, `schedule_entries.subject_id`, `curriculum_items.subject_id` — то есть **контент живёт на строке предмета**, а не на позиции плана; позиции плана без контента (`is_active=false`) неотличимы в каталоге от «предмета не существует».

## 4. Минимальная модель «полного каталога»

### 4.1. Таблица плана — `public.curriculum_plan`

Позиция = (специальность, поток, курс, семестр, дисциплина). Поля:

| Поле | Тип | Смысл |
|---|---|---|
| `id` | uuid pk | id позиции (идёт в URL/логи) |
| `specialty_slug` | text not null | `specialties.slug` (сейчас один: `mbh`) |
| `stream` | text null | `null` = общий поток; иначе метка потока (как `groups.stream`) |
| `course_number`, `semester` | smallint not null | курс 1–6, семестр 1–12 |
| `position_key` | text not null | слаг-безопасный ключ позиции: `c<курс>s<семестр>-p<NNN>-<короткий слаг>` (латиница/цифры/дефис) |
| `name` | text not null | название как в плане |
| `control_type` | text | `Зачет` / `Экзамен` / `Учебная практика` / `Произв. практика` / `Гос. экзамен` / `null` (словарь совпадает с `subjects.control_type`) |
| `lecture_hours`, `practice_hours`, `self_study_hours`, `total_hours`, `credits` | int / int / int / int / numeric(4,1) | часы и з.е. из плана (`total = l+p+self`, `credits = total/36`) |
| `order_index` | int | порядок 1..106 как в `curriculum_master.json` |
| `is_active` | boolean default true | позиция плана (не путать с `subjects.is_active` — там «есть контейнер») |
| `source` | text | `curriculum_master.json (план.xlsx)` |
| `subject_id` | uuid null → `public.subjects(id) on delete set null` | контейнер контента; **`null` = контента нет, но дисциплина в каталоге есть** |

Индексы: `unique (specialty_slug, coalesce(stream,''), course_number, semester, position_key)` (null-поток уникален, поэтому через выражение), `(subject_id)`, `(specialty_slug, course_number, semester)` для выборки «мой курс/семестр». RLS как у `subjects`: select для `authenticated` `using (true)`, `grant select` + `grant all` для `service_role`.

### 4.2. Как связывается

- **Позиция → контент**: `curriculum_plan.subject_id` → `subjects.id`. Контент (модули/тесты/вопросы/материалы/расписание) остаётся на `subjects.id`; таблицы контента не меняются.
- **Позиция → группа**: `(specialty_slug, coalesce(stream,''), course_number, semester)` ↔ `groups.(specialty_slug, coalesce(stream,''), course_number, semester)`; у студента — `group_memberships → groups`, фолбэк `users.course_number/semester`.
- **Потоки**: у потока своя позиция (`stream` заполнен). Если потоку нужен другой набор материалов — заводится отдельная строка `subjects` (с `specialty_slug`, при желании `slug = <дисциплина-поток>`) и потоковая позиция указывает `subject_id` на неё; общий поток остаётся на общей. Так «один предмет — разное наполнение у потоков» получается без изменения таблиц контента. (Отдельная колонка `subjects.stream` не нужна для минимума; если появится — добавить отдельной миграцией.)
- **Несколько семестров одной дисциплины** — разные позиции с разными `subject_id` (у каждой позиции свой контейнер), ссылка для студента: `/subjects/<id позиции>` → поиск `subject_id` → `/subjects/<subject_id>`.

### 4.3. Какие записи нужно создать (числа из черновика)

Черновик: `database/migrations/20261220draft_curriculum_catalog.sql` (обёрнут `begin; … rollback;`, **не применялся**; синтаксис проверен `pglast.parse_sql` — 16 операторов, разбирается: `Transaction, Create, Comment×3, Index×3, Insert, Update, AlterTable, Drop, CreatePolicy, Grant×2, Transaction`). Логика привязки проверена read-only-запросом без записи: `positions=106, linked=106, distinct_containers=106, unlinked=0`.

1. `create table public.curriculum_plan` + 3 индекса + комментарии.
2. `insert` 106 позиций из `curriculum_master.json` (`specialty_slug='mbh'`, `stream=null`, `position_key`, `control_type`, часы, `total_hours`, `credits`, `order_index`). Раскладка: 1/1 — 11, 1/2 — 11, 2/3 — 11, 2/4 — 9, 3/5 — 10, 3/6 — 11, 4/7 — 7, 4/8 — 10, 5/9 — 8, 5/10 — 8, 6/11 — 8, 6/12 — 2.
3. `update … set subject_id` — привязка 106/106 к существующим строкам `subjects` по `lower(btrim(name)) + course_number + semester` (при нескольких строках — активная, затем со слагом, затем ранняя; так «Элективные курсы» 2/3 берут активную `1a50a79e…`). Ожидаемо после: `106 | 106 | 106`, `positions_without_container = 0`, `visible_positions_now = 15`.
4. RLS + grants.
5. Контрольные `select`-ы — комментариями в файле.
6. Откат: `drop table if exists public.curriculum_plan;`.

**Новые строки `subjects` для покрытия 106 позиций не нужны.** Отдельно всплывает (не входит в 106): 4 плейсхолдера `b1000000-…-0001..0004`, `нг`, `math`, `physics` и дубль «Элективные курсы» 2/3.

Для BL-3 факт из БД: строки `physics` (2/3) и `math` (2/3) уже несут донорские часы — 108 ч (18+57+33) / 3 з.е. / зачёт и 180 ч (28+68+84) / 5 з.е. / экзамен; это ровно доноры «Оптика, атомная физика» 2/3 и «Теория вероятности» 2/3 из `curriculum_master.json`. Черновик `20261220draft_curriculum_physics_math.sql` пишет в `subject_gradebook_entries` (таблица с человекочитаемыми `display_name/hours/credits`, к `subjects` отношения не имеет) — в части часов вопрос в БД уже закрыт данными; решение владельцу — признать ли контейнеры позициями плана или переименовать (pack-195).

### 4.4. Что поменять в API/UI

API (`workers/api/src/routes/subjects.ts`, `GET /`):
1. Новый режим ответа (или отдельный маршрут `GET /curriculum-plan?specialty&stream&course&semester`): читать `curriculum_plan` (фильтр по специальности/потоку/курсу/семестру) `LEFT JOIN subjects` и считать `has_content`/счётчики (`tests` опубл., `materials` опубл., `questions` опубл.) — по одной агрегатной выборке, не N+1.
2. В plan-режиме **не** применять `if (!slug) continue` (`subjects.ts:86`), не склеивать по слагу/названию (`subjects.ts:87-92`), не требовать `subjects.is_active`.
3. Отдавать в элементе: `plan_id, position_key, name, course_number, semester, control_type, total_hours, credits, lecture/practice/self, subject_id (nullable), has_content, tests_count, materials_count`.
4. `GET /subjects/:id` по UUID уже открывает неактивные строки (`subjects.ts:117-119`) — использовать для контейнеров без слага; возвращать вместе с предметом его позицию(и) плана (`course_number/semester/credit` уже есть в строке).
5. Кэш: ключ `subjects:catalog` (`subjects.ts:65`) расширить полями фильтра (`specialty`, `stream`, `plan=1`).
6. `GET /subjects-catalog` (`plans.ts:46-69`) — либо перевести на план, либо пометить deprecated (клиент его не зовёт).

UI:
1. `useCatalogPage.ts`: запрос плана (вместо/вместе с `listSubjects`), элементы с `plan_id` и `subject_id`; фильтр курс/семестр — по позициям плана; убрать ложное «данные из основной БД недоступны» при `items.length === 0` (`:77-83`) → «На этом курсе/семестре в плане пока нет дисциплин».
2. `model.ts` `dedupeSubjects`: ключ — `subject_id` (или `plan_id`), иначе 31 дисциплина со двумя семестрами склеивается в одну карточку.
3. `CatalogCards.tsx`: карточка пустой позиции — бейдж «материалов пока нет» (вместо пунктирного «часы не указаны» для позиций плана); ссылка: `subject_id` есть → `/subjects/<subject_id>`, нет → `/subjects/plan/<plan_id>` (или неактивная кнопка «Открыть» + «спросить тьютора» остаётся). «Спросить тьютора» работает всегда.
4. Страница позиции без контента: те же 8 вкладок (`navIdsFor` уже так устроен), в каждой — пустое состояние; `SubjectHeader` берёт часы/з.е./аттестацию из позиции плана.
5. `portalContent.ts`: убрать/заменить хардкод `SUBJECTS_WITH_DB_TESTS` и `LEGACY_TEST_FEEDS` на счётчики из данных (сейчас 43/72/42/2 против 100/78/46/8 в БД) — `SubjectPortalPanels.tsx:43-51` получает их из ответа `tests`.

## 5. Найденные дефекты и рассинхроны (факты)

1. Каталог = «что наполнено», а не «что в плане»: 17 карточек против 106 позиций; 3 активных предмета полностью пустые (`history_medicine`, `first_aid`, `pe_electives`), 1 без тестов/вопросов (`informatics`, 22 материала) — предметы при этом видны, то есть фильтра по контенту в каталоге нет.
2. Курс 3–6: `GET /subjects?course=4` → `[]`, экран пишет «данные из основной БД недоступны» (`useCatalogPage.ts:77-83`). Группа `МБ-301` — 4 курс; `МБХ-201` — 2 курс/3 семестр.
3. 97 строк плана с `is_active=false` — невидимы; если просто включить `is_active`, они всё равно отсеются `if (!slug) continue` (`subjects.ts:86`), а совпадающие слаги упрутся в черновик уникального индекса `subjects_one_active_per_slug` (не применён).
4. 108 занятий расписания и 31 экзаменационный вопрос висят на неактивных строках плана (Оптика 28, Информатика 2/3 26, ИТ 24, Философия 26, Хим 2/4 3, «нг» 1; exam_questions — Мат. анализ 1/2).
5. 4 плейсхолдера `b1000000-…` без курса/семестра держат 3 модуля-сироты (Биохимия 2, Анатомия 1); строка «нг» держит 1 занятие; всё это не открывается из каталога (нет слага, неактивны).
6. `SUBJECTS_WITH_DB_TESTS` / `LEGACY_TEST_FEEDS` — хардкод, счётчики разошлись с БД (43→100, 72→78, 42→46, 2→8).
7. `site_content` `subject_plan:optics` — без активного предмета (слага `optics` в `subjects` нет); `organic_chemistry` живой только через алиас.
8. `subjects.specialty_slug` заполнен у 3/114 строк, `groups.stream` — null у 4/4 групп: специальность/поток в данных фактически не размечены.
9. `docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md` спрашивает часы/з.е. у физики/математики, которые в БД уже стоят (108/3 и 180/5); черновик BL-3 пишет в `subject_gradebook_entries`, а не в `subjects`.

## 6. Список задач для очереди

| id | title | priority |
|---|---|---|
| CURR-01 | Применить миграцию `curriculum_plan` (106 позиций + привязка subject_id 106/106) после ревью и бэкапа `subjects`; контрольные select-ы из файла | P1 |
| CURR-02 | API: plan-режим каталога (позиции плана + LEFT JOIN subjects + счётчики контента); не резать `!slug`, не склеивать по слагу/названию, не требовать `is_active` | P1 |
| CURR-03 | UI каталога: карточка пустой позиции (часы/з.е./аттестация + «материалов пока нет»), ссылка на `/subjects/<subject_id>` или на позицию | P1 |
| CURR-04 | Убрать ложное «данные из основной БД недоступны» при 0 строк фильтра (`useCatalogPage.ts:77-83`); честное «на этом курсе/семестре позиций нет» | P1 |
| CURR-05 | Заменить хардкод `SUBJECTS_WITH_DB_TESTS` / `LEGACY_TEST_FEEDS` счётчиками из данных (расхождение 43/72/42/2 против 100/78/46/8) | P2 |
| CURR-06 | Дедуп каталога по `subject_id`/`plan_id` вместо названия (31 дисциплина занимает >1 семестр); поправить `catalog-dedupe.test.tsx` / B-015 | P2 |
| CURR-07 | Специальность и поток: заполнить `subjects.specialty_slug` (3/114) и `groups.stream` (0/4); правило «позиция потока → свой `subject_id`» | P2 |
| CURR-08 | Перенести 108 занятий расписания и 31 экзаменационный вопрос с неактивных строк на контейнеры плана (оптика, информатика 2/3, ИТ, философия, химия 2/4, мат. анализ 1/2) | P2 |
| CURR-09 | Почистить 4 плейсхолдера `b1000000-…` (3 модуля-сироты) и строку «нг»; решить дубль «Элективные курсы» 2/3 (2 строки) | P3 |
| CURR-10 | `site_content`: перепривязать/удалить висячий `subject_plan:optics`; проверить `subject_plan` для philosophy / информатики 2/3 | P3 |
| CURR-11 | Страница позиции плана без контента: 8 вкладок с пустыми состояниями; шапка с часами/з.е./аттестацией из плана | P3 |

## 7. Что не проверялось

- Живой UI-прогон каталога и страницы позиции (браузер) — аудит только по коду и БД.
- Синтаксис черновика проверен `pglast` (разбор), семантика (имена колонок, RLS-роли) — сверкой с `information_schema`/`pg_policies`; на сервере черновик не исполнялся, в том числе внутри транзакции.
- Влияние включения 97 строк плана на дашборд/поиск/`gatedModule("subjects")` и на другие маршруты, читающие `subjects where is_active = true` (их много: SRS, знание, AI-контекст и т. д.) — не оценивалось; план-таблица специально не трогает `subjects.is_active`.
- `backend/` (PHP) и `data/*.json`-дубли плана (`curriculum.json`, `subjects_catalog.json`) не сверялись с `curriculum_master.json`.
