# OS-CAT-06: версии и сообщения об ошибках для пользовательского контента

Дата: 21.12.2026, pack-255 (волна 26). Основание: `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md`
(дефект: «у лекций/вопросов `/my-*` репорта нет», «версий у пользовательского контента нет»).

Затронуты три хранилища студенческого/авторского контента:

| Что | Где лежит | Кто владелец |
|---|---|---|
| `/my-lectures` | `site_content:lectures` (payload.items, id `lec-…`) | `created_by` |
| `/my-questions` | `site_content:user_questions` (payload.items, id `uq-…`) | `author_id` |
| `/card-packs` | `card_packs` (uuid) + `card_pack_items` | `owner_id` |

## 1. API (workers/api)

Общий код: `workers/api/src/lib/content-audit.ts` (`registerAuditRoutes`,
адаптеры — в самих роутерах). Маршруты зарегистрированы внутри существующих
роутеров, `src/index.ts` и монтирование не менялись.

| Метод и путь | Кто | Что делает |
|---|---|---|
| `GET /:id/versions` | автор; staff (admin/moderator) | История версий: `{ items: [{id, version_no, source, actor_user_id, created_at, note, title, detail}], total, current_version }`, свежие сверху. `?limit=1..50` (по умолчанию 20), `?full=1` добавляет `data` (снимок). |
| `POST /:id/versions/restore` | только автор | Тело `{ version_no }`. Применяет снимок (только содержательные поля, публикация не откатывается) и пишет новую версию `source=restore`, `note="Восстановление версии N"`. Ответ: `{ restored: true, version_no, recorded_version, item }`. |
| `POST /:id/reports` | автор; для `card-packs` — ещё и любой пользователь для **опубликованного** пака; staff | Тело `{ kind?, message }`. `kind`: `error` (по умолчанию) / `outdated` / `duplicate` / `abuse` / `other`; `message` 3..2000 символов после trim. Ответ 201 `{ report }`. Повтор → 409 `ALREADY_REPORTED`. |
| `GET /reports` | автор/любой — свои и о своих объектах; staff — все | Выдача: `{ items, total, scope: "mine"\|"staff" }`. Для staff — все жалобы сущности; для остальных — жалобы, где `reporter_id = я` ИЛИ `entity_id ∈ моих объектов`. `?status=open\|resolved\|dismissed`, `?limit=1..100` (50). |

Пути (полные): `/api/v1/my-lectures/...`, `/api/v1/my-questions/...`, `/api/v1/card-packs/...`.

> В `card-packs` статический `GET /reports` объявлен **раньше** `GET /:id`
> (`routes/card-packs.ts` → `registerPackAuditRoutes` первым). Иначе Hono отдаёт
> `/reports` параметрическому `/:id` (проверено: 422 «Некорректный ID пака»).
> Тест 10 это фиксирует.

### Коды ошибок

| Код | HTTP | Когда |
|---|---|---|
| `VALIDATION_ERROR` | 422 | пустое/короткое/длинное `message`, неизвестный `kind`, нет/нецелый `version_no`, неизвестный `status` в фильтре |
| `NOT_FOUND` | 404 | объект не найден (для `card-packs` — и чужой черновик: не раскрываем) |
| `FORBIDDEN` | 403 | чужая история/откат; жалоба на чужое занятие/вопрос; чужая история чужого опубликованного пака |
| `VERSION_NOT_FOUND` | 404 | версии с таким `version_no` нет в журнале |
| `ALREADY_REPORTED` | 409 | этот пользователь уже сообщал об этом объекте |
| `REPORTS_UNAVAILABLE` | 503 | **таблицы `content_reports` нет** (миграция не применена) — с текстом, какую миграцию применить |
| `VERSIONS_UNAVAILABLE` | 503 | журнал `content_versions` недоступен (в проде он есть; страховка) |
| `DB_UNAVAILABLE` | 503 | прочий сбой БД |

### Версии: куда пишется

В **существующий** журнал `public.content_versions`
(`database/migrations/20260922063000_content_archive_versions.sql`), форма:
`table_name, row_key jsonb, version_no, data, source, actor_user_id, created_at, note`.
Вторую таблицу `content_versions` не создаём — имя в проде занято, на журнал
смотрит админский аудит (`/admin/db/audit`, У-804).

| Сущность | `table_name` | `row_key` | Поля снимка (`VERSION_FIELDS`) | Что откатывает `restore` (`RESTORE_FIELDS`) |
|---|---|---|---|---|
| lecture | `site_content:lectures` | `{"id":"lec-…"}` | title, subject, subject_id, subject_slug, topic, lesson_type, body_md, body_html, summary, media, attachments, related_learning, status, published_at | всё, кроме `status`/`published_at` |
| question | `site_content:user_questions` | `{"id":"uq-…"}` | subject_slug, subject_id, topic, kind, text, options, answer, explanation | все поля; результат прогоняется через `validate()` |
| card_pack | `card_packs` | `{"id":"<uuid>"}` | title, description, subject_slug, subject_id, is_published + `items[]` | title, description, subject_slug, subject_id + полная замена `card_pack_items` |

Когда пишется снимок (`source`): `create` (POST), `update` (PATCH, `note` из
`change_note`/`note` в теле), `publish` (публикация лекции), `import` (копия
пака), `restore` (откат). Запись — сервисным клиентом (`service_role`):
RLS журнала пускает только `admin` на чтение, политик на insert у
`authenticated` нет. Если сервисного ключа нет или журнал вернул ошибку —
**основная операция не ломается** (снимок пропускается, в ответе PATCH
`version_no: null`, в лог `[content-versions]`). Ошибка — только у
`GET /:id/versions` (503 `VERSIONS_UNAVAILABLE`).

### Сообщения об ошибках: куда пишется

В новую таблицу `public.content_reports` (черновик
`database/migrations/20261221draft_user_content_versions.sql`): `entity`,
`entity_id text`, `reporter_id`, `kind`, `message`, `status`, `created_at`,
`resolved_by`, `resolved_at`; `unique(entity, entity_id, reporter_id)`.

**Без применения миграции** `POST /:id/reports` и `GET /reports` на всех трёх
роутерах отвечают **503 `REPORTS_UNAVAILABLE`** с сообщением
«Приём сообщений об ошибках ещё не включён: таблица content_reports не создана.
Нужна миграция database/migrations/20261221draft_user_content_versions.sql».
Версии при этом работают (журнал в проде есть). Тест 07 проверяет это на всех
трёх роутерах.

## 2. SQL-черновик (НЕ применён)

`database/migrations/20261221draft_user_content_versions.sql` — обёрнут в
`begin; … rollback;`:
1. PREFLIGHT: журнал и его колонки/уникальность/политика, отсутствие
   `content_reports`, опорные таблицы, `private.has_app_role(uuid,text)`, счётчик журнала.
2. Индекс журнала `content_versions_table_created_idx (table_name, created_at desc)`
   и комментарий к `content_versions.source`.
3. `content_reports` + 3 индекса + комментарии.
4. RLS: SELECT (свои/жалобы staff), INSERT (reporter = auth.uid(), только open),
   UPDATE (только admin/moderator); grant authenticated.
5. POSTFLIGHT: `to_regclass`, `relrowsecurity` (2×true), политики (3 + прежняя
   политика журнала), индексы (5), строки (0 в content_reports; в
   content_versions столько же, сколько до), колонок журнала 9.

Применять после ревью: заменить `rollback;` на `commit;`. Проверка на живой
БД не запускалась (прод — только SELECT; локального сервера Postgres нет).

## 3. UI (минимально)

- `src/components/teacher/MyLectures.tsx` — кнопка «Пожаловаться» в карточке
  занятия (`window.prompt` → `reportMyLecture(id, { kind: "error", message })`).
- `src/components/teacher/MyQuestionBank.tsx` — то же для вопроса.
- Клиент: `src/lib/api/myLectures.ts`, `src/lib/api/myQuestions.ts`
  (`listMy*Versions`, `restoreMy*Version`, `reportMy*`, `listMy*Reports`),
  пути — `src/lib/endpoints.ts` (`endpoints.content.myLectureVersions` и т.д.).
- `card-packs` UI не менялся (у паков нет своей страницы в `src/lib/api`, только `src/components/cards/PacksPanel.tsx`). История версий и откат в UI есть только в API.

## 4. Проверки

```
cd workers/api
npm run typecheck
node --test test/versions-reports.test.js test/contracts.test.js test/card-packs.test.js
node --test test/versions-reports.test.js   # 13 тестов
npx tsc --noEmit -p tsconfig.json           # корень репо
node --test test/endpoints-registry.test.mjs test/endpoints-worker-contract.test.mjs
```

`workers/api/test/versions-reports.test.js` — реальные роутеры + настоящий
`requireAuth`, подменён только `lib/supabase.ts` (фейковая БД в форме
PostgREST): создание/правка/откат версий для трёх сущностей, 401/403/404/422,
409 на дубль жалобы, 503 `REPORTS_UNAVAILABLE` без таблицы, приоритет
`GET /reports` над `GET /:id`, отказ журнала не ломает сохранение.

## 5. Что осталось / ограничения

- Применить миграцию (после ревью) → включить `POST /:id/reports` и `GET /reports`.
- `PATCH /reports/:id` (staff: `status=resolved|dismissed`, `resolved_by/resolved_at`)
  не делался — в задаче были только POST/GET; поля и RLS-UPDATE уже готовы.
- Админка: `GET /admin/db/audit?table=…` знает только `questions|tests|materials`;
  чтобы админ видел снимки `site_content:lectures`/`user_questions`/`card_packs`
  и мог их откатывать, нужно расширить `VERSION_FIELDS` в
  `workers/api/src/routes/admin-parity/shared.ts` (чужой файл) — row_key у
  лекций/вопросов не uuid (`lec-…`/`uq-…`), откат через админку для них не работает.
- UI истории версий/отката (кнопка «История версий») не добавлялся — только API.
- `src/lib/endpoints.ts` правился маленьким куском (8 билдеров `content.myLecture*`/`myQuestion*`):
  файл параллельно правит pack-256 (`workspaces`).
