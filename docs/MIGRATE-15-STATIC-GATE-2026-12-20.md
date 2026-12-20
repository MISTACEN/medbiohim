# MIGRATE-15 — гейт «0 запросов /content/**»: инвентарь и порядок работ

Дата: 2026-12-20. Пак: pack-114b (волна 13, повторный запуск). Контекст: MIGRATE-6
(решение 19.12, вариант B′) — зеркало `static_content:*` в `site_content` больше не
пишется; единственный канал данных — seed-импортёр (`tools/seed/run.mjs` →
`content_collections` / `site_content` / Storage). `public/content` — только источник
сидов, вне рантайма. Цель MIGRATE-15: 0 запросов `/content/**` → убрать fallback →
перенести `public/content` → `seeds/`.

Гейт: `node scripts/content-static-gate.mjs [--dry]` — статический подсчёт литералов
`/content/**` в `src`, `workers/api/src`, `next.config.ts`; находит 69 проходов,
exit 1. Скрипт дописан (HEAD: f4aeecc3, 99 строк), проверен:
`node --check scripts/content-static-gate.mjs` — OK; `--dry` — 69 строк `file:line`,
exit 1.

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
- `node scripts/content-static-gate.mjs --dry` → 69 строк `file:line`, exit 1
  (список выше, полный текст: `cache/scratch/gate-hits.txt`).
- `git log --oneline -1 scripts/content-static-gate.mjs` → `f4aeecc3
  feat(гейт): MIGRATE-15 — scripts/content-static-gate.mjs … (частичная работа
  pack-114)` — скрипт уже в HEAD незакоммиченной работы прошлого ребёнка
  (положен его коммитом; доработок к скрипту сейчас не требуется).
