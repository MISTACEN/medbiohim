# Аудит: наблюдения B-045/060/073/071/077, SRS 500 / база 3290, уведомления (У-646 + У-649 + У-650)

Дата: 2026-12-20. База: `main`, HEAD `fd2f32a272b185a8f19d3ed039c02fad262fb35b` (read-only; код не менялся).
Источник записей B-0xx: vault `C:/Users/MISTACEN/Documents/medbioDMfiles/medbio/05 Качество/Реестр багов.md` (в репозитории этих ID нет — `rg "B-045|B-060|B-073|B-071|B-077" docs .agent-system` даёт только `.agent-system/state/TASK_QUEUE.json:568-578`).

## 1. У-646 — судьба наблюдений B-045, B-060/B-073, B-071, B-077

Определения из vault (`Реестр багов.md:30`): «Не сопоставлены (строки под другим номером по ключевым словам не найдены): B-045 (кнопка «Проверить» disabled — вердикт не показывается), B-060/B-073 (в вариантах химические заместители вместо релевантных), B-071 (CH₃COOH оценивается как спирт), B-077 (таймер не виден в DOM)».

| ID | Что это (vault) | Состояние на main | Файлы:строки | Чем подтверждено |
|---|---|---|---|---|
| B-045 | Мини-тест в блоке лекции: «Проверить» disabled, вердикт не показывается (`Реестр багов.md:1094`) | **fixed** (в коде не воспроизводится) | `src/components/lectures/MiniQuizBlock.tsx:153`, `:155` | `:155` — кнопка disabled только при `selected.length === 0 \|\| busy`; `:153` — при `checked !== null` выводится «✓ Правильно» / «✕ Пока неверно…»; `:145` блокирует варианты только после проверки. Сервер: `workers/api/src/routes/questions.ts:206` `GET /mini-quiz` (без эталона), `:257` `POST /mini-quiz/check` (сверяет `correct_indexes`). Теста на `MiniQuizBlock` нет (`rg -ln MiniQuizBlock` по тестам — пусто). |
| B-060 / B-073 | В редакторе вопроса в вариантах подставляются химические заместители (−NO₂, −SO₃H, −C≡N) вместо релевантных (`Реестр багов.md:1934`) | **fixed** (в коде не воспроизводится) | `src/components/tests-hub/bank/useTestBank.ts:151-161` | `openEditor(q)` копирует в `draft` ровно `q.text`, `q.answer`, `q.options.map(label/correct)` — собственных/захардкоженных заместителей нет. `git log -S "SO₃H" -- src/components/tests-hub` — пусто (такого префилла в истории файла не было). |
| B-071 | Эталон CH₃COOH — «карбоновая кислота\|спирт», CH₃COOH оценён как спирт (`Реестр багов.md:1935`) | **report** (нужна сверка прод-БД) | `workers/api/src/routes/tests/answer-equivalence.ts:1-110`; `workers/api/test/answer-equivalence.test.mjs:1-80` | В коде нет классификации «кислота/спирт»: `answersEquivalent` сравнивает только эффекты (-I/+M), J/I, π/σ и формулы (нормализация `normalizeAnswer`/`canonicalFormula`). В репозитории строка-эталон «карбоновая кислота\|спирт» для CH₃COOH не найдена (`rg "карбоновая кислота\|спирт"` по коду/данным — совпадений по эталонам нет). Это данные вопроса в прод-БД → проверить SQL-ом по `questions.answer` (нужен доступ к прод-БД, у этой сессии нет). |
| B-077 | Таймер экзамена не виден в DOM (`Реестр багов.md:1881`, `:1960`) | **fixed** (в коде есть `role="timer"`; живая проверка конкретного теста не делалась) | `src/components/test-prep/RunHeader.tsx:62-79`; `src/components/test-prep/usePreparation.ts:258-260`; `workers/api/src/routes/preparation.ts:56-113` | `RunHeader.tsx:62-79` рендерит `<span role="timer" aria-label="Осталось времени: …">` при `remainingSec != null && !stats`; `remainingSec` считается из `session.deadline_at` (`usePreparation.ts:258-260`); `deadline_at = started_at + tests.time_limit_sec` отдаётся сервером (`preparation.ts:56-113`, `:272`). Если у теста `time_limit_sec` пуст — таймера нет по контракту. Отдельного теста на `RunHeader` (таймер) нет: единственный тест читает файл как текст (`src/components/test-prep/__tests__/mobile-tap-targets.test.tsx:123`). |

Итог У-646: B-045, B-060/B-073, B-077 — в текущем коде не воспроизводятся (fixed); B-071 — кодом не лечится, нужна сверка эталона в прод-БД.

## 2. У-649 — массовые данные SRS 500 / база 3290

Объёмы (документально):
- «3290» — это банк физиологии: `docs/CHEM-SUBJECT-DUPLICATES-2026-12-02.md:67` (physiology `6957e370`: … `3290` живых вопросов). В коде 3290 встречается только как синтетическая фикстура теста фильтров: `src/components/practice/__tests__/practice-filters-orphans.test.tsx:24` (`subjectCounts={{ s1: 3290, s2: 3890 }}`).
- SRS: исторические лимиты зафиксированы в `docs/LOGS-PROBLEMS-2026-11-26.md:4167-4191` (P-184: `loadCards(...2000|5000)` возвращает не больше 1000 строк PostgREST; «Новых» считался по срезу; `/ensure` упирался в первые 1000 вопросов) и `:4184-4199` (P-185: `/questions/topics` считал по 1000 из 3084 строк физиологии).

Что закрыто в коде:
- P-184 счётчик: `workers/api/src/routes/srs/shared.ts:150-186` `countNewQuestions` — `count(exact)` по опубликованным + вычет покрытых пачками по 100 (`for (let i = 0; i < covered.length; i += 100)`).
- P-184 `/ensure`: `workers/api/src/routes/srs/01-summary.ts:129-146` — постраничный `range()` с `PAGE = 1000` и явным `order("created_at").order("id")`.
- P-185: `workers/api/src/routes/questions.ts:103-120` `countByColumn` (пачками), `:123-170` `/topics`, `:190` `/subjects` — счётчики тем/предметов строятся по всем страницам.

Что осталось (риски):
- `loadCards` по-прежнему один `.limit(limit)` (`workers/api/src/routes/srs/shared.ts:93-101`), вызовы с 2000/5000: `01-summary.ts:30`, `:52`, `02-cards.ts:25`, `03-review.ts:70`, `05-due.ts:22`, `08-exam-plan.ts:97,124`. При 1000+ карточках `total`/`due`/`learning` в `/srs/summary`, «В колоде» и счётчик трудных считаются по первым 1000 строкам — это признано в `docs/LOGS-PROBLEMS-2026-11-26.md:4568-4571` («Остаётся за потолком только `loadCards(...)`»).
- Тестов на объём нет: все 9 серверных SRS-тестов (`workers/api/test/srs-*.test.js`, всего 504 строки) оперируют единицами карточек; `rg "500" workers/api/test/srs-*.test.js` даёт только проверку длины URL (`srs-card-image-route.test.js:25`). Фикстур на 500 карточек и прогона скролла базы 3290 нет (`rg "500|3290" src/components/cards/__tests__ src/components/practice/__tests__` — только фикстура 3290 выше).
- UI-очередь SRS грузит только `limit` до 25 (`src/components/cards/SrsReview.tsx:114-116` → `05-due.ts:15`, максимум 50), список карточек — `limit` до 200 (`02-cards.ts:18`), т.е. UI-скролл 500 карточек в коде не предусмотрен и не проверялся.

Итог У-649: **report** — P-184/P-185 закрыты, но `loadCards` остаётся ограничен 1000 строками (риск на 500+ карточках), тестов объёма/скролла нет; нужны фикстуры 500 карточек (сервер + UI) и 3290-банк в тесте фильтров.

## 3. У-650 — уведомления ДЗ / объявлений / заявок

Чтение (in-app):
- `workers/api/src/routes/notifications.ts:24` `GET /` (limit 50, `:32`), `:49` `GET /unread` (`count(exact, head)`), `:60` `POST /read` (по `user_id`, опционально `id` с UUID-валидацией). Моунт: `workers/api/src/index.ts:300` `v1.route("/notifications", notifications)` (без модульного гейта).
- Дубль-наследие: `workers/api/src/routes/staff/05-notifications.ts:11` `GET /staff/notifications`, `:20` `POST /staff/notifications/read` (unread считается по срезу 50, не по всей таблице), моунт `workers/api/src/routes/staff.ts:15` + `index.ts:314` под `gatedModule("group", staff)`.
- Клиент: `src/lib/api/notifications.ts:11-17` → `src/lib/endpoints.ts:273-275`; UI `src/components/notifications/NotificationsCenter.tsx` (`KIND_LABELS` содержит `announcement`/`homework`/`test`/`attestation`, но таких kind никто не пишет — см. ниже). Таблица: `database/migrations/20261031_workshop_and_governance.sql:152-175` (`notifications`, RLS `notifications_own`).

Где создаются уведомления (таблица `notifications`):
- `workers/api/src/routes/staff/shared.ts:66-74` `notifyUser`, `:90-92` `notifyManagers` (по `adminIds`, до 1000 строк).
- Заявки старост (`staff_requests`): `staff/02-requests.ts:33` — создание → `notifyManagers("Новый запрос от старосты")`; `:102` — решение → `notifyUser(requester, "staff_request")`.
- Заявки в группу (`group_join_requests`): `staff/01-groups.ts:182-197` — создание **без уведомления** старосте/менеджерам; `:233` — решение → `notifyUser("group_join")`. `block8/03-join-requests.ts:88-130` (альтернативный decide) — **вообще без уведомлений**.
- Группа: `staff/01-groups.ts:106-110` `group_change` (себе); `staff/03-fixes.ts:74,127` → `notifyManagers`; `staff/04-topics.ts:54` → `notifyManagers`.
- Мастерская: `workshop/shared.ts:116-124` `notify`; `workshop/catalog.ts:333` — админам «Новый материал на проверке» (`workshop_queue`); `workshop/moderation.ts:65` — автору решение модерации (`workshop`).
- Сообщество: `community/shared.ts:56-85` — автору и модераторам при карантине поста (`moderation`).
- Итого kind в коде: `group_change`, `group_join`, `staff_request`, `moderation`, `workshop`, `workshop_queue`. Нет ни одной вставки `kind: "homework"`, `"announcement"`, `"test"`, `"attestation"`.

ДЗ:
- Telegram-уведомление о новом ДЗ: `workers/api/src/routes/homework/shared.ts:28-79` (`notifyGroupNewHomework`, `TELEGRAM_NOTIFY_URL` `:34`, `doFetch` `:65`, чаты `telegram_bot_chats` с `is_active` limit 20), вызов из `homework/01-create.ts:155` (только если `data.group_id`). Ошибки — только `console.error`, повторной доставки нет.
- В in-app `notifications` ДЗ не пишется (в `homework/*.ts` нет `notifications`; `rg "notifications" workers/api/src/routes/homework/*.ts` — пусто).
- `workers/api/src/lib/homework-reminders.ts` (24 ч / 2 ч до срока, окно 60 мин, ключ `id:offset`) — чистый модуль, **никуда не подключён**: `rg "dueHomeworkReminders|planHomeworkReminders|homework-reminders" workers/api/src` даёт только сам файл и `src/modules/homework/skeleton.ts:96` (карта миграции модуля); cron `workers/api/src/index.ts:401-445` запускает account-deletion, course-rollover, activity-prune, ai-events, exam-agent — напоминаний о ДЗ в cron нет.
- Почты нет вообще: в `package.json`/`workers/api/package.json` нет `resend`/`nodemailer`/`sendgrid`/`postmark`/`mailgun`; e-mail только транзакционный Supabase Auth (`workers/api/src/routes/auth/01-session.ts:34,82,163`).

Объявления:
- Публичное чтение: `workers/api/src/routes/announcements.ts:14-40` (`site_content` ключ `announcements`, только чтение).
- Публикация: `workers/api/src/routes/admin/announcements.ts:31-48` (`POST /admin/announcements` пишет в `site_content` через `writeAnnouncements`, `:41`) — **никаких уведомлений (in-app/Telegram/email) не создаёт**. Показ — колокольчик в шапке: `src/components/layout/TopBar.tsx:20-99` (опрос `/announcements`, localStorage `mbh:announcements-seen`), отдельно от `NotificationsCenter` (комментарий `NotificationsCenter.tsx:9`).

Покрытие тестами:
- Есть: `workers/api/test/notifications-unread.test.js:1-23` — статическая проверка исходника регулярками (не поведенческий тест); `src/components/notifications/__tests__/notifications-center.test.tsx:1-80` — 5 сценариев центра с замоканным API; `workers/api/test/homework-reminders.test.js:1-109` — только чистая арифметика напоминаний.
- Нет: теста доставки `notifyGroupNewHomework` (запрос к `TELEGRAM_NOTIFY_URL`, заголовок `x-medbiohim-internal`, текст `html`); тестов на вставки `notifyUser`/`notifyManagers`/`notify`/карантин (только `staff-quickfix.test.js:57` проверяет наличие слова `notifyManagers`); тестов на `staff/05-notifications.ts` (дубль) и на изоляцию `user_id` в `POST /notifications/read`; теста, что заявка в группу уведомляет старосту (сейчас не уведомляет); теста, что cron отправляет напоминания ДЗ (сейчас не отправляет).

Итог У-650: **report** — in-app-уведомления работают для заявок старост/мастерской/карантина; ДЗ уведомляется только в Telegram-чат группы, напоминания о сроках не подключены; объявления уведомлений не создают; e-mail-канала нет; доставка Telegram и вставки уведомлений тестами не покрыты.

## 4. Итоговая таблица

| id | что это | состояние сейчас | что делать |
|---|---|---|---|
| У-646 | Судьба наблюдений B-045, B-060/B-073, B-071, B-077 | B-045, B-060/B-073, B-077 — fixed (в коде не воспроизводятся); B-071 — report (нужна сверка `questions.answer` в прод-БД) | B-045/B-060/B-073/B-077 закрыть как fixed/no-repro в реестре; по B-071 — SQL-проверка эталона CH₃COOH в прод-БД и правка данных, если ключ «карбоновая кислота\|спирт» реально есть |
| У-649 | Массовые данные SRS 500 / база 3290 | P-184 (счётчик «Новых», `/ensure`) и P-185 (`/questions/topics`, `/questions/subjects`) закрыты; `loadCards` всё ещё ограничен 1000 строк; тестов на 500 карточек и 3290-фильтры нет | Добавить фикстуры/тесты на 500 карточек (сервер: `loadCards`/summary и UI-скролл) и тест фильтров на 3290; перевести `loadCards` на `count(exact)`/пагинацию |
| У-650 | Уведомления ДЗ / объявлений / заявок | In-app: заявки старост (создание/решение), мастерская, карантин — да; заявки в группу — создание без уведомления; ДЗ — только Telegram в чат группы при создании; напоминания `homework-reminders` не подключены к cron; объявления — только `site_content`, без уведомлений; e-mail-канала нет | Подключить `dueHomeworkReminders` к cron/доставке; добавить in-app уведомление о новом ДЗ и уведомление старосте о заявке в группу; добавить тесты доставки Telegram и вставок уведомлений |

## Проверки (только чтение)

- `git rev-parse HEAD` → `fd2f32a272b185a8f19d3ed039c02fad262fb35b`
- `rg -n "B-045|B-060|B-073|B-071|B-077" docs .agent-system` → `.agent-system/state/TASK_QUEUE.json:568,578` (в `docs/` совпадений нет)
- `rg -n "3290|srs" workers/api/src/routes/srs docs | head` → совпадения только по коду SRS; 3290 — `docs/CHEM-SUBJECT-DUPLICATES-2026-12-02.md:67`, `src/components/practice/__tests__/practice-filters-orphans.test.tsx:24`
- `rg -n "loadCards\(" workers/api/src/routes/srs/*.ts` → 8 вызовов, лимиты 100/2000/5000 (см. раздел 2)
- `rg -n 'from\("notifications"\)' workers/api/src src` → 11 строк: чтение `notifications.ts`, `staff/05-notifications.ts`, вставки `staff/shared.ts:68`, `staff/01-groups.ts:106`, `workshop/shared.ts:118`, `community/shared.ts:85`
