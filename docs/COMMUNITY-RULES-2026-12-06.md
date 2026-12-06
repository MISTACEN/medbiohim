# Сообщество MEDBIOHIM: авторство, видимость, модерация

> **Снимок на дату 2026-12-06**, база `e98c2e3e`. Источник истины — `main`.
> Документ описывает поведение по коду и SQL-миграциям на этот коммит; живой
> прогон под ролями не делался (см. §7). «Сообщество» здесь — две поверхности:

- **Мастерская (workshop)** — общий пул студенческих материалов: фотолекции,
  конспекты, PDF, выгрузки вопросов (`workers/api/src/routes/workshop/*`,
  таблицы `workshop_*`).
- **Обсуждения (community)** — посты общей ленты и ленты группы с
  комментариями и жалобами (`workers/api/src/routes/community/*`, таблицы
  `community_posts`, `community_comments`, `community_reports`).

Каждая утверждаемая строка ниже — со ссылкой `файл:строка`. Где правило держится
только кодом (RLS его не повторяет), это сказано явно: §6.

## 1. Кто автор

| Поверхность | Как фиксируется автор | Где |
|---|---|---|
| Мастерская | `workshop_items.author_id = user.id`, ставится сервером при создании | `workers/api/src/routes/workshop/catalog.ts:274` |
| Файлы и вопросы мастерской | Наследуют автора через `item_id`, своего авторства нет | `database/migrations/20261031_workshop_and_governance.sql:52-73` |
| Версии мастерской | `created_by` — кто сохранил версию (автор или staff) | `workshop/shared.ts:105-111` |
| Пост обсуждения | `community_posts.author_id = user.id` | `workers/api/src/routes/community/01-posts.ts:107` |
| Комментарий | `community_comments.user_id = user.id` | `community/02-comments.ts:73` |
| Жалоба | `reporter_user_id = user.id`, одна на материал (unique) | `workshop/items.ts:189-191`; `20261031:95` |

Автором может стать любой авторизованный пользователь: в создании материала нет
ролевой проверки, только `requireAuth` (`workshop/catalog.ts:167`) и гейт модуля
`/workshop` (`index.ts:278`), который закрывает раздел для роли `teacher`.
Авторство не передаётся: маршрута «сменить автора» нет ни у мастерской, ни у
постов.

Автор видит своё в любом статусе: лента с `mine=1` фильтрует по `author_id`
(`workshop/catalog.ts:103`), карточка и файлы открываются автору при любом
статусе, кроме `deleted` (`catalog.ts:152-153`, `items.ts:210-211`).

## 2. Кто что видит

### 2.1 Мастерская

| Статус материала | Автор | Другой студент | moderator / admin |
|---|---|---|---|
| `published` | видит | видит | видит |
| `pending` (ручная модерация) | видит | **не видит** | видит в очереди |
| `hidden` (скрыт) | видит | **не видит** | видит |
| `rejected` | видит | **не видит** | видит (лента staff: `catalog.ts:104-106`) |
| `draft` | видит | **не видит** | видит |
| `deleted` (мягкое удаление) | **не видит** (404) | **не видит** | **не видит** |

Основание: лента для не-staff фильтрует `status = 'published'`
(`workers/api/src/routes/workshop/catalog.ts:107`), исключая `deleted` для всех
(`:102`); карточка отдаёт 403, если статус не `published` и спрашивающий не
автор и не staff (`catalog.ts:150-153`); файл — то же правило
(`items.ts:209-211`); история версий — только автор и staff (`items.ts:114`).

RLS повторяет это: `workshop_items_read` пускает `published`, автора,
`moderator`, `admin` (`database/migrations/20261031_workshop_and_governance.sql:186-194`).
Но `workshop_item_files_read` и `workshop_item_questions_read` — `using (true)`
для `authenticated` (`20261031:201-203,217-219`), то есть **метаданные файлов и
вопросов неопубликованных материалов доступны любому авторизованному напрямую
через PostgREST**, минуя API. Это расхождение, а не задумка: эндпоинт файла
статус проверяет.

### 2.2 Обсуждения

| Что | Кто видит | Где |
|---|---|---|
| Общая лента (`group_id is null`) | любой авторизованный | `community/01-posts.ts:36`; RLS `posts_read_allowed` (`20260918_rls_initplan_hardening.sql:11`) |
| Лента группы | только активные члены группы | `01-posts.ts:19-28,36`; RLS — `group_memberships` |
| Комментарии к посту | те, кому доступен пост | `02-comments.ts:18-21,25-26`; `community/shared.ts:16-32` |
| Скрытый пост (`is_deleted`) | никто: API отвечает 404 на карточку, комментарии и жалобы | `community/shared.ts:24-26`; лента `01-posts.ts:37-38` |
| Жалобы | очередь только admin | `community/04-admin-reports.ts:8`; RLS `community_reports_select_admin` (`20261030_community_comments_reports.sql:73`) |

Важно: **лента без `group_id` показывает только общую ленту**, а не посты всех
групп (`01-posts.ts:35-36`). Раньше `group_id` из UI игнорировался — это
исправлено комментарием там же.

## 3. Модерация

### 3.1 Режим публикации мастерской

Настройка `workshop_settings.moderation_mode` — `open` (по умолчанию) или
`manual` (`database/migrations/20261031_workshop_and_governance.sql:11-19`).
Меняет её только admin (`workshop/catalog.ts:67-70`), читать может любой
авторизованный (`:56-64`).

- `open`: материал сразу `published` (`catalog.ts:255`).
- `manual`: новый материал — `pending` и уведомление staff
  (`catalog.ts:255,327-332`); правка опубликованного не-staff возвращает его в
  `pending` и снимает `published_at` (`items.ts:40-45`).
- Черновика при создании фактически нет — см. §3.2.

### 3.2 Найдено: `status: "draft"` обходит очередь модерации

`const status = settings.moderation_mode === "manual" && !(input.status === "draft") ? "pending" : "published"`
(`workers/api/src/routes/workshop/catalog.ts:255`). Условие инвертировано: если
клиент присылает `status: "draft"`, выражение становится ложным и материал
получает **`published`**, а не `draft`. Следствия:

1. В режиме `manual` студент обходит очередь: отправляет `status: "draft"` при
   создании (`POST /workshop/items`) и материал публикуется сразу, без
   `approve`. Уведомление staff (`catalog.ts:327`) тоже не отправляется, потому
   что статус уже не `pending`.
2. Статус `draft` в API не создаётся вообще — только читается фильтром staff
   (`catalog.ts:105`) и восстанавливается при `unhide` (`moderation.ts:52`).
3. Значение `draft` в CHECK-ограничении таблицы есть
   (`database/migrations/20261031_workshop_and_governance.sql:31`), то есть
   схема готова, а код — нет.

Исправление не делалось (чужая область). Минимально правильное условие —
`input.status === "draft" ? "draft" : settings.moderation_mode === "manual" ? "pending" : "published"`,
и оно требует отдельного решения: в ручном режиме черновик автора виден только
автору (`catalog.ts:103`) — это совпадает с таблицей §2.1.

### 3.3 Действия модератора

| Действие | Кто | Что происходит | Где |
|---|---|---|---|
| `approve` | moderator/admin | `published`, `published_at`, очистка скрытия | `workshop/moderation.ts:41` |
| `reject` | moderator/admin | `rejected`, `published_at = null` | `moderation.ts:42` |
| `hide` | moderator/admin **и староста своей группы** | `hidden` + `previous_status`, `hidden_by`, `hidden_until` | `moderation.ts:31-39,43-50` |
| `unhide` | moderator/admin и староста | возврат в `previous_status` (не публикует непубликованное) | `moderation.ts:51-56` |
| Закрыть жалобу | moderator/admin | `resolved` / `dismissed` | `moderation.ts:79-92` |
| Очередь `pending`/`hidden` | moderator/admin | список для разбора | `moderation.ts:7-16` |

Староста ограничен: он может только `hide`/`unhide` и только материал своей
группы (`moderation.ts:31-39`), публиковать и отклонять не может. Автор после
действия модератора получает уведомление (`moderation.ts:59-66`).

Жалоба на материал возможна только для `published` (`workshop/items.ts:188`);
повторная жалоба того же автора — 409 (`items.ts:192-195`), счётчик
`report_count` растёт (`:196`).

### 3.4 Журнал модерации

Таблица `moderation_actions` с окном отката 24 часа
(`20261031:134-148`) заполняется **не** действиями мастерской, а быстрыми
исправлениями staff: `staff/fixes` → `moderation_actions.insert`
(`workers/api/src/routes/staff/03-fixes.ts:62-77`), откат проверяет
`revertible_until` (`:94-130`). Модерация мастерской в журнал не пишется —
история остаётся только в `workshop_item_versions` (снимки версий,
`workshop/shared.ts:99-114`).

### 3.5 Жалобы в обсуждениях

Жалоба на пост: `POST /community/posts/:id/report`, причина до 500 знаков,
повтор — 409 (`community/03-moderation.ts:42-87`). Разбирает **только admin**:
`requireAdmin` на обоих маршрутах (`community/04-admin-reports.ts:8,47`), RLS
`community_reports_*` — тоже admin (`20261030_community_comments_reports.sql:73-85`).
Модератор очередь жалоб сообщества не видит, в отличие от мастерской
(`workshop_reports_staff` пускает moderator и admin, `20261031:260-264`).

## 4. Что происходит при удалении

### 4.1 Автор удаляет материал

Мягкое удаление: `status = 'deleted'`, `deleted_at = now()`
(`workers/api/src/routes/workshop/items.ts:93-105`). После этого:

- лента не отдаёт материал никому, включая автора (`catalog.ts:102`);
- карточка и файлы — 404 (`catalog.ts:150`, `items.ts:209`);
- версии и жалобы остаются в БД для разбора (комментарий `items.ts:100`);
- восстановления нет: `restore` отказывает для `deleted` (404, `items.ts:140`), а
  сам восстановленный снимок возвращает содержимое, но не статус
  (`items.ts:133-176`).

### 4.2 Модератор скрывает

`hidden` — не удаление: `previous_status` помнит, чем материал был
(`moderation.ts:43-50`), `unhide` возвращает его (`:51-56`). Скрытие не
удаляет файлы и не рвёт ссылки.

### 4.3 Пользователь удаляет аккаунт

Удаление аккаунта — не мгновенное: клиент создаёт **намерение** в
`account_deletion_requests`, срок 7 дней (`medbiohim_account_deletion_grace_days`,
`database/migrations/20261030_account_deletion.sql:77-84`), запрос/отмена —
через RPC под `auth.uid()` (`:89-317`), реальное удаление из `auth.users`
выполняет служебный процесс под `service_role` (`:320-399`), клиенту эти
функции недоступны (`:395-399`).

Что исчезает вместе с пользователем в мастерской: `workshop_items.author_id`
объявлен как `references public.users(id) on delete cascade`
(`20261031:23`), значит каскадом уходят файлы, вопросы и версии материала
(`:52-84`), а также жалобы пользователя (`:89`) и его записи в журнале
модерации (`:136`). **Следствие: материалы удалённого автора исчезают у всех,
включая тех, кто ими пользовался.** Отдельного «передать материалы сообществу»
нет.

Для `community_posts` и `comments` поведение при удалении пользователя по
репозиторию **не подтверждается**: таблица создана до миграций («Existing
production community_posts», `backend/database/migrations/20260915_community_posts.sql:1-2`),
её `author_id` в репозитории не объявлен. Полагаться на «посты исчезнут» нельзя
без проверки схемы на проде (§7).

## 5. Три типичных случая: что видит другой студент

### Пример 1. Открытая публикация в мастерской

Студент А (2 курс, группа Г1) публикует конспект; режим `open`.

1. `POST /workshop/items` → `status: 'published'`, `author_id = А`,
   `group_id = Г1` (автор в ней состоит: `catalog.ts:262-271`), `published_at`
   заполнен (`catalog.ts:273-287`).
2. Студент Б из другой группы открывает `/workshop`: запрос идёт без `mine`,
   не-staff фильтр `status = 'published'` (`catalog.ts:107`) → **видит материал**
   с именем автора (`catalog.ts:115-120`) и названием предмета (`:121-126`).
3. Б открывает карточку (`GET /workshop/items/:id`): статус `published`, значит
   403 не будет (`catalog.ts:152-153`) → видит файлы и вопросы, `is_author: false`.
4. Б скачивает файл: `GET /workshop/items/:id/files/:fileId`, статус
   `published` → отдаётся (`items.ts:209-211`).
5. Если А нажмёт «скрыть» (`POST /workshop/items/:id/visibility`,
   `items.ts:61-91`), у Б материал исчезает из ленты (`catalog.ts:102,107`), а
   карточка отвечает 403 (`catalog.ts:153`). Автор видит его по-прежнему
   (`catalog.ts:103`).

### Пример 2. Ручная модерация

Админ включил `manual` (`PATCH /workshop/settings`, `catalog.ts:67-83`).

1. Студент А публикует тот же конспект → `status: 'pending'`, `published_at:
   null` (`catalog.ts:255`), staff получает уведомление «Новый материал на
   проверке» (`catalog.ts:327-332`).
2. Студент Б (любой, кроме staff) открывает ленту → фильтр `published`
   (`catalog.ts:107`) → **материала не видит**; карточка по прямому ID — 403
   (`catalog.ts:153`).
3. Модератор в очереди (`GET /workshop/moderation/queue`,
   `moderation.ts:7-16`) делает `approve` (`POST /workshop/moderation/items/:id`)
   → `status: 'published'` (`moderation.ts:41`), автор получает уведомление
   «Материал опубликован» (`moderation.ts:59-66`).
4. Теперь Б видит материал так же, как в примере 1. Если вместо `approve`
   модератор делает `reject` — Б не увидит его никогда, а А увидит `rejected` в
   своей ленте (`mine=1`, `catalog.ts:103`).

### Пример 3. Обсуждение в группе

Студент А публикует пост в ленте группы Г1: `POST /community/posts` с
`group_id = Г1`; сервер требует активного членства
(`community/01-posts.ts:90-100`), RLS `posts_insert_self` требует того же
(`20260918_rls_initplan_hardening.sql:10`).

1. Студент Б, член Г1, открывает `/community?group_id=Г1` → видит пост
   (`01-posts.ts:19-28,36`), открывает комментарии (`02-comments.ts:18-28`) и
   может комментировать (`:66-77`).
2. Студент В **не** член Г1: лента группы ему отвечает 403 «Вы не состоите в
   этой группе» (`01-posts.ts:25-28`); общая лента (`group_id` не передан)
   показывает только посты без группы (`:35-36`), поэтому этот пост он не
   увидит и там.
3. Прямой PostgREST-запрос к `community_posts` с JWT В тоже не отдаст строку:
   `posts_read_allowed` требует `group_id is null` или членства
   (`20260918_rls_initplan_hardening.sql:11`). Но `community_comments` имеет
   политику `using (true)` для `authenticated`
   (`20261030_community_comments_reports.sql:21-25`) — **комментарии к чужому
   групповому посту доступны по прямому запросу, если известен `post_id`**.
   API это закрывает (`02-comments.ts:18-21`), RLS — нет.
4. Если пост скрыт (`is_deleted = true`), для всех троих он «не существует»:
   API отвечает 404 (`community/shared.ts:24-26`), лента его не показывает
   (`01-posts.ts:37-38`).

## 6. Где правило держится только кодом

| Правило | В коде | В RLS |
|---|---|---|
| Файлы/вопросы неопубликованного материала не видны посторонним | да (`items.ts:209-211`) | **нет**: `using (true)` (`20261031:201-203,217-219`) |
| Комментарии к групповому посту — только членам | да (`02-comments.ts:18-21`) | **нет**: `using (true)` (`20261030_community_comments_reports.sql:21-25`) |
| Староста скрывает только материал своей группы | да (`moderation.ts:31-39`) | **нет**: RLS даёт запись автору/material staff (`20261031:195-199`) |
| Правка материала возвращает его в `pending` при `manual` | да (`items.ts:40-45`) | **нет**: RLS статус не проверяет |
| Жалоба только на `published` | да (`items.ts:188`) | **нет**: `workshop_reports_insert_own` проверяет только автора жалобы (`20261031:257-259`) |
| Очередь жалоб сообщества — только admin | да (`04-admin-reports.ts:8,47`) | да (`community_reports_select_admin`) |
| «Черновик не публикуется» | **нет, правило нарушено**: `status: "draft"` публикует материал (§3.2) | нет |

Причина, почему это работает: API мастерской ходит под service-role
(`dbFor()` → `createServiceClient`, `workshop/shared.ts:14-16`), поэтому RLS в
этом пути не участвует вообще. Обсуждения, наоборот, ходят под клиентом
пользователя (`c.get("supabase")`), и там RLS — второй слой, который местами
слабее API.

## 7. Что нельзя проверить без живого прогона

1. Фактические ответы под ролями (автор / другой студент / староста /
   moderator / admin) — нужен вход и запросы к `/api/v1/community/*` и
   `/api/v1/workshop/*`.
2. Применены ли миграции `20261031_workshop_and_governance.sql`,
   `20261030_community_comments_reports.sql`, `20261030_account_deletion.sql`
   на production: SQL-файл не доказывает применение.
3. Действующее значение `workshop_settings.moderation_mode` на проде.
4. Поведение FK при удалении пользователя для `community_posts` /
   `community_comments` (определение таблиц вне репозитория).
5. Фактические `pg_policies`: документ собран по файлам, а не по системному
   каталогу Supabase; порядок применения трёх каталогов миграций мог отличаться.
6. Загружаются ли файлы мастерской в B2/Upstash и совпадает ли `object_key` с
   префиксом `users/`, без которого эндпоинт файла отвечает 404
   (`items.ts:216`).
