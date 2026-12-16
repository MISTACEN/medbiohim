# Пак 19 — Инфраструктура-2: отчёт проверки (17.12.2026)

Все проверки — на живых сервисах, без записи в прод. Скрипты:
`tools/ops/pack19-infra-audit.mjs`, `tools/qa/mobile-audit-prod.mjs`.

## 1. Supabase и миграции (стр.122)

- Проект Supabase доступен по `DB_URL` (psql, PostgreSQL 17.6; БД отвечает на SELECT).
- История миграций: `supabase_migrations.schema_migrations` — **244 записи**, последняя
  `20261205120000` (5 декабря). Локально: **332 версии** (423 файла в
  `database/migrations` + `supabase/migrations`), из них **88 не отмечены в истории**
  (последние — вплоть до `20261217120000_group_library.sql`).
- При этом схема новее истории: таблицы `agent_runs`, `ai_events`,
  `agent_passports`, `content_collections`, `content_versions`, а также enum
  `question_type` со значением `ordering` в БД есть — то есть миграции применялись
  напрямую (psql), минуя таблицу истории. Риск: повторный naivный `db push`
  попытается применить 88 файлов заново; нужен реконсайл истории (отдельная задача).
- Таблиц `public`: **152**; RLS включён у **149**.
- **Без RLS (найдено, подтверждено живым anon-ключом):**
  - `diagnosticum_feedback_backup_20261205` (138 строк) — `anon`/`authenticated` имеют
    полные права `SELECT/INSERT/UPDATE/DELETE/TRUNCATE/...`; `GET /rest/v1/...?select=*`
    анонимным ключом вернул **200** с прежними ответами (`feedback.parts` и т.п.).
    Это ровно тот дефект, который закрывает черновик
    `database/migrations/20261216140000_diagnosticum_answer_leak_guard.sql`
    (файл помечен «НЕ ПРИМЕНЁН» — и правда не применён).
  - `cases`, `case_questions` — те же полные гранты `anon`/`authenticated` без RLS;
    `GET /rest/v1/cases?select=*` анонимным ключом → **200** (условия кейсов).
    Миграция `20261214210000_cases.sql` создала таблицы без RLS и без отзыва грантов.
  - `questions`: RLS есть; анонимный `select=id,answer` вернул `[]` (RLS не пускает),
    но это не отменяет табличных грантов для `authenticated` — см. черновик
    `20261216140200_questions_open_answer_grants.sql` (не применён).
- Draft-миграции `20261216140000` и `20261216140200` намеренно не применялись —
  соответствуют правилу кампании.

## 2. Upstash и файловое хранилище (стр.123)

- Прод-воркер `/api/v1/health` (`medbiohim-api.ryazansevegor.workers.dev`):
  `supabaseConfigured=true`, **`redisConfigured=true`**, `storageProvider=b2`,
  revision `2026-11-26-split`.
  Ключи Upstash Redis заданы секретами воркера; локально их нет (в `.env.local`
  только `UPSTASH_BLOB_PUBLIC_BASE_URL` в `wrangler.toml`).
- Supabase Storage: 6 бакетов.
  - `content-mirror` — 486 объектов, 74.53 МБ
  - `lecture-media` — 200 объектов, 106.20 МБ
  - `histology-em` — 62 объекта, 58.23 МБ
  - `histology` — 7 объектов, 181.88 МБ (лимит файла 100 МБ)
  - `library` — 4 объекта, 101.39 МБ
  - `db-backups` — 5 объектов, 83.90 МБ (приватный)
- Backblaze B2 (`medbiohim-files`): 25 файлов, **1977.66 МБ** (≈1.93 ГБ);
  префиксы `library` (11), `users` (6), `shared` (4), `uploads` (4).
- Upstash Blob (публичные картинки тренажёров/учебники) — хост
  `b8a4f9f853fa.blob.upstash.io` из этого окружения не отвечает (сетевая
  недоступность, не ошибка конфигурации); код ходит туда из воркера.

## 3. Резервирование и восстановление (стр.124)

- Локальные дампы: `C:/Users/MISTACEN/Documents/medbioDMfiles/backups/db/` —
  **8 дампов**, последний `medbiohim-public-20261216-0430.dump` (21.5 МБ).
- Внешняя копия: бакет Supabase Storage `db-backups` — **5 объектов**,
  последний `public/medbiohim-public-20261216-0430.dump` (21 489 436 Б, 16.12 04:30).
- Ночной бэкап настроен как Hermes cron-задача `a6f545bbffe9`
  («MEDBIOHIM ночной бэкап прод-БД», `30 4 * * *`, `no_agent`), последний запуск
  16.12 04:31 — `last_status: ok`, выгрузил дамп и залил копию в `db-backups`.
- **Важно:** cron запускает `backup-db.sh --dump-only` — восстановление при
  ночном запуске **не проверяется**. Полная проверка восстановлением
  (`pg_restore` в копию + построчная сверка `db_compare.py`) делалась вручную:
  логи `restore-check-20261215-0337.log` и `restore-check-20261215-1026.log`;
  в последнем: таблиц прод=147/копия=147, строк 36006=36006, совпало 147 таблиц —
  успех. Сейчас таблиц уже 152 (схема выросла после той проверки) — рекомендую
  повторить полный restore-check.

## 4. Роли: студент, преподаватель, администратор (стр.125)

- Модель прав: `workers/api/src/lib/permissions.ts` — роли `admin`, `teacher`,
  `student`, `moderator`; capabilities (`admin.*`, `teacher.content.manage`,
  `teacher.tests.publish`, `teacher.results.view`, `teacher.submissions.grade`,
  `workshop.*`, `personal.homework.manage`). `teacher` не получает админских прав;
  `moderator` не получает admin автоматически (`test/permissions.test.js`).
- Гейты в воркере: `requireAuth` — 195 файлов маршрутов из 370;
  `requireAdmin` — 13 файлов; `requireTeachingCapability` — 11;
  отдельные `hasRole`/`gate` со списками `MANAGERS=[admin,moderator]`,
  `STRICT_ADMINS=[admin]`, `CONTENT_MODERATORS=[admin,moderator]`;
  монтирование в `index.ts`: `studentOnly`, `authorOnly`, `teacherBlock`,
  `gatedModule(...)`.
- Матрица (кто что может):
  - **student** — свои попытки/прогресс/расписание/карточки/избранное/заметки,
    прохождение тестов; `/admin/*`, `/teacher/*`, `/access/*` — запрещены;
  - **teacher** — только `/teacher/*` (назначения, работы, проверка),
    `teacher.*` capabilities; админские и чужие контентные разделы — запрещены;
  - **admin** — все `admin.*` + `teacher.*` + `moderator` capabilities,
    `/admin/*`, `/access/*`, `/staff/*`.
- В БД: пользователей с ролями — `student` 38, `admin` 2, `teacher` 1
  (QA-аккаунт `qa-proverka@medbiohim.test` имеет роли student+admin — это
  единственный доступный тестовый вход, поэтому негативные проверки «чистого
  студента» на проде не делались).
- Живой прогон без токена: `GET /admin/ai-usage`, `/teacher/assignments`,
  `/my/attempts`, `/access/admin/modules` → **401** (гейты работают).
  С токеном QA-аккаунта (admin+student) `/admin/ai-usage`, `/teacher/assignments`,
  `/access/admin/modules` → 200; `/my/` и `/submissions` → 501
  `ROUTE_NOT_MIGRATED` (не мигрированы в воркер — не дефект ролей).

## 5. Мобильное тестирование (стр.126)

- Прогон: `tools/qa/mobile-audit-prod.mjs` (Playwright, iPhone-UA,
  viewport 390×844 и 320×568, вход тестовым студентом) по 12 маршрутам:
  `/`, `/login`, `/subjects`, `/library` + `/study`, `/schedule`, `/cards`,
  `/tests`, `/atlas`, `/settings`, `/community`, `/tools` — 24 замера, вход ok.
- **Прод `medbiohim.vercel.app` для headless/мобильного браузера отдаёт 403
  «Контрольная точка безопасности Vercel» (код 21)** — автоматический прогон
  возможен только через `https://medbiohim.layero.app` (оба хоста живые: layero
  200, vercel 200 для обычного браузера/curl).
- Горизонтального скролла страницы нет ни на одном маршруте (`overflowX=0`,
  `docWidth` = viewport) — на 390, и на 320.
- Найдено:
  - **320×568:** правый блок шапки (кнопка «Курс 2»/«Войти») выходит за экран
    (правый край до 354 px при ширине 320) — обрезается `overflow-x:clip`;
    на 390 всё влезает.
  - **Мелкие тап-цели (<44 px):** ссылка «регистрацией» на `/login` (высота 15),
    `summary` «Текст преподавателя — источник сроков» на `/study` (20 px на 390),
    ссылки «подготовка к КР» и «экзаменационные билеты» на `/cards` (15 px).
  - **Мелкий текст 10–11 px:** подписи плиток входа («Пароль или ссылка», «Один
    клик», «Через бота»), плитки `/tests`, бейджи «не влезет»/минуты на `/study`.
  - `/settings`: вкладки в одну строку шире экрана (550 px на 390) —
    горизонтальная лента, но страница не переполняется.
  - `skip-link` с `left:-9999` — штатный, не считать дефектом.
- Скриншоты и `report.json`: `C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack19-mobile/`.
