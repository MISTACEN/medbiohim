# План «сайт без своей статики» (форк со своими данными) — 2026-12-19

Цель владельца: другой человек берёт код с GitHub, ставит свой Supabase — и получает **свои**
данные, а не `public/content/**` автора. Значит рантайм читает только БД/Storage, а статика —
только исходник для первого наполнения (`npm run seed`).

Источник: инвентарь pack-36 (read-only, main @ `8a0bf9a5`).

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
   поправить 2 битых пути. (2–3 ч)
2. **Медиа в бакет:** `mirror_static_content.mjs` расширить на `public/library`, `public/study/img`
   (или `tools/media/sync_to_supabase_storage.mjs`); затем DML с бэкапом, нормализующий пути в
   `questions.media`, `site_content` (`lectures`, `attestations`), `content_collection_items.data`
   (145 chem + 34 physiology + 63 lectures-assets + 237 library); проверка 200 по каждому ключу.
3. **Воркер без статики:** хост из env (`image-fallback.ts`), `03-image.ts`, валидатор
   `srs/07-admin-images.ts:77` (принимать ключ бакета), `src/lib/supabase.ts:7` — обязательный env.
4. **Next-роут медиа без файла:** `src/app/api/media/[...key]/route.ts:25-26` — allowlist из
   `content_collections: study:library-media` (или таблица `library_media`).
5. **Планы:** `GlobalNextSession.tsx:34`, `useTopicPage.ts:131`, `ChemPlan.tsx:54`,
   `app/lectures/[id]/page.tsx:65`, `SubjectStudyPanels.tsx:67-71` → `/subject-plans?slugs=`.
6. **Служебная статика:** удалить `loadTicketBankIndex`; `search/model.ts:155` → `/search`;
   `em-captions`/`bonus-manifest` → админ-API/коллекция; `colloquium/shared.ts:259` → коллекция;
   `substances.json` оставить бандлом.
7. **`npm run seed` для форка:** `tools/seed/run.mjs` + скрипт в `package.json`:
   `import_collections` → `import_mc_tests` → `import_probability_exam` → `seed_attestations`
   (chem + physiology) → планы (`seed_plan_weeks`, `sync_plan_extras`, `sync_organic_plan`) →
   `upload_lectures` → `seed_preparation_guides` → `import_knowledge_db` → медиа → `upload_library`.
   Чего нет: сида `subjects/modules/topics`.
8. **Гейт:** прод-логи → 0 запросов `/content/**`, затем убрать статический fallback
   (`collectionContent.ts:79`, `content-json.ts`, `portalContent.ts`, `knowledge/client.ts`),
   `public/content/**` → `seeds/content/**`, `rg '/content/' src` → 0; обновить этот документ.

## 4. Что уже в БД (не требует шагов)

knowledge (`knowledge_shards`, 41), collections (68), tests/questions (254/9626), plans (6 слагов),
lectures (105), attestations (chem 6 + physiology 5), preparations (52), materials, exams, tickets.

## Ход выполнения (20.12)

- MIGRATE-8 (`pack-37`) — mediaUrl + 10 читателей — влито.
- MIGRATE-9 (`pack-40` + координатор) — `normalize_media_paths.mjs --apply`: 508 объектов (96,3 МБ) в `content-mirror`, БД 622 строки → ключи (questions 561, site_content 45, content_collection_items 16); повторный `--dry` — 0 вне бакета. **После `npm run seed` из `public/content` пути снова станут `/...` → запускать `node tools/media/normalize_media_paths.mjs --apply`.**
- MIGRATE-10/11 — влито; MIGRATE-12 — планы из API влито; MIGRATE-14 — `npm run seed`.
- Осталось: MIGRATE-13 (служебная статика), MIGRATE-15 (убрать fallback, `public/content` → `seeds/`, удалить `fetchStaticPlan`), MIGRATE-16 (хост автора в 10 файлах), MIGRATE-7 (финал).
