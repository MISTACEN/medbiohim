# OS-CATALOG-GAP: полный каталог дисциплин и студенческая библиотека — сверка концепции Notion с кодом (pack-191, волна 20)

> Актуализация 21.12.2026 (pack-229): часть «черновиков» уже применена в БД (`curriculum_plan` 106/106, `group_library_*` 5 таблиц, активированы `optics` и `mechanics_electricity`), а часть выводов ниже устарела — что именно, см. `docs/OS-CATALOG-IMPLEMENTED-2026-12-21.md` §2–§3.

- Дата: 21.12.2026. Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`.
- `git rev-parse HEAD` на старте: `81fa092315e55163463449ea37968c1b9f88295f`. На момент сдачи отчёта: `c34f3754` (другие дети волны закоммитили свои паки; мои файлы к ним не относятся, чужие правки в рабочем дереве не трогались).
- `git status --short` на старте: 4 `M` (`data/chemistry/part1-collection-2026-11.json`, `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md`, `docs/MIGRATE-15-STATIC-GATE-2026-12-20.md`, `docs/architecture/STATIC-FREE-PLAN-2026-12-19.md`) + `??` (черновики chem/ledger/palette). В конце работы — много чужих переименований `public/content/** → seeds/content/**` (не мои).
- Режим: только чтение. Прод-БД — `SELECT`-ы (`pg` из `node_modules`, `DB_URL` из `.env.local`, `sslmode` снят, `ssl: {rejectUnauthorized:false}`, строка подключения не печаталась); скрипты — в `%LOCALAPPDATA%/hermes/profiles/medbiochim/cache/scratch/probe191_*.js`. Ничего не применялось, не коммитилось.
- Создан один файл: этот отчёт. Новых маршрутов, миграций, правок кода нет.
- Вход: выгрузки Notion (`concept_2026-12-14.txt`, `tom_V_os.txt`, `roadmap_2026-12.txt` — все три обрезаны на 100 блоках; раздел 34.20 в них не попал, опираюсь на сжатые решения из брифа) + код и прод-БД.

Опорный документ по каталогу, сделанный параллельно в этой же волне: `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md` (pack-196) и черновик `database/migrations/20261220draft_curriculum_catalog.sql` (таблица `public.curriculum_plan`, 106 позиций). Ниже каталоговая часть — коротко, со ссылкой на pack-196; новая часть этого пака — библиотека/материалы/пользовательское создание и сверка с концепцией.

---

## 0. TL;DR

| Требование концепции (34.20, решения 15.12) | Факт в коде/БД на 21.12.2026 | Статус |
|---|---|---|
| Каталог заранее содержит всю структуру дисциплин по специальности/потоку/курсу (включая пустые) | Каталог = `subjects where is_active` → **17** карточек; в учебном плане **106** позиций (`backend/data/curriculum_master.json`, source `план.xlsx`), 97 строк плана `is_active=false, slug=null`. Таблицы `curriculum_plan` в БД нет (черновик pack-196, `to_regclass` → NULL) | **нет** (черновик схемы готов) |
| Специальность / поток / курс / семестр у дисциплины | У `subjects` есть `specialty_slug` (заполнен у 3/114), `course_number`, `semester`; **потока у `subjects` нет**. У `groups` есть `specialty_slug`, `stream` (null у 4/4), `course_number`, `semester` | **частично** |
| Пустые предметы видны в каталоге | Активные пустые — да: `history_medicine`, `first_aid`, `pe_electives` видны (0 модулей/тестов/материалов). Но пустая позиция плана без слага не показывается никогда (`subjects.ts:86`) и неактивные 97 строк скрыты (`subjects.ts:67`) | **частично** |
| Студенты сами наполняют предметы (личные материалы) | Есть: `/my-lectures` (12 авторских из 92 лекций), `/my-questions` (11 вопросов с `author_id`), `/workshop` (Мастерская: авторство/версии/модерация/репорты, но 0 строк), `/card-packs` (1 пак), `/own-quiz`, `/notes`, `/builder` → Workshop, `/files/upload` («Мои файлы» в `/library`) | **частично** (механизмы есть, не связаны с позицией плана и не наполнены) |
| Групповые материалы | `/workshop` принимает `group_id`, `files.group_id`, кабинет старосты `GroupWorkshopPanel` (скрыть/показать), но отдельной «библиотеки группы» в БД/API/UI нет. **Готово, но не применено**: миграция `20261217120000_group_library.sql` (5 таблиц, 10 функций, 14 политик) + серверные и клиентские правила с 29 зелёными тестами | **нет в проде**, `частично` по коду |
| Кто загружает — любой участник группы | В правилах `canUploadToGroup` (`groupLibrary.ts:157`, `group-library-rules.ts:105`) — да; RPC `medbiohim_group_library_can_upload` (миграция :285). В `files/upload` — участник группы или staff (проверка членства :203-238) | **частично** (только в черновике/файлах) |
| Доступность: личная / групповая / на несколько групп | В таблицах есть: `group_library_material_groups` (1..N групп), `group_library_shares` (личные получатели), `listing` (`group`/`recipients`), `download_policy`. В `files.visibility` — только `group`/`public` (личного нет; личное = ключ `users/<id>/`). У `materials` видимости/группы нет вообще | **нет** |
| Авторство | `files.uploaded_by`; `workshop_items.author_id`; `card_packs.owner_id`; `my-questions.author_id`; `my-lectures.created_by`; `user_preparations.user_id`. **У `public.materials` колонки автора нет** (и `source_attribution` пуст у 568/568) | **частично** |
| Версии | `workshop_item_versions` + `saveVersion`/`restore` (0 строк, т.к. мастерская пуста); `content_versions` 11 строк (только админ-вопросы); у `materials` версий нет; `content_work_items` 0 | **частично** |
| Проверка ≠ одобрение | `workshop_settings.moderation_mode = 'open'` — публикация сразу, модерация/репорты постфактум (`workshop_reports`, `report_count`, скрытие); `question_reports` (2 `new`), `community_reports` (0); `user_preparations` — ручное approve/reject (`admin/preparation-submissions`) | **есть** (для мастерской и препаратов) |
| Репорт ошибок | `POST /workshop/items/:id/report`, `POST /community/posts/:id/report`, `question_reports`/`question_fixes`/`question-comments`; у лекций/вопросов `/my-*` репорта нет | **частично** |
| OCR | `/my-tools/ocr` (внешний шлюз `OCR_API_URL`), `/my-tools/extract-pdf` (текст PDF), `files.processing_status`; у `materials` OCR-статуса нет | **частично** |
| Универсальная система для всех дисциплин | Привязка к `subject_id`/`subject_slug` есть у материалов, тестов, воркшопа, карточек; но каталог — только 17 активных, курсы 3–6 пусты, `SUBJECTS_WITH_DB_TESTS` захардкожен (pack-196) | **нет** |
| «Рабочие пространства» (workspaces) | Таблицы `workspaces` нет (`to_regclass` → NULL), маршрутов нет. Ближайшее: `/workshop`, `study_plans` (4 строки), `ai_study_plans` | **нет** |

---

## 1. Таблица «требование | что есть в коде/БД | статус | что делать»

### 1.1. Каталог дисциплин

| Требование концепции | Что есть в коде/БД (файл:строка / таблица) | Статус | Что делать |
|---|---|---|---|
| Полный каталог по учебному плану (специальность/поток/курс/семестр), включая пустые | `public.subjects`: 114 строк, `is_active=true` у 17 (1/1 — 6, 1/2 — 2, 2/3 — 9), 97 неактивных с `slug=null`. Каталог: `workers/api/src/routes/subjects.ts:51-99` (`:66-67` `eq("is_active", true)`, `:86` `if (!slug) continue`, `:87-92` склейка по слагу), клиент `src/components/subjects/catalog/useCatalogPage.ts:47-88`, `model.ts:71-90` (`dedupeSubjects` по названию). План: `backend/data/curriculum_master.json` (106 позиций, 68 названий, семестры 1–12, поля `s,c,name,p,l,control,self`; `tracks` — 1 трек «Органическая и физическая химия», 2–4 сем.). Таблица `public.curriculum_plan` — **нет**; черновик `database/migrations/20261220draft_curriculum_catalog.sql` (pack-196, 106 позиций + привязка `subject_id` 106/106), не применён | **нет** | Взять черновик pack-196: ревью → бэкап `subjects` → применить `curriculum_plan`; API отдаёт позиции плана (LEFT JOIN `subjects`), не режет `!slug`/`is_active`, не склеивает по названию; UI — карточка пустой позиции |
| Поля «специальность/поток/курс/семестр» | `subjects`: `specialty_slug` (3/114), `course_number`, `semester`; потока нет. `groups`: `specialty_slug`, `stream` (null 4/4), `course_number`, `semester`, `academic_program_name`. `specialties`: 1 строка (`mbh`, 30.05.01). В `curriculum_plan` черновика — `specialty_slug`, `stream`, `course_number`, `semester`, `position_key` | **частично** | Заполнить `groups.stream`/`semester`, `subjects.specialty_slug`; правило «позиция потока → свой `subject_id`»; фильтр каталога по группе студента |
| Кто заводит предметы | Только админ: `subjects.ts:45-49` (`isCatalogAdmin`), `:334-349` POST, `:351-367` PATCH, `:369-391` DELETE (soft, `is_active=false`). Преподаватель/студент каталог не меняют | **есть (админ)** | Ничего не менять: структуру плана заводит админ/миграция, наполнение — студенты (ниже) |
| Пустой предмет открывается | Страница `src/app/subjects/[id]/page.tsx:24` — `notFound()` только если предмет не найден; `src/components/subjects/tabs-config.ts:48-82` — 8 вкладок всегда, пустота внутри (`MaterialsTab.tsx:104`, `TestsHub.tsx:579`). `GET /subjects/:id` по UUID отдаёт и неактивную строку (`subjects.ts:117-119`) | **есть** (для активных) | Для позиции без `subject_id` — страница позиции плана (8 вкладок с пустыми состояниями) |
| Учебный план как календарь тем | `public.curriculum_items` 198 строк (106 предметов): `lecture` 86, `credit` 71, `exam` 27, `other` 8, `practice` 6; `1/1` 11, `1/2` 11, `2/3` 103,…; маршрут `workers/api/src/routes/curriculum.ts:37-104` (`studentOnly`, `index.ts:243`), UI `src/components/curriculum/useCurriculumData.ts:27`; `/curriculum` → redirect на `/study#plan` (`src/app/curriculum/page.tsx:9`) | **есть, но это не каталог** | Не путать: `curriculum_items` — темы/контрольные точки 3 предметов, `curriculum_plan` (черновик) — позиции дисциплин |

### 1.2. Группы и потоки

| Требование | Что есть | Статус | Что делать |
|---|---|---|---|
| Группы с курсом/специальностью/потоком | `public.groups`: 4 строки, активны 2 — «МБХ 201» (`2/3`, `mbh`, 10 активных членств) и «Медико-биологический 301» (`4/null`, `mbh`, 0 членств); `stream` null у всех. `academic_groups` нет — только `groups`. `group_memberships`: `role_in_group` (enum, `starosta`), `is_active`, `subgroup` | **есть** | Заполнить `semester`/`stream`; фильтр каталога по группе |
| Привязка групп к предметам | Прямой связи нет. Косвенно: `teacher_subjects` (2), `teacher_assignments` (3), `test_assignments.group_id` (1), `homeworks.group_id` (2), `schedule_entries.subject_id` (349), `schedules.group_id` (5) | **частично** | Матчинг позиции плана с группой по `(specialty_slug, stream, course_number, semester)` — как в черновике pack-196 |

### 1.3. Библиотека и материалы

| Требование | Что есть | Статус | Что делать |
|---|---|---|---|
| Общая библиотека материалов | `public.materials`: 568 строк (531 опубликовано), `content_html` у 558, `file_id` у **0**, `external_url` у 10, `source_key` у 568 (`vuz:…`), `source_attribution` у 0; колонок `uploaded_by`, `visibility`, `group_id`, версии — **нет**. Маршруты: `materials/01-list.ts:10` (GET `/`), `02-file.ts:30,76` (file-url/file), `03-detail.ts:8`, `04-open.ts:8` (отметка просмотра). Записи — только админский импорт (`admin/content.ts:13,164`), в воркере нет `from("materials").insert/update/delete` (grep — 0) | **есть (read-only, админ)** | Оставить как общую библиотеку; пользовательское — отдельным слоем (ниже) |
| Личные материалы/файлы | `POST /files/upload` (`files.ts:138`, лимит 12 МБ `:12`, типы `:13`, квота `:169`, `group_id` + проверка членства `:203-238`, `visibility` ∈ `group|public` `:185-188`, `uploaded_by` `:235`, `sha256`); `POST /storage/upload` (`storage.ts:33`, ключ `users/<id>/…` `:88-90`); скачивание `files.ts:263` (только свой префикс `users/<id>/` или `histology/`). В прод-БД `files`: **1** строка (`status=deleted`, `uploaded_by` null) — механизм есть, данных нет. UI: «Мои файлы» `src/components/library/UserFiles.tsx:6,299,317` на `/library` (`LibraryBrowser.tsx:6`) | **есть** | Использовать `files` как хранилище бинарников для групповой библиотеки; добавить «только я» (личное) явно, если нужно отдельно от ключа |
| Групповые материалы (личная/групповая/на несколько групп) | В БД — **нет таблиц** (`group_library_materials`, `_material_groups`, `_shares`, `_managers`, `_blocks`: `to_regclass` → NULL; `MIGRATION-LEDGER-2026-12-20.md:165,214` — «не применена (ЧЕРНОВИК)»). Код: `database/migrations/20261217120000_group_library.sql` (5 таблиц :23-82, 10 функций :87-296, 14 политик :300-397, «ЧЕРНОВИК. Ничего не применять без ревью» :4); правила `workers/api/src/lib/group-library-rules.ts` (439 стр.) и `src/lib/groupLibrary.ts` (535 стр., комментарий :12-13 «Таблиц … пока нет»); тест паритета `src/lib/__tests__/group-library.test.ts`; компонент `src/components/library/GroupLibraryMaterialAccess.tsx` (нигде не смонтирован, только в своём тесте) | **нет в проде**; в коде — правила+тесты+черновик | Ревью миграции → применить; API `/group-library` (CRUD, публикация в 1..N групп, shares, managers, blocks, download-policy); UI-вкладка; смонтировать `GroupLibraryMaterialAccess` |
| Кто загружает | Правила: `canUploadToGroup` (`groupLibrary.ts:157`, `group-library-rules.ts:105`), SQL `medbiohim_group_library_can_upload` (миграция :285-296) — staff или активный участник группы. Факт: `/files/upload` с `group_id` требует членства или staff (`files.ts:203-238`) | **частично** | То же — при применении миграции правило становится серверным |
| Проверка ≠ одобрение | `workshop_settings.moderation_mode='open'` (1 строка в БД) → `resolvePublishStatus("open", …)` = публикация сразу (`workshop/catalog.ts:258`), `manual` → `pending` (модерация `workshop/moderation.ts:7,18`). Репорты: `workshop/items.ts:178` → `workshop_reports`, `report_count`; `community/03-moderation.ts:42` → `community_reports`; `question_reports` (2 `new`). Ручное одобрение препаратов: `user_preparations.submission_status/reviewed_by/published_card_id` + `admin/preparation-submissions.ts:83,166,295` | **есть** | Переиспользовать модель workshop (open/manual, report_count, hide) для новой библиотеки — не изобретать заново |
| Авторство | См. TL;DR. Для `materials` автора нет; `source_attribution` пуст | **частично** | В групповой библиотеке автор = `owner_id` (уже в миграции); у `materials` автор не нужен (контент платформы) |
| Версии | `workshop_item_versions` + `saveVersion` (`workshop/items.ts:53,172`), restore (`:133`), история (`:108`); `content_versions` 11 (админ-вопросы, `admin/questions.ts:211-227,274`); `materials` — без версий | **частично** | Для библиотеки группы — версия файла: либо колонка `version_no` + `content_versions`, либо переиспользовать `content_versions` (`table_name='group_library_materials'`); решить в паке схемы |
| OCR | `POST /my-tools/ocr` (`my-tools.ts:59`, внешний шлюз `OCR_API_URL`, base64 ≤ 6 МБ), `POST /my-tools/extract-pdf` (`:38`, 8 МБ); `files.processing_status`; `materials` — без OCR-статуса | **частично** | OCR подключать к загрузке библиотеки опционально (processing_status уже есть в `files`) |

### 1.4. Создание контента пользователем

| Требование | Что есть | Статус | Что делать |
|---|---|---|---|
| Пользователь создаёт лекции | `/my-lectures` (`my-lectures.ts:81 GET, :99 POST, :136 PATCH, :173 DELETE, :193 POST /:id/publish`), хранилище `site_content:lectures` (92 лекции, 12 с `created_by`), публикация → общий каталог лекций (`:13-14,206-212`, `lecture-quality`) | **есть** | Связать авторские лекции с `subject_id` позиции (поле `subject_id` уже в `EDITABLE` `:23`), показывать в пустом предмете |
| Пользователь создаёт вопросы | `/my-questions` (`my-questions.ts:82,100,133,159`), `site_content:user_questions` (11 строк, все с `author_id`), в общий банк не уходят (`:12-13`) | **есть** | Модерация/«предложить в общий банк» — отдельной задачей |
| Карточки/паки | `/card-packs` CRUD с `owner_id` (`card-packs/02-crud.ts:8,46,76`), импорт (`03-import.ts:8`), AI (`04-ai.ts`); 1 пак (`is_published=false`) | **есть** | — |
| Квизы, заметки | `/own-quiz` (`own-quiz.ts:66,159,175`, `own_quizzes` 0), `/notes` (`notes.ts:57,77,107`, `notes` 0) | **есть** | — |
| Мастерская (студенческие материалы с версиями/модерацией/группой) | `/workshop` (`index.ts:318`, `denyRoles:["teacher"]`): `catalog.ts:35,57,68,86,146,168`, `items.ts:19,61,93,108,133,178,200`, `moderation.ts:7,18,69,79`; `workshop_items` (0 строк): `author_id, group_id, subject_id, kind, tags, status, version_no, report_count, hidden_by/until, question_conversion_status`; `workshop_item_versions`, `workshop_reports` (0), `workshop_settings` (1); страница `src/app/workshop/page.tsx`, компоненты `src/components/workshop/*` (студия лекций, своя библиотека, банк вопросов) | **есть, пусто** | Это почти готовая «студенческая библиотека»; не хватает: близости к предмету (счётчики на карточке позиции), UI-входа из пустого предмета, переноса на `group_library_*` при желании (или решение оставить workshop) |
| Конструктор материалов | `/builder` (`src/app/builder/page.tsx:1-24`, `/constructors` → redirect), `MaterialConstructor.tsx` (черновики в localStorage `:94`, публикация в Workshop `:24,332,431`) | **есть** | — |
| Препараты (фото + описание) | `trainers/04-mine.ts:78,138,209,242` → `user_preparations` (0), approve/reject → `published_card_id` (`admin/preparation-submissions.ts`) | **есть** | — |
| Рабочие пространства | Нет таблицы/маршрутов | **нет** | Не начинать в этом цикле; ближайшее — `workshop` + `study_plans` |

---

## 2. Что уже готово, а что казалось новым

Казалось новым (по концепции 34.20), но **уже есть в коде**:

1. **Мастерская** (`/workshop`) — студенческие материалы с автором (`author_id`), версиями (`version_no`, `workshop_item_versions`, restore), модерацией (`open`/`manual`), репортами (`workshop_reports`, `report_count`), тегами, привязкой к предмету и группе, конвертацией в вопрос. В прод-БД пусто (`workshop_items` 0), поэтому «не видно», но функционально это ядро «студенческой библиотеки».
2. **Мои занятия** (`/my-lectures`) — личные лекции с `created_by`, публикация в общий каталог лекций; 12 авторских лекций уже в `site_content:lectures` (из 92).
3. **Личный банк вопросов** (`/my-questions`) — 11 вопросов с `author_id` в `site_content:user_questions`.
4. **Мои файлы** (`UserFiles` на `/library`) — загрузка в B2 через `/files/upload`, квота, `uploaded_by`, `group_id` (с проверкой членства), `visibility` (`group|public`), `sha256`.
5. **Конструктор материалов** (`/builder`) — ручное создание конспектов, таблиц, формул, карточек терминов → публикация в Workshop.
6. **Карточки-паки** (`/card-packs`, `owner_id`) и **свои квизы** (`/own-quiz`).
7. **Препараты** (`/my-preparations` через `/trainers/feed/mine`) — загрузка фото с описанием и ручной модерацией (`approve`/`reject` → `published_card_id`).
8. **Личная библиотека группы — правила и черновик БД**: `groupLibrary.ts` + `group-library-rules.ts` (паритет), 29 тестов зелёные, миграция `20261217120000_group_library.sql` на 33 объекта, компонент `GroupLibraryMaterialAccess`. Не применено и не смонтировано.
9. **Группы уже знают специальность/поток/курс/семестр** (`groups.specialty_slug, stream, course_number, semester`), `specialties` заведена (`mbh`).
10. **Черновик полного каталога** `curriculum_plan` (pack-196) — 106 позиций с привязкой к `subjects` 106/106.

Чего действительно **нет**:

- Каталога по учебному плану (17 карточек против 106 позиций; 97 строк плана неактивны и без слага; курсы 3–6 пусты).
- Потока у `subjects` и заполненного `stream` у групп.
- Таблиц/API/UI групповой библиотеки (`group_library_*` — только черновик).
- Личной/групповой видимости и авторства у `public.materials` (они глобальные, read-only, админские).
- Версий у `materials` (версии только в мастерской и у админ-вопросов).
- Связи «позиция плана ↔ пользовательский контент» (мастерская/лекции/вопросы не считаются на карточке пустого предмета).
- Единого репорта/модерации для `/my-lectures` и `/my-questions` (репорт есть только у мастерской, сообщества и банка вопросов).
- «Рабочих пространств» (`workspaces`).

---

## 3. План: 4–7 паков

| # | Пак | Что делает | Объём | Зависимости |
|---|---|---|---|---|
| 1 | **CATALOG-PLAN-SCHEMA** (продолжение CURR-01/02) | Ревью и применение `20261220draft_curriculum_catalog.sql` (бэкап `subjects`, `curriculum_plan` 106 позиций, привязка 106/106); API: plan-режим каталога (LEFT JOIN `subjects`, счётчики контента, фильтры specialty/stream/course/semester, без `!slug` и без склейки по названию/слагу). Если отдельный маршрут `GET /curriculum-plan` — строка регистрации в `workers/api/src/index.ts` уходит координатору | 1 пак, ~250–350 строк (SQL готов, API ~120 строк + тесты) | pack-196 отчёт и черновик; бэкап прод-БД |
| 2 | **CATALOG-EMPTY-UI** (CURR-03/04/11) | UI каталога: карточка пустой позиции (часы/з.е./аттестация + «материалов пока нет»), честное «на этом курсе/семестре позиций нет» вместо «данные из основной БД недоступны», страница позиции плана без контента (8 вкладок с пустыми состояниями), дедуп по `plan_id`/`subject_id` | 1 пак, ~200–300 строк UI + тесты | пак 1 |
| 3 | **GROUP-LIB-DB-API** | Ревью и применение `20261217120000_group_library.sql` (33 объекта); маршруты `/group-library`: список/карточка, создание (файл через `/files/upload` + метаданные), публикация в 1..N групп, личные получатели, соуправляющие, блокировки, скачивание по `download_policy`; RLS уже в миграции; регистрация маршрута в `index.ts` — «чужой файл» | 1 пак, ~350–450 строк (миграция готова, правила готовы, нужен роут-слой + тесты) | пак 1 не нужен; нужны ревью миграции и тесты паритета (уже 29) |
| 4 | **GROUP-LIB-UI** | Вкладка «Библиотека группы» в `/group` и `/library`: список видимых материалов, загрузка (drag&drop → `/files/upload` → `/group-library`), публикация в группы, личная отправка, карточка прав `GroupLibraryMaterialAccess` (уже есть) | 1 пак, ~200–300 строк UI | пак 3 |
| 5 | **USER-CONTENT-TO-SUBJECT** | Связать пользовательский контент с позицией плана: мастерская/авторские лекции/вопросы/карточки к `subject_id` контейнера; счётчики «N студенческих материалов / M вопросов» на карточке позиции (в т.ч. пустой); вход «добавить материал» из пустого предмета | 1 пак, ~150–250 строк | пак 1 (нужен `subject_id`/позиция), пак 2 |
| 6 | **STREAM-SPECIALTY-DATA** (CURR-07) | Данные: заполнить `groups.stream`/`semester`, `subjects.specialty_slug`, правило «позиция потока → свой `subject_id`»; фильтр каталога по группе студента; миграция-данные + dry-скрипт | 1 пак, ~100–150 строк SQL/скрипт | пак 1 |
| 7 | **USER-CONTENT-VERSIONS-REPORTS** | Версии и репорты для не-workshop контента: версия для `/my-lectures` и `/card-packs` (или решение «только workshop»), репорт ошибки для лекций/вопросов, единая очередь модерации; при желании — `materials.version_no` | 1 пак, ~200–300 строк | пак 3 (если переиспользовать `content_versions`/модерацию) |

Порядок: 1 → 2 → (3 → 4) → 5, 6, 7 параллельно после 1.

---

## 4. Кандидаты в TASK_QUEUE

Существующие в очереди: `OS-CATALOG-GAP` (IN_PROGRESS, этот пак), `CURRICULUM-AUDIT` (IN_PROGRESS, pack-196; его CURR-01…CURR-11 не дублирую).

| id | title | priority | kind |
|---|---|---|---|
| OS-CAT-01 | Библиотека группы: ревью + применение миграции `20261217120000_group_library.sql` (5 таблиц, 10 функций, 14 политик) с бэкапом | P1 | infra |
| OS-CAT-02 | API `/group-library`: список, загрузка, публикация в 1..N групп, личные получатели, соуправляющие, блокировки, скачивание по `download_policy` | P1 | feature |
| OS-CAT-03 | UI «Библиотека группы» в `/group` и `/library` + смонтировать `GroupLibraryMaterialAccess` | P1 | feature |
| OS-CAT-04 | Связь пользовательского контента с позицией плана: мастерская/лекции/вопросы → `subject_id`, счётчики на карточке пустого предмета, вход «добавить материал» | P1 | feature |
| OS-CAT-05 | Заполнить `groups.stream`/`semester` и `subjects.specialty_slug`; фильтр каталога по группе студента; правило «позиция потока → свой `subject_id`» | P2 | data |
| OS-CAT-06 | Версии и репорт ошибок для `/my-lectures`, `/my-questions`, `/card-packs` (сейчас версии/репорты только у мастерской) | P2 | feature |
| OS-CAT-07 | Универсальные «рабочие пространства» (workspaces: личная область с объектами/видимостью) — схема + API | P3 | feature |
| OS-CAT-08 | Notion-сводка 34.20: зафиксировать, что мастерская/мои файлы/мои лекции/мои вопросы уже реализованы; убрать дубли из плана | P3 | docs |

---

## 5. Чужие файлы

- `workers/api/src/index.ts` — в этом паке **не менялся** (новых маршрутов нет). Для будущих паков: `OS-CAT-02` — строка вида `import groupLibrary from "./routes/group-library";` + `v1.route("/group-library", gatedModule("library", groupLibrary));`; `CATALOG-PLAN-SCHEMA` — при отдельном маршруте `import curriculumPlan from "./routes/curriculum-plan";` + `v1.route("/curriculum-plan", studentOnly(curriculumPlan));`.
- `package.json` / `package-lock.json` — не трогались.
- `database/migrations/20261220draft_curriculum_catalog.sql` и `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md` — pack-196 (параллельный ребёнок), только читал.

## 6. Осталось / не проверялось

- Живой браузерный прогон каталога, `/library`, `/workshop`, пустого предмета — не делался (аудит по коду и прод-БД).
- Раздел 34.20 концепции в выгрузках Notion отсутствует (все три файла обрезаны на 100 блоках) — сверка по сжатым решениям из брифа.
- Реальные квоты/лимиты загрузки (`upload-quota`), работа OCR-шлюза (`OCR_API_URL`) в проде не проверялись.
- Судьба 97 неактивных строк `subjects` при включении каталога по плану (влияние на SRS/AI/поиск, читающие `subjects where is_active`) — оценка в `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md §7`, не повторял.
