# Сид форка: `npm run seed` (MIGRATE-14)

Один запуск наполняет **свою** БД и свой Supabase Storage данными из репозитория
(`public/content/**` и `src/data/**`). Скрипт-оркестратор — `tools/seed/run.mjs`,
в `package.json` — `"seed": "node tools/seed/run.mjs"`.

Сид — это **первое наполнение** пустого проекта. Схему (таблицы, функции, RLS) и
базовый справочник `subjects/modules/topics` он не создаёт — см. «Чего нет в сиде».

## 1. Окружение (`.env.local`)

`.env.local` в `.gitignore`; секреты не коммитятся и в отчёт/лог не попадают.
`run.mjs` печатает только имена переменных и маскирует их значения в выводе
дочерних процессов.

| Переменная | Зачем |
|---|---|
| `DB_URL` | Строка подключения Postgres своего проекта Supabase (Session pooler / direct, с `sslmode=require`; скрипты сами снимают `sslmode` и подключаются с `rejectUnauthorized: false`). Нужна всем шагам с `env: db`. `seed_preparation_guides.mjs` при прямом запуске понимает также `DATABASE_URL` / `SUPABASE_DB_URL`, но оркестратор проверяет только `DB_URL`. |
| `SUPABASE_URL` | `https://<project>.supabase.co` — Storage API. Нужна шагам с `env: storage`. |
| `SUPABASE_SERVICE_KEY` | `service_role` ключ проекта (скрипты также понимают `SUPABASE_SECRET_KEY`). Нужна шагам с `env: storage`. |
| `NEXT_PUBLIC_SUPABASE_URL` | Рантайм приложения; также fallback для `SUPABASE_URL` в `upload_library` (`tools/histology/upload_library.mjs`). |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Рантайм приложения (браузер/SSR); самому сиду не нужна. |

Пример: `cp .env.example .env.local` и заполнить значениями своего проекта
Supabase. Плейсхолдеры `DB_URL`, `SUPABASE_SERVICE_KEY`, `NEXT_PUBLIC_MEDIA_BASE_URL` и
`NEXT_PUBLIC_SENTRY_DSN` уже есть в `.env.example` (с 20.12.2026, pack-159) —
заполните их в `.env.local`:

```dotenv
DB_URL=<строка подключения Postgres своего проекта, sslmode=require>
SUPABASE_SERVICE_KEY=<service_role ключ проекта>
NEXT_PUBLIC_MEDIA_BASE_URL=https://<project>.supabase.co/storage/v1/object/public/content-mirror
```

Остальные переменные из `.env.example` (Gemini, B2, Cloudflare и т.п.)
для сида не требуются.

Перед `--apply` оркестратор проверяет, что для выбранных шагов есть нужные
переменные (иначе выходит с кодом 1 и ничего не запускает).

### Адреса своего домена вместо хоста автора (MIGRATE-16)

Хост автора (его домены `*.vercel.app`, `*.workers.dev` и `*.supabase.co`) в
коде не зашит: адреса сайта, API и медиа берутся из env. Прод-значения автора
при этом остаются в конфиге воркера (`workers/api/wrangler.toml`: `[vars]` и
`[env.production].vars` — `APP_ORIGIN`, `CORS_ORIGINS`, `TELEGRAM_BOT_VERIFY_*`,
имена сервисов `medbiohim-*`); форк заменяет их своими.
К сиду эти переменные не относятся, но без них форк работает в вырожденном
режиме — где какая живёт и что будет, если она пуста:

| Переменная | Где живёт | Зачем | Пусто → |
|---|---|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | `.env.local` / Vercel → Environment Variables | Браузер и SSR: Supabase Auth; `connect-src`/`img-src` и `remotePatterns` в `next.config.ts` | Supabase-клиент отвечает понятной ошибкой; в CSP остаётся только `https://*.supabase.co` + `wss://*.supabase.co` |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | там же | Публичный anon-ключ браузера | Вход и OAuth недоступны |
| `SUPABASE_ANON_KEY` | `.env.local` (серверный дубль) + Worker (секрет) | Anon-ключ серверных роутов Next (`/api/v1/*`, `/api/auth/*`, `_auth-cookies.ts`), фолбэк — `NEXT_PUBLIC_SUPABASE_ANON_KEY`; в Worker обязателен (`requireEnv`) | Серверные проверки входа без ключа не идут (`/api/auth/refresh` и `logout` не вызывают GoTrue), Worker отвечает «Missing required env: SUPABASE_ANON_KEY» |
| `SUPABASE_URL` | Vercel + Worker (секрет) | Серверные роуты: GoTrue, Data API, прокси `/api/v1` | Серверные вызовы без адреса Supabase → ошибка конфигурации |
| `SUPABASE_SERVICE_KEY` (читаются также `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_SECRET_KEY`) | только Worker (секрет) | `service_role` для Storage/сида и фоновых задач воркера | Шаги сида со `env: storage` не запускаются; ночной агент выходит с `no_service_role` |
| `DB_URL` | `.env.local` | Postgres-строка своего проекта для шагов с `env: db` | Шаги с `env: db` не запускаются |
| `CLOUDFLARE_API_ORIGIN` | Vercel (build env) | Прокси `/api/v1/*` → Worker (адрес с суффиксом `/api/v1`); `connect-src` в CSP — берётся только origin | Прокси отвечает 502 `UPSTREAM`; в CSP источник Worker не добавляется |
| `APP_ORIGIN` | Worker `wrangler.toml [vars]` / Dashboard | Origin приложения: ссылки в письмах и Telegram, `redirect_to` при привязке входа, фолбэк `CORS_ORIGINS`, доверенный Origin у мутаций, база `/library/...` если нет `MEDIA_BASE_URL` | Ссылки на сайт не строятся: кнопка «Открыть подготовку» не добавляется, привязка Google → 503 `APP_ORIGIN_NOT_CONFIGURED`; мутации с любым Origin отклоняются (если пуст и `CORS_ORIGINS`) |
| `CORS_ORIGINS` | Worker `wrangler.toml [vars]` | Белый список Origin для CORS и origin guard | Берётся `APP_ORIGIN`; оба пусты → браузерные мутации с любым Origin получают 403 `CROSS_ORIGIN_BLOCKED` |
| `MEDIA_BASE_URL` | Worker `wrangler.toml [vars]` | Публичная база бакета для редиректов `/library/...` (приоритетнее `APP_ORIGIN`) | База берётся из `APP_ORIGIN`; обе пусты → редирект на медиа не строится |
| `NEXT_PUBLIC_MEDIA_BASE_URL` | Vercel (build env) | Браузерная база медиа (`mediaUrl()`), `remotePatterns` и `img-src` в CSP | Медиа идёт относительными путями `/library/...`; в `remotePatterns`/CSP берётся `NEXT_PUBLIC_SUPABASE_URL` |
| `NEXT_PUBLIC_SITE_URL` | Vercel (build env) | Канонический адрес для SEO (`src/lib/seo.ts`) | Фолбэк на `NEXT_PUBLIC_APP_URL`, затем `http://localhost:3000` |
| `NEXT_PUBLIC_APP_URL` | Vercel (build env) | Абсолютные ссылки в браузере; фолбэк для `NEXT_PUBLIC_SITE_URL` | Используется `window.location.origin` |
| `NEXT_PUBLIC_FALLBACK_MIRROR_URL` | Vercel (build env) | Адрес(а) зеркала для баннера резервного канала (можно через запятую) | Зеркало неизвестно → баннер не показывается |
| `NEXT_PUBLIC_SENTRY_DSN` | Vercel (build env), необязательно | DSN Sentry: его https-origin добавляется в `connect-src` CSP (`next.config.ts`), клиент шлёт ошибки напрямую в Sentry (`src/lib/monitoring/sentry-client.ts`) | Пусто → Sentry-клиент выключен, CSP не меняется |

## 2. Бакеты Storage

| Бакет | public | Кто создаёт | Что кладётся |
|---|---|---|---|
| `content-mirror` | да | `mirror_static_content.mjs` создаёт сам | копия трёх источников по умолчанию: `public/content/**` → `content/<путь>`, `public/library/**` → `library/<путь>`, `public/study/img/**` → `study/img/<путь>`; манифесты `content-manifest.json`, `library-manifest.json`, `study-img-manifest.json` — в бакете и локально в `tools/content/`. В этот же бакет смотрит медиа-контракт (`NEXT_PUBLIC_MEDIA_BASE_URL` / `MEDIA_BASE_URL` = `https://<project>.supabase.co/storage/v1/object/public/content-mirror`). |
| `lecture-media` | да | `sync_to_supabase_storage.mjs` создаёт сам | зеркало `public/library/lectures/**` + `media-manifest.json` (в бакете и копия `tools/media/media-manifest.json`). |
| `histology` | да | **создать вручную** в панели Supabase (или SQL/API) до шага `upload_library` | атласы/учебники/видеолекции, которые `upload_library` льёт (>50 МБ — через TUS) и регистрирует в `materials`. |

## 3. Порядок шагов

`node tools/seed/run.mjs` (и `--dry`) — только печатает план: id, команда,
ожидаемый результат, наличие env. Ничего не подключается и не пишет.
`node tools/seed/run.mjs --apply` — запускает шаги по порядку, каждому передаёт
`--apply` (у части скриптов запись — режим по умолчанию, `--apply` они
игнорируют; `--dry` им не передаётся) и **останавливается на первой ошибке**
(код выхода != 0).

| # | id | Скрипт | env | Что появляется |
|---|---|---|---|---|
| 1 | `import_collections` | `tools/content/import_collections.mjs` | db | `content_collections` + `content_collection_items`: наборы из `public/content/**` и `src/data/**` (kind: lecture-set, ticket-bank, test-set, exam-question-set, colloquium, digest, attestation, plan, reference, manifest). Dry-run 20.12.2026: 70 наборов / 1948 элементов. |
| 2 | `import_mc_tests` | `tools/content/import_mc_tests.mjs` | db | `tests`, `questions`, `test_questions` из `public/content/portals/mc-*.json`; идемпотентно по `source_key`, вопросы без ответа — `needs_review`. |
| 3 | `import_probability_exam` | `tools/content/import_probability_exam.mjs` | db | `exam_questions` предмета `probability` из `public/content/probability/exam-2025.json` (нужна строка `subjects.slug='probability'`). Читает пути относительно cwd, поэтому запускать из корня репозитория (`run.mjs` так и делает). |
| 4 | `seed_attestations_chem` | `tools/chem/seed_attestations.mjs` | db | `site_content: attestation:organic_chemistry:<slug>` из `public/content/chem/attestations/*.json` (5 документов: kr-1…kr-4, zachet). |
| 5 | `seed_attestations_physiology` | `tools/chem/seed_attestations.mjs --subject=physiology` | db | `site_content: attestation:physiology:<slug>` из `public/content/physiology/attestations/*.json` (5 документов). |
| 6 | `seed_plan_weeks` | `tools/chem/seed_plan_weeks.mjs` | db | `site_content: subject_plan:{optics,probability,informatics}` — недели из `public/content/chem/plan-*.json`. |
| 7 | `sync_plan_extras` | `tools/content/sync_plan_extras.mjs` | db | дополняет `subject_plan:{histology,physiology,organic_chemistry}` полями `laboratory` и `controls`; отсутствующие планы пропускает. |
| 8 | `sync_organic_plan` | `tools/chem/sync_organic_plan.mjs` | db | выравнивает `subject_plan:organic_chemistry` по активному расписанию (ждёт ровно 10 лекций и 18 практик) и обновляет `public/content/chem/plan-organic-2025-2026.json`. Требует уже существующую строку плана и расписание — иначе код 1 (см. «Чего нет в сиде»). |
| 9 | `upload_lectures_chemistry` | `tools/chemistry/upload_lectures.mjs` | storage | `site_content:lectures` + `histology_lectures`: md-лекции `public/content/lectures/chemistry/*.md` (`subject_slug=organic_chemistry`). |
| 10 | `upload_lectures_histology` | `tools/histology/upload_lectures.mjs` | storage | то же для `public/content/lectures/histology/*.md`. |
| 11 | `upload_lectures_physiology` | `tools/physiology/upload_lectures.mjs` | storage | то же для `public/content/lectures/physiology/*.md`. |
| 12 | `seed_preparation_guides` | `tools/trainers/seed_preparation_guides.mjs` | db | `preparation_guides` + `preparation_structures` из `public/content/histology/preparation-guides-part2.json` и `preparation-structures-new.json` (dry 20.12.2026: 33 пособия / 170 структур). |
| 13 | `import_knowledge_db` | `tools/knowledge/import_knowledge_db.mjs` | db | `knowledge_shards`: строка манифеста (`subject='_manifest'`) и все шарды из `subjects[*].shards[]` `public/content/knowledge/manifest.json` (в репозитории манифест + 41 шард = 42 строки). |
| 14 | `mirror_static_content` | `tools/content/mirror_static_content.mjs` | storage | бакет `content-mirror`: `public/content/**` → `content/…`, `public/library/**` → `library/…`, `public/study/img/**` → `study/img/…` + манифесты `content-manifest.json`, `library-manifest.json`, `study-img-manifest.json`. `site_content: static_content:*` не пишется (MIGRATE-6/B′, с 2026-12-20; прежнее поведение — под флагом `--legacy-site-content`, оркестратор его не передаёт). |
| 15 | `sync_lecture_media` | `tools/media/sync_to_supabase_storage.mjs` | storage | бакет `lecture-media`: зеркало `public/library/lectures/**` + `media-manifest.json`. |
| 16 | `upload_library` | `tools/histology/upload_library.mjs` | db+storage | бакет `histology` + строки `materials` (предмет histology): атласы, учебники, видеолекции. |

`env` — что оркестратор проверяет перед `--apply` (таблица `STEPS` в
`tools/seed/run.mjs`; `db` = `DB_URL`, `storage` = `SUPABASE_URL` +
`SUPABASE_SERVICE_KEY`/`SUPABASE_SECRET_KEY`). У шага 14 объявлен только `storage`:
`DB_URL` нужен, лишь если вручную запустить `mirror_static_content.mjs` с
`--legacy-site-content` (оркестратор флаг не передаёт, pack-159).

Ориентиры объёмов — из `docs/CONTENT-INVENTORY-2026-12-15.md` (прод на 2026-12-15):
`content_collections` 68 / 1946 элементов, `tests` 254, `questions` 9626,
`histology_lectures` 105, `preparation_guides` 52, `knowledge_shards` 41.
Что даёт сам сид (dry-run 2026-12-20): `import_collections` — 70 наборов /
1948 элементов; `import_knowledge_db` — 42 строки (манифест + 41 шард);
`seed_preparation_guides` — 33 пособия / 170 структур; `seed_attestations` —
5 документов chem (`kr-1`…`kr-4`, `zachet`) и 5 physiology. Шестой ключ
аттестаций chem в проде (`…:kollokvium-organic`) сидом не создаётся: в
`public/content/chem/attestations/` лежат пять файлов. В форке числа могут
отличаться — важнее, что шаги завершились без ошибок.

### Частичный запуск

```bash
node tools/seed/run.mjs --only=import_collections            # dry только по шагу
node tools/seed/run.mjs --apply --only=attestations          # группа (chem + physiology)
node tools/seed/run.mjs --apply --only=plans                 # группа
node tools/seed/run.mjs --apply --only=upload_lectures       # подстрока id — все три предмета
```

`--only` принимает id, имя группы (`content`, `tests`, `exams`, `attestations`,
`plans`, `lectures`, `preparations`, `knowledge`, `media`, `library`) или
подстроку id; можно перечислять через запятую. `--dry` и `--apply` вместе —
ошибка.

## 4. Как проверить

```bash
node tools/content/inventory_content.mjs --live
```

Read-only: считает файлы репозитория и делает `SELECT`-подсчёт строк таблиц в
своей БД через `DB_URL`; пишет отчёт `docs/CONTENT-INVENTORY-2026-12-15.json` и
`.md` (другой путь — `--out=<файл>`). В консоли — категории файлов и числа по
таблицам; отсутствующие таблицы показываются как `null`.

Точечные ориентиры после полного `--apply`: `content_collections` ≥ 68 (dry
20.12.2026 — 70 наборов), `tests` ≈ 254, `questions` ≈ 9–10 тыс.,
`preparation_guides` — 33 из `seed_preparation_guides` (в проде 52 за счёт
других импортёров), `knowledge_shards` ≈ 41–42 (в репозитории манифест +
41 шард), `site_content` содержит `lectures`, `attestation:organic_chemistry:*`,
`attestation:physiology:*`, `subject_plan:{optics,probability,informatics}`;
в Storage — объекты в `content-mirror/content/...`, `content-mirror/library/...`,
`content-mirror/study/img/...` и `lecture-media/...`.

## 5. Чего нет в сиде (и что может остановить цепочку)

- **`subjects`, `modules`, `topics`** — сида нет. Нужны строки предметов
  (`chemistry_organic_physical` / `organic_chemistry`, `physiology`, `histology`,
  `probability`, `inorganic_chemistry`, `biology` и др.), модули и темы: их
  создают другие механизмы/миграции/админка. Без них `import_mc_tests` не
  привяжет тесты к предметам, `import_probability_exam` упадёт с «нет предмета
  probability», `upload_library` — на FK `materials.subject_id`.
- **Пользователи, роли, группы, расписание** — не входят в сид.
  `sync_organic_plan` без активного расписания (10 лекций / 18 практик по
  органической химии) и без строки `subject_plan:organic_chemistry` выходит с
  кодом 1. На свежем форке либо сначала залейте план/расписание, либо запускайте
  без шага 8 (`--only=` по остальным или исключите его вручную — в оркестраторе
  нет флага `--except`).
- **Планы `histology` / `physiology`** приходят из SQL-миграций
  (`database/migrations/20261017160000_restore_histology_detailed_plan.sql`,
  `20261017153000_restore_physiology_subject_plan.sql`), а не из сида. План
  `organic_chemistry` в пустой БД не создаёт ни один скрипт: `sync_organic_plan`
  только выравнивает уже существующую строку `site_content`. `seed_plan_weeks`
  создаёт только `optics`, `probability`, `informatics`.
- **Схема БД** (таблицы, RPC, RLS, `knowledge_shards`, `preparation_guides`,
  `preparation_structures`, `materials` и т.д.) должна уже быть в проекте.
  `database/migrations/` — исторический набор, не полная копия прод-истории
  (`database/SUPABASE_SYNC.md`), применять его вслепую к чужому проекту не
  следует: для форка нужен свой подъём схемы.
- **`upload_library`**: нет dry-run (любой запуск без `--skip-upload` льёт файлы);
  ошибка загрузки отдельного файла только пишет `FAIL` и не роняет скрипт
  (код 0); часть файлов берётся не из репозитория, а из папки `../на сайт`
  (`SRC = path.dirname(REPO)/на сайт`) и пропускается с `!! файл не найден`;
  `HISTOLOGY_SUBJECT` зашит UUID прод-БД (`tools/histology/upload_library.mjs:169`).
  Бакет `histology` скрипт сам не создаёт.
- **Зеркало `static_content:*`** (шаг 14) — с 2026-12-20 (MIGRATE-6/B′, pack-119b)
  шаг больше не пишет `site_content` (только бакет `content-mirror`: `content/…`,
  `library/…`, `study/img/…` + три манифеста).
  Два манифеста админки (`em-captions`, `bonus-manifest`) переехали в
  `content_collections` (`manifest:em-captions`, `manifest:bonus-manifest`,
  шаг `import_collections`); остальные JSON уже сидят своими импортёрами.
  Старая запись в `site_content` — только под `--legacy-site-content` (флаг
  понимает сам скрипт; `run.mjs` его не передаёт, а с ним нужен `DB_URL`).
- **Идемпотентность**: большинство импортёров идемпотентны (upsert по
  ключам/`source_key`); повторный запуск безопасен. Исключения по эффекту:
  `sync_organic_plan` правит ещё и статический JSON в репозитории;
  `upload_library` удаляет строки `materials` для цельных атласов перед
  регистрацией частей.
- **Лабораторные (`lab_templates`)**: шага в `npm run seed` нет — шаблоны лежат в `data/labs/lab-templates.json` и грузятся отдельным `node tools/labs/seed_templates.mjs --apply` (PostgREST: `SUPABASE_URL` + `SUPABASE_SERVICE_KEY`; dry — 13 шаблонов, `--dry` по умолчанию). Размечены только `biochemistry` (4 — химия), `physiology` (5), `histology` (4); слагов химии в `subject_area` нет. `GET /labs/templates?subject=` принимает slug предмета и маппит `chemistry`, `organic_chemistry`, `inorganic_chemistry`, `chemistry_organic_physical` → `biochemistry` (`workers/api/src/routes/labs/01-templates.ts`), остальные значения — как есть.
- **`import_probability_exam`** читает файлы относительно текущего каталога —
  запускайте сид через `npm run seed` / `node tools/seed/run.mjs` из корня
  репозитория (оркестратор выставляет `cwd` = корень).

## 6. Безопасность

- `--apply` пишет в БД и Storage, которые указаны в `.env.local` — перед первым
  запуском убедитесь, что это ваш проект, а не прод (бэкап пустой БД не помешает).
- Оркестратор не печатает значения переменных окружения и маскирует их в выводе
  дочерних процессов (`***`); в логах остаются только имена переменных и
  сообщения скриптов.
