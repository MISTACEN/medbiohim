# WORKSPACES — рабочие пространства: модель, схема (черновик) и API-каркас

**Дата:** 21.12.2026 (волна 23, pack-228).
**Задача:** OS-CAT-07 / OS-PERSONAL-SPACE P1 — «workspace layer»: схема + API (черновик).
**Статус:** черновик. Миграция **НЕ применена**, маршрут **НЕ зарегистрирован** в `workers/api/src/index.ts`, `package.json` не менялся. Коммитов нет.
**Вход:** `docs/MEDBIOHIM-OS-EPICS-2026-12-21.md` (OS-PERSONAL-SPACE, §9 Тома V), `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md` (строки «Рабочие пространства: таблицы/маршрутов нет»).

---

## 1. Что уже есть и почему не дублируем (§9.2 Тома V)

Проверено по коду и отчётам волны 20 (не переписываем и не копируем данные):

| Сущность | Где живёт | Роль в модели пространств |
|---|---|---|
| Заметки | `notes` (`routes/notes.ts`, цели question/test/material/lecture/ticket) | `workspace_items(item_type='note', item_id=notes.id)` — только ссылка |
| Закладки | `favorites` (`routes/favorites.ts`) | ссылка `item_type='note'/'question'/'lecture'` или собственный порядок в пространстве |
| Файлы | `files` + B2 (`routes/files.ts`, `storage.ts`, «Мои файлы» в `/library`) | `item_type='file', item_id=files.id` |
| Карточки SRS | `srs_cards` (`routes/srs.ts`) | `item_type='card', item_id=srs_cards.id` |
| Вопросы | `questions`, личный банк `site_content:user_questions` (`my-questions.ts`) | `item_type='question', item_id=<id>` |
| Лекции | `site_content:lectures` (`my-lectures.ts`) | `item_type='lecture', item_id=<id/слаг>` |
| Мастерская (студенческие материалы, версии, модерация) | `workshop_items` / `workshop_item_versions` / `workshop_reports` | не трогаем; при необходимости — `item_type='file'/'lecture'` |
| Планы подготовки | `study_plans` (активный план на событие), `ai_study_plans` | `workspaces(kind='subject', plan_position_id / subject_id)` — «учебное пространство» ссылается на план/предмет, не копирует `days`/`topics` |
| Прочее личное | `own_quizzes`, `card_packs`, `user_preferences` (`home_layout`, `home_note`) | не дублируем; в пространство попадают ссылками |
| Связи объектов | `content_links` (179 связей плана Томов) | отдельный слой; workspace его не заменяет |

Вывод: «рабочее пространство» — это **набор ссылок + настройки**, а не новая копия заметок/файлов/карточек. Сами объекты остаются в своих таблицах и удаляются/меняются независимо.

---

## 2. Модель (минимальная)

### 2.1. `public.workspaces`

| Колонка | Тип | Правила |
|---|---|---|
| `id` | `uuid` | PK, `default gen_random_uuid()` |
| `owner_id` | `uuid` | NOT NULL, FK → `auth.users(id)` ON DELETE CASCADE |
| `kind` | `text` | NOT NULL, CHECK `personal \| subject \| group` |
| `title` | `text` | NOT NULL, 1–120 символов после `btrim` |
| `subject_id` | `uuid` | FK → `public.subjects(id)` ON DELETE SET NULL |
| `plan_position_id` | `uuid` | позиция учебного плана; **без FK** — таблицы `public.curriculum_plan` в прод-БД ещё нет (черновик pack-196 `20261220draft_curriculum_catalog.sql`); FK добавить отдельной миграцией после её применения |
| `group_id` | `uuid` | FK → `public.groups(id)` ON DELETE CASCADE |
| `settings` | `jsonb` | NOT NULL default `'{}'`, CHECK `jsonb_typeof = 'object'`; §9.1 (имя, состав блоков, экспорт) — без секретов и без копирования чужих данных |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL, default `now()`; `updated_at` обновляет триггер `workspaces_touch` |

Инвариант `workspaces_kind_target_chk` (зеркалится в API `targetsValid`):

- `personal` — `subject_id`, `plan_position_id`, `group_id` все NULL (одно личное пространство на пользователя);
- `subject` — обязателен `subject_id` или `plan_position_id`, `group_id` NULL;
- `group` — обязателен `group_id`, `subject_id`/`plan_position_id` NULL.

Индексы (10 явных + 2 PK = 12):

- `workspaces_owner_idx (owner_id, created_at desc)` — список «моих»;
- `workspaces_group_idx (group_id) where kind='group'` — групповые;
- `workspaces_subject_idx (subject_id) where subject_id is not null`;
- `workspaces_plan_position_idx (plan_position_id) where plan_position_id is not null`;
- `workspaces_personal_uniq (owner_id) where kind='personal'` — одно личное;
- `workspaces_subject_uniq (owner_id, subject_id) where kind='subject' and subject_id is not null` — одно учебное на предмет;
- `workspaces_owner_position_uniq (owner_id, plan_position_id) where plan_position_id is not null` — без дубля по позиции плана;
- `workspace_items_workspace_idx (workspace_id, sort_order, created_at)` — порядок элементов;
- `workspace_items_ref_uniq (workspace_id, item_type, item_id) where item_id is not null` — один объект не дважды;
- `workspace_items_link_uniq (workspace_id, lower(btrim(text))) where item_type='link'` — одна ссылка не дважды.

Групповых пространств на одну группу может быть несколько (разные события/темы), владелец у них — создатель; участники группы их **видят**, пишет владелец/staff.

### 2.2. `public.workspace_items`

| Колонка | Тип | Правила |
|---|---|---|
| `id` | `uuid` | PK, `default gen_random_uuid()` |
| `workspace_id` | `uuid` | NOT NULL, FK → `public.workspaces(id)` ON DELETE CASCADE |
| `item_type` | `text` | NOT NULL, CHECK `note \| card \| file \| link \| question \| lecture` |
| `item_id` | `text` | ссылка на существующий объект (uuid строкой или слаг лекции, ≤200); для `link` — NULL |
| `text` | `text` | для `link` — URL `http(s)` (1–2000); для остальных — необязательная подпись (≤2000) |
| `sort_order` | `integer` | NOT NULL default 0, CHECK 0…100000 (порядок в пространстве; `order` — зарезервированное слово SQL) |
| `created_at` / `updated_at` | `timestamptz` | NOT NULL default `now()`; триггер `workspace_items_touch` |

CHECK `workspace_items_target_chk`: `link` ⇒ `item_id is null and text` непустой; остальные ⇒ `item_id` непустой. Ссылочная целостность к таблицам-источникам не декларируется намеренно: типы разные, объект может быть удалён независимо (честное «missing» — задача будущей выдачи, как `favorites.missing`).

### 2.3. Функции и RLS

Функции самодостаточны и не зависят от неприменённого черновика `20261217120000_group_library.sql` (там есть похожие `medbiohim_is_staff`, но в прод их нет):

- `public.medbiohim_workspace_is_staff(p_user)` — `admin`/`teacher` из `user_roles → roles.code` (security definer);
- `public.medbiohim_workspace_is_group_member(p_user, p_group)` — активное членство в активной группе (`group_memberships.is_active`, `coalesce(groups.is_active, true)`);
- `public.medbiohim_workspace_can_view(p_workspace, p_user)` — владелец **или** staff **или** (`kind='group'` и активный участник группы);
- `public.medbiohim_workspace_can_edit(p_workspace, p_user)` — владелец **или** staff;
- `public.medbiohim_workspace_touch()` — триггер `updated_at`.

Матрица доступа (RLS + зеркало в маршруте):

| Действие | personal / subject | group (участник группы) | staff (admin/teacher) |
|---|---|---|---|
| SELECT пространства/элементов | только владелец | владелец + участники группы | да |
| INSERT/UPDATE/DELETE пространства | владелец | владелец (не рядовой участник) | да |
| INSERT/UPDATE/DELETE элементов | владелец | владелец (не рядовой участник) | да |
| INSERT `kind='group'` | — | только участник этой группы | да (без членства) |

Политики: 4 на `workspaces` (select/insert/update/delete) + 4 на `workspace_items` — всего 8; `grant select, insert, update, delete` на обе таблицы и `grant execute` на 4 функции роли `authenticated`.

Почему участник группы только читает: в `workspace_items` нет `added_by`; «участник добавляет свой элемент в групповое пространство» — возможное расширение (потребует колонки `added_by` и отдельной политики), в минимальную модель не включено.

### 2.4. Миграция-черновик

`database/migrations/20261221draft_workspaces.sql` (66 операторов):

- `begin; … rollback;` — при запуске целиком ничего не сохраняется; заменить на `commit;` только после ревью и сверки чисел;
- **preflight** (только чтение): `to_regclass` таблиц (до — NULL/NULL), наличие опорных таблиц (`auth.users`, `public.users`, `groups`, `group_memberships`, `user_roles`, `roles`, `subjects`), `to_regclass('public.curriculum_plan')` (пока NULL), число групп, контрольные счётчики `notes/favorites/files/workshop_items/study_plans`;
- **postflight**: таблицы созданы (2), RLS включена (2 × true), политик 8, индексов 12 (ожидается 12: 10 явных + 2 PK), триггеров 2, функций 5, строк в новых таблицах 0/0, счётчики существующих таблиц совпадают с preflight.

Применение (после ревью, отдельным разрешённым действием): бэкап/снапшот, выполнить файл с заменой `rollback;` → `commit;`, сверить postflight, затем отдельной миграцией добавить FK `plan_position_id → curriculum_plan(id)`.

---

## 3. API-каркас: `workers/api/src/routes/workspaces.ts`

Hono, `requireAuth` на каждом маршруте; RLS — основной контур, явные проверки в маршруте — второй (и дают честные коды в тесте с фейковой БД). Права: `isStaffUser` = `callerRoles` → `admin`/`teacher` (fail-closed при сбое чтения ролей).

| Метод и путь (монтируется в `/api/v1/workspaces`) | Что делает | Ответы |
|---|---|---|
| `GET /` | пространства пользователя: свои + `kind='group'` своих активных групп (дедуп по id) | 200 `{ items }`, 401, 503 |
| `POST /` | создать: `kind`, `title`, `subject_id?`, `plan_position_id?`, `group_id?`, `settings?`; `group` — только участник группы или staff | 201 `{ workspace }`, 422, 403, 409 (уникальность), 503 |
| `GET /:id` | пространство + его элементы (`sort_order`, `created_at`) | 200 `{ workspace, items }`, 404 (чужое/невидимое), 422, 503 |
| `PATCH /:id` | `title`, `settings`, `subject_id`, `plan_position_id`; инварианты kind перепроверяются | 200 `{ workspace }`, 404/403, 422, 409, 503 |
| `DELETE /:id` | удалить пространство (элементы каскадом) | 200 `{ deleted, id }`, 404/403, 422, 503 |
| `GET /:id/items` | элементы пространства | 200 `{ items }`, 404, 422, 503 |
| `POST /:id/items` | добавить: `item_type`, `item_id?` (для `link` запрещён), `text?` (для `link` — обязательный `http(s)` URL), `sort_order?` | 201 `{ item }`, 422, 404, 403, 409 (дубль), 503 |
| `PATCH /:id/items/:itemId` | `sort_order` и/или `text`; у `link` текст обязан остаться `http(s)` URL | 200 `{ item }`, 404/403, 422, 503 |
| `DELETE /:id/items/:itemId` | убрать элемент из пространства (сам объект не удаляется) | 200 `{ deleted, id, workspace_id }`, 404/403, 422, 503 |

Соглашения: чужие/невидимые пространства → **404** (не раскрываем существование), видимые-но-не-свои при записи → **403** `FORBIDDEN`; уникальность (`23505`) → **409** `CONFLICT`; ошибки БД → **503** `DB_UNAVAILABLE`; тело — существующие `ok()`/`fail()` из `lib/response`.

### Регистрация в `workers/api/src/index.ts` (чужой файл — НЕ менялся)

`studentOnly()` блокирует преподавателя, а `staff` (в т.ч. `teacher`) по модели может создавать пространства групп — поэтому рекомендуется `gatedModule("subjects", …)` (admin/teacher проходят всегда, студентам раздел открыт при включённом модуле `subjects`):

```ts
import workspaces from "./routes/workspaces";
// рядом с v1.route("/notes", studentOnly(notes)); (строка ~292)
v1.route("/workspaces", gatedModule("subjects", workspaces));
```

Если владелец решит, что пространства — чисто студенческий раздел (teacher не нужен), заменить на `v1.route("/workspaces", studentOnly(workspaces));`.

---

## 4. Проверки (выполнены)

| Проверка | Команда | Результат |
|---|---|---|
| Синтаксис SQL (pglast 8.9) | `python3` + `pglast.parse_sql` по `20261221draft_workspaces.sql` | `pglast OK, statements: 66` — 2 CreateStmt, 8 CreatePolicyStmt, 10 IndexStmt, 5 CreateFunctionStmt, 2 CreateTrigStmt, 6 GrantStmt, 2 TransactionStmt, 13 SelectStmt, 6 CommentStmt, 10 DropStmt |
| Typecheck воркера | `cd workers/api && npm run typecheck` | `tsc --noEmit` — exit 0 |
| Тест каркаса (фейк Supabase) | `cd workers/api && node --test test/workspaces*.test.js` | `ℹ tests 5 / ℹ pass 5 / ℹ fail 0` |
| Прод-БД | не открывалась | по правилам пака — только черновик; числа preflight/postflight сверяются при ревью/применении |

Тест `workers/api/test/workspaces.test.js` (5 кейсов): создание личного (201, `owner_id` из сессии, 422/409), чтение (свои + групповые активных групп, чужое 404, мусорный id 422), групповой доступ (участник читает, пишет 403; создание в своей группе 201, в чужой 403, teacher 201), элементы (link/объект, валидация URL, дубль 409, `sort_order`, PATCH/DELETE, чужое 404), PATCH/DELETE пространства (владелец/staff, чужое 404, пустой PATCH 422, аноним 401).

---

## 5. Что осталось / границы

- Миграция не применялась и на живой БД не проверялась (только pglast + ревью текста); числа postflight (8 политик, 12 индексов, 2 триггера, 5 функций) сверять после применения.
- `plan_position_id` без FK до применения `curriculum_plan` (pack-196).
- UI страницы пространств (`/space` или секция `/study`), гидрация названий/ссылок элементов по `item_type` (по образцу `hydrateNotes`/`hydrateFavorites`, с честным `missing`), экспорт JSON (§9.1), «Предмет как пространство» — следующие паки OS-PERSONAL-SPACE; в этот пак не входили.
- Участники группы пока только читают групповое пространство (нет `added_by`); расширение — отдельным решением.
- Маршрут не зарегистрирован; строка для `index.ts` — выше (§3).
