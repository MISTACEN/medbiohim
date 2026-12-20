# План «сайт без своей статики» (форк со своими данными) — 2026-12-19

Цель владельца: другой человек берёт код с GitHub, ставит свой Supabase — и получает **свои**
данные, а не `public/content/**` автора. Значит рантайм читает только БД/Storage, а статика —
только исходник для первого наполнения (`npm run seed`).

Источник: инвентарь pack-36 (read-only, main @ `8a0bf9a5`).

## Статус на 20.12 вечера (снимок 13:15 RTZ, main @ `5bb8b9c1`)

Сверено с `git log`, `docs/MIGRATE-15-STATIC-GATE-2026-12-20.md`, `docs/MIGRATE-6-STATIC-CONTENT-2026-12-20.md`, `.agent-system/state/TASK_QUEUE.json`. Параллельно идут паки волн 14–15: правки W1/W1A/W2/W6 лежат в рабочем дереве **незакоммиченными**, поэтому счёт гейта ещё уменьшается (на 13:14 — 46 проходов).

| Пункт | Статус | Отчёт / доказательство |
|---|---|---|
| §3.1 медиа-контракт (`media-url.ts`) | done | MIGRATE-8, `af3a5d46` (pack-37); MIGRATE-9, `62718bf3` (pack-40); TASK_QUEUE: MIGRATE-8/9 DONE |
| §3.2 медиа в бакет + нормализация | done | MIGRATE-9, `02efbd73`/`62718bf3` (pack-40 + координатор): 508 объектов (96,3 МБ), 622 строки БД → ключи; TASK_QUEUE: MIGRATE-9 DONE. Оговорка: после `npm run seed` из `public/content` повторить `normalize_media_paths.mjs --apply` |
| §3.3 воркер без статики | done | MIGRATE-10, `db820e87` (pack-39); хвост «хост автора» — MIGRATE-16 `f28266c3` (pack-64) и MIGRATE-16b `fb575a2f` (pack-118b), TASK_QUEUE DONE |
| §3.4 Next-роут `/api/media` без файла | done | MIGRATE-11, `c8454f75` (pack-38) |
| §3.5 планы из API | done | MIGRATE-12, `a9aadb61` (pack-41); остаток (мёртвый `fetchStaticPlan`) — W5 `fc933acf` (pack-140) |
| §3.6 служебная статика | done | MIGRATE-13, `4f59560e` (pack-65): `loadTicketBankIndex` удалён, `search/model.ts:154` → `lecture-set:*`; `em-captions`/`bonus-manifest` — MIGRATE-6 B′ `e229c300` (pack-119b) + MIGRATE-6b `5c7c1829` (pack-131): маршрут читает `content_collections` `manifest:*`; `colloquium/shared.ts:259` остаётся бандлом из `src/data` (не коллекция, но и не `/content/`); `chem/substances.json` — W4 `130bdebe` в `src/data` |
| §3.7 `npm run seed` | done | MIGRATE-14, `bf1b60f2` (pack-54), `docs/SEED-FORK.md`; manifest-наборы импортёра — pack-119b; TASK_QUEUE: MIGRATE-14 DONE |
| §3.8 / MIGRATE-15 гейт | в работе | `docs/MIGRATE-15-STATIC-GATE-2026-12-20.md` (pack-114b: 69 проходов, exit 1) → W5 `fc933acf`: 69→68; в рабочем дереве на 13:14 — 46 |
| — W1 `loadCollection` без fallback + SystemHealth | code развёрнут | `src/lib/collectionContent.ts`, `src/components/admin/SystemHealth.tsx` (правки в рабочем дереве, pack-138), новый `src/lib/__tests__/collection-content.test.ts`; в HEAD `collectionContent.ts:79` ещё `fetchContentJson` |
| — W1A админ-манифесты (`em-captions`, `bonus-manifest`) | code развёрнут | `src/components/admin/BonusImportPreview.tsx` — статика убрана (рабочее дерево); `src/components/admin/EmCaptionsBulk.tsx:36` ещё `fetch("/content/em-captions.json")` (pack-146, в работе) |
| — W2 legacy MC (`getJson`) | code развёрнут | `src/lib/portalContent.ts`: ветка `mc-index` из статики убрана (`:275`, комментарий MIGRATE-15 Wave 2), `mc-<id>` пока статический fallback `:354`; новый `src/lib/__tests__/portal-mc-content.test.ts` (pack-144) |
| — W3 индекс знаний (API тьютора) | в работе | правок в дереве нет: `src/lib/knowledge/client.ts:22-23` всё ещё `/content/knowledge/`, маршрута воркера нет (pack-141); при реализации нужна +1 строка регистрации в `workers/api/src/index.ts` (чужой файл) |
| — W4 `chem/substances.json` → `src/data` | done | `130bdebe` (pack-139): `src/data/chem-substances.json` (142 записи), `public/content/chem/substances.json` удалён, chemistry 127/127 |
| — W5 удалить `fetchStaticPlan` | done | `fc933acf` (pack-140): гейт 69→68; `SUBJECT_STATIC_PLANS`/`DB_FIRST_PLAN_SLUGS` в `src/lib/subject-plan-static.ts` оставлены |
| — W6 тесты и контракты | в работе | правки тестов в рабочем дереве (`ArchiveLectures.test.tsx`, `content-load-message.test.tsx`, `knowledge/__tests__/*` и др., pack-147), не закоммичено |
| — Финал: `public/content` → `seeds/`, CI-строка гейта | не начат | `public/content/` на месте, каталога `seeds/` нет, в `package.json` строки гейта нет |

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
   — **20.12 вечера: в работе**: W4/W5 done; W1/W1A/W2/W6 — правки в рабочем дереве (не закоммичено); W3 — в работе без правок в дереве; финал (`public/content` → `seeds/`, CI-строка) не начат.

## 4. Что уже в БД (не требует шагов)

knowledge (`knowledge_shards`, 41), collections (68), tests/questions (254/9626), plans (6 слагов),
lectures (105), attestations (chem 6 + physiology 5), preparations (52), materials, exams, tickets.

## Ход выполнения (20.12)

- MIGRATE-8 (`pack-37`) — mediaUrl + 10 читателей — влито.
- MIGRATE-9 (`pack-40` + координатор) — `normalize_media_paths.mjs --apply`: 508 объектов (96,3 МБ) в `content-mirror`, БД 622 строки → ключи (questions 561, site_content 45, content_collection_items 16); повторный `--dry` — 0 вне бакета. **После `npm run seed` из `public/content` пути снова станут `/...` → запускать `node tools/media/normalize_media_paths.mjs --apply`.**
- MIGRATE-10/11 — влито; MIGRATE-12 — планы из API влито; MIGRATE-14 — `npm run seed`.
- Осталось: MIGRATE-13 (служебная статика), MIGRATE-15 (убрать fallback, `public/content` → `seeds/`, удалить `fetchStaticPlan`), MIGRATE-16 (хост автора в 10 файлах), MIGRATE-7 (финал). — **на 20.12 вечера: MIGRATE-13, MIGRATE-16/16b и MIGRATE-7 закрыты; остаётся MIGRATE-15** (см. статус-блок в начале файла).
- 20.12 вечера: MIGRATE-6 B′ `e229c300` (pack-119b) + MIGRATE-6b `5c7c1829` (pack-131) — манифесты админки из `content_collections` (`manifest:*`), зеркало `static_content:*` не пишет; MIGRATE-13 `4f59560e`, MIGRATE-16 `f28266c3`, MIGRATE-16b `fb575a2f`, MIGRATE-7 `99c05901` — закрыты; MIGRATE-15: W4 `130bdebe` (pack-139) и W5 `fc933acf` (pack-140) — done, W1/W1A/W2/W6 — правки в рабочем дереве (не закоммичено), W3 — в работе без правок в дереве; гейт 69 → 68 (W5) → 46 в рабочем дереве (13:14, тесты W6 правятся).
