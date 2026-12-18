# Перевод локальных данных в Supabase и storage — инвентаризация и план (2026-12-19)

Источник: две read-only инвентаризации (pack-28 клиент, pack-29 сервер/БД), main @ `d6d63e65`.
Живая БД не опрашивалась; числа БД — из снимка `docs/CONTENT-INVENTORY-2026-12-15.md`
(`tests` 254, `questions` 9626, `exam_questions` 1041, `test_questions` 15671,
`content_collections` 68 / 1946 элементов, `histology_lectures` 105, `site_content` 180,
`preparation_guides` 52, `trainer_feed_cards` 241).

## 1. Что локально сейчас

`public/content/**`: **593 файла / 60.73 МБ** — 185 JSON (30.26 МБ), 69 md (2.92),
337 медиа (27.33), 2 sql (0.22).

| раздел | файлов | МБ | статус |
|---|---:|---:|---|
| `portals` (95 json + 115 webp) | 210 | 9.39 | в БД (`tests`/`questions`, `content_collections`), статика — fallback; figures — почти сироты |
| `physiology` (24 json + 34 png + 2 sql) | 60 | 13.15 | 24 json → `content_collections`/`exam_questions`; аттестации физиологии в `site_content` **не засеяны** |
| `chem` (10 json + 125 jpg) | 135 | 13.04 | планы и аттестации в БД; `substances.json` — бандл; 125 jpg — только локально (125 ссылок в `questions.media`) |
| `histology` (7 json) | 7 | 0.80 | в БД (`content_collections`, `preparation_guides` 52) |
| `knowledge` (41 json) | 41 | 14.70 | **только локально**: нет таблицы и API; 40 шардов, 10 112 чанков |
| `lectures` (69 md) | 69 | 2.92 | 57 из 69 в `histology_lectures`; 12 новых не импортированы; слаг химии расходится (`organic_chemistry` vs `chemistry_physical_organic`) |
| `lectures-assets` (63 img) | 63 | 6.02 | только локально (ссылки из `portals/lectures-*.json`) |
| `portals/figures` | 116 | 2.54 | почти нет runtime-ссылок; в манифесте 91 из 116 |
| `chem/substances.json` | 1 | 0.03 | 142 вещества, бандлится в сборку — оставить |
| прочее (`probability`, `study`, root, `knowledge-src`) | 8 | 0.71 | смешанно |

## 2. Что уже читается из API/БД

- планы: `DB_FIRST_PLAN_SLUGS` (`src/lib/subject-plan-static.ts:23-30`) — все 6 слагов → `/subject-plans/:slug` (`site_content:subject_plan:<slug>`), статика fallback;
- `content_collections`: `src/lib/collectionContent.ts:59-81` (API first, static fallback), в БД 68 наборов; импортёр `tools/content/import_collections.mjs`;
- MC-тесты: `loadMcIndex`/`loadMcTest` → `/tests` (254) и `/tests/:id?view=bank`;
- билеты: `/tickets/banks`, `content_collections ticket-bank:*`; экзамены: `/exam-questions`;
- лекции: `/lectures` ← `histology_lectures` + `site_content:lectures`; методички: `/preparations/guides|structures`;
- аттестации: `site_content:attestation:<subject>:<slug>` → `/attestations/:subject/:slug` (химия засеяна; **физиология — нет**).

## 3. Пробелы

1. `knowledge/` — 41 json / 14.70 МБ, нет таблицы и API (клиент `src/lib/knowledge/client.ts` читает статику).
2. Медиа из БД — `chem/images` 125 (12.89 МБ), `physiology/images` 34 (5.88), `lectures-assets` 63 (6.02): относительные `/content/...` в `questions.media`/JSON; копии в Storage `content-mirror` есть, приложение их не использует.
3. `portals/figures` 116 (2.54) — сироты/артефакты.
4. Аттестации физиологии (5 / 0.48) — только в `content_collections`, UI `/attestations` их не видит.
5. Зеркало `static_content:*` — **мёртвый слой**: 185 потенциальных ключей (30.26 МБ jsonb), 0 потребителей в коде (`rg static_content` — только скрипт и тест); манифест отстал на 118 файлов (72 json).
6. Статика без API: `lectures-search-index.json`, `ticket-banks/index.json`, `mc-index.json` (fallback), `em-captions.json`, `bonus-manifest.json`, `substances.json` (бандл), `knowledge-src`.
7. Двойные источники: 12 md-лекций не в БД; слаг химии; физиология 10 json нет в зеркальном манифесте.
8. `trainer_atlas_cards` — только админский маршрут; `lab_templates` — таблица пустая, сида нет.

## 4. План по этапам

1. **API-единственный источник для того, что уже в БД (0 миграций).** включить проверку «нет fallback-запросов `/content/portals/*`, `/content/physiology/*`, `/content/study/*`» по прод-логам → затем удалять статический fallback в `PhysiologyPractice`, `DigestViewer`, `TestsHub`, `StudySection`, `StudyTrainer`; догрузить 12 md-лекций (69 → 105) и свести слаг химии.
2. **Аттестации физиологии:** сид `public/content/physiology/attestations/*.json` → `site_content:attestation:physiology:<slug>` (формат как у химии, `tools/chem/seed_attestations.mjs` расширить `--subject`), проверка `GET /attestations?subject_slug=physiology` → 5; убрать дубли `physiology:attestations:*` из collections.
3. **Знания в БД:** таблица `knowledge_shards(subject, section, shard_no, payload jsonb, sha256, updated_at)` (или `content_collections` `kind='knowledge'`), импортёр `tools/knowledge/build_index.mjs --apply`, маршрут `GET /api/v1/knowledge/...` с кэшем; `src/lib/knowledge/client.ts` → API, статика fallback.
4. **Медиа из БД:** `questions.media` и JSON с `/content/chem/images/...` → публичные URL `content-mirror/content/...` одной миграцией-DML с бэкапом (125 строк), проверив наличие 125 объектов в бакете; затем `physiology/images` (34) и `lectures-assets` (63).
5. **Служебная статика:** `lectures-search-index.json` и `ticket-banks/index.json` → API; `em-captions`/`bonus-manifest` → админский API; `substances.json` оставить бандлом.
6. **Судьба зеркала `static_content`:** (а) убрать запись в `site_content` из `mirror_static_content.mjs` (оставить Storage + манифест, −185 ключей) или (б) сделать реальным fallback-слоем воркера и перезапустить на 593 файла + CI.
7. **Оставить статикой:** `portals/figures` (чистить как сироты), `knowledge-src`, `substances.json`, md-лекции (исходник импорта), `probability/exam-2025.json`, 2 sql.
8. **Финал:** `node tools/content/inventory_content.mjs --live`, обновить `docs/CONTENT-INVENTORY`; критерий — 0 клиентских запросов к `/content/knowledge/*`, `/content/chem/images/*`, `/content/portals/mc-*.json`.

## 5. Что нужно от владельца

- Прод-миграции/DML (этапы 2–4) идут через maintainer-право; сценарии — в `docs/...` и `TASK_QUEUE.json` (`MIGRATE-2…7`).
