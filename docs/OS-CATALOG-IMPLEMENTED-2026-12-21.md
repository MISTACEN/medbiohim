# OS-CATALOG-IMPLEMENTED: Notion 34.20 против факта — что уже реализовано (pack-229, волна 23)

- Дата: 21.12.2026. Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`.
- `git rev-parse HEAD` на старте: `f6514b9fab8a0ccefe3fa0437750c46667791407`; во время работы другой ребёнок волны закоммитил `fa283183` (`feat(test-prep): У-763b`). Мои файлы к нему не относятся.
- Режим: только чтение. Прод-БД — `SELECT`-ы (`pg` из корневого `node_modules`, `DB_URL` из `.env.local`, `sslmode` снят, `ssl: {rejectUnauthorized:false}`, строка подключения не печаталась); скрипты — `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack229_probe{,2,3,4,5}.mjs`. Ничего не применялось, не коммитилось.
- Точечная проверка: `npx vitest run src/lib/__tests__/group-library.test.ts src/components/library/__tests__/group-library-material-access.test.tsx` → **2 files, 29 tests passed** (1.75 s).
- Цель: зафиксировать, что из концепции 34.20 (пользовательские и групповые учебные библиотеки) уже есть в коде и БД на 21.12.2026, чтобы реализованное не выдавалось за новое. Опирается на `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md` (pack-191) и `docs/MEDBIOHIM-OS-EPICS-2026-12-21.md` (pack-197), но **актуализирует их**: часть «черновиков» уже применена в БД (см. §2), а часть выводов устарела (см. §3).

---

## 0. TL;DR

| Что | Статус на 21.12.2026 |
|---|---|
| Мастерская `/workshop` — студенческие материалы с автором, версиями, модерацией, репортами, привязкой к предмету/группе | **есть**, в БД пусто (`workshop_items` 0) |
| Личные лекции `/my-lectures`, личные вопросы `/my-questions` | **есть** (API + UI-панели), 92 лекции (12 авторских), 11 личных вопросов |
| `/card-packs`, `/own-quiz`, `/notes`, `/builder`, `/trainers/feed/mine` (препараты) | **есть**; паков 1, квизов 0, заметок 0, препаратов 0 |
| Личные файлы (`files.ts`, `UserFiles`) | **есть**; в БД 1 строка (`status=deleted`) |
| Групповая библиотека: таблицы БД | **применены 21.12** (5 таблиц, 4 индекса, 10 функций, 14 политик; 0 строк) |
| Групповая библиотека: правила + тесты + UI-компонент | **есть** (29/29 зелёные; `GroupLibraryMaterialAccess` не смонтирован) |
| Групповая библиотека: API `/group-library` и UI-вкладка | **нет на `main`** (OS-CAT-02/03 в работе; в рабочем дереве — незакоммиченные файлы других паков) |
| `curriculum_plan` (учебный план) | **применён 21.12**: 106 позиций, 106 привязано к `subjects`, курсы 1–6 |
| Каталог по плану (API/UI, пустые позиции) | **нет на `main`**: каталог всё ещё `subjects where is_active` → 19 карточек, курсы 3–6 пусты |
| `optics`, `mechanics_electricity` активированы | **да**: активных `subjects` 19 (было 17); у обоих 0 тестов / 0 материалов |
| Рабочие пространства (`workspaces`) | **нет** (в рабочем дереве — черновик миграции pack-228, не применён) |

---

## 1. Требование 34.20 → статус → где → следующий шаг

Статусы: **есть** — работает в коде и доступно; **частично** — механизм есть, но не связан/не наполнен/нет API или UI; **нет** — отсутствует.

| Требование 34.20 | Статус | Где (файл:строка / таблица / факт БД) | Следующий шаг |
|---|---|---|---|
| Мастерская: студенческие материалы (автор, версии, модерация, репорты, теги, привязка к предмету и группе) | **есть** (пусто) | API: `workers/api/src/routes/workshop/{index,catalog,items,moderation}.ts`, регистрация `workers/api/src/index.ts:318` (`gatedModule("workshop", …, { denyRoles: ["teacher"] })`). UI: `src/app/workshop/page.tsx`, `src/components/workshop/*` (LectureStudio, MyLibrary, WorkshopComposer, WorkshopDetail, WorkshopFile). БД: `workshop_items` 0, `workshop_item_versions` 0, `workshop_reports` 0, `workshop_settings` 1 | Наполнить и связать с позицией плана (счётчики/вход из пустого предмета) — OS-CAT-04 |
| Личные лекции `/my-lectures` | **есть** | API: `workers/api/src/routes/my-lectures.ts`, `index.ts:264` (`authorOnly`). UI: `src/components/teacher/MyLectures.tsx` (смонтирован в `src/app/teacher/page.tsx:131`), источник «мои лекции» в `src/components/workshop/LectureStudio.tsx`, `MyLibrary.tsx`. БД: `site_content:lectures` — 92 лекции, у 12 непустой `created_by` | Связать авторские лекции с `subject_id` позиции плана — OS-CAT-04 |
| Личные вопросы `/my-questions` | **есть** | API: `workers/api/src/routes/my-questions.ts`, `index.ts:268` (`authorOnly`). UI: `src/components/teacher/MyQuestionBank.tsx` (`teacher/page.tsx:132`), `CreateTest.tsx`, `ImportTest.tsx`. БД: `site_content:user_questions` — 11 вопросов, у всех 11 есть `author_id` | Модерация / «предложить в общий банк» — отдельной задачей (OS-CAT-06) |
| Карточки-паки `/card-packs` | **есть** | API: `workers/api/src/routes/card-packs/*` (`02-crud.ts`, `03-import.ts`, `04-ai.ts`), `index.ts:301`. UI: вкладка «Мои паки» `src/app/cards/page.tsx` (`tab: "packs"`). БД: `card_packs` 1 строка | Версии/репорты — OS-CAT-06 |
| Свои квизы `/own-quiz` | **есть** | API: `workers/api/src/routes/own-quiz.ts`, `index.ts:325`. UI: `src/app/own-quiz/page.tsx`, `src/components/own-quiz/*`, ссылка из `src/components/study/StudyShortcuts.tsx`. БД: `own_quizzes` 0 | — |
| Личные заметки `/notes` | **есть** | API: `workers/api/src/routes/notes.ts` (GET `/` :57, DELETE `/:id` :77, POST `/` :107), `index.ts:292` (`studentOnly`); цели: question/test/material/lecture/ticket. Клиент: `src/lib/api/misc.ts:254-256`; UI: `src/components/bookmarks/useBookmarksPage.ts:34`, `src/components/practice/usePracticeData.ts:225,268`. БД: `notes` 0 | — |
| Конструктор материалов `/builder` | **есть** | `src/app/builder/page.tsx` → `src/components/constructor/MaterialConstructor.tsx` (черновики в localStorage, публикация в Мастерскую) | — |
| Препараты: загрузка фото + описание, ручное одобрение (`/trainers/feed/mine`) | **есть** | API: `workers/api/src/routes/trainers/04-mine.ts:78` (GET `/feed/mine`), `:138` (POST), `:209` (DELETE), `:242` (PATCH), `:339` (`/submit`); `index.ts:295`. UI: `src/components/trainers/MyPreparations.tsx` (смонтирован в `SubjectTrainersHub.tsx:13`). БД: `user_preparations` 0 | — |
| Личные файлы (загрузка, квота, `uploaded_by`, `group_id`, `visibility`, `sha256`) | **есть** | API: `workers/api/src/routes/files.ts:138` (`POST /upload`), `:263` (`GET /:id/download`), `:299` (`GET /:id`); `index.ts:227` (`POST /files/upload` → `storage.ts:33` `/upload`, ключ `users/<id>/…` :89), `index.ts:333` (`v1.route("/files", files)`). UI: `src/components/library/UserFiles.tsx` в `LibraryBrowser.tsx:6` (страница `/library`). БД: `files` 1 строка (`status=deleted`) | Использовать `files` как хранилище бинарников групповой библиотеки (схема уже ссылается на `file_id`) |
| Групповая библиотека: таблицы БД (`group_library_*`), публикация в 1..N групп, личные получатели, соуправляющие, блокировки, `listing`, `download_policy` | **есть в БД** (0 строк) | `public.group_library_materials` (`id, owner_id, file_id, title, listing, download_policy, …`), `group_library_material_groups` (1..N групп), `group_library_shares`, `group_library_managers`, `group_library_blocks`; 4 индекса; 10 функций (`medbiohim_group_library_{touch,guard_owner,drop_blocked_manager,can_manage,can_manage_access,can_view,can_upload}` + `medbiohim_is_{staff,active_group_member,group_starosta}`); 14 политик RLS. Миграция `database/migrations/20261217120000_group_library.sql` (в :191 фикс `role_in_group::text`), применена коммитом `661ce039` | Данные 0 — пусто законно; API нет (ниже) |
| Групповая библиотека: правила (кто видит/загружает/управляет/скачивает) | **есть** (паритет клиент↔сервер) | `src/lib/groupLibrary.ts` (535 стр.), `workers/api/src/lib/group-library-rules.ts` (439 стр.), RPC `medbiohim_group_library_can_upload` в миграции; тесты `src/lib/__tests__/group-library.test.ts` (26) + `src/components/library/__tests__/group-library-material-access.test.tsx` (3) = **29/29 passed** | — |
| Групповая библиотека: UI-компонент прав на материал | **есть, не смонтирован** | `src/components/library/GroupLibraryMaterialAccess.tsx` (61 стр.) — используется только в своём тесте; на `main` нигде не импортируется | Смонтировать в UI-вкладке — OS-CAT-03 |
| Групповая библиотека: API `/group-library` | **нет на `main`** | В `workers/api/src/index.ts` нет маршрута; в `workers/api/src/routes/` нет `group-library*`. В рабочем дереве (не закоммичено, pack-211/212) — `src/components/library/groupLibraryApi.ts` (константа `GROUP_LIBRARY_PATH = "/group-library"`, 210 стр.) и `src/components/library/GroupLibraryPanel.tsx` (887 стр.) | OS-CAT-02 (API) и OS-CAT-03 (UI); при регистрации маршрута в `index.ts` строка — «чужой файл» координатору |
| Каталог по учебному плану: таблица `curriculum_plan` | **есть в БД** | `public.curriculum_plan`: **106** строк, `subject_id` заполнен у 106, различных `subject_id` 106, `is_active=true` у 106, `specialty_slug='mbh'` у 106, `stream` null у 106, `source='curriculum_master.json (план.xlsx)'`. По курсам: 1 — 22, 2 — 20, 3 — 21, 4 — 17, 5 — 16, 6 — 10. Колонки: `position_key, name, control_type, lecture_hours, practice_hours, self_study_hours, total_hours, credits, order_index, is_active, source, subject_id`. Применена коммитом `661ce039` | — |
| Каталог по учебному плану: API/UI (пустые позиции, курсы 3–6) | **нет на `main`** | `workers/api/src/routes/subjects.ts:51-99`: каталог = `subjects where is_active` (`:67`), без слага — `continue` (`:86`), склейка по слагу (`:83-92`); `curriculum_plan` не читается. Факт: активных `subjects` **19** (6 — 1/1, 3 — 1/2, 10 — 2/3), курсы 3–6 в каталоге пусты. В рабочем дереве (не закоммичено, pack-226) — `workers/api/src/routes/curriculum-plan.ts` (CURR-02, `GET /api/v1/curriculum-plan`, НЕ зарегистрирован в `index.ts`) и `workers/api/test/curriculum-plan.test.js`, тест каталога `src/components/subjects/catalog/__tests__/curriculum-plan-catalog.test.tsx` | Довести OS-CAT/ CURR-02: регистрация маршрута (чужой файл `index.ts`), UI-карточка пустой позиции |
| Специальность / поток / курс / семестр | **частично** | `curriculum_plan`: `specialty_slug` 106/106 (`mbh`), `stream` null 106/106, `course_number`/`semester` заполнены. `subjects`: 114 строк, `specialty_slug` у 3/114. `groups`: 4 строки, `stream` null 4/4, `semester` заполнен у «МБХ 201» (3), у «Медико-биологический 301» null | OS-CAT-05: `groups.stream/semester`, `subjects.specialty_slug`, фильтр каталога по группе |
| Активация `optics`, `mechanics_electricity` (нормализация этап 1) | **есть** | `subjects`: `optics` (2/3, active, `1d0ce209…`), `mechanics_electricity` (1/2, active, `2771c184…`); активных 19 (было 17). У обоих: тестов 0, материалов 0 — видны как пустые карточки. Применено коммитом `661ce039` | Контент-перенос физики/математики (BL-3 / этап 2 нормализации) — вне OS-CAT |
| Авторство материалов | **частично** | Есть: `group_library_materials.owner_id`, `workshop_items.author_id`, `card_packs.owner_id`, `user_questions[].author_id`, `lectures[].created_by`, `user_preparations.user_id`, `files.uploaded_by`. Нет: у `public.materials` колонки автора нет (контент платформы) | Для групповой библиотеки автор = `owner_id` (уже в схеме); `materials` не трогать |
| Версии | **частично** | `workshop_items.version_no` + `workshop_item_versions` + save/restore (`routes/workshop/items.ts`); `content_versions`; у `/my-lectures`, `/my-questions`, `/card-packs`, групповой библиотеки версий нет | OS-CAT-06 |
| Проверка ≠ одобрение (модерация/репорты постфактум) | **есть** | `workshop_settings.moderation_mode` (`open`/`manual`), `workshop_reports.report_count`, `community_reports`, `question_reports`; ручное approve/reject препаратов — `routes/admin/preparation-submissions.ts` | Переиспользовать модель workshop для групповой библиотеки |
| Репорт ошибок | **частично** | Есть у мастерской (`workshop/items.ts` → `workshop_reports`), сообщества и банка вопросов; у `/my-lectures`, `/my-questions` — нет | OS-CAT-06 |
| OCR / извлечение текста | **частично** | `workers/api/src/routes/my-tools.ts:59` (`POST /ocr`, внешний шлюз), `:38` (`POST /extract-pdf`); `files.processing_status`; у `materials` OCR-статуса нет | Опционально — при загрузке в библиотеку |
| Рабочие пространства (`workspaces`) | **нет** | Таблицы `workspaces` в прод-БД нет; маршрутов нет. В рабочем дереве — `database/migrations/20261221draft_workspaces.sql` (не применён, pack-228 в работе) | OS-CAT-07 (черновик уже есть в рабочем дереве) |

---

## 2. Что изменилось в БД 21.12.2026 (перестало быть «черновиком»)

Коммит `661ce039` — «применены curriculum_plan, group_library …, нормализация этапа 1 (optics, mechanics_electricity)». Подтверждено `SELECT`-ами (скрипты `pack229_probe*.mjs`):

| Объект | Было в отчёте pack-191 (21.12, утро) | Стало (21.12, вечер, прод-БД) |
|---|---|---|
| `curriculum_plan` | таблицы нет (`to_regclass` → NULL), черновик `20261220draft_curriculum_catalog.sql` | таблица есть: 106 строк, 106 привязано, 106 активных, курсы 1–6 |
| `group_library_materials` + 4 таблицы | таблиц нет (`to_regclass` → NULL) | 5 таблиц, 4 индекса, 10 функций (7 `medbiohim_group_library_*` + 3 `medbiohim_is_*`), 14 политик; строк 0 во всех 5 таблицах |
| Активных `subjects` | 17 | **19** (+ `optics` 2/3, + `mechanics_electricity` 1/2; оба пустые: 0 тестов, 0 материалов) |
| `groups.stream` / `semester` | `stream` null 4/4 | `stream` null 4/4 (не менялось); `semester` у «МБХ 201» = 3 |
| `files` / `workshop_items` / `card_packs` / `notes` / `own_quizzes` / `user_preparations` | 1 / 0 / 1 / 0 / 0 / 0 | без изменений: 1 / 0 / 1 / 0 / 0 / 0 |
| `materials` / `curriculum_items` | 568 / 198 | 568 / 198 |

Правила и компонент групповой библиотеки на `main` уже были (pack-13/191): `groupLibrary.ts`, `group-library-rules.ts`, `GroupLibraryMaterialAccess.tsx`, 29 тестов — зелёные и сейчас. **Не** появилось на `main`: маршрут `/group-library`, его регистрация в `index.ts`, вкладка UI, регистрация `/curriculum-plan`, чтение `curriculum_plan` в каталоге `GET /subjects`.

---

## 3. Что устарело в отчётах и доках (список)

| Файл:строка | Устаревшее утверждение | Факт на 21.12.2026 |
|---|---|---|
| `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md:18` | «Каталог = … 17 карточек», «Таблицы `curriculum_plan` в БД нет (… `to_regclass` → NULL)» | активных 19; `curriculum_plan` применена (106/106) |
| `…CATALOG-GAP…:22` | «Готово, но не применено», «нет в проде» (групповая библиотека) | таблицы, функции, политики применены в БД; не применено → не хватает API/UI |
| `…CATALOG-GAP…:24` | «Доступность … **нет**» | схема видимости в БД уже есть (`listing`, `group_library_shares`, `group_library_material_groups`); нет API/UI |
| `…CATALOG-GAP…:30` | «каталог — только 17 активных, курсы 3–6 пусты» | 19 активных; курсы 3–6 по-прежнему пусты (каталог не читает план) |
| `…CATALOG-GAP…:41` | «`subjects`: `is_active=true` у 17», «Таблица `public.curriculum_plan` — нет», «черновик … не применён» | 19 активных; таблица есть, 106/106 |
| `…CATALOG-GAP…:60` | «В БД — **нет таблиц** (`group_library_*`: `to_regclass` → NULL)», «нет в проде» | 5 таблиц есть, 0 строк |
| `…CATALOG-GAP…:93` | «Личная библиотека группы … Не применено и не смонтировано» | применено в БД; не смонтировано (UI-компонент по-прежнему только в тесте) |
| `…CATALOG-GAP…:101` | «Чего действительно нет: … Таблиц/API/UI групповой библиотеки (`group_library_*` — только черновик)» | таблиц нет в списке «нет»: они есть; API/UI — да, нет |
| `…CATALOG-GAP…:116` (пак 3 GROUP-LIB-DB-API) | «Ревью и применение `20261217120000_group_library.sql`» | применение уже выполнено (`661ce039`); остался роут-слой |
| `…CATALOG-GAP…:114` (пак 1 CATALOG-PLAN-SCHEMA) | «Ревью и применение `20261220draft_curriculum_catalog.sql`» | применение уже выполнено (`661ce039`); остался API/UI каталога |
| `…CATALOG-GAP…:132` (OS-CAT-01) | «…ревью + применение миграции … с бэкапом» как задача | в `TASK_QUEUE.json` OS-CAT-01 = **DONE** (применено координатором 21.12) |
| `database/migrations/20261217120000_group_library.sql:4` | «ЧЕРНОВИК. Ничего не применять без ревью…» | миграция применена (комментарий не обновлён) |
| `src/lib/groupLibrary.ts:12-13` | «Таблиц под групповую библиотеку в БД пока нет — черновик … НЕ применён» | таблицы есть (комментарий в коде не обновлён) |
| `docs/MIGRATION-LEDGER-2026-12-20.md:165` | `20261217120000_group_library.sql` — «0/33 · **не применена** (ЧЕРНОВИК) → не метить» | применена: 5 таблиц, 4 индекса, 10 функций, 14 политик |
| `…MIGRATION-LEDGER…:214` | «0 из 33: `to_regclass('public.group_library_materials')` → NULL» | таблица существует |
| `…MIGRATION-LEDGER…:237, :250, :319, :350, :369` | `group_library` в списке «неприменённые» (`local_only` 48, «5 неприменённых») | неприменённых `group_library` больше нет; `curriculum_plan` в ledger вообще не значится |
| `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md:8` | «`…draft_curriculum_catalog.sql` (ЧЕРНОВИК, не применялся)» | применён под именем `curriculum_plan` (сам draft-файл остался в репо) |
| `…CATALOG-CURRICULUM-AUDIT…:20` | «`curriculum_plan` … **не существуют** (`to_regclass` → null)» | существует, 106 строк |
| `…CATALOG-CURRICULUM-AUDIT…:15, :57, :177` | «17 карточек», «`is_active = true` — 17», «17 карточек против 106 позиций» | 19 активных карточек; 106 позиций плана в БД |
| `…CATALOG-CURRICULUM-AUDIT…:143-147, :191` (CURR-01) | «Черновик … не применялся», задача «применить миграцию `curriculum_plan`» | применено 21.12; остаётся API/UI |
| `docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md:86` | «Но активной строки `subjects.slug='optics'` в БД нет» | есть: `optics` active (2/3), `mechanics_electricity` active (1/2) |
| `…SUBJECT-NORMALIZATION-PLAN…:108, :120, :153-158` | «`/subject-plans/optics` остаётся 404», «Этап 1 — SQL (к применению после ревью)» как предстоящий | этап 1 применён (`661ce039`); пункты 156–157 выполнены |
| `docs/GPT-VERIFY-2026-12-21.md:18` | «Неактивные дисциплины без slug: „Механика, электричество“ … „Оптика, атомная физика“» | `optics` и `mechanics_electricity` активны (строки s1/s4 оптики и s1 механики остались неактивными дублями) |
| `docs/GPT-AUDIT-VERIFY-2026-12-21.md:16` | «неактивные дисциплины без slug (Оптика×2, …)» | одна оптика активна (`slug='optics'`), вторая строка неактивна |
| `.agent-system/state/TASK_QUEUE.json` (OS-CAT-01 notes) | «5 таблиц + 4 функции + RLS» | 5 таблиц + 4 индекса + **10 функций** + 14 политик |

`docs/MEDBIOHIM-OS-EPICS-2026-12-21.md` по теме 34.20/каталога устаревших утверждений не содержит (там про workspace/command center/AI-слои; они не менялись).

---

## 4. Осталось (это не сделано — не выдавать за готовое)

- **OS-CAT-02** — API `/group-library` (список, создание с файлом через `/files/upload`, публикация в 1..N групп, личные получатели, соуправляющие, блокировки, скачивание по `download_policy`). Таблицы, RLS, RPC и правила уже готовы.
- **OS-CAT-03** — UI «Библиотека группы» в `/group` и `/library` + смонтировать `GroupLibraryMaterialAccess` (сейчас только тест).
- **OS-CAT-04** — связать мастерскую/личные лекции/вопросы/паки с позицией плана (`subject_id`), счётчики на карточке пустого предмета, вход «добавить материал».
- **OS-CAT-05** — `groups.stream`/`semester` (stream null 4/4), `subjects.specialty_slug` (3/114), фильтр каталога по группе.
- **OS-CAT-06** — версии и репорты для `/my-lectures`, `/my-questions`, `/card-packs`.
- **OS-CAT-07** — «рабочие пространства» (`workspaces`): только черновик миграции `20261221draft_workspaces.sql` в рабочем дереве, не применён.
- **Каталог по плану (CURR-02)** — маршрут `curriculum-plan.ts` есть только как незакоммиченный файл pack-226, в `index.ts` не зарегистрирован; `GET /subjects` по-прежнему отдаёт 19 активных предметов и склеивает по слагу; курсы 3–6 пусты в UI.
- `optics` и `mechanics_electricity` пустые (0 тестов, 0 материалов) — наполнение вне OS-CAT (BL-3 / этап 2 нормализации).

---

## 5. Чужие файлы / не проверялось

- `workers/api/src/index.ts` — в этом паке **не менялся**. Если координатор будет регистрировать маршрут каталога по плану (файл pack-226 `workers/api/src/routes/curriculum-plan.ts` уже в рабочем дереве, но не в коммите): `import curriculumPlan from "./routes/curriculum-plan";` + `v1.route("/curriculum-plan", studentOnly(curriculumPlan));`. Для OS-CAT-02 (pack-211): `import groupLibrary from "./routes/group-library";` + `v1.route("/group-library", gatedModule("library", groupLibrary));` — точное имя/guard брать из отчёта pack-211/212.
- В рабочем дереве на момент снятия 132 изменённых файла и десятки незакоммиченных (`groupLibraryApi.ts`, `GroupLibraryPanel.tsx`, `curriculum-plan.ts`, черновики миграций `20261221draft_*.sql`, `docs/PALETTE-*` и др.) — другие дети волны 23; не трогались, в факты выше не засчитываются. Документированный факт — по `main` (`f6514b9f` → `fa283183`) + прод-БД.
- `package.json` / `package-lock.json` не трогались.
- Изменён только этот файл (`docs/OS-CATALOG-IMPLEMENTED-2026-12-21.md`) и одна строка-указатель в `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md`; заметка в vault — `C:/Users/MISTACEN/Documents/medbioDMfiles/medbio/01 Проект/Планы/MEDBIOHIM OS — что уже есть (21.12.2026).md`.
- Не проверялось: живой браузерный прогон экранов (`/workshop`, `/library`, `/cards`, `/own-quiz`, `/teacher`), реальная работа `/my-tools/ocr`, RPC-планы `/subject-plans/optics` после активации. Кэш каталога (`subjects:catalog` в Redis, `subjects.ts:65`) не сбрасывался — после активации предметов каталог обновится при инвалидации/истечении TTL.
