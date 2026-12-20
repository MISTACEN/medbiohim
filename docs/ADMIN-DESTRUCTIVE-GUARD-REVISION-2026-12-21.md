# Ревизия content-CRUD DELETE под guard У-464 (У-464c)

Дата: 21.12.2026. База: `main` @ `c34f37544d9746e688ae81cc9ae7e35a4597fa78` (git status — чужие переименования `public/content → seeds/content` в индексе, не трогал).
Только чтение; код не менялся. Проверено на месте: `lib/admin-guards.ts`, все `*.delete(` в `workers/api/src/routes`, guard-точки, тесты.

Что уже стоит под guard (У-464 + У-464b) — 7 маршрутов, все подтверждены `test/admin-destructive-guard.test.js`:

| Эндпоинт | Файл:строка | Guard |
| --- | --- | --- |
| `DELETE /api/v1/admin/attestations/:subject/:slug` | `routes/admin-attestations.ts:138` | `checkDestructiveAdmin` в :141 |
| `POST /api/v1/admin/account-deletion/sweep` | `routes/admin-account.ts:48` | `:51` |
| `POST /api/v1/admin/db/audit/:id/rollback` | `routes/admin-parity/audit.ts:113` | `:116` |
| `POST /api/v1/admin/schedule/rollback/:scheduleId/:targetVersion` | `routes/admin-schedule/04-rollback.ts:9` | `:12` |
| `DELETE /api/v1/admin/schedule/entries/:id` | `routes/admin-schedule/06-entry-delete.ts:9` | `:12` |
| `DELETE /api/v1/admin/:id/rows/:table` | `routes/admin-database.ts:224` | `:227` |
| `POST /api/v1/admin/:id/sql` | `routes/admin-database.ts:260` | `:263` |

`checkDestructiveAdmin` — fail-closed: блокирует, если `APP_ENV` не из `{development, dev, local, test}` и `ALLOW_DESTRUCTIVE_ADMIN !== "1"`; код ответа `DESTRUCTIVE_ADMIN_BLOCKED` (403).

## 1. Полная таблица DELETE-маршрутов (41 HTTP DELETE)

Вердикты: **(а)** нужен guard У-464; **(б)** достаточно ролевого gate (`requireAdmin`/`gate`); **(в)** пользовательский/свой ресурс, безопасно. Префикс всех путей — `/api/v1`.

| Эндпоинт | Метод | Файл:строка | Guard/gate сейчас | Таблица | Обратимо | Вердикт | Тест |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `/admin/questions/:id` | DELETE | `routes/admin/questions.ts:64` | `requireAuth` + `gate(CONTENT_MODERATORS)` (:66) | `exam_questions` — физический DELETE (:68) | нет, снимка версии нет | **а** | нет поведенческого |
| `/admin/lectures/:id` | DELETE | `routes/admin/lectures.ts:180` | `requireAuth` + `gate(MANAGERS)` (:182) + `requireContentOwnership` (:187) | `site_content` key=`lectures` — перезапись JSON без элемента (:190–191); опубликованная ещё и снимается из `histology_lectures` (:196–197) | нет, JSON без версии | **а** | нет (только `admin.get/patch("/lectures")`) |
| `/admin/homeworks/:id` | DELETE | `routes/admin-parity/homeworks.ts:135` | `requireAuth` + `gate(MANAGERS)` (:137) + ownership (:147) + проверка активности 409 (:153) | `homeworks` — физический DELETE (:156) | нет, `content_versions` не пишется | **а** | только контрактный `contracts.test.js:110`, поведенческого нет |
| `/admin/content/archive` (POST) | POST | `routes/admin-parity/content.ts:57` | `gate(ADMIN_ONLY)` (:59) | `questions`/`tests` → `archived_at`, перед этим `recordVersion` (:69) | да (снимок версии) | б | `contracts.test.js:117` |
| `/admin/announcements/:id` | DELETE | `routes/admin/announcements.ts:85` | `gate(STRICT_ADMINS)` (:87) | `site_content` key=`announcements` — фильтрация JSON (:92–95) | нет (текст теряется), но admin-only и низкая цена | б (пограничный а/б) | нет |
| `/admin/trainer-cards/:id/images/:imageId` | DELETE | `routes/admin/trainer-cards.ts:333` | `gate(STRICT_ADMINS)` (:335) | `trainer_card_images` — физический DELETE (:341–347), файл в хранилище не удаляется | строка нет, файл да | б | нет |
| `/admin/telegram/drafts/:id` | DELETE | `routes/admin/telegram.ts:204` | `gate(["admin","moderator"])` (:206) | `rejectHomeworkDraft` — статус `rejected`, не удаление | да (статус) | б | `telegram-drafts.test.js:193,210` |
| `/admin/materials/:id` | DELETE | `routes/admin-parity/materials.ts:117` | `gate()` → `ADMIN_ONLY` (:119) | `materials` → `is_published=false` (:123–125) | да | б | `admin-materials.test.js:28–29`, `contracts.test.js:112` |
| `/admin/materials/file/:id` | DELETE | `routes/admin-parity/materials.ts:139` | `gate()` (:141) + ownership (:150) + занятость 409 (:157) | `files` → `status="deleted"`, binary остаётся (:160) | да | б | `admin-materials.test.js`, `contracts.test.js` |
| `/admin/community/:id` | DELETE | `routes/admin-parity/community.ts:55` | `gate()` (:57) | `community_posts` → `is_deleted=true` (:61) | да | б | `contracts.test.js:107` |
| `/admin/database/:id/rows/:table` | DELETE | `routes/admin-database.ts:224` | **guard У-464b** (:227) + `requireAdmin` (:229) | whitelisted tables, service_role, физический DELETE (:250) | нет | already-done | `admin-destructive-guard.test.js:232` |
| `/admin/schedule/entries/:id` | DELETE | `routes/admin-schedule/06-entry-delete.ts:9` | **guard У-464** (:12) + `isAdmin` (:17) | `schedule_entries` → `archived_at` + `status='canceled'` (:26–31) | да (soft) | already-done (guard строже, чем нужно) | `admin-destructive-guard.test.js:215` |
| `/admin/attestations/:subject/:slug` | DELETE | `routes/admin-attestations.ts:138` | **guard У-464** (:141) + `gate(["admin"])` (:144) | `site_content` физический DELETE (:151–155) | нет | already-done | `admin-destructive-guard.test.js:182` |
| `/access/admin/grants/:id` | DELETE | `routes/access.ts:244` | `requireAdmin` (middleware) | `user_module_access` / `group_module_access` физический DELETE (:254–256) + запись в аудит (:260) | перевыдача; аудит есть | б | `module-access.test.js:161` + «admin-поверхность доступа… только admin» |
| `/subjects/:id` | DELETE | `routes/subjects.ts:369` | `requireAuth` + `isCatalogAdmin` (:372) | `subjects` → `is_active=false` (:383–385); для корректных слагов — всё slug-семейство | да (архив) | б | нет отдельного (есть `academic-groups.test.js` по соседним маршрутам) |
| `/groups/:id` | DELETE | `routes/groups.ts:149` | `requireAdmin` (:152) | `groups` физический DELETE (:170), 409 при участниках (:162–169), при FK 23503 → архив (:174–177) | частично (нет при 0 участников) | б | `academic-groups.test.js` (частично) |
| `/groups/:id/members/:userId` | DELETE | `routes/groups.ts:296` | `requireAdmin` (:300) | `group_memberships` → `is_active=false` (:301–302) | да | б | `academic-groups.test.js:24` |
| `/teacher/assignments/:id` | DELETE | `routes/teacher/assignments.ts:117` | `requireAdmin` (:119) | `teacher_assignments` физический DELETE (:124–125) | нет | б (пограничный; admin-only) | нет |
| `/teacher/test-assignments/:id` | DELETE | `routes/teacher/assigned-tests/03-delete.ts:10` | `requireTeachingCapability("teacher.content.manage")` (:12), teacher — только `teacher_id=свой` (:20) | `test_assignments` физический DELETE (:19–21) | нет | б/в (свой ресурс преподавателя) | нет |
| `/teacher/tests/:id` | DELETE | `routes/teacher/tests.ts:258` | `requireTeachingCapability` (:260), teacher — только `created_by=свой` (:269) | `tests` → `archived_at` (:268) | да | б | нет поведенческого (статика в contracts) |
| `/admin/groups/invites/:inviteId` | DELETE | `routes/block8/01-invites.ts:62` | `requireAuth, requireAdmin` | `group_invites` → `revoked_at` (:70) | да | б | нет |
| `/my-questions/:id` | DELETE | `routes/my-questions.ts:159` | `requireAuth` + `authorOnly` (index:268) + `own()` (:169) | JSON-хранилище (перезапись без элемента) | нет, но свой контент | в | `author-domains.test.js` (монтирование) |
| `/my-lectures/:id` | DELETE | `routes/my-lectures.ts:173` | `requireAuth` + `authorOnly` (index:264) + владелец (:182) | JSON-хранилище (перезапись без элемента) | нет, но свой контент | в | `author-domains.test.js:20–23` |
| `/homeworks/:id` | DELETE | `routes/homework/04-edit.ts:106` | `requireAuth` + роли/область (:118–163) | `homeworks` → `archived_at`+`status="archived"` (:166–174) | да | в/б | нет отдельного |
| `/workshop/items/:id` | DELETE | `routes/workshop/items.ts:93` | `requireAuth` + автор или staff (:99) | `workshop_items` → `status="deleted"` (:101–103) | да | б/в | `workshop.test.js:48` (статика) |
| `/workshop/...` restore (POST) | POST | `routes/workshop/items.ts:133` | автор/staff | восстановление версии | — | не деструктивен | — |
| `/community/posts/:id/comments/:commentId` | DELETE | `routes/community/02-comments.ts:124` | `requireAuth` + `user_id=свой` (:138) | `community_comments` → `is_deleted=true` (:136) | да | в | `community-comments.test.js:14` |
| `/questions/comments/:commentId` | DELETE | `routes/question-comments.ts:108` | `requireAuth` + `user_id=свой` (:123) | `question_comments` → `is_deleted=true` (:121) | да | в | нет отдельного |
| `/notes/:id` | DELETE | `routes/notes.ts:77` | `requireAuth` + `user_id=свой` (:91) | `notes` физический DELETE (:87–93) | нет, своё | в | `bookmarks.test.js:32`, `srs-notes-presence.test.js` |
| `/srs/cards/:id` | DELETE | `routes/srs/04-delete.ts:9` | `requireAuth` + `user_id=свой` (:23) | `srs_cards` физический DELETE (:19–24) | нет, своё | в | `srs-notes-presence.test.js:17` |
| `/assignments/:id` | DELETE | `routes/assignments.ts:166` | `requireAuth` + `user_id=свой` (:176) | `my_assignments` физический DELETE (:173–179) | нет, своё | в | `contracts.test.js:209` |
| `/schedule/ical/:id` | DELETE | `routes/schedule-ical.ts:266` | `requireAuth` + `user_id=свой` (:280) | `user_calendar_events` физический DELETE (:276–281) | нет, своё | в | `contracts.test.js:249` |
| `/card-packs/:id` | DELETE | `routes/card-packs/02-crud.ts:76` | `requireAuth` + `owner_id=свой` (:85) | `card_packs` физический DELETE (:82–86) | нет, своё | в | `card-packs.test.js` (есть) |
| `/ai/conversations/:id` | DELETE | `routes/ai/conversations.ts:159` | `requireAuth` + `user_id=свой` (:165) | `ai_conversations` физический DELETE | нет, своё | в | нет отдельного |
| `/ai/config/` | DELETE | `routes/ai-config.ts:119` | `requireAuth` + `user_id=свой` (:123) | `user_ai_configs` физический DELETE | нет, своё | в | нет отдельного |
| `/integrations/imports/:id` | DELETE | `routes/integrations.ts:181` | `requireAuth` + `user_id`/legacy-префикс (:193, :203) | `imported_sources` / `site_content` физический DELETE (:190–205) | нет, своё | в | `contracts.test.js` (imported sources) |
| `/trainers/feed/mine/:id` | DELETE | `routes/trainers/04-mine.ts:209` | `requireAuth` + `user_id=свой` (:218) | `user_preparations` физический DELETE (:214–219) + снятие публикации карточки (:228) | нет, своё | в | `service-role-scope.test.js` (косвенно) |
| `/settings/sessions/:sessionId` | DELETE | `routes/settings/04-sessions.ts:45` | `requireAuth` + RPC `medbiohim_revoke_session` | сессия (RPC) | да | в | `settings-sessions.test.js:18,25` |
| `/account/deletion` | DELETE | `routes/export/02-deletion.ts:52` | `requireAuth` + RPC отмены | отмена запроса удаления аккаунта | — | в | `export*.test.js` |
| `/storage/object` | DELETE | `routes/storage.ts:208` | `requireAuth` + `canDeleteKey(key, user.id)` (:216) | Upstash Blob, свой ключ | нет, своё | в | `contracts.test.js:430` (статика) |
| `/storage/avatar` | DELETE | `routes/storage.ts:361` | `requireAuth` + свой аватар | `users.avatar_key=null` + blob | да (перезаливка) | в | `contracts.test.js:436` |
| `/agents/:id` | DELETE | `routes/agents.ts:282` | `requireAuth` на роутере (`agents.use("*", requireAuth)` :23) + `owner_id=свой` (:295) | `agent_passports` физический DELETE (:305) | нет, своё | в | нет отдельного |
| `/colloquium/drawings/:questionId` | DELETE | `routes/colloquium/drawings.ts:243` | проверка `c.get("user")` в обработчике (:245–249) + `user_id` в `store.remove` (:269) | `colloquium_drawings`, своя запись | нет, своё | в | `colloquium-drawings.test.js` |

Примечание по маршрутам вне `routes/`: `jobs/ai-events.ts:82,125` — retention-чистка по расписанию (cron), не админ-эндпоинт; `index.ts` собственных `.delete(` не содержит.

### DELETE без `requireAdmin`
Отдельного класса «DELETE без авторизации» нет: у всех 41 маршрута есть либо `requireAuth` (middleware или на роутере), либо ручная проверка пользователя (`colloquium/drawings.ts:245`, `agents.use` :23). Ролевую проверку middleware `requireAdmin` несут только `access.ts:244` и `block8/01-invites.ts:62`; остальные админские маршруты используют `requireAuth` + внутренний `gate(...)`/`isAdmin`/`isCatalogAdmin`/`requireAdmin` — это штатный паттерн проекта. Маршруты с физическим удалением и **без какой-либо админ-роли** — только «свои» (пользователь/преподаватель, фильтр по `user_id`/`owner_id`/`teacher_id`).

## 2. Нужно добавить guard (вердикт «а»)

Точные точки вставки (паттерн как в `admin-attestations.ts:141` — guard сразу после `const rid`, до `gate`):

1. `workers/api/src/routes/admin/questions.ts:64` — `admin.delete("/questions/:id", ...)`.
   Вставить вызов после строки 65 (`const rid = requestId(), db = c.get("supabase"), id = (c.req.param("id") ?? "");`), **перед** строкой 66 `if (!await gate(c, CONTENT_MODERATORS)) return;`.
   Импорт: рядом с `import { requireAuth } ...` (строка 1 области импортов файла): `import { checkDestructiveAdmin } from "../../lib/admin-guards";`.
   Почему: физический `DELETE` из `exam_questions` под ролью **moderator** (не только admin), без снимка версии и без архива — `content_versions`-откат (`admin-parity/audit.ts:125`) поддерживает только `questions/tests/materials`, не `exam_questions`.
2. `workers/api/src/routes/admin/lectures.ts:180` — `admin.delete("/lectures/:id", ...)`.
   Вставить после строки 181, **перед** строкой 182 `if (!await gate(c, MANAGERS)) return;`.
   Импорт: в блок импортов (строки 1–6), `import { checkDestructiveAdmin } from "../../lib/admin-guards";`.
   Почему: элемент вырезается из JSON `site_content` key=`lectures` и перезаписывается целиком (:190–191) — восстановления нет; под `MANAGERS` (включая moderator).
3. `workers/api/src/routes/admin-parity/homeworks.ts:135` — `parity.delete("/homeworks/:id", ...)`.
   Вставить после строки 136 (`const rid = requestId();`), **перед** строкой 137 `if (!(await gate(c, MANAGERS))) return c.res;`.
   Импорт: `import { checkDestructiveAdmin } from "../../lib/admin-guards";` (проверить блок импортов файла; сейчас там `requestId`, `gate`, `requireContentOwnership` и т.п.).
   Почему: физический `DELETE` из `homeworks` (:156), `content_versions` не пишется; проверка активности (:153) только запрещает удаление ДЗ с ответами — само ДЗ исчезает безвозвратно; под `MANAGERS`.

Пограничные (вердикт «б», можно опционально, решает координатор): `admin/announcements.ts:85` (вставка после 86, до `gate(STRICT_ADMINS)` :87) и `admin/trainer-cards.ts:333` (после 334, до :335) — физическое удаление, но admin-only, безболезненно и низкая цена ошибки. `teacher/assignments.ts:117` и `groups.ts:149` — физический DELETE под `requireAdmin`, данные не учебный контент.

Тест-обвязка при добавлении: расширить `workers/api/test/admin-destructive-guard.test.js` — в `modules()` (:112–119) уже импортированы `attestations, account, parity, schedule, database`; добавить `admin` (`../src/routes/admin`) по аналогии с `admin.test.js`/`admins`, смонтировать `app.route("/", admin.default)` и дописать кейсы в `cases` (:180–239):
- `DELETE /admin/questions/:id` → `passedStatus: 404`, `passedCode: "NOT_FOUND"` (id не-UUID допустим: обработчик не валидирует формат, идёт прямо в БД; в stub `maybeSingle()` вернёт `null`).
- `DELETE /admin/lectures/:id` → `passedStatus: 404`, `NOT_FOUND` (lectures читаются из `site_content` → stub вернёт `[]` → «Лекция не найдена»).
- `DELETE /admin/homeworks/:id` → нужен UUID в пути (валидация `UUID.test` :139); stub `maybeSingle()` вернёт `null` → `passedStatus: 404`, `passedCode: "NOT_FOUND"`.

## 3. APP_ENV в тестах

- Раннер — `node --test` (`workers/api/package.json:12-13`, vitest нет). `APP_ENV` в тестовом окружении **нигде не задаётся глобально**: в `package.json` скрипта с env нет, отдельного setup-файла/`.env.test` нет. Прод задаёт `APP_ENV="production"` в `workers/api/wrangler.toml:52` (и `:87`, `[env.production].vars`). `ALLOW_DESTRUCTIVE_ADMIN` в `wrangler.toml` отсутствует (ожидается секретом воркера).
- Тесты, бьющие по guarded-маршрутам, передают env в `app.request(..., env)` явно:
  - `test/admin-guards.test.js:169-172` — `{ APP_ENV: "development" }` (комментарий про fail-closed);
  - `test/admin-destructive-guard.test.js:146-148` — `PROD_BLOCKED={APP_ENV:"production"}`, `PROD_ALLOWED={..., ALLOW_DESTRUCTIVE_ADMIN:"1"}`, `DEV={APP_ENV:"development"}`;
  - `test/trainer-card-list-runtime.test.js:301` — `{ APP_ENV: "development" }`.
- Остальные тесты guarded-маршруты не вызывают, поэтому fail-closed их не ломает.

Прогоны (точечно):
```
$ cd workers/api && node --test test/admin-destructive-guard.test.js test/admin-guards.test.js
✔ lib/admin-guards: матрица окружений (fail-closed для не-dev без флага)
✔ 7 эндпоинтов: в prod без флага — 403 DESTRUCTIVE_ADMIN_BLOCKED; с флагом и в dev — прежняя логика
✔ guard стоит после requireAuth: без токена — 401, а не 403
… ✔ admin-account: ручной sweep … admin проходит guard (503 без service_role)
ℹ tests 12  ℹ pass 12  ℹ fail 0

$ ls test | grep -i admin-database      # → пусто, файла admin-database*.test.js нет
$ node --test test/admin.test.js test/attestations.test.js test/admin-materials.test.js \
  test/telegram-drafts.test.js test/workshop.test.js test/permissions.test.js \
  test/contracts.test.js test/admin-content-extras.test.js test/trainer-card-v2.test.js \
  test/test-assignments.test.js test/teacher-scope.test.js test/module-access.test.js
ℹ tests 103  ℹ pass 103  ℹ fail 0
```
**Вывод:** менять окружение тестов не нужно; падений из-за `APP_ENV` сейчас нет. Рекомендация на будущее: не задавать `APP_ENV` глобально (иначе fail-closed перестанет проверяться) — новые тесты guarded-маршрутов передают env явно, как `admin-guards.test.js:171`; при добавлении guard на 3 маршрута из §2 сначала дописать кейсы в `admin-destructive-guard.test.js` (там уже есть матрица prod/unset/allowed/dev для каждого кейса).

## 4. Замечания (не дыры с потерей данных, код не менялся)

1. **Документ-основание устарел.** `docs/ADMIN-DESTRUCTIVE-GUARD-2026-12-20.md:29,47` описывает `DESTRUCTIVE_ACTION_BLOCKED` и блокировку только при `APP_ENV === "production"`. Фактически `lib/admin-guards.ts:18,24-30` — код `DESTRUCTIVE_ADMIN_BLOCKED` и fail-closed для любого не-dev (staging/пустой APP_ENV тоже блокируются); тесты (`admin-destructive-guard.test.js:154-165,248-253`) закрепляют фактическое поведение. Документ стоит обновить (не мой файл).
2. **`sweep` блокирует безопасный `dry_run`.** `admin-account.ts:51-52` guard стоит до разбора тела (`dry_run` читается в :76, ветка dry-run :83), поэтому в проде без флага не посмотреть даже список «кого бы удалили». Логичнее пропускать `dry_run:true` без guard или переносить guard в ветку реального запуска (:98). Не потеря данных, но функциональное неудобство.
3. **Порядок guard/роль.** На всех 7 guarded-маршрутах guard стоит до проверки роли (`admin-account.ts:51` до `:53`; `admin-parity/audit.ts:116` до `:118`; `admin-schedule/04-rollback.ts:12` до `:23`; `06-entry-delete.ts:12` до `:17`; `admin-database.ts:227,263` до `:229,:265`), поэтому в проде не-админ получает 403 `DESTRUCTIVE_ADMIN_BLOCKED`, а не `FORBIDDEN`, а `requireAuth` остаётся первым (401 — как требует тест `:268`). Утечки данных нет; при добавлении 3 новых guard'ов предлагается сохранить тот же порядок (tests проверяют только 401 без токена).
4. **`admin/schedule` PUT `/schedule` (:41)** уже не делает `delete()` всего набора (комментарий P-82, :75–79) — исчезнувшие занятия помечаются `is_cancelled`; деструктивом не считается.
5. `diagnosticum/caption-points.ts:174` и `workshop/items.ts:146-147` — удаление подчинённых строк внутри PUT/служебных операций (замена набора точек; каскад при удалении), не отдельные DELETE-маршруты контента.
6. `admin/users.ts:104` — удаление `user_roles` в рамках PUT смены ролей (обратимо переназначением), не DELETE-маршрут.

## 5. Итог
- Под guard У-464 сейчас 7 маршрутов (5 из У-464 + 2 из У-464b) — все покрыты `admin-destructive-guard.test.js` (12/12 pass).
- Добавить guard в 3 точках (вердикт «а»): `workers/api/src/routes/admin/questions.ts:65/66`, `workers/api/src/routes/admin/lectures.ts:181/182`, `workers/api/src/routes/admin-parity/homeworks.ts:136/137` (+ импорт `checkDestructiveAdmin` в каждом из трёх файлов) и 3 кейса в `workers/api/test/admin-destructive-guard.test.js`.
- Остальные 38 DELETE-маршрутов: из 41 DELETE — 3 already-done (guard уже стоит), 3 «а», 15 «б» и 20 «в». Из «б»/«в» под guard по критериям брифа дополнительно ничего не требуется.
- APP_ENV в тестах менять не нужно: тесты явно передают env, падений 0 (12/12 и 103/103).
