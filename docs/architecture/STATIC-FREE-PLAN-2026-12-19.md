# План «сайт без своей статики» (форк со своими данными) — 2026-12-19

Цель владельца: другой человек берёт код с GitHub, ставит свой Supabase — и получает **свои**
данные, а не `public/content/**` автора. Значит рантайм читает только БД/Storage, а статика —
только исходник для первого наполнения (`npm run seed`).

Источник: инвентарь pack-36 (read-only, main @ `8a0bf9a5`).

## Статус на 21.12.2026 (волна 19, main @ `2e8182ef`)

Сверено с `git log`, `node scripts/content-static-gate.mjs`, `docs/MIGRATE-15-STATIC-GATE-2026-12-20.md`, `.agent-system/state/TASK_QUEUE.json`. **MIGRATE-15 W8 / W8b / GATE — DONE, гейт 0 вне allowlist, exit 0.** В `main`: `MIGRATE-15-GATE` `70e14294` (pack-180) — `ALLOWLIST` в `scripts/content-static-gate.mjs` (6 правил → 22 совпадения: 13 тестов-контрактов, 2 комментария-хита, 7 — `workers/api/src/routes/**`), `--self-test`, `gate:content-static` в `package.json:13`; `MIGRATE-15-W8` `bd626b14` (pack-179) — 24 архивных банка `portal_mc_test:chem-archive*` опубликованы; `MIGRATE-15-W8b` `31a043ff` (pack-180/181) — `portalContent.ts` больше не читает статику (`getJson`/`fetchContentJson` удалены, архив — через API). Проверка 21.12: `node scripts/content-static-gate.mjs` → 22 строки `allowed:`, **exit 0**; `--self-test` → OK. Рантайм-читателей `public/content` в `src` — 0. Аудит переноса `MIGRATE-15-FINAL-AUDIT` — DONE `c8b005d1` (pack-172), `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md` (615 файлов / 68 МБ, план 4 шага). **Сам перенос `public/content` → `seeds/content` не начат** (`public/content/` на месте — 615 файлов, каталога `seeds/` нет) + нужен env `NEXT_PUBLIC_MEDIA_BASE_URL` на Vercel. Оговорка: шаг гейта в `.github/workflows/code-check.yml` на 21.12 в файле отсутствует (`git grep -n "content-static" -- .github` → пусто) — добавить отдельным паком (строка `gate:content-static` в `package.json` уже есть).

История (ист.): на 20.12 ночь — MIGRATE-15 W1–W7 DONE, гейт 69 → 68 → 46 → 44 → 23, exit 1 (остаток — 1 архивный fallback `portalContent.ts:354`, 13 тестов-контрактов, 6 ложных маршрутов воркера, 3 комментария); волна 18 — `MIGRATE-15-GATE` (pack-180) allowlist 22/23 и `MIGRATE-15-W8` (pack-179) архивные банки через API, тогда — «вне allowlist 1», exit 1. Все снимки ниже с «exit 1 / гейт 23» — до 21.12.

| Пункт | Статус | Отчёт / доказательство |
|---|---|---|
| §3.1 медиа-контракт (`media-url.ts`) | done | MIGRATE-8, `af3a5d46` (pack-37); MIGRATE-9, `62718bf3` (pack-40); TASK_QUEUE: MIGRATE-8/9 DONE |
| §3.2 медиа в бакет + нормализация | done | MIGRATE-9, `02efbd73`/`62718bf3` (pack-40 + координатор): 508 объектов (96,3 МБ), 622 строки БД → ключи; TASK_QUEUE: MIGRATE-9 DONE. Оговорка: после `npm run seed` из `public/content` повторить `normalize_media_paths.mjs --apply` |
| §3.3 воркер без статики | done | MIGRATE-10, `db820e87` (pack-39); хвост «хост автора» — MIGRATE-16 `f28266c3` (pack-64) и MIGRATE-16b `fb575a2f` (pack-118b), TASK_QUEUE DONE |
| §3.4 Next-роут `/api/media` без файла | done | MIGRATE-11, `c8454f75` (pack-38) |
| §3.5 планы из API | done | MIGRATE-12, `a9aadb61` (pack-41); остаток (мёртвый `fetchStaticPlan`) — W5 `fc933acf` (pack-140) |
| §3.6 служебная статика | done | MIGRATE-13, `4f59560e` (pack-65): `loadTicketBankIndex` удалён, `search/model.ts:154` → `lecture-set:*`; `em-captions`/`bonus-manifest` — MIGRATE-6 B′ `e229c300` (pack-119b) + MIGRATE-6b `5c7c1829` (pack-131): маршрут читает `content_collections` `manifest:*`; `colloquium/shared.ts:259` остаётся бандлом из `src/data` (не коллекция, но и не `/content/`); `chem/substances.json` — W4 `130bdebe` в `src/data` |
| §3.7 `npm run seed` | done | MIGRATE-14, `bf1b60f2` (pack-54), `docs/SEED-FORK.md`; manifest-наборы импортёра — pack-119b; TASK_QUEUE: MIGRATE-14 DONE |
| §3.8 / MIGRATE-15 гейт | done (гейт 0 вне allowlist, exit 0) | `docs/MIGRATE-15-STATIC-GATE-2026-12-20.md` (pack-114b: 69, exit 1 — ист.; §5–§6 — волны и 23 остатка) → W5 `fc933acf` 69→68; W6 `6a348703` 68→46; У-173 `2bc5e4db` → 44; W7 `02dfa6d0` (pack-162) 44→23; **21.12:** GATE `70e14294` (allowlist 6 правил → 22 совпадения, `--self-test`, `gate:content-static`) + W8 `bd626b14` (24 архивных банка опубликованы) + W8b `31a043ff` (`portalContent.ts` без статики) → `node scripts/content-static-gate.mjs` → 22 `allowed:`, вне allowlist 0, **exit 0** |
| — W1 `loadCollection` без fallback + SystemHealth | done | `582f2e8f` (pack-138/147): `loadCollection` бросает ошибку вместо статического fallback, `SystemHealth` probe через `/api/v1/admin/content/em-captions`; тест `src/lib/__tests__/collection-content.test.ts`; physiology-мок `917f5956` |
| — W1A админ-манифесты (`em-captions`, `bonus-manifest`) | done | `2bc5e4db` (У-173) + `7e7b9f03` (pack-146): `BonusImportPreview`/`EmCaptionsBulk`/`SystemHealth` без статики, тесты на `adminContentManifest`; admin 100/100, гейт `components/admin` 0 |
| — W2 legacy MC (`getJson`) | done | `6ac67788` (pack-144): `loadMcIndex`/`loadMcTest` — только API для банков каталога; статика только архивным банкам (`portalContent.ts:354`, см. §6 MIGRATE-15); `portal-mc-content` + portal-content 11/11 |
| — W3 индекс знаний (API тьютора) | done | `6e1a1158` (pack-141): `knowledge/client.ts` только API (`/knowledge/manifest\|shard`), гостю — пусто; тесты 41/41, гейт knowledge 0; маршрут `/api/v1/knowledge/*` уже был зарегистрирован — `workers/api/src/index.ts` не менялся |
| — W4 `chem/substances.json` → `src/data` | done | `130bdebe` (pack-139): `src/data/chem-substances.json` (142 записи), `public/content/chem/substances.json` удалён, chemistry 127/127 |
| — W5 удалить `fetchStaticPlan` | done | `fc933acf` (pack-140): гейт 69→68; `SUBJECT_STATIC_PLANS`/`DB_FIRST_PLAN_SLUGS` в `src/lib/subject-plan-static.ts` оставлены |
| — W6 тесты и контракты | done | `6a348703` (pack-147): 11 тест-файлов на API-моки; гейт 68→46; остаток — 13 тестов-контрактов (media-url, explanation-media, portal-mc-content), см. §6 MIGRATE-15 |
| — W7 `loadCollection(key, options)` без `_fallbackUrl` | done | `02dfa6d0` (pack-162): `_fallbackUrl` удалён, 12 файлов вызывающих очищены от `/content/**`; гейт 44→23; 1875/1875, tsc 0 |
| — Финал: 0 проходов, `public/content` → `seeds/`, CI-строка гейта | гейт done (0, exit 0, 21.12); перенос впереди | **21.12:** `MIGRATE-15-GATE` `70e14294` — `ALLOWLIST` (22 совпадения) + `--self-test` + `gate:content-static` в `package.json:13`; `MIGRATE-15-W8` `bd626b14` — 24 архивных банка `portal_mc_test:chem-archive*` опубликованы; `MIGRATE-15-W8b` `31a043ff` — `portalContent.ts` без статики; `node scripts/content-static-gate.mjs` → exit 0. Осталось: перенос `public/content` → `seeds/content` (аудит — `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md`, `c8b005d1`, pack-172), env `NEXT_PUBLIC_MEDIA_BASE_URL`, шаг гейта в `.github/workflows/code-check.yml` (в файле на 21.12 отсутствует). `public/content/` на месте (615 файлов), `seeds/` нет |

## 1. Что рантайм читает из статики сейчас

- **31 литерал `/content/` в 15 файлах `src`** — из них 19 уже API-first (`loadCollection`:
  `src/lib/collectionContent.ts:59-81` → `/api/v1/content-collections/:key`, статика — fallback).
- **Статика без API-обёртки (14 позиций):** планы (4 места читают `fetchStaticPlan`),
  `lectures-search-index.json`, `em-captions.json`, `bonus-manifest.json`, `ticket-banks/index.json`
  (мёртвая `loadTicketBankIndex`), `mc-index.json` (fallback), `library-media.json` читается с диска
  серверным Next-роутом `src/app/api/media/[...key]/route.ts:25`, `src/data/**` (15 файлов,
  `physiology-colloquium.json` 245 КБ вшит в бандл воркера — `workers/api/.../colloquium/shared.ts:259`).
- **Воркер:** `trainers/image-fallback.ts:16-20,60-80` — хост зашит `medbiohim.vercel.app`;
  `03-image.ts:97-105` — 302 на `/library/...`; `src/lib/supabase.ts:7` — дефолт проекта автора.
- **Медиа:** `QuestionMedia.tsx:31` (`questions.media[].url` = `/content/...`),
  `portalContent.ts:286`→`LegacyMCTests.tsx:202`, `Electronograms.tsx:45-47`,
  `StudyTrainer.tsx:28`, `library.ts:21-28`, `colloquium-links.ts:32-56`, `LectureRenderer.tsx`,
  `ArchiveLectures.tsx:172`, 2 битых пути в `src/data/embryology-self-work.json:1834,1917`.

## 2. Медиа-контракт (без ломки данных)

- Значение остаётся строкой; **формат — ключ объекта в публичном бакете** без ведущего `/` и без хоста:
  `content/chem/images/q-17.webp`, `library/lectures/...`. Старое `/content/x` = тот же ключ `x`.
- Env: `NEXT_PUBLIC_MEDIA_BASE_URL` (клиент) и `MEDIA_BASE_URL` (воркер/сервер) =
  `https://<project>.supabase.co/storage/v1/object/public/content-mirror`; пусто → `"/" + key`
  (текущее поведение; форк без env ничего не ломает).
- Хелпер `src/lib/media-url.ts`: `mediaUrl(value)` — `http(s)/data/blob` как есть; иначе
  `base ? base + "/" + key : "/" + key`.

## 3. План (8 шагов)

1. **Медиа-контракт:** `src/lib/media-url.ts` + тест; применить в перечисленных читателях;
   поправить 2 битых пути. (2–3 ч) — **20.12 вечера: done** (MIGRATE-8, pack-37).
2. **Медиа в бакет:** `mirror_static_content.mjs` расширить на `public/library`, `public/study/img`
   (или `tools/media/sync_to_supabase_storage.mjs`); затем DML с бэкапом, нормализующий пути в
   `questions.media`, `site_content` (`lectures`, `attestations`), `content_collection_items.data`
   (145 chem + 34 physiology + 63 lectures-assets + 237 library); проверка 200 по каждому ключу.
   — **20.12 вечера: done** (MIGRATE-9, pack-40 + координатор).
3. **Воркер без статики:** хост из env (`image-fallback.ts`), `03-image.ts`, валидатор
   `srs/07-admin-images.ts:77` (принимать ключ бакета), `src/lib/supabase.ts:7` — обязательный env.
   — **20.12 вечера: done** (MIGRATE-10, pack-39; хвост хоста автора — MIGRATE-16/16b закрыты).
4. **Next-роут медиа без файла:** `src/app/api/media/[...key]/route.ts:25-26` — allowlist из
   `content_collections: study:library-media` (или таблица `library_media`).
   — **20.12 вечера: done** (MIGRATE-11, pack-38).
5. **Планы:** `GlobalNextSession.tsx:34`, `useTopicPage.ts:131`, `ChemPlan.tsx:54`,
   `app/lectures/[id]/page.tsx:65`, `SubjectStudyPanels.tsx:67-71` → `/subject-plans?slugs=`.
   — **20.12 вечера: done** (MIGRATE-12, pack-41; мёртвый `fetchStaticPlan` снят W5, pack-140).
6. **Служебная статика:** удалить `loadTicketBankIndex`; `search/model.ts:155` → `/search`;
   `em-captions`/`bonus-manifest` → админ-API/коллекция; `colloquium/shared.ts:259` → коллекция;
   `substances.json` оставить бандлом.
   — **20.12 вечера: done** (MIGRATE-13, pack-65; манифесты — MIGRATE-6/6b, `manifest:*` в `content_collections`; `substances.json` — W4 в `src/data`, pack-139; `colloquium/shared.ts:259` остался бандлом из `src/data`, не коллекция).
7. **`npm run seed` для форка:** `tools/seed/run.mjs` + скрипт в `package.json`:
   `import_collections` → `import_mc_tests` → `import_probability_exam` → `seed_attestations`
   (chem + physiology) → планы (`seed_plan_weeks`, `sync_plan_extras`, `sync_organic_plan`) →
   `upload_lectures` → `seed_preparation_guides` → `import_knowledge_db` → медиа → `upload_library`.
   Чего нет: сида `subjects/modules/topics`.
   — **20.12 вечера: done** (MIGRATE-14, pack-54; `docs/SEED-FORK.md`).
8. **Гейт:** прод-логи → 0 запросов `/content/**`, затем убрать статический fallback
   (`collectionContent.ts:79`, `content-json.ts`, `portalContent.ts`, `knowledge/client.ts`),
   `public/content/**` → `seeds/content/**`, `rg '/content/' src` → 0; обновить этот документ.
   — **20.12 вечера: в работе** (снимок 13:15); **20.12 ночь: W1–W7 done, гейт 23 (ист.)**
   (`portalContent.ts:354` — архивный fallback; 13 тестов-контрактов; 6 ложных маршрутов
   воркера; 3 комментария — см. `MIGRATE-15-STATIC-GATE` §6); волна 18: `MIGRATE-15-GATE`
   (pack-180) — allowlist/`gate:content-static`, `MIGRATE-15-W8` (pack-179) — архивные
   банки через API; **21.12: W8/W8b/GATE done — гейт exit 0 (вне allowlist 0), `--self-test` OK**;
   перенос `public/content` → `seeds/content` не начат (остаётся он + env `NEXT_PUBLIC_MEDIA_BASE_URL`
   + шаг гейта в `.github/workflows/code-check.yml`, которого в файле на 21.12 нет).

## 4. Что уже в БД (не требует шагов)

knowledge (`knowledge_shards`, 41), collections (68), tests/questions (254/9626), plans (6 слагов),
lectures (105), attestations (chem 6 + physiology 5), preparations (52), materials, exams, tickets.

## Ход выполнения (20.12)

- MIGRATE-8 (`pack-37`) — mediaUrl + 10 читателей — влито.
- MIGRATE-9 (`pack-40` + координатор) — `normalize_media_paths.mjs --apply`: 508 объектов (96,3 МБ) в `content-mirror`, БД 622 строки → ключи (questions 561, site_content 45, content_collection_items 16); повторный `--dry` — 0 вне бакета. **После `npm run seed` из `public/content` пути снова станут `/...` → запускать `node tools/media/normalize_media_paths.mjs --apply`.**
- MIGRATE-10/11 — влито; MIGRATE-12 — планы из API влито; MIGRATE-14 — `npm run seed`.
- Осталось: MIGRATE-13 (служебная статика), MIGRATE-15 (убрать fallback, `public/content` → `seeds/`, удалить `fetchStaticPlan`), MIGRATE-16 (хост автора в 10 файлах), MIGRATE-7 (финал). — **на 20.12 вечера: MIGRATE-13, MIGRATE-16/16b и MIGRATE-7 закрыты; остаётся MIGRATE-15** (см. статус-блок в начале файла).
- 20.12 вечера: MIGRATE-6 B′ `e229c300` (pack-119b) + MIGRATE-6b `5c7c1829` (pack-131) — манифесты админки из `content_collections` (`manifest:*`), зеркало `static_content:*` не пишет; MIGRATE-13 `4f59560e`, MIGRATE-16 `f28266c3`, MIGRATE-16b `fb575a2f`, MIGRATE-7 `99c05901` — закрыты; MIGRATE-15: W4 `130bdebe` (pack-139) и W5 `fc933acf` (pack-140) — done, W1/W1A/W2/W6 — правки в рабочем дереве (не закоммичено), W3 — в работе без правок в дереве; гейт 69 → 68 (W5) → 46 в рабочем дереве (13:14, тесты W6 правятся).
- 20.12 ночь (волны 15–17): MIGRATE-15 W1 `582f2e8f`, W1A `2bc5e4db`/`7e7b9f03`, W2 `6ac67788`, W3 `6e1a1158`, W6 `6a348703`, W7 `02dfa6d0` (pack-162) — все в `main`; гейт 69 → 68 (W5) → 46 (W6) → 44 (У-173: 3 админ-литерала) → **23** (W7); проверено `node scripts/content-static-gate.mjs --dry` — 23 строки, exit 1 (ист.). Осталось: финал — 1 архивный fallback (`portalContent.ts:354`), 3 комментария, исключение 6 маршрутов воркера из счёта гейта, затем `public/content` → `seeds/` и CI-строка. Карта — `MIGRATE-15-STATIC-GATE` §5–§6.
- 20.12 ночь, волна 18: `MIGRATE-15-FINAL-AUDIT` `c8b005d1` (pack-172) — `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md` (615 файлов / 68 МБ в `public/content`, 1 рантайм-читатель, 194 ссылки в tools/scripts/test, план 4 шага); `MIGRATE-15-GATE` (pack-180, рабочее дерево) — allowlist 22/23, `gate:content-static`; `MIGRATE-15-W8` (pack-179, в работе) — архивные банки `mc-chem-archive-*` через API.
- 21.12 (волна 19, `main` @ `2e8182ef`): `MIGRATE-15-GATE` `70e14294` (pack-180) — allowlist в гейте (6 правил → 22 совпадения), `--self-test`, `gate:content-static` в `package.json:13`; `MIGRATE-15-W8` `bd626b14` (pack-179) — 24 архивных банка `portal_mc_test:chem-archive*` опубликованы; `MIGRATE-15-W8b` `31a043ff` (pack-180/181) — `portalContent.ts` без статики (`getJson`/`fetchContentJson` удалены), `loadMcIndex` без архивных банков → `node scripts/content-static-gate.mjs` → 22 `allowed:`, вне allowlist 0, **exit 0**; `--self-test` OK. Осталось: перенос `public/content` → `seeds/content`, env `NEXT_PUBLIC_MEDIA_BASE_URL`, шаг гейта в `.github/workflows/code-check.yml` (в файле на 21.12 отсутствует).
