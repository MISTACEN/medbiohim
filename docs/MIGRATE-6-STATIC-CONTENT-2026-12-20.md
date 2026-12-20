# MIGRATE-6 — судьба зеркала `site_content: static_content:*` — вариант B′ (2026-12-20)

Волна 13, pack-119b. Репозиторий: `main @ 68c7b9f5`. Прод-БД открывалась **только на SELECT**,
миграция-черновик не применялась.

## 1. Что было (SELECT по прод-БД, 2026-12-20)

| Метрика | Значение |
|---|---|
| `site_content` всего строк | 181 |
| `static_content:*` | **135** |
| прочие ключи (`subject_plan:*`, `attestation:*`, `lectures`, `cloze*`, `slides*`, `explain*`, `breakdown*`, …) | 46 |
| `sum(octet_length(payload::text))` по `static_content:*` | 12 738 187 байт (~12.1 МБ JSON-текста) |
| `sum(pg_column_size(payload))` по `static_content:*` | 3 817 111 байт (~3.6 МБ на диске) |
| `min/updated_at … max/updated_at` | 2026-11-30T07:03:06Z … 2026-12-19T13:57:22Z |

Инвентарь 19.12 (`docs/architecture/MIGRATION-CONTENT-TO-DB-2026-12-19.md`) говорил про 185
потенциальных ключей / 30.26 МБ — это оценка по файлам, в БД реально легло 135 ключей
(зеркало отставало от `public/content`: 186 JSON в репозитории).

Топ-5 по размеру: `portals/lectures-chem-organic` 500 659 Б, `physiology/krov-endokrin` 257 443,
`physiology/pishchevarenie-obmen` 241 676, `physiology/serdce-sosudistaya` 203 447,
`portals/ticket-banks/inorganic_chemistry` 182 958 (байт `payload::text`).

## 2. Кто читает (rg по `src`, `workers/api/src`, `integrations`)

`rg -n "static_content" src workers/api/src integrations` → **один** потребитель:

- `workers/api/src/routes/admin-content-extras.ts:43,45` — только два ключа:
  `GET /admin/content/em-captions` → `static_content:em-captions`,
  `GET /admin/content/bonus-manifest` → `static_content:bonus-manifest`.
- Остальные **133** ключа — 0 читателей (мёртвый слой; плюс тест
  `workers/api/test/admin-content-extras.test.js` и `test/content-mirror-key.test.mjs`).

Раскладка 135 ключей по происхождению: 48 уже были в `content_collections`; 79 `portals/mc-*.json`
идут через `import_mc_tests` (tests/questions); 4 `chem/plan-*.json` — через `seed_plan_weeks` /
`sync_plan_extras`; 2 манифеста админки (`em-captions`, `bonus-manifest`) — теперь
`content_collections` (`manifest:*`, см. §3); 2 служебных индекса (`lectures-search-index`,
`portals/ticket-banks/index`, 0 читателей) — MIGRATE-13.

## 3. Что сделано (B′)

1. **`tools/content/mirror_static_content.mjs`** — запись `site_content: static_content:*`
   выключена по умолчанию (флаг `--legacy-site-content` оставлен для сверки/бэкапа).
   По умолчанию зеркало делает только Storage (`content-mirror`) + манифест и **не подключается
   к БД** (`pg.Client` создаётся только под флагом). Обновлены шапка, лог, `note` манифеста.
   `contentKey` оставлен экспортом (тест `test/content-mirror-key.test.mjs` зелёный).
2. **`tools/content/import_collections.mjs`** — содержимое двух живых манифестов переложено
   в seed-импортёр (формат — `content_collections`, как у остальных наборов):
   `public/content/em-captions.json` → `manifest:em-captions` (`kind='manifest'`),
   `public/content/bonus-manifest.json` → `manifest:bonus-manifest`; каждый пишется **одним
   документом = один элемент** (`files[]+matching[]` / `preparations[]` не разбираются).
   Dry-run: `наборов 70, элементов 1948` (+2 набора × 1 элемент к прежним 68 / 1946).
   Запись в БД не выполнялась (dry-run по умолчанию).
3. **`database/migrations/20261220draft_static_content_cleanup.sql`** — черновик очистки:
   `begin;` → preflight-счётчики (total / static / other / байты / наличие 2 манифест-ключей,
   топ-5) → `delete from public.site_content where key like 'static_content:%';` →
   postflight (ожидается static_rows 0, other_rows 46) → `rollback;`. **Не применять** до
   переключения админ-маршрута (см. §4).
4. **`tools/seed/run.mjs`** — строки `expect` шагов `import_collections` (добавлены manifest-наборы)
   и `mirror_static_content` (без `static_content:*`).
5. **`docs/SEED-FORK.md`** — шаг 14 и раздел «Чего нет / особенности» про зеркало обновлены.
6. Этот отчёт.

## 4. Осталось (вне файлов пака / до применения SQL)

1. **`workers/api/src/routes/admin-content-extras.ts:43,45`** перевести с `site_content
   static_content:*` на `content_collections` (`manifest:em-captions` / `manifest:bonus-manifest`,
   один элемент-документ) + поправить `workers/api/test/admin-content-extras.test.js`
   (фикстуры/чтения) и текст подсказки `MIRROR_HINT`. До этого 2 ключа удалять нельзя.
2. Прогнать `node tools/content/import_collections.mjs --apply` (или `npm run seed`) — создать
   строки `manifest:*` в `content_collections`.
3. Применить `20261220draft_static_content_cleanup.sql` после ревью (заменить `rollback;`
   на `commit;` при совпадении preflight/postflight).
4. MIGRATE-13: служебные индексы `lectures-search-index.json`, `portals/ticket-banks/index.json`
   (0 читателей) — отдельным паком.
5. MIGRATE-15: перенос `public/content/**` → `seeds/content/**`; тогда же поправить пути
   источников в `tools/content/import_collections.mjs` и других сид-скриптах
   (сейчас сид читает `public/content/**`; отдельных JSON-файлов в `seeds/` пока нет —
   перенос делать одним паком с правкой путей).

## 5. Проверки (что реально прогнано)

- `node --check tools/content/mirror_static_content.mjs` → OK
- `node --check tools/content/import_collections.mjs` → OK
- `node --test test/content-mirror-key.test.mjs` → pass 3 / fail 0
- `node tools/content/mirror_static_content.mjs --dry` → по `public/content` (615 файлов, 186 json):
  `site_content: json 186, не пишем (MIGRATE-6/B′; флаг --legacy-site-content отключён)`,
  БД не подключалась
- `node tools/content/import_collections.mjs` (dry) → `DRY-RUN: наборов 70, элементов 1948`,
  `manifest:bonus-manifest [manifest] items=1`, `manifest:em-captions [manifest] items=1`
- SELECT по прод-БД (node + pg, DB_URL из `.env.local`, только чтение) — числа §1.
