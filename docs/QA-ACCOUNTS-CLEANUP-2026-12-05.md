# Тестовые QA/e2e-аккаунты в проде и черновик очистки — 2026-12-05

**Статус:** разбор + черновик. **Ни одна запись не выполнена:** все запросы к
базе — `SELECT`, DML только спланирован (`EXPLAIN`, без `ANALYZE`) и вынесен в
[`docs/QA-ACCOUNTS-CLEANUP-2026-12-05.sql`](QA-ACCOUNTS-CLEANUP-2026-12-05.sql)
(далее — «скрипт»).

**Баги:** B-153 (аккаунты видны в рейтингах/списках), B-204 (то же для состава
группы и ДЗ). В репозитории этих идентификаторов нет — расшифровка взята из
постановки задачи; симптом подтверждён на живой базе (раздел 4).

**Base commit:** `1bb95a74` (`chore(знания): пересборка индекса…`).
Рабочая копия была грязной до начала работы (`next.config.ts`, `public/sw.js`,
`src/components/…`, `tools/histology/*`) — эти изменения не мои, документ их не
касается.

## 1. Как проверялось

- Подключение: `DB_URL` из `.env.local` (роль `postgres`, Postgres 17.6), SSL —
  `?sslmode` убран, `ssl: { rejectUnauthorized: false }`.
- Схема: таблицы `public.users` (не `profiles`), `public.group_memberships`
  (не `group_members`), `public.groups`, `public.user_roles` + `public.roles`.
  Поля-флага «тестовый» нигде нет: `users` = `id, email, display_name,
  full_name, bio, course_number, semester, avatar_url, avatar_key, created_at,
  updated_at`.
- Признаки тестовости, по которым отбирал (комбинация, не один шаблон):
  - недоставляемые домены: `@medbiohim.test`, `@medbiohim-test.dev`,
    `@example.invalid`, `@test.local`;
  - локальная часть: `qa-*`, `e2e-*`, `audit.*`, `probe-*`, `rls+*`, `wait+*`,
    `...-test-...`;
  - `full_name` вида `QA Студент` / `E2E Админ` / `Аудит …` / `Пробе …`.
- Сверка с кодом (`workers/api/src/routes/…`), чтобы понять, что именно
  фильтрует `is_active` и что — нет.

Снимок базы на 2026-12-05: **39 пользователей**, из них **31 тестовый/служебный
и 8 реальных**; `group_memberships` — 15 строк (14 активных); `groups` — 4
(активны `МБХ-201` и пустая `МБ-301`).

## 2. Что нашлось: аккаунты в реальных группах

Активная группа ровно одна — **МБХ-201** (курс 2, специальность `mbh`), в ней
**13 активных участников**, из которых **5 тестовых**. Ещё один тестовый
аккаунт висит в мусорной (неактивной) группе «ре».

| # | email | id | группа | role_in_group | membership id | с какого |
|---|---|---|---|---|---|---|
| 1 | `qa-proverka@medbiohim.test` («Проверка сайта») | `b33a1be2-e1d2-4011-927c-fa4b49e09aca` | МБХ-201 | **starosta** | `85d10df1-c29d-42e7-9bbe-3766da8c291d` | 2026-11-29 |
| 2 | `audit.student.mx2y7ol8@medbiohim.test` | `9e0e1a53-45be-41a5-a4df-506e01b0be50` | МБХ-201 | student | `d3c23466-8f58-4038-8367-97a3b84c0e8c` | 2026-11-29 |
| 3 | `e2e.student.2026@gmail.com` (gmail!) | `96b03e23-9682-4152-98bc-4b594e5f5cd5` | МБХ-201 | student | `e2a5efdf-f179-403a-9bb3-c5dc43d777a0` | 2026-11-06 |
| 4 | `e2e-student@medbiohim.test` | `cdc9d1ad-081c-4644-b75f-40c016d44ab7` | МБХ-201 | student | `2efd9321-021b-44bb-832b-d869e780f7bc` | 2026-11-07 |
| 5 | `qa-student@medbiohim.test` | `8404a5a6-ade7-4e5a-aa22-16d83d1f95be` | МБХ-201 | student | `d8764bc1-f139-4b8f-a3b9-02d61138e487` | 2026-11-20 |
| 6 | `audit-bot-21ac285c@test.local` | `ec830758-68ef-4635-9dac-03e740274800` | «ре» (группа неактивна) | student | `b880cf89-ab7d-4d7b-95f4-391e88cd0527` | 2026-10-01 |
| — | `audit-bot-21ac285c@test.local` | то же | МБХ-201 | student | `3389cb9a-099e-4fa7-bab8-2df6673a4381` | `is_active = false` ещё до нас |

Восемь «настоящих» участников МБХ-201 (не трогать): `ryazansevegor@hotmail.com`
(владелец, admin), `ryazansevegor@gmail.com` (teacher), `dtd514985@gmail.com`,
`agdzoanarsen@gmail.com`, `mbhanatomy@gmail.com`, `alina.petrova.03@bk.ru`,
`kristinabylito@gmail.com`, `timofey.zh.khb@gmail.com`.

`e2e.student.2026@gmail.com` — отдельная засада: домен реальный (gmail), по
email он не отличим от студента; ловится только по `e2e.` в локальной части и
по `joined_at` рядом с `e2e-*`. В скрипте он зафиксирован по id.

## 3. Тестовые аккаунты вне групп (всего 31)

Полный список с id — в приложении. По классам:

| класс | шт. | комментарий |
|---|---|---|
| `qa-*@medbiohim.test` | 4 | `qa-student`, `qa-teacher`, `qa-admin`, `qa-proverka` |
| `e2e-*@medbiohim.test` + `e2e.student.2026@gmail.com` + `e2e-e3+…@example.invalid` | 5 | из них 2 с admin, 1 с teacher |
| `audit.*@medbiohim.test`, `audit-bot-*@test.local` | 3 | созданы 29–30.11 в ходе аудита |
| `probe-*@medbiohim-test.dev` | 4 | проверки storage/UA, групп нет |
| `rls+author/outsider+*@example.invalid` | 14 | фикстуры RLS-тестов (по 7 пар) |
| `wait+*@example.invalid` | 1 | |

Повышенные роли (проверено `user_roles` + `roles`): **админов в базе 4** —
владелец и три тестовых (`e2e-admin`, `qa-admin`, `qa-proverka`);
**преподавателей 4** — владелец и три тестовых (`e2e-teacher`, `qa-teacher`,
`audit.teacher`). То есть 3 из 4 админов — тестовые учётки с неизвестными
паролями.

## 4. Живые доказательства (что именно видит студент)

| поверхность | что видно сейчас | фильтр в коде |
|---|---|---|
| Состав группы (страница группы, счётчик, кабинет преподавателя, староста) | 13 участников, из них 5 тестовых с именами «QA Студент», «E2E Студент», «Проверка сайта», «Аудит Студент» | `group_memberships.is_active = true` — `staff/01-groups.ts:40`, `teacher/core.ts:38`, `groups.ts:78,86` |
| Недельная лига `/api/v1/league` | в топе недели 30.11–04.12 всего **3 позиции, и 2 из них тестовые**: владелец 207 → `qa-proverka` **190 (19 × test_finished)** → `audit.student` 20 | фильтра по группам НЕТ: `league.ts:112-144` + RPC `medbiohim_week_leaderboard` читают `activity_events` напрямую |
| Лига «среди однокурсников» `/study-prep/league` | тестовые попадают в знаменатель и в очки группы | фильтрует `is_active = true` — `study-prep/quest-routes.ts:138` |
| Домашние задания МБХ-201 | «Аудит: домашнее задание» (автор `qa-proverka`), `status = open`, срок **05.12.2026**; 2 сдачи (тестовая + сдача владельца) | список ДЗ фильтрует только по `group_id` — `homework/01-create.ts:39-44` |
| Каталог тестов | 2 опубликованных теста авторства `qa-teacher`: «QA: нервная система (2 вопроса)», «Приёмка M5: назначение преподавателем» (из 166 опубликованных) | `.eq("is_published", true).is("archived_at", null)` — `tests/01-catalog.ts`, `tests/03-banks.ts` |
| Журнал/ведомость преподавателя | попытки тестов тестовых студентов; после снятия членства считаются только по активному составу | `teacher/students.ts:71-78` (фильтр по roster) |

Данные тестовых учёток в базе (для оценки объёма): `group_memberships` — 7
строк, `user_roles` — 37, `activity_events` — 22, `test_attempts` — 3,
`homework_submissions` — 2, `tests` (создано) — 3, `homeworks` (создано) — 1,
`diagnosticum_attempts` — 9, `ai_conversations` — 1. Остальные таблицы
(`progress_ledger`, `attendance_records`, `notifications`, `srs_cards`, `notes`
и т. д.) по тестовым id пусты.

Отдельная находка того же захода: у `qa-proverka` одновременно **admin** и
**starosta** МБХ-201. Это не «просто видно в списке»: староста открывает
`/staff/groups/:id/manage` и может править ДЗ группы и состав, а admin — SQL-консоль
с service-role (P-153). Пока роль не снята, «убрать из группы» недостаточно.

## 5. Риски

1. **Доступ, а не косметика.** 3 тестовых админа с неизвестными паролями; если
   хотя бы один пароль простой/переиспользованный — это полный доступ к базе
   через SQL-консоль (P-153). Снятие роли — первый приоритет.
2. **Староста-тест в живой группе** может менять состав и ДЗ реальных студентов.
3. **`is_active = false` не прячет из глобальной лиги.** `/api/v1/league` и RPC
   не смотрят в `group_memberships`; без удаления `activity_events` (или
   отдельной правки RPC) тестовые останутся в топе.
4. **Повторное вступление возвращает старосту.** `block8/03-join-requests.ts:94`
   при повторном одобрении ставит только `is_active = true`; `role_in_group`
   сохраняется. Поэтому в скрипте роль сбрасывается в `student` одновременно.
5. **Удаление пользователя ≠ удаление артефактов.** `tests.created_by` —
   `ON DELETE SET NULL`: удалив `qa-teacher`, получим опубликованные тесты без
   автора. `homeworks.created_by` — `ON DELETE CASCADE`: удаление `qa-proverka`
   снесёт ДЗ вместе со сдачами. Порядок «сначала артефакты, потом пользователь»
   обязателен.
6. **Auth-строки отдельно.** Прямые `DELETE` в `auth.users` ломают GoTrue;
   триггера «auth → public» на удаление нет, поэтому удаление только
   `public.users` оставит «призрак»: вход работает, профиля нет. Правильно —
   Admin API `DELETE /auth/v1/admin/users/{id}` с service-role, после удаления
   публичной строки.
7. **Архивное ДЗ не прячется.** `homework_status` знает только
   `('open','completed')`, колонок `archived_at/archived_by` в таблице нет,
   а список ДЗ не фильтрует `status`. `PATCH/DELETE` из `homework/04-edit.ts`
   на этой схеме упадёт (он пишет `status = 'archived'` и `archived_at`) — это
   отдельный баг, здесь обходим через `group_id = null`.
8. **Кэш лиги 120 с** (`league.ts:40`): после чистки топ обновится не мгновенно.
9. **Необратимость `DELETE`.** Откат возможен только из бэкап-схемы
   `qa_cleanup.bak_20261205_*`, которую создаёт шаг 1 скрипта.

## 6. Порядок применения

Предусловия: окно без активных пользователей (или минимум — вне учебного дня),
свежий бэкап Supabase, доступ владельца. **Ничего из этого не выполнено.**

1. **Шаг 0 — предпроверка** (только чтение): список id/email/ролей и 7 строк
   членства. Сверить с таблицей раздела 2 — если появились новые строки,
   остановиться и дописать их в скрипт.
2. **Шаг 1 — бэкап**: схема `qa_cleanup` + 5 таблиц-снимков (членства, роли,
   события, тесты, ДЗ). Отдельная транзакция.
3. **Шаг 2 — состав групп**: `is_active = false` и `role_in_group = 'student'`
   для 6 членств (ожидаемо `UPDATE 6`). После этого МБХ-201 = 8 участников.
4. **Шаг 3 — роли**: удалить 6 строк `user_roles` (3 admin + 3 teacher),
   ожидаемо `DELETE 6`. Остаётся 1 админ (владелец) и 1 преподаватель.
5. **Шаг 4 — артефакты**: снять с публикации 2 теста `qa-teacher`
   (`is_published = false`, `archived_at = now()`), отвязать QA-ДЗ от МБХ-201
   (`group_id = null`).
6. **Шаг 5 — лига**: удалить 22 `activity_events` трёх тестовых учёток
   (предохранитель `created_at >= 2026-11-01`). Альтернатива без удаления —
   правка RPC/выборки с фильтром по активным участникам (отдельная задача кода).
7. **Шаг 6 — полное удаление** (только по отдельному разрешению): сначала
   `public.users` (каскады), затем auth-строки через Admin API, по одной.
8. **Через 7 дней наблюдений** — удалить схему `qa_cleanup`.

Между шагами: проверить `git status` не нужно (SQL вне кода), но после каждого
шага — выполнить соответствующий блок проверки (шаг 7 скрипта).

## 7. Что проверить после

SQL-проверки — в шаге 7 скрипта. Вручную:

- `/groups` → МБХ-201: 8 участников, среди них нет «QA Студент», «E2E Студент»,
  «Проверка сайта», «Аудит Студент»; счётчик группы 8.
- Кабинет преподавателя (`/teacher`): в списке студентов тестовых нет;
  «студентов» = 8.
- Староста МБХ-201 (реальный) открывает управление группой: тестовых в составе
  нет, кнопки правки QA-ДЗ нет.
- `/league` (и блок лиги на главной): в топе нет `@medbiohim.test`,
  `@example.invalid`, `@test.local`; qa-proverka исчезла (≤ 2 мин из-за кэша).
- `/homeworks`: у реального студента МБХ-201 в списке нет «Аудит: домашнее
  задание».
- `/tests` (каталог): нет «QA: нервная система», «Приёмка M5: назначение
  преподавателем».
- `/admin/users`: админов 1, преподавателей 1, тестовых учёток с ролями нет.
- Повторный вход под тестовой учёткой (если решите проверять): должна
  отсутствовать админка и раздел старосты. Пароли не подбирать.

## 8. Откат

Всё восстанавливается из `qa_cleanup.bak_20261205_*` (шаг «ОТКАТ» в скрипте):
`activity_events` и `user_roles` — вставкой отсутствующих строк, `tests`,
`homeworks`, `group_memberships` — `UPDATE` из бэкапа. Полное удаление
пользователей (шаг 6) откату не подлежит: восстанавливать пришлось бы
пересозданием учёток.

## 9. Вне рамок этого документа

- Удаление auth-учёток (Admin API) — только по отдельному разрешению владельца.
- Очистка `diagnosticum_attempts` (9) и `ai_conversations` (1) — безвредны, не
  видны студентам, удаляются вместе с пользователем на шаге 6.
- Перевод тестовых прогонов на отдельный Supabase-проект (рекомендация P-162) —
  организационное решение, не SQL.
- Баг «архивное ДЗ не прячется» (`homework_status` без `archived`, список без
  фильтра) — отдельная задача; здесь только обход.
- Аккаунт владельца (`ryazansevegor@hotmail.com`) в МБХ-201 с ролью student:
  формально тоже «лишний» в составе, но это не тестовая учётка — решение за
  владельцем, в скрипт не включён.

## Приложение. Все 31 тестовых аккаунта

| email | id | роль(и) | в группе |
|---|---|---|---|
| `qa-proverka@medbiohim.test` | `b33a1be2-e1d2-4011-927c-fa4b49e09aca` | admin, student | МБХ-201 (starosta) |
| `qa-admin@medbiohim.test` | `e9ec4ec5-dcf6-41d0-a336-b80da8680b9e` | admin, student | — |
| `qa-teacher@medbiohim.test` | `a0821a1f-c241-492b-9f19-b04235e88105` | teacher, student | — |
| `qa-student@medbiohim.test` | `8404a5a6-ade7-4e5a-aa22-16d83d1f95be` | student | МБХ-201 |
| `e2e-admin@medbiohim.test` | `b9e8ceb2-14bd-4772-8a29-49790bb77ccb` | admin, student | — |
| `e2e-teacher@medbiohim.test` | `0fd85bc9-ce70-4a3d-a80a-fb0af76a7c1a` | teacher, student | — |
| `e2e-student@medbiohim.test` | `cdc9d1ad-081c-4644-b75f-40c016d44ab7` | student | МБХ-201 |
| `e2e.student.2026@gmail.com` | `96b03e23-9682-4152-98bc-4b594e5f5cd5` | student | МБХ-201 |
| `e2e-e3+1793426140153@example.invalid` | `2c3ed5a7-c12b-451c-bd19-e4c8f2c1a0cd` | student | — |
| `audit.student.mx2y7ol8@medbiohim.test` | `9e0e1a53-45be-41a5-a4df-506e01b0be50` | student | МБХ-201 |
| `audit.teacher.mx2y7ol8@medbiohim.test` | `5a16df4b-8af6-4364-91b8-0d9ad1069d7b` | teacher, student | — |
| `audit-bot-21ac285c@test.local` | `ec830758-68ef-4635-9dac-03e740274800` | student | «ре» |
| `probe-upload2-1793418707@medbiohim-test.dev` | `a2624a79-c2f2-4802-a288-4b1de5263043` | student | — |
| `probe-b2-1793432722@medbiohim-test.dev` | `7f1e3536-b9bc-4250-b97c-324831894344` | student | — |
| `probe-b2-1793432758@medbiohim-test.dev` | `12780b72-9567-4bbf-8623-37cdb2c146b8` | student | — |
| `probe-ua-1793433648@medbiohim-test.dev` | `477ae41b-3721-4237-97e5-5a9a3416b194` | student | — |
| `rls+author+1793812612717@example.invalid` | `765c95da-3171-453d-b965-e132332a0447` | student | — |
| `rls+outsider+1793812614705@example.invalid` | `e0173dcc-1ec7-4291-a3de-bcfe6278fd06` | student | — |
| `rls+author+1793812644328@example.invalid` | `7c6fb2ac-0c06-4f6b-af08-5352455e620a` | student | — |
| `rls+outsider+1793812645086@example.invalid` | `530fb818-91e5-49ef-95b6-ebdf63004e65` | student | — |
| `rls+author+1793812676889@example.invalid` | `af0d2853-e708-4852-a76a-9e53a7ffe724` | student | — |
| `rls+outsider+1793812677618@example.invalid` | `7a11b779-eef0-410f-b600-ce8e86fafa46` | student | — |
| `rls+author+1793812774060@example.invalid` | `cd315b45-cba4-4d01-b250-0cc060042da2` | student | — |
| `rls+outsider+1793812775583@example.invalid` | `ddde8517-561d-41e3-8b23-4b3579962f64` | student | — |
| `rls+author+1793812866060@example.invalid` | `fca0921d-061d-43fa-b5f6-3b88714dfd81` | student | — |
| `rls+outsider+1793812867356@example.invalid` | `d1150986-f27c-4929-9af3-9fbc90c9e3c6` | student | — |
| `rls+author+1793813025812@example.invalid` | `3a92aa33-9ee7-4c97-8f25-c32906db0a20` | student | — |
| `rls+outsider+1793813026986@example.invalid` | `afb3f4a2-cda2-45aa-a3d7-8698292dd8ee` | student | — |
| `rls+author+1793813090201@example.invalid` | `b7259110-4feb-46b6-b2f5-0a72a63bc5b6` | student | — |
| `rls+outsider+1793813091468@example.invalid` | `b649b248-f892-4d71-8856-8f2217a005e9` | student | — |
| `wait+1794663400085@example.invalid` | `a85e86f1-01f5-4dae-be66-8ff72f88bdc2` | student | — |
