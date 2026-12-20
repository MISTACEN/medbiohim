# MIGRATE-15 FINAL-АУДИТ — инвентарь переноса `public/content` → `seeds/content`

Дата: 2026-12-20. Пак: pack-172 (волна 18). Режим: **только чтение** (фаза аудита).

**Выполнено 21.12.2026 (волна 19, main @ `2e8182ef`): W8 / W8b / GATE закрыты; рантайм-читателей `public/content` — 0; дальше перенос.** `MIGRATE-15-W8` `bd626b14` (pack-179) — 24 архивных банка `portal_mc_test:chem-archive*` опубликованы (миграция `20261220draft_chem_archive_publish.sql` применена); `MIGRATE-15-GATE` `70e14294` (pack-180) — `ALLOWLIST` в `scripts/content-static-gate.mjs` (6 правил → 22 совпадения), `--self-test`, `gate:content-static` в `package.json:13`; `MIGRATE-15-W8b` `31a043ff` (pack-180/181) — `src/lib/portalContent.ts` больше не читает статику (`getJson`/`fetchContentJson` удалены, `loadMcTest` бросает «Тест не найден», `loadMcIndex` не показывает архивные банки). Проверка 21.12: `node scripts/content-static-gate.mjs` → 22 строки `allowed:`, вне allowlist 0, **exit 0**; `--self-test` → OK. Следующий шаг — перенос `public/content` → `seeds/content` (§5) + env `NEXT_PUBLIC_MEDIA_BASE_URL`; каталог `public/content` на месте (615 файлов), `seeds/` нет. Ниже — аудит на 20.12 (числа «23 / exit 1» — исторические).

HEAD: `5b5e401594d2d135d40bcb269003cda784d55e07` (`main`). На старте пака рабочее дерево было чистым; к концу аудита другие дети положили в него свои незакоммиченные правки (`M docs/ADMIN-DESTRUCTIVE-GUARD-2026-12-20.md`, `?? database/migrations/20261220draft_exam_answers_batch4.sql`, затем `M data/chemistry/part1-collection-2026-11.json`, `?? docs/CHEM-KEY-SHIFT-2026-12-20.md`, `?? database/migrations/20261220draft_chem_*`). Это чужие правки — не трогал. Изменён только этот новый файл.

Доказательства:
- `git rev-parse HEAD` → `5b5e401594d2d135d40bcb269003cda784d55e07`, `git branch --show-current` → `main`.
- `node scripts/content-static-gate.mjs` → 23 строки `file:line`, **exit 1**.
- `rg -n "public/content" src | wc -l` → **30**.
- `ls -d seeds` → `ls: cannot access 'seeds': No such file or directory`.
- `rg -n "seeds/content" --glob '!node_modules' .` → только 2 строки в docs (`STATIC-FREE-PLAN-2026-12-19.md:88`, `MIGRATE-6-STATIC-CONTENT-2026-12-20.md:77`), кода нет.
- Базовая линия тестов до переноса зелёная: `node --test test/content-mirror-key.test.mjs test/lecture-format-doc.test.mjs test/physiology-content.test.mjs test/lectures-content.test.mjs test/histology-content.test.mjs test/portal-content.test.mjs test/chem-source-coverage.test.mjs` → `tests 71 / pass 71 / fail 0`; `npx vitest run` по 7 файлам, читающим `public/content` → `Test Files 7 passed (7) / Tests 29 passed (29)`.

---

## 1. Инвентарь `public/content/**`

`git ls-files public/content | wc -l` = **615** (неотслеживаемых нет: `git status --porcelain public/content` пуст — весь каталог в git).
`du -sb public/content` = **69 271 955 байт** (≈ 66,1 МиБ; `du -sh` → 68M).

| Подкаталог / файл | Файлов | Байт |
|---|---:|---:|
| `chem/` | 158 | 20 487 897 |
| `knowledge/` | 42 | 15 150 991 |
| `physiology/` | 60 | 13 148 693 |
| `portals/` | 207 | 9 517 524 |
| `lectures-assets/` | 63 | 6 015 911 |
| `lectures/` | 69 | 2 920 737 |
| `histology/` | 8 | 1 315 974 |
| `knowledge-src/` | 1 | 594 615 |
| `probability/` | 1 | 16 042 |
| `study/` | 2 | 14 455 |
| `bonus-manifest.json` | 1 | 35 122 |
| `em-captions.json` | 1 | 23 817 |
| `lectures-search-index.json` | 1 | 25 588 |
| `library-media.json` | 1 | 4 589 |
| **Итого** | **615** | **69 271 955** |

По расширениям: json 186, jpg 140, webp 112, png 89, md 69, jpeg 17, sql 2.

Что **остаётся в `public/`** (в перенос не входит): `public/library` 133M, `public/study` 2,5M (`study/img`), `public/downloads` 20K, `public/lab-game` 104K, `public/screenshots` 456K, `public/vendor` 700K, `public/sw.js`, `public/offline.html`, иконки. Они остаются раздаваться Next/Vercel статикой.

Как раздаётся `/content/**` сейчас: отдельного Next-роута/rewrite нет (`rg -n "/content" next.config.ts src/lib/navigation-map.ts public/sw.js public/offline.html` → 0; `next.config.ts` headers — только security для `/(.*)`). `/content/**` отдаётся исключительно как файлы из `public/`. Проверено на прод-домене: `curl -I https://medbiohim.layero.app/content/em-captions.json` → **200**, `/content/portals/mc-chem-archive-l1.json` → **200**, `/content/physiology/images/cns-eeg.png` → **200**. После `git mv` эти URL станут 404 — это и есть цель гейта.

---

## 2. Кто читает `public/content`

### 2.1 `src` (рантайм) — `rg -n "public/content" src | wc -l` = **30** (25 файлов; ещё 4 файла используют `path.join(..., "public", "content", ...)` → всего 28 файлов)

| Категория в `src` | Файлов | Что именно |
|---|---:|---|
| Реальный сетевой запрос к статике в рантайме | **1** | `src/lib/portalContent.ts:354` — `getJson<PortalMcTest>(\`/content/portals/mc-${id}.json\`)` (fallback для архивных банков `chem-archive-*`). Пинит тест `portal-mc-content.test.ts:104,127`. |
| Импорты/чтение файлов на сервере/сборке | **0** | `rg -n 'from ["'"'"'][^"'"'"']*public/' src` → 0; `fs.readFileSync/readdirSync` + `public/content` в `src` — только тесты (3 файла). `ruNames.ts`/`substanceIndex.ts` уже не импортируют `public/content` (W4 перенёс `substances.json` в `src/data`). |
| Строка UI-сообщения с путём | 1 | `src/lib/chemistry/attestation-drafts.ts:85` — текст ошибки `target_file: ожидается public/content/chem/attestations/kr-2|3|4.json` + regex `^public\/content\/...` (строка 85); пинят тест `attestation-drafts.test.ts:21-23`, черновики `data/chemistry/drafts/*.json`. |
| Комментарии/JSDoc | ~14 строк | `explanation-media.ts:37`, `media-url.ts:7`, `collectionContent.ts:3`, `content-json.ts:2`, `histology-weekly.ts:4,7`, `portalContent.ts:2`, `physiologyContent.ts:2`, `topic-tests.ts:9`, `lectures/submodules.ts:11`, `knowledge/{client,index,types}.ts`, `api/media/[...key]/route.ts:12`, `EmCaptionsBulk.tsx:9`, `DigestViewer.tsx:6`, `ChemPlan.tsx:24`, `GlobalNextSession.tsx:22`, `SubjectStudyPanels.tsx:109`, `lesson/[n]/page.tsx:23`, `HistologyWeeklyTests.tsx:7`. |
| Тесты, **реально читающие файлы** через `fs` | 8 | `components/histology-weekly/__tests__/histology-weekly.test.tsx:126`, `components/portals/__tests__/ArchiveLectures.test.tsx:14`, `ArchiveLecturesMerge.test.tsx:21`, `lib/knowledge/__tests__/real-index.test.ts:18`, `lib/knowledge/__tests__/fixtures.ts:31`, `lib/__tests__/chemPlanLinks.test.ts:11`, `components/physiology/__tests__/practice-flow.test.tsx:15`, `components/physiology/__tests__/lesson-tests-resolve.test.tsx:15`. |

Вывод: **рантайм-зависимость от каталога ровно одна** — `src/lib/portalContent.ts:354`. Всё остальное в `src` — тесты/комментарии/строка валидатора.

### 2.2 `tools` / `scripts` / `test` / `workers` (инструменты и тесты)

- Точная команда брифа: `rg -ln "public/content" tools scripts test | wc -l` → **116** (`tools=87`, `scripts=20`, `test=9`).
- С учётом второй формы записи путей (`"public", "content"` / Python `"public" / "content"`): `rg -l -e 'public/content' -e '"public"\s*[,/]\s*"content"' tools scripts test | wc -l` → **140** (`tools=109`, `scripts=20`, `test=11`). Строк: 1381 с литералом `public/content` + 74 со списочной формой (по `tools scripts test src`).
- По репозиторию без `docs/`, `public/`, `node_modules`: **194** файла реально ссылаются на каталог: `tools` 109, `scripts` 20, `src` 28, `data` 12, `test` 10, `database` 10 (9 в HEAD + 1 чужой незакоммиченный), `workers` 2, корень 3 (`_seed_reference.mjs:86`, `AGENT-OWNERSHIP.md:14`, `PROJECT-MAP.md:58`).
- **Ложные совпадения**: `rg -l "public/content"` дополнительно ловит 7 файлов, где подстрока встречается только внутри URL бакета `.../object/public/content-mirror` — `workers/api/src/env.ts:138`, `workers/api/wrangler.toml:29`, `workers/api/test/trainers-image-fallback.test.js:20`, `test/media-key.test.mjs:20`, `tools/content/{content,content-physiology,library}-manifest.json`. Это **не** ссылки на каталог (в манифестах — вдобавок есть и настоящие пути `path: "public/content/..."`).
- `docs/`: 71 файл, 1830 упоминаний — документация, не код.

По подкаталогам `tools/` (109 файлов): physiology 34, chem 20, content 12, histology 10, portals 9, knowledge 8, ops 5, knowledge-src 3, по 1 — chemistry, lectures, media, qa, seed, study, trainers, vuz.

---

## 3. Гейт `scripts/content-static-gate.mjs`: 23 находки и что с ними делать

Гейт сканирует только `src`, `workers/api/src`, `next.config.ts` (код-файлы `.ts/.tsx/.js/.jsx/.mjs/.cjs`) и считает проходом любую строку, где `/content/` стоит вплотную к кавычке (`"`, `'`, `` ` ``) с любой стороны. **Allowlist/исключений в гейте нет** (в скрипте нет ни `allowlist`, ни `исключ`; `--dry` принимается для совместимости, на поведение не влияет). Поэтому комментарии, тесты и определения маршрутов воркера считаются наравне с запросами.

Классификация 23 находок:

| # | Файл:строка | Что это | Категория | Что делать |
|---:|---|---|---|---|
| 1 | `src/lib/explanation-media.ts:37` | JSDoc `` `/content/chem/q-17.webp` `` | комментарий | убрать литерал из комментария (`` `content/…` ``) или научить гейт пропускать комментарии |
| 2 | `src/lib/media-url.ts:7` | JSDoc «старые пути `/content/...`» | комментарий | то же |
| 3 | `src/lib/portalContent.ts:354` | `getJson(\`/content/portals/mc-${id}.json\`)` | **реальный рантайм-запрос** | закрыть W2-хвост (см. §4); без этого перенос ломает 23 архивных банка |
| 4 | `src/lib/__tests__/explanation-media.test.ts:16` | `isSafeExplanationImageSrc("/content/chem/images/q-17.webp")` → true | тест-контракт | оставить как контракт валидатора (allowlist гейта) либо собирать строку без литерала |
| 5-10 | `src/lib/__tests__/media-url.test.ts:21,29,30,37,77,87` | `mediaUrl("/content/...")` → `"/content/..."` / `base + "/content/..."` | тест-контракт | то же (это пинги медиа-контракта, не запросы) |
| 11-14 | `src/lib/__tests__/portal-mc-content.test.ts:77,85,112,118` | негативные проверки: URL не содержит `/content/` | тест-контракт | заменить на мок `fetch`/счётчик вызовов без литерала или allowlist |
| 15-16 | `src/lib/__tests__/portal-mc-content.test.ts:104,127` | мок и проверка архива `"/content/portals/mc-chem-archive-l1.json"` | тест-контракт (зависит от W2) | переписать вместе с фиксом `portalContent.ts:354` |
| 17 | `workers/api/src/routes/admin/content.ts:13` | `admin.post("/content/import", requireAuth, …)` | **маршрут API**, не файл | не трогать (путь маскируется до `/api/v1/admin/...`) |
| 18 | `workers/api/src/routes/admin/content.ts:164` | `admin.post("/content/package/import", …)` | **маршрут API** | не трогать |
| 19 | `workers/api/src/routes/admin/overview.ts:87` | `admin.get("/content/validate", …)` | **маршрут API** | не трогать |
| 20 | `workers/api/src/routes/admin-content-extras.ts:184` | `extras.get(\`/content/${spec.slug}\`, …)` | **маршрут API** (манифесты из БД) | не трогать |
| 21 | `workers/api/src/routes/admin-parity/content.ts:57` | `parity.post("/content/archive", …)` | **маршрут API** | не трогать |
| 22 | `workers/api/src/routes/admin-parity/content.ts:78` | `parity.post("/content/move", …)` | **маршрут API** | не трогать |
| 23 | `workers/api/src/routes/srs/image-url.ts:7` | JSDoc валидатора «старый путь `/content/…`» | комментарий | то же, что 1-2 |

Итого: **1 реальный файловый запрос, 13 тестов-контрактов, 3 комментария, 6 маршрутов API**. То есть 15 из 23 — ложные срабатывания гейта, а не запросы к `public/content`.

**По воркеру (вопрос брифа).** В `workers/api` все 7 находок — это либо путь API-маршрута (6), либо комментарий (1); **ни одна не читает файлы**. Проверено отдельно: `rg -n -P 'public/content(?![-\w])' workers` → только `admin-content-extras.ts:5` (комментарий) и `test/ai-rag-live-corpus.test.js:9,12` (комментарий + `new URL("../../../public/content/lectures/", import.meta.url)` — тест читает лекции с диска). `env.ts:138`, `wrangler.toml:29`, `trainers-image-fallback.test.js:20` — это URL бакета `object/public/content-mirror`, не каталог. В `workers/api/src/env.ts` уже `MEDIA_BASE_URL` (медиа-контракт). Новых маршрутов воркера для переноса **не требуется** → строка регистрации в `workers/api/src/index.ts` не нужна.

**Что предлагаю для гейта (без allowlist сейчас):** либо (а) дать гейту минимальный allowlist по образцу: пропускать строки-комментарии (`//`, `/*`, `*`) и определения маршрутов Hono (`\.(get|post|put|patch|delete)\(\s*["'\`]\/content\/`), а 13 тестовых строк переписать/вынести в исключения; либо (б) оставить гейт как есть и добиться 0 «в лоб»: починить `:354`, переформулировать 3 комментария, переписать 13 тестов (для негативных проверок `u.includes("/content/")` — собирать строку). Оба варианта дают exit 0; вариант (а) честнее — гейт считает запросы, а не упоминания.

---

## 4. Таблица «файл → что читает `public/content` → что менять»

### 4.1 Цепочка `npm run seed` (`tools/seed/run.mjs`, 15 шагов)

| Файл | Что читает/пишет | Что менять |
|---|---|---|
| `tools/seed/run.mjs` (15 строк) | только описания шагов («из public/content/...») | текст → `seeds/content/**`; логика не меняется |
| `tools/content/import_collections.mjs` (48 строк) | `SOURCES`-список (46 путей), `readdirSync` `portals/`, `portals/ticket-banks/`, `physiology/digests/`, `physiology/attestations/` | `public/content` → `seeds/content` (≤48 строк); контроль dry-run: 70 наборов / 1948 элементов |
| `tools/content/import_mc_tests.mjs:54` | `portals/mc-*.json` | префикс |
| `tools/content/import_probability_exam.mjs` | `probability/exam-2025.json` (cwd-relative) | префикс |
| `tools/chem/seed_attestations.mjs:28-34` | `chem/attestations`, `chem/plan-organic-2025-2026.json`, `physiology/attestations`, `physiology/plan-semester3-2026-2027.json` | префикс |
| `tools/chem/seed_plan_weeks.mjs` (4) | `chem/plan-*.json` | префикс |
| `tools/content/sync_plan_extras.mjs` (4) | планы `histology/physiology/organic` | префикс |
| `tools/chem/sync_organic_plan.mjs` (2) | **пишет** `chem/plan-organic-2025-2026.json` | префикс (писать в `seeds/`) |
| `tools/chemistry/upload_lectures.mjs:15`, `tools/histology/upload_lectures.mjs:15`, `tools/physiology/upload_lectures.mjs` | md-лекции `lectures/<subject>` | префикс |
| `tools/trainers/seed_preparation_guides.mjs:15-16` | `histology/preparation-guides-part2.json`, `preparation-structures-new.json` | префикс |
| `tools/knowledge/import_knowledge_db.mjs:19` + `lib/sources.mjs:21`, `lib/portals.mjs:37`, `lib/materials.mjs:18` | `knowledge/` (из `KNOWLEDGE_DIR`), `lectures/`, `portals/`, `knowledge-src/materials/` | префикс |
| `tools/content/mirror_static_content.mjs` (10) | `DEFAULT_SRCS = ["public/content","public/library","public/study/img"]`; `contentKey()` считает от `public/content`; `describeSource()`: `base = relative(public, src)` и guard `--src=… вне public/`; читает/пишет манифест в `tools/content/` | **спец-кейс**: источник → `seeds/content`, но `base` (префикс ключа бакета) обязан остаться **`content`**, а не `seeds/content` — иначе разъедутся 508 объектов (96,3 МБ) в `content-mirror` и ключи в БД. Заменить относительный расчёт на явную пару `{dir: "seeds/content", base: "content"}`; `public/library` и `public/study/img` — без изменений; guard допускает `seeds/`. |
| `tools/media/sync_to_supabase_storage.mjs`, `tools/histology/upload_library.mjs` | только `public/library/**` | не менять |
| `tools/media/normalize_media_paths.mjs` | :41 `PUBLIC_DIR`, :227 сканер `local:public/content` (`public/content/**/*.json`) | путь сканера → `seeds/content`; ключи бакета не меняются |

### 4.2 Генераторы, которые **пишут** в `public/content` (после переноса должны писать в `seeds/content`, иначе пересоздадут каталог)

| Файл | Что делает | Что менять |
|---|---|---|
| `tools/knowledge/build_index.mjs:52` (`OUT_DIR = public/content/knowledge`, 8 упоминаний) | `npm run knowledge:build` → 42 файла (`manifest.json` + 41 шард) | `OUT_DIR` → `seeds/content/knowledge` (+ `--check` остаётся зелёным) |
| `tools/knowledge-src/extract_materials.mjs:25` | `OUT_DIR = public/content/knowledge-src/materials` (читает `data/…`, пишет корпус) | `seeds/content/knowledge-src/materials` (+ тест `__tests__/extract_materials.test.mjs:25`) |
| `tools/chem/import_archive.mjs:23-25` | `OUT_DIR = public/content/portals`, `IMG_DIR = …/chem/images/archive`, `mc-index.json`, удаляет старые `mc-*` | префикс (осторожно: удаляет файлы в OUT_DIR) |
| `tools/histology/build_content.py:34`, `tools/physiology/build_content.py:27` | `CONTENT = public/content/histology|physiology` (генерация JSON) | `seeds/content/...` |
| `data/histology/build-tests-by-week.py:37,165` | пишет `histology/tests-by-week.json` | `seeds/content/histology` |
| `tools/study/build.mjs` (4) | читает `study/electronograms.json`, `histology/*.json` | префикс |
| `scripts/build-*.mjs` (20 файлов: `build-chemistry-mc*.mjs`, `build-chem-labs.mjs`, `build-chem-lectures.mjs`, `build-hoba-extra.mjs`, `build-lectures-search-index.mjs` (`OUT`/`TARGET`), `build-library-media.mjs:14`, `build-organic-*.mjs`, `build-parasitology-bank.mjs`, `build-pptx-lectures.mjs`, `fix-portal-latex.mjs`, `import-physiology-digests.mjs`, `validate-lecture-math.mjs`, `audit-*.mjs`) | генераторы/валидаторы контента | префикс (все — строки `public/content/...`) |
| `tools/chem/*` (20), `tools/physiology/*` (34), `tools/histology/*` (10), `tools/portals/*` (9), `tools/ops/*` (5) | импортёры/правщики/аудиторы, часть пишет JSON в `public/content/<subject>` | префикс; 22 python-файла используют `"public" / "content"` (заменить на `"seeds" / "content"`) |
| `tools/content/{inventory_content.mjs (12), plan_legacy_import.mjs (5), scan_ocr_defects.mjs (3), map_histology_photos.py (2)}` | инвентаризация/чистка | префикс |
| `_seed_reference.mjs:86` (корень, разовый скрипт справочника терминов) | читает `public/content/knowledge/{physiology,chemistry}` | префикс или пометить «архивный» |
| `tools/content/{content,content-physiology,library}-manifest.json` | артефакты `mirror_static_content` (поле `path: "public/content/…"`, 946+102+10 строк) | не читаются ничем, кроме `mirror_static_content` (по `storage_path`); перегенерировать/заменить префикс после переноса |

### 4.3 Тесты (читают файлы/эталоны с диска; обновлять в том же коммите, что и `git mv`)

| Файл | Что читает | Что менять |
|---|---|---|
| `test/physiology-content.test.mjs:6,21-25,121` | `public/content/physiology/`; :21-25 склеивают `"public/" + manual.source_url` — данные дают `/content/physiology/…json` и `/library/physiology/…doc` | префикс :6,:121; :21-25 — маппинг: `/content/**` → `seeds/content/**`, `/library/**` → `public/library/**` (и `/study/**` → `public/study/**`) |
| `test/histology-content.test.mjs:7,12-24,50` | `public/content/histology/` (`manual.content` = `citologiya-embriologiya.json`, относительный) | `seeds/content/histology/` |
| `test/lectures-content.test.mjs:9,74` | `public/content/portals/lectures-*.json`, `public/content/lectures-search-index.json` | префикс |
| `test/lecture-format-doc.test.mjs:13` | `public/content/lectures` (69 md) | префикс |
| `test/portal-content.test.mjs:11` | `public/content/portals` | префикс |
| `test/content-mirror-key.test.mjs:9,26,11,25` | `CONTENT = path.join(REPO,"public","content")`, `library = public/library`; проверяет `contentKey()` | `CONTENT` → `seeds/content`, `library` не менять; тексты тестов |
| `test/chem-source-coverage.test.mjs:15` | `path.join(REPO,"public","content","portals")` | `"seeds","content"` |
| `test/physiology-learn-grouping.test.mjs:8,17` | `new URL("public/content/physiology/", ROOT)` | `seeds/content/physiology/` |
| `test/chem-formula-validator.test.mjs:190` | `public/content/portals/mc-chem-book-3-10.json` (sha256) | префикс |
| `test/b109-answer-backfill-117.test.mjs:4` | только комментарий | текст |
| `tools/knowledge/__tests__/chunk.test.mjs:26,42` | `path.join(REPO,"public","content","lectures")` (69 лекций) | `seeds/content/lectures` |
| `tools/knowledge/__tests__/idempotent.test.mjs:15,33-37` | `OUT = public/content/knowledge`, пути лекций/порталов | префикс |
| `tools/knowledge-src/__tests__/extract_materials.test.mjs:4,25` | `OUT = public/content/knowledge-src/materials` | префикс |
| `workers/api/test/ai-rag-live-corpus.test.js:9,12` | `new URL("../../../public/content/lectures/", import.meta.url)` | `../../../seeds/content/lectures/` |
| `src/components/histology-weekly/__tests__/histology-weekly.test.tsx:126` | `resolve(process.cwd(), "public/content/histology/tests-by-week.json")` | `seeds/content/...` |
| `src/components/portals/__tests__/ArchiveLectures.test.tsx:14`, `ArchiveLecturesMerge.test.tsx:21` | `resolve(__dirname,"../../../../public/content/portals", name)` | `../../../../seeds/content/portals` |
| `src/lib/knowledge/__tests__/real-index.test.ts:18` | `join(process.cwd(),"public/content/knowledge")` | `seeds/content/knowledge` |
| `src/lib/knowledge/__tests__/fixtures.ts:31` | `path.join(process.cwd(),"public","content","lectures","physiology",file)` | `"seeds","content"` |
| `src/lib/__tests__/chemPlanLinks.test.ts:11` | `join(process.cwd(),"public","content",CHEM_PLAN_FILE)` | `"seeds","content"` |
| `src/components/physiology/__tests__/practice-flow.test.tsx:15`, `lesson-tests-resolve.test.tsx:15` | `path.resolve(process.cwd(),"public","content","physiology")` | `"seeds","content"` |

### 4.4 Не код (менять не обязательно для работы, но нужно для чистоты)

| Файл | Упоминания | Что делать |
|---|---|---|
| `database/migrations` (9 в HEAD + 1 чужой неотслеживаемый) | 10 файлов | только комментарии/тексты описаний (`-- …public/content/…`, строки `source_text` ответов) — исторические применённые миграции; **не менять** |
| `data/chemistry/drafts/*.json` (5 файлов) + `data/chemistry/drafts/kr3-kr4-scans-checklist.md`, `data/labs/lab-templates.json` и др. `data/**` (12) | `target_file: "public/content/chem/attestations/kr-*.json"` | решить согласованно с `attestation-drafts.ts:85`: если путь карточек меняется на `seeds/content/...`, обновить regex, сообщение, тест `attestation-drafts.test.ts:21-23`, черновики и `tools/ops/chem-pack22-attestation-drafts-check.mjs:71,88`. Либо валидатор принимает оба префикса. |
| `docs/**` (71 файл, 1830 упоминаний), `AGENT-OWNERSHIP.md:14`, `PROJECT-MAP.md:58`, `tools/*/README.md` | описания | обновить после кода; в т.ч. `STATIC-FREE-PLAN-2026-12-19.md` (строка «Финал»), `SEED-FORK.md`, `MIGRATE-15-STATIC-GATE-2026-12-20.md`, `MIGRATE-6-STATIC-CONTENT-2026-12-20.md` |

---

## 5. План переноса (4 шага) и оценка

**Шаг 0 — предусловия (0,5–1 дн).**
1. Закрыть последнюю рантайм-точку `src/lib/portalContent.ts:354` (W2-хвост). Факт из прод-БД (read-only SELECT, `DB_URL` из `.env.local`, без логирования строки): в `public.tests` 254 строки; `source_key like 'portal_mc_test:%'` — 68; `portal_mc_test:chem-archive%` — **23 строки, все `is_published=false, archived_at=null`**; `chem-archive:*` — 30 строк. `loadLegacyMcCatalog()` строит каталог из `/tests?limit=500` и фильтрует `source_key.startsWith("portal_mc_test:")` + API отдаёт только опубликованные → 23 архивных банка в каталог не попадают и открываются только файлом `/content/portals/mc-chem-archive-*.json` (на проде 200). Варианты (вне этого пака): (i) отдавать архив через `content_collections` (набор `portal-mc-archive`) по образцу W1; (ii) отдельный Next-роут/allowlist в `/api/media`; (iii) опубликовать строки в БД (запись — отдельный пак/владелец, не здесь) — тогда `fetchTestBank` возьмёт их из API. Пока вариант не выбран, перенос делать нельзя.
2. Добиться гейта 0 (см. §3): правка `portalContent.ts:354` + 3 комментария + 13 тестовых строк, либо allowlist в гейте (комментарии + маршруты Hono + 13 строк тестов). Новых маршрутов воркера нет — `workers/api/src/index.ts` не трогаем.
3. Проверить, что на Vercel прод-сборки задан `NEXT_PUBLIC_MEDIA_BASE_URL` (иначе см. риск 2).

**Шаг 1 — перенос (0,25–0,5 ч).** `git mv public/content seeds/content` (615 файлов, 69,3 МБ; история git сохраняется). `public/library`, `public/study/img`, `public/downloads`, `public/lab-game`, `public/screenshots`, `public/vendor` остаются. `seeds/` в `.gitignore` не упомянут (`grep seed .gitignore` → пусто).

**Шаг 2 — правки путей (1–2 дн).**
- Механически в 194 файлах (см. §2.2, §4): `public/content` → `seeds/content` (1381 строка) и `"public", "content"` / `"public" / "content"` → `"seeds", "content"` (74 строки). Область: `tools/**`, `scripts/**`, `test/**`, `src/**` (тесты + комментарии + `attestation-drafts.ts`), `data/histology/build-tests-by-week.py`, `workers/api/test/ai-rag-live-corpus.test.js`, `_seed_reference.mjs`, манифесты `tools/content/*.json`.
- Спец-кейсы: `tools/content/mirror_static_content.mjs` (ключ бакета остаётся `content/…`, guard `--src`), `tools/media/normalize_media_paths.mjs:227`, `tools/knowledge/build_index.mjs` (+ `lib/*`), `tools/knowledge-src/extract_materials.mjs`, `tools/chem/sync_organic_plan.mjs`, `data/histology/build-tests-by-week.py`, `test/physiology-content.test.mjs:21-25`, `test/histology-content.test.mjs`, `test/lectures-content.test.mjs:74`, `test/content-mirror-key.test.mjs`, `attestation-drafts` (валидатор + черновики + ops-скрипт), `tools/seed/run.mjs` (тексты), комментарии/README/доки.
- Проверка dry-прогонов (по умолчанию без `--apply`): `node tools/seed/run.mjs --dry` (только план, файлы не запускает); точечно `node tools/content/import_collections.mjs` (dry → ожидаемо 70 наборов / 1948 элементов), `node tools/knowledge/build_index.mjs --check`, `node tools/content/mirror_static_content.mjs --dry`.

**Шаг 3 — тесты, гейт, CI (0,5 дн).**
- `node scripts/content-static-gate.mjs --dry` → 0 строк, exit 0.
- Точечные прогоны (как в базовой линии): `node --test` по 10 файлам `test/*.mjs`, читающим контент, + `npm run test:knowledge` (`test:knowledge` = `tools/knowledge/__tests__/*.test.mjs`) + `tools/knowledge-src/__tests__/extract_materials.test.mjs`; `npx vitest run` по 8 файлам-читателям (`chemPlanLinks`, `real-index`, `ArchiveLectures`, `ArchiveLecturesMerge`, `histology-weekly`, `practice-flow`, `lesson-tests-resolve`, `attestation-drafts`); `python -m unittest tools/histology/test_build_content_overrides.py`; `cd workers/api && node --test test/ai-rag-live-corpus.test.js` (если окружение позволяет).
- CI-строка: в `code-check.yml` (job `frontend`, блок Blocking gates — рядом с `Lint`/контрактными шагами) добавить шаг `- name: "Content static gate (MIGRATE-15)"` / `run: node scripts/content-static-gate.mjs`; при желании дублировать в `workers-api` job (гейт сканирует и `workers/api/src`). Строка для `package.json` — в «чужой файл» ниже. Замечание: `paths-ignore` workflow игнорирует `**/*.md` и `docs/**`; перенос кода/контента триггерит CI.

**Шаг 4 — деплой-чеклист и документы (0,5 дн).**
- Убедиться, что медиа в проде идёт из Storage (`NEXT_PUBLIC_MEDIA_BASE_URL` не пуст): после переноса «сырые» `/content/**` с Vercel исчезнут (проверено: сейчас 200 на `/content/em-captions.json`, `/content/portals/mc-chem-archive-l1.json`, `/content/physiology/images/cns-eeg.png`).
- `SystemHealth.tsx:49-51` уже проверяет манифест через `GET /api/v1/admin/content/em-captions` (не HEAD статики) — от файлов не зависит.
- `/api/media/[...key]/route.ts` allowlist из `content_collections: study:library-media` — файл `library-media.json` только сид, правок не требует.
- После `npm run seed` на форке — как и раньше `node tools/media/normalize_media_paths.mjs --apply` (ключи бакета те же).
- Обновить `docs/architecture/STATIC-FREE-PLAN-2026-12-19.md` (строка «Финал» → done), `SEED-FORK.md`, `MIGRATE-15-STATIC-GATE-2026-12-20.md`, `PROJECT-MAP.md`, `AGENT-OWNERSHIP.md`, README инструментов.

Итоговая оценка: **Шаги 1–4 ≈ 2–4 рабочих дня** после закрытия Шага 0 (сам Шаг 0 — 0,5–1 дн; основная неопределённость — источник 23 архивных банков). Механическая часть — 1–2 ч, спец-кейсы и тесты — 0,5–1,5 дн.

---

## 6. Риски

1. **23 архивных банка (`portalContent.ts:354`)** — единственная реальная рантайм-зависимость. Все 23 строки `portal_mc_test:chem-archive-*` в прод-БД `is_published=false` → API-каталог их не отдаёт; сейчас прод отдаёт их файлами `/content/portals/mc-chem-archive-*.json` (200). После переноса без Шага 0 страницы `?mc=chem-archive-*` сломаются. Варианты — §5 Шаг 0.
2. **`NEXT_PUBLIC_MEDIA_BASE_URL` на Vercel.** Если переменная пуста, `mediaUrl("/content/x")` возвращает `/content/x` (bait-в-совместимость), а после переноса Vercel отдаст 404; в репозитории значение не хранится (`.env.example` — закомментированный пример). Проверить env до деплоя; иначе картинки/медиа, чьи значения в БД ещё старые `/content/...`, сломаются (данные в БД — 622 строки уже нормализованы MIGRATE-9, но после `npm run seed` снова `/...` → нужен `normalize_media_paths.mjs --apply`).
3. **Генераторы, пишущие в `public/content`** (`build_index.mjs`, `extract_materials.mjs`, `import_archive.mjs`, `scripts/build-*.mjs`, `build_content.py`, `build-tests-by-week.py`, `scan_ocr_defects.mjs`, `sync_organic_plan.mjs`): если не поправить до запуска, пересоздадут `public/content/**` и раздвоят источник правды; часть запускается сидом/CI (`knowledge:build`, `test:knowledge`).
4. **Ключи бакета.** `mirror_static_content.mjs` выводит `base` из пути относительно `public/` и падает на `--src` вне `public/`. Если после переноса ключ станет `seeds/content/...` вместо `content/...`, разъедется с 508 объектами (96,3 МБ) в `content-mirror` и ключами в БД. Нужна явная пара `seeds/content → content`.
5. **CI упадёт, если тесты не обновить одним коммитом:** 10 файлов `test/*.mjs`, 3 файла `tools/knowledge*/__tests__`, 8 vitest-файлов, `workers/api/test/ai-rag-live-corpus.test.js` читают контент с диска (сегодня зелёные: 71/71 node + 29/29 vitest). `npm test` идёт в `code-check.yml`, `npm run test:unit` — тоже.
6. **`attestation-drafts`**: regex `^public\/content\/chem\/attestations\/kr-[234]\.json$` в `src/lib/chemistry/attestation-drafts.ts:85` жёстко пинит префикс; черновики `data/chemistry/drafts/*.json` (5 файлов) и проверка `tools/ops/chem-pack22-attestation-drafts-check.mjs` должны меняться согласованно, иначе валидатор начнёт отклонять черновики/тесты.
7. **Ложные срабатывания `rg "public/content"`**: URL бакета `.../object/public/content-mirror` (7 файлов) — не путать при массовой замене: слепая замена `public/content` → `seeds/content` превратит `public/content-mirror` в `seeds/content-mirror` и сломает URL-ы бакета (env.ts, wrangler.toml, тесты, манифест). Заменять только `public/content` с границей (`public/content/` или конец строки/кавычка), а `content-mirror` не трогать.
8. **Прод-URL `/content/**` перестанут существовать** (сейчас 200) — если внешние закладки/поиск/письма ведут на прямые файлы, они получат 404; для внутренних страниц путь даёт `mediaUrl()` (Storage), для архива — см. п.1. Стоит проверить логи/Метрику 404 после деплоя.
9. **`/content/lectures/chemistry/` и подобные** (403/404 на листинг сейчас) — не меняются; md-лекции в БД (`site_content:lectures`) идут из seed.
10. **Прочее:** `test/physiology-content.test.mjs:21-25` проверяет существование `public/<source_url>` из данных, а `source_url` = `/library/...` (остаётся), `file` = `/content/...` (переедет) — маппинг обязателен; `database/migrations` не трогать; `seeds/` не в `.gitignore`.

---

## 7. Проверки (команды и вывод)

| Команда | Вывод |
|---|---|
| `git rev-parse HEAD` | `5b5e401594d2d135d40bcb269003cda784d55e07` (main) |
| `git status --short` (старт) | пусто (чисто); потом чужие правки других детей — не мои |
| `node scripts/content-static-gate.mjs` | 23 строки `file:line`, exit 1 |
| `rg -n "public/content" src \| wc -l` | 30 |
| `rg -ln "public/content" tools scripts test \| wc -l` | 116 (tools 87, scripts 20, test 9) |
| `rg -l -e 'public/content' -e '"public"\s*[,/]\s*"content"' tools scripts test \| wc -l` | 140 (tools 109, scripts 20, test 11) |
| `rg -n -P 'public/content(?![-\w])' workers` | 2 файла: `admin-content-extras.ts:5` (комментарий), `test/ai-rag-live-corpus.test.js:9,12` |
| `ls -d seeds` | нет каталога |
| `rg -n "content-static-gate\|public/content" .github/workflows` | пусто (CI-строки гейта нет) |
| `node -e "…package.json scripts…"` | `seed => node tools/seed/run.mjs`, `predeploy:audit => node scripts/predeploy-audit.mjs`; строки гейта нет |
| `git ls-files public/content \| wc -l` | 615 |
| `find public/content -type f \| wc -l`, `du -sb public/content` | 615, 69271955 |
| `curl -sI` на прод | `/content/em-captions.json` 200; `/content/portals/mc-chem-archive-l1.json` 200; `/content/physiology/images/cns-eeg.png` 200 |
| prod SELECT (`node` + `pg`, `.env.local`, read-only) | `tests` 254; `portal_mc_test:%` 68; `portal_mc_test:chem-archive%` 23 (все `is_published=false`); `chem-archive:%` 30 |
| `node --test` 7 контентных `test/*.mjs` | `tests 71 / pass 71 / fail 0` |
| `npx vitest run` 7 файлов-читателей | `Test Files 7 passed (7) / Tests 29 passed (29)` |
| `rg -l "public/content" docs \| wc -l` | 71 (1830 строк) |
