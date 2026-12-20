# MIGRATE-15 — гейт «0 запросов /content/**»: инвентарь и порядок работ

Дата: 2026-12-20. Пак: pack-114b (волна 13, повторный запуск). Контекст: MIGRATE-6
(решение 19.12, вариант B′) — зеркало `static_content:*` в `site_content` больше не
пишется; единственный канал данных — seed-импортёр (`tools/seed/run.mjs` →
`content_collections` / `site_content` / Storage). `public/content` — только источник
сидов, вне рантайма. Цель MIGRATE-15: 0 запросов `/content/**` → убрать fallback →
перенести `public/content` → `seeds/`.

## Финальный статус (21.12.2026, волна 19, main @ `2e8182ef`)

**MIGRATE-15 закрыт по гейту: W8, W8b и GATE — DONE; `node scripts/content-static-gate.mjs` → 22 находки, все в allowlist, вне allowlist 0, exit 0.**

- `MIGRATE-15-W8` `bd626b14` (pack-179) — 24 архивных банка `portal_mc_test:chem-archive*` опубликованы (миграция `20261220draft_chem_archive_publish.sql` применена) → API их отдаёт.
- `MIGRATE-15-GATE` `70e14294` (pack-180) — `ALLOWLIST` в `scripts/content-static-gate.mjs` (6 правил → 22 совпадения: 13 тестов-контрактов, 2 комментария-хита, 7 — `workers/api/src/routes/**`), `--self-test`, `gate:content-static` в `package.json:13`.
- `MIGRATE-15-W8b` `31a043ff` (pack-180/181) — `src/lib/portalContent.ts` больше не читает статику: `getJson`/`fetchContentJson` из него удалены, `loadMcTest` бросает «Тест не найден» вместо чтения `mc-<id>.json`, `loadMcIndex` не показывает архивные банки (открываются по прямой ссылке через API). Рантайм-читателей `public/content` в `src` — 0 (остались 2 комментария-хита в allowlist).
- Проверки 21.12: `node scripts/content-static-gate.mjs` → 22 строки `allowed:`, exit 0; `--dry` → exit 0; `--self-test` → «self-test OK: allowlist пропускает только разрешённые пути/строки, новые находки блокируются», exit 0.
- CI: `gate:content-static` в `package.json:13`; шаг гейта в `.github/workflows/code-check.yml` **на 21.12 в файле отсутствует** (`git grep -n "content-static" -- .github` → пусто; в отчёте pack-180 заявлен) — добавить отдельным паком.
- Осталось: перенос `public/content` → `seeds/content` + env `NEXT_PUBLIC_MEDIA_BASE_URL` (аудит — `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md`).

Ниже (абзац «Гейт» и §1–§6) — история аудита 19–20.12; фразы «exit 1» и «вне allowlist 1» там относятся к состоянию до 21.12.

Гейт (состояние аудита 20.12, ист.): `node scripts/content-static-gate.mjs [--dry]` — статический подсчёт литералов
`/content/**` в `src`, `workers/api/src`, `next.config.ts`; находит 69 проходов,
exit 1 (ист.). Скрипт дописан (HEAD: f4aeecc3, 99 строк), проверен:
`node --check scripts/content-static-gate.mjs` — OK; `--dry` — 69 строк `file:line`,
exit 1 (ист.).

## Статус на 20.12 ночь (волны 14–17; pack-162, pack-177)

Ниже (§1–§4) — аудит pack-114b (вечер 19–20.12, 69 находок); с тех пор волны
MIGRATE-15 W1–W7 сняли почти всё. На 20.12 ночь гейт был **23 прохода**, exit 1 (ист.)
(на 21.12 — 0 вне allowlist, exit 0, см. «Финальный статус»):
**69 → 68 → 46 → 44 → 23**. Что сделано по волнам — §5, состав 23 остатков — §6.

| Веха | Коммит (pack) | Гейт | Что сделано |
|---|---|---:|---|
| аудит | `f4aeecc3`, `ed81131a` (pack-114b) | 69 | инвентарь и план (§1–§3), скрипт гейта |
| W5 | `fc933acf` (pack-140) | 69 → 68 | удалён мёртвый `fetchStaticPlan` (`subject-plan-static.ts`) |
| W1 | `582f2e8f` (pack-138/147) | — | `loadCollection` бросает ошибку вместо статического fallback; тест `collection-content.test.ts`; `SystemHealth` probe через API |
| W1A | `2bc5e4db` (У-173), `7e7b9f03` (pack-146) | −3 (админ) | `BonusImportPreview`, `EmCaptionsBulk`, `SystemHealth` без статики; тесты на `adminContentManifest` |
| W2 | `6ac67788` (pack-144) | — | `loadMcIndex`/`loadMcTest` — только API для банков каталога; статика осталась только архиву (см. §6) |
| W3 | `6e1a1158` (pack-141) | −2 (knowledge) | `knowledge/client.ts` — только API (`/knowledge/manifest\|shard`), гостю — пусто |
| W4 | `130bdebe` (pack-139) | — (вне гейта) | `chem/substances.json` → `src/data/chem-substances.json` (142 записи) |
| W6 | `6a348703` (pack-147) | 68 → 46 | 11 тест-файлов переведены с `/content/**` на API-моки |
| W7 | `02dfa6d0` (pack-162) | 44 → 23 | см. §5 |

Замер по коммитам (тем же `scripts/content-static-gate.mjs`, прогон по `git archive`
коммита): на W6 `6a348703` — **47** строк (в отчёте пака — 46: часть правок уже
лежала в рабочем дереве); следом У-173 `2bc5e4db` снял 3 админ-литерала
(`BonusImportPreview:45`, `EmCaptionsBulk:36`, `SystemHealth:40`) → **44**;
W7 `02dfa6d0` → **23**. На `main` 20.12 ночь (16:10 RTZ, `36aae254`) — те же
**23** находки (ист.). Дальше волны 18–19: `MIGRATE-15-GATE` `70e14294` (pack-180) —
в `scripts/content-static-gate.mjs` добавлен `ALLOWLIST` (6 правил → 22 совпадения:
13 тестов-контрактов, 2 комментария-хита, 7 — `workers/api/src/routes/**`), `--self-test`,
`gate:content-static` в `package.json:13`; `MIGRATE-15-W8` `bd626b14` (pack-179) — 24 архивных
банка `portal_mc_test:chem-archive*` опубликованы; `MIGRATE-15-W8b` `31a043ff` (pack-180/181) —
`portalContent.ts` без статики (`getJson`/`fetchContentJson` удалены, `loadMcTest` без
запасного файла), закрыл последнюю находку вне allowlist (`portalContent.ts:354`).
**Итог на 21.12: 22 находки, все в allowlist, вне allowlist 0, exit 0** (шаг гейта в
`.github/workflows/code-check.yml` на 21.12 в файле отсутствует — см. «Финальный статус»).

---

## 1. Инвентарь (69 находок гейта)

Найдено: **69** проходов на момент аудита (2026-12-20, HEAD 0dc2cb9). Параллельно
идущий чужой пак (explanation-media) добавляет ещё один тестовый литерал
(`src/lib/__tests__/explanation-media.test.ts:16`, категория е) — с ним гейт
показывает 70; счёт в разделах ниже от аудиторского числа 69. Гейт ловит строки с URL-литералом `/content/**`, поэтому
часть находок — это НЕ запросы браузера к статике (см. разделы C и D): реальных
точек опоры на `public/content` меньше, но каждая из них тянет за собой страницы.

### (a) Fetch браузером — 28

**a1. API-first, статика — запасной путь** (`loadCollection`/`getCollection` из
`src/lib/collectionContent.ts`: сначала `/api/v1/content-collections/<key>`, при
отказе/пустом payload — `fetch` статики). Выключение `public/content` ломает
только сценарий «API недоступен или вернул не то» — но это ровно та ситуация,
которую fallback создавал. 20 строк:

| Строка | Ключ коллекции | Что грузит |
|---|---|---|
| src/components/learning/StudySection.tsx:150 | study:electronograms | электронограммы (учебные) |
| src/components/learning/StudySection.tsx:151 | study:nerve-electronograms | электронограммы нерва |
| src/components/study/StudyTrainer.tsx:99 | study:electronograms | то же в тренажёре |
| src/components/study/StudyTrainer.tsx:100 | histology:citologiya-embriologiya | банк вопросов гистологии |
| src/components/study/StudyTrainer.tsx:101 | histology:obschaya-gistologiya | банк вопросов гистологии |
| src/components/library/LibraryBrowser.tsx:38 | study:library-media | индекс медиатеки (`public/content/library-media.json`, он же сид импортёра, см. `src/app/api/media/[...key]/route.ts`) |
| src/components/physiology/DigestViewer.tsx:41 | physiology:digests:<topic> | методички физиологии |
| src/components/tests/TestsHub.tsx:290 | physiology:<slug> | разделы методичек (`ManualSection`) |
| src/lib/histology-weekly.ts:49 | histology:tests-by-week | тесты по неделям гистологии |
| src/lib/physiologyContent.ts:139 | physiology:index | индекс физиологии |
| src/lib/physiologyContent.ts:147 | physiology:<slug> | словарь темы физиологии |
| src/lib/portalContent.ts:221 | portal:hoba-theory | теория Hoba (портал) |
| src/lib/portalContent.ts:224 | portal:hoba-practical | практика Hoba |
| src/lib/portalContent.ts:227 | portal:hoba-tasks | задачи Hoba |
| src/lib/portalContent.ts:230 | portal:hoba-extra | дополнительные материалы |
| src/lib/portalContent.ts:233 | portal:parasitology-tests | банк паразитологии |
| src/lib/portalContent.ts:371 | ticket-bank:<slug> | архивные билетные банки |
| src/lib/portalContent.ts:390 | portal:chem-sdf | химия-шпаргалка (sdf) |
| src/lib/portalContent.ts:412 | lecture-set:<setId> | архивные HTML-лекции (`lectures-<setId>.json`) |
| src/lib/portalContent.ts:420 | portal:latin-recipes | латинские рецепты |

**a2. `getJson` — чистый статический fetch c API-веткой выше по потоку** (без
`loadCollection`; падает вслепую, если статики нет и API-ветка не сработала) — 2:

| Строка | Файл статики | Примечание |
|---|---|---|
| src/lib/portalContent.ts:276 | `/content/portals/mc-index.json` | выше — `loadLegacyMcCatalog()` (каталог `public.tests`, `source_key=portal_mc_test:*`); статика — только fallback каталога |
| src/lib/portalContent.ts:348 | `/content/portals/mc-<id>.json` | выше — `fetchTestBank(testId)`; статика — fallback; **важно**: архивные банки `mc-chem-archive-*` (см. skill: «Архивные банки в mc-index не живут») сюда же уходят, если их нет в БД |

**a3. Админ-манифесты: API-first (`GET /admin/content/<manifest>` → `site_content`),
статика — запасной путь** — 2:
- src/components/admin/EmCaptionsBulk.tsx:36 — `/content/em-captions.json`
  (`manifest:em-captions`; строка в `site_content` заводится MIGRATE-5)
- src/components/admin/BonusImportPreview.tsx:45 — `/content/bonus-manifest.json`
  (`manifest:bonus-manifest`), через `buildVersionedUrl`

**a4. Пробник статики** — 1:
- src/components/admin/SystemHealth.tsx:40 — `HEAD /content/em-captions.json`
  (датчик «контент на месте»; при выключении `public/content` датчик лжёт
  «неисправен» всегда)

**a5. Индекс знаний (тьютор: поиск по материалам)** — 2:
- src/lib/knowledge/client.ts:22 — `MANIFEST_URL = "/content/knowledge/manifest.json"`
- src/lib/knowledge/client.ts:23 — `SHARD_BASE_URL = "/content/knowledge/"` (шарды `<subject>.json`)
- API-ветки НЕТ: клиент тянет статику напрямую, собранные
  `tools/knowledge/build_index.mjs` (`OUT_DIR = public/content/knowledge`).
  Сид-импортёр (`tools/knowledge/import_knowledge_db.mjs`, шаг `knowledge` в
  `tools/seed/run.mjs`) есть, но фронт его не читает.

**a6. Legacy (рантайм не вызывает, тесты — да)** — 1:
- src/lib/subject-plan-static.ts:39 — `fetchStaticPlan()` → `/content/<plan file>`;
  по комментарию в файле: «оставлены только для обратной совместимости и тестов;
  страницы и компоненты их больше не вызывают» (планы идут из `/subject-plans`).

Итого (a): 28 = 20 (a1) + 2 (a2) + 2 (a3) + 1 (a4) + 2 (a5) + 1 (a6).

### (b) Чтение на сервере / при сборке — вне 69 находок гейта (литералов `/content/`
там нет, пути относительные), но обрывается при переносе `public/content` → `seeds/`

Гейт их не считает (он ищет URL `"/content/…`), поэтому перечислены здесь явно:

| Строка | Что делает |
|---|---|
| src/lib/chemistry/ruNames.ts:1 | `import rawSubstances from "../../../public/content/chem/substances.json"` — статический импорт словаря веществ в бандл (зеркалит `substanceIndex.ts`) |
| src/lib/chemistry/substanceIndex.ts:18 | тот же импорт |
| src/components/histology-weekly/__tests__/histology-weekly.test.tsx:127 | `readFileSync(…/public/content/histology/tests-by-week.json)` — тест читает эталон |
| src/components/portals/__tests__/ArchiveLectures.test.tsx:14 | `readFileSync(…/public/content/portals, name)` |
| src/components/portals/__tests__/ArchiveLecturesMerge.test.tsx:21 | то же |

Плюс весь пайплайн `tools/**`, читающий `public/content` (import_collections,
mirror_static_content, build_index, химия-аттестации) — не клиентские запросы;
после переноса это будут обращения к `seeds/` (правка путей в инструментах).

### (c) Next-роуты, отдающие /content/** — 0

Нет ни `src/app/**/route.ts`, ни rewrites/headers в `next.config.ts`: `/content/**`
отдаётся статикой каталога `public/` силами Next, отдельного роута нет. Всё, что
нужно для гейта, — не обслуживать запросы, а перестать на них ссылаться.

### (d) Ложные срабатывания гейта (не запросы к статике) — 12 (6 код + 6 комментарии)

Маршруты воркера, где `/content/…` — путь API (маскируется до `/api/v1/…`), а не
запрос статики (`workers/api/src/index.ts`, регистрация уже есть — правка не нужна):
- workers/api/src/routes/admin/content.ts:13 — `admin.post("/content/import")`
- workers/api/src/routes/admin/content.ts:164 — `admin.post("/content/package/import")`
- workers/api/src/routes/admin/overview.ts:87 — `admin.get("/content/validate")`
- workers/api/src/routes/admin-content-extras.ts:125 — `extras.get(\`/content/${spec.slug}\`)` (MIGRATE-5: манифесты из БД)
- workers/api/src/routes/admin-parity/content.ts:57 — `parity.post("/content/archive")`
- workers/api/src/routes/admin-parity/content.ts:78 — `parity.post("/content/move")`

Комментарии/JSDoc (не выполняются): src/components/search/model.ts:154
(«статическим lectures-search-index.json больше не читается»),
src/lib/explanation-media.ts:37, src/lib/knowledge/types.ts:33,
src/lib/media-url.ts:7 (медиа-контракт), workers/api/src/routes/admin-content-extras.ts:6,
workers/api/src/routes/srs/image-url.ts:7 (валидатор принимает старый путь
`/content/…` — контракт хранения ключей, не запрос).

### (e) Тесты — 29 находок

Тестовые фикстуры и проверки (`__tests__`), которые содержат строковые литералы
`/content/…`: это mock-заглушки `fetch` (`plans-api.test.tsx`,
`content-load-message.test.tsx`, `tests-hub-error.test.tsx`), фикстуры картинок
(`diagnosticum-*`, `card-duplicates.test.ts`, `media-url.test.ts`, `fixtures.ts`,
`section-alias.test.ts`, `real-index.test.ts`) и нормализация URL в
`explanation-media`/`knowledge` тестах. Не ходят в сеть, но **пинят контракт**
путей/сообщений: при удалении статики эти тесты надо держать как документацию
«легаси путь принимался» (валидаторы) или переписать под новый источник; см.
План, шаг 6. Отдельно: `plans-api.test.tsx:38–130` прямо проверяет
«запрашивает /subject-plans и НЕ трогает /content/» — уже готовый контракт для
гейта.

---

## 2. Что упадёт при выключении `public/content`

Порядок — по ощутимости для студента (сначала то, чем пользуются ежедневно):

1. **Индекс знаний / поиск по материалам (тьютор)** — `knowledge/client.ts:22–23`
   молча превращается в «нет данных» (агент не падает, но источники-чипы пусты);
   при этом `manifest` 1133 строки — это его единственный источник (a5).
2. **Вкладка «Портал»** (hoba-теория/практика/задачи/extra, паразитология,
   билетные банки, chem-sdf, архивные лекции, латинские рецепты) — при живом API
   коллекций продолжает работать (a1); падает только когда ключ в
   `content_collections` не заведён или API недоступен; legacy MC-каталог и банки
   `mc-<id>` — при отсутствии банков в БД (a2).
3. **Тренажёры/учебные (StudySection, StudyTrainer, LibraryBrowser)** —
   электронограммы и банки гистологии: те же условия, что п.2 (a1).
4. **Физиология (DigestViewer, TestsHub) + тесты по неделям гистологии** —
   методички, разделы и `tests-by-week` (a1).
5. **Админка** — «Подписи электронограмм» и «Бонус-набор» переживут отключение
   только при наличии манифестов в `site_content` (MIGRATE-5 уже это делает);
   иначе — пустой экран. Датчик SystemHealth начнёт всегда показывать «контент
   не отвечает» (a3, a4).
6. **Химия** — словарь веществ (`substanceIndex`, `ruNames`) не соберётся совсем,
   потому что это build-time импорт из `public/content` (b): падение сборки, а не
   деградация.
7. **Планы предметов** — `fetchStaticPlan` (a6) рантаймом не вызывается, падений
   не будет; сломаются только тесты, читающие фикстуры (e).

Воркер и `/api/v1/**` не задеты (c): запросов к `/content/**` с сервера нет.

---

## 3. Порядок работ

Предусловие: сид-импортёр (`tools/seed/run.mjs`) покрывает все ключи из п.1(a1/a2)
— сверить ключи `content_collections` против инвентаря (`import_collections.mjs --dry`,
`--only=` при необходимости) до первого удаления fallback.

1. **Wave 1 (1–2 дн.)** — убрать fallback там, где API уже первичен:
   - в `collectionContent.loadCollection` удалить статический фолбэк (у нас уже
     есть `restoreCollectionPayload` и тесты);
   - админ-манифесты (a3): оставить только `/admin/content/*`; пробник (a4)
     переделать с HEAD статики на API/health;
   - заодно починить тесты-контракты (e), которые этот fallback пинят.
2. **Wave 2 (1–2 дн.)** — legacy MC (a2): проверить наличие всех банков из
   `mc-index.json` (+ архивных `mc-chem-archive-*`) в `public.tests`
   (`source_key=portal_mc_test:*`), затем удалить `getJson` ветки
   (`portalContent.ts:276, 348`); `loadMcIndex`/`loadMcTest` остаются с API-веткой.
3. **Wave 3 (2–3 дн.)** — индекс знаний (a5): решить, чем заменить статику
   (`manifest.json` + шарды): (i) выдать шарды через content_collections/Storage
   (уже есть `import_knowledge_db.mjs`), либо (ii) новый маршрут воркера
   `/api/v1/knowledge/manifest|shard`. +1 строка в `workers/api/src/index.ts`
   (чужой файл — вернуть строку регистрации в отчёт). Тьютор (`tutor/knowledge.ts`)
   переключить на API, сохранить грейд-градацию «индекс недоступен → отвечаю без
   источников» (поиск не должен быть точкой отказа).
4. **Wave 4 (0.5–1 дн.)** — химия (b): перенести `chem/substances.json` из
   `public/content` в `src/data` (build-time импорт) или читать из БД; поправить
   `ruNames.ts`/`substanceIndex.ts` и тесты, читающие файлы (e).
5. **Wave 5 (0.5–1 дн.)** — legacy планы (a6): удалить `fetchStaticPlan` + его
   тесты/фикстуры (или заархивировать); `SubjectStaticPlans` остаётся справочником
   имён, а не источником данных.
6. **Wave 6 (1 дн.)** — тесты и контракты (e): 29 находок — привести в порядок:
   оставить валидаторные пинги («старый путь /content/… принимается» — это
   контракт хранения), моки переписать на новые URL, `plans-api.test.tsx` остаётся
   образцом.
7. **Финал (0.5 дн.)** — гейт: `node scripts/content-static-gate.mjs` → 0 проходов,
   exit 0. Включить в CI (строка в `package.json`/workflow — чужие файлы,
   вернуть в отчёт). Только после этого — перенос `public/content` → `seeds/`
   + правка путей чтения в `tools/**` и сообщений, где путь ещё упомянут
   (`attestation-drafts.ts:85`).

Итоговая оценка: **6–10 рабочих дней**; наибольшая неопределённость — Wave 3
(индекс знаний: свой источник или новый маршрут воркера), остальные волны —
1–2 дня по списку выше.

---

## 4. Проверки / доказательства

- `node --check scripts/content-static-gate.mjs` → OK (exit 0).
- `node scripts/content-static-gate.mjs --dry` → 69 строк `file:line`, exit 1 (ист., аудит 20.12)
  (список выше, полный текст: `cache/scratch/gate-hits.txt`).
- `git log --oneline -1 scripts/content-static-gate.mjs` → `f4aeecc3
  feat(гейт): MIGRATE-15 — scripts/content-static-gate.mjs … (частичная работа
  pack-114)` — скрипт уже в HEAD незакоммиченной работы прошлого ребёнка
  (положен его коммитом; доработок к скрипту сейчас не требуется).
- 20.12 ночь (pack-177, ист.): `node scripts/content-static-gate.mjs --dry` на `36aae254` →
  **23** находки `file:line`, exit 1 (ист.; список — §6). В рабочем дереве pack-180 скрипт уже
  с `ALLOWLIST` (22 из 23) — вывод «всего 23, в allowlist 22, вне allowlist 1», exit 1 (ист.).
- 21.12 (волна 19, main @ `2e8182ef`): `node scripts/content-static-gate.mjs` → 22 строки
  `allowed:`, вне allowlist 0, **exit 0**; `--dry` → exit 0; `--self-test` → OK (exit 0).
  См. «Финальный статус» в начале файла.

---

## 5. W7 — `loadCollection(key, options)` без `_fallbackUrl` (`02dfa6d0`, pack-162)

- `src/lib/collectionContent.ts` — сигнатура `loadCollection(key, options: LoadCollectionOptions = {})`;
  поле `_fallbackUrl` удалено: вызывающий больше не может подсунуть статический
  путь и вынужден идти в `/api/v1/content-collections/<key>`.
- 12 файлов вызывающих очищены от литералов `/content/**`: `StudySection.tsx`,
  `LibraryBrowser.tsx`, `DigestViewer.tsx`, `search/model.ts`, `StudyTrainer.tsx`,
  `TestsHub.tsx`, `histology-weekly.ts` (без `HISTOLOGY_WEEKLY_URL`),
  `physiologyContent.ts`, `portalContent.ts` и 2 теста
  (`histology-weekly.test.tsx`, `collection-content.test.ts`).
- Проверки пака: гейт 44 → 23; 1875/1875; tsc 0.
- Что НЕ снято W7: архивный статический путь `mc-<id>.json` (§6, п.1) и
  тесты-контракты (§6, п.2).

---

## 6. Состав 23 остатков гейта (20.12 ночь; ист. — на 21.12 все 22 в allowlist, exit 0)

`node scripts/content-static-gate.mjs --dry` → 23 строки, exit 1 (ист., 20.12 ночь):

| Класс | Кол-во | Строки |
|---|---:|---|
| живой статический fallback (архив) | 1 | `src/lib/portalContent.ts:354` |
| тесты-контракты | 13 | `src/lib/__tests__/explanation-media.test.ts:16`; `src/lib/__tests__/media-url.test.ts:21,29,30,37,77,87`; `src/lib/__tests__/portal-mc-content.test.ts:77,85,104,112,118,127` |
| маршруты воркера (ложные срабатывания) | 6 | `workers/api/src/routes/admin/content.ts:13,164`; `workers/api/src/routes/admin/overview.ts:87`; `workers/api/src/routes/admin-content-extras.ts:184`; `workers/api/src/routes/admin-parity/content.ts:57,78` |
| комментарии / JSDoc | 3 | `src/lib/explanation-media.ts:37`; `src/lib/media-url.ts:7`; `workers/api/src/routes/srs/image-url.ts:7` |

1. **Живой fallback — один.** `src/lib/portalContent.ts:354`:
   `return getJson<PortalMcTest>(\`/content/portals/mc-${id}.json\`)` — конец
   `loadMcTest`, ветка «банка нет в API-каталоге» (архив кафедры
   `mc-chem-archive-*` и `archivedTests`: в `public.tests` без публикации
   `portal_mc_test:*`, поиск знаний ссылается на файл напрямую `?mc=chem-archive-l1`).
   Оставлено осознанно в W2 (`6ac67788`, комментарий там же). Чтобы гейт стал 0,
   нужно решить судьбу архивных банков: либо завести их в каталог API, либо
   перенести файл в `seeds/`.
2. **Тесты-контракты — 13.** Не ходят в сеть, пинят формат путей:
   `explanation-media.test.ts:16` — валидатор принимает `/content/chem/images/q-17.webp`;
   `media-url.test.ts:21,29,30,37,77,87` — `mediaUrl()` возвращает старый путь
   байт-в-байт; `portal-mc-content.test.ts:77,85,104,112,118,127` — контракт
   W2 (основные банки без `/content/`, архивный `mc-chem-archive-l1.json` — через
   статику). При переносе `public/content` → `seeds/` — переписать или оставить
   как документацию «легаси путь принимался» (план, шаг 6).
3. **Маршруты воркера — 6 (ложные).** `/content/…` — путь API под префиксом
   `/api/v1/…`, не запрос статики: `admin.post("/content/import")`,
   `admin.post("/content/package/import")`, `admin.get("/content/validate")`,
   `extras.get(\`/content/${spec.slug}\`)`, `parity.post("/content/archive")`,
   `parity.post("/content/move")`. Правка не нужна; гейт их считает всегда —
   исключение для `workers/api/src/routes/**` (или `admin`/`extras`/`parity`
   префиксов) надо решать при финале (это правка скрипта гейта, не код фичи).
4. **Комментарии — 3.** `explanation-media.ts:37` (пример относительного адреса),
   `media-url.ts:7` (контракт «старый `/content/...` = ключ»), `image-url.ts:7`
   (валидатор принимает старый путь). Не выполняются.

Итог на 20.12 ночь (ист.): из 23 строк гейта **реальных мест опоры на статику — 1**
(`portalContent.ts:354`, архивные банки); чтобы гейт дал exit 0, оставалось закрыть
его и убрать 3 комментария + договориться об исключении 6 маршрутов воркера;
дальше — финал плана (`public/content` → `seeds/`, строка гейта в CI).

**Статус на 16:20 RTZ 20.12 (паки волны 18, рабочее дерево — ист.):** `MIGRATE-15-GATE` (pack-180)
внёс ровно это — классы 2–4 (22 находки) в `ALLOWLIST` скрипта с обоснованиями
(вывод был «всего 23, в allowlist 22, вне allowlist 1», exit 1 — ист.), плюс `gate:content-static`
в `package.json` и (заявлен) шаг «Content static gate (MIGRATE-15)» в `.github/workflows/code-check.yml`;
`MIGRATE-15-W8` (pack-179) перевёл архивные банки `mc-chem-archive-*` на API.

**Финал (21.12.2026, волна 19, main @ `2e8182ef`):** `MIGRATE-15-GATE` `70e14294` (pack-180),
`MIGRATE-15-W8` `bd626b14` (pack-179) и `MIGRATE-15-W8b` `31a043ff` (pack-180/181) — в `main`;
`node scripts/content-static-gate.mjs` → 22 находки, все в allowlist, **вне allowlist 0, exit 0**
(проверено 21.12); `--self-test` → OK. Рантайм-читателей статики в `src` — 0. Осталось только
финал плана: перенос `public/content` → `seeds/content` (аудит — `docs/MIGRATE-15-FINAL-AUDIT-2026-12-20.md`,
`c8b005d1`, pack-172: 615 файлов / 68 МБ, 194 ссылки в tools/scripts/test, план 4 шага) + env
`NEXT_PUBLIC_MEDIA_BASE_URL`; шаг гейта в `.github/workflows/code-check.yml` на 21.12 в файле
отсутствует (`git grep -n "content-static" -- .github` → пусто) — добавить отдельным паком.
