# CHEM-BOOK-SEEDS-312 — seeds банка книги 3.12 синхронизированы с прод-БД (49, 51)

Дата: **2026-12-23** · волна 38, pack-303 · ветка `main`.
Правка: только `seeds/content/portals/mc-chem-book-3-12.json` (2 записи) + этот отчёт.
В прод-БД — только `SELECT` (по `DB_URL` из `.env.local`, как в `tools/chem/check_answers_vs_book.mjs:108-121`).
Временные скрипты: `cache/scratch/pack-303/` профиля (вне репозитория).

## 1. Было → стало (`seeds/content/portals/mc-chem-book-3-12.json`)

| id | поле | было (`HEAD`) | стало | строки |
|---|---|---|---|---:|
| 49 | `answer` | `null` | `"содержит ядро пиридина"` | 209 |
| 49 | `selfCheck` | `true` | `false` | 210 |
| 49 | `answer_source` | — (нет поля) | `"otvety.md:469 (ключ 2; подтверждено methodichka-2026-12-14.json)"` | 212 |
| 51 | `answer` | `null` | `"пиррол и пиридин"` | 225 |
| 51 | `selfCheck` | `true` | `false` | 226 |
| 51 | `answer_source` | — (нет поля) | `"otvety.md:471 (ключ 3; по химии спорно — pack-288, docs/CHEM-B277B-CHECK-2026-12-23.md §5)"` | 228 |

`count` (35), `id`, `text`, `options`, `page` не менялись: `git diff --stat` → `1 file changed, 8 insertions(+), 6 deletions(-)`
(добавлены строки `answer_source` и запятые после `page`).

Оформление полей — как у соседей по файлу: `answer` → `selfCheck` → `page` → `answer_source` (ср. id 13, строки 22-26).
У соседей `answer_source` — короткие токены (`book2-vision-page` — 45 шт., `methodichka-2026-12-14` — 168 шт. по всем `mc-chem-book-3-*.json`);
информативные значения с `file:line` взяты дословно из брифа и проверяются соседним конвенциям не противоречат (поле нигде не валидируется по enum — `rg -n answer_source src workers tools scripts test` даёт только писателей:
`tools/chem/fill_from_vision_keys.py:67`, `fill_answers_from_typed.py:73`, `fill_answers_from_keytable.py:90`, `apply_vision_answers.py:66`).

После правки (`node cache/scratch/pack-303/verify_seeds.mjs`):

```
count field: 35 | questions.length: 35
answer null/empty ids: []
selfCheck true ids: []
choice without 'correct': 49,51
```

**Замечание (вне allowlist, не правил):** у 49 и 51 нет числового `correct`, который есть у остальных choice-вопросов (id 13…48);
после `selfCheck:false` вопрос считается «с эталоном» (`answer` заполнен), но индекс варианта не задан. Банк в архиве и в `mc-index.json`
только в `archivedTests` (в живых `tests` его нет — проверено: `live has false`), поэтому `test/portal-content.test.mjs` его записи не перебирает;
`correct` не входил в allowlist — решение за координатором (для 49 это `1`, для 51 — `2`, если считать 0-based по `options`).

## 2. Источник ответов

| id | источник | факт |
|---|---|---|
| 49 | `docs/methodichki/metodichka-1-zadaniya/otvety.md:469` — `| 11 | В | 30 | никотиновая | 49 | 2 |` | ключ **2** = вариант «содержит ядро пиридина». Подтверждено `data/chemistry/methodichka-2026-12-14.json`: `{"nums":[49],"topic":"Тема 3.12…","answer":"2","text":"Структуре пиридоксаля…"}` |
| 51 | `docs/methodichki/metodichka-1-zadaniya/otvety.md:471` — `| 13 | 4 | 32 | имидазол | 51 | 3 |` | ключ **3** = вариант «пиррол и пиридин». **Химически не утверждается** (см. §5) |

## 3. Чем served банк `chem-book-3-12` — прод-БД, не seeds JSON

Код (путь студента):

- `src/lib/portalContent.ts:274` `loadMcIndex()` — каталог только из API (`fetchTestsCatalog()`, `public.tests`, `source_key=portal_mc_test:*`); комментарий :276 — «статический `mc-index.json` в рантайме не читается (MIGRATE-15, Wave 2)».
- `src/lib/portalContent.ts:333` `loadMcTest(id)` → `:338` `fetchTestBank(entry.apiId)`; `:355` — «Статического файла-запасного пути больше нет (MIGRATE-15, финал)». Компонент — `src/components/portals/LegacyMCTests.tsx:10,50`.
- `src/lib/collectionContent.ts:51-53` `fetchTestBank` → `endpoints.tests.detail(testId, "view=bank&mode=solution")` (HTTP API воркера).
- `workers/api/src/routes/tests/03-banks.ts:173-175` — тест читается из `public.tests` (`is_published=true`, `archived_at is null`); `:284` — ответ `ok({ test, questions, source: "db", view })` — **`source: "db"`**.
- `seeds/content/portals/*.json` в рантайме сайта не читаются; их читают только сборочные/проверочные инструменты и индекс знаний (`tools/knowledge/lib/portals.mjs:34` `PORTALS_DIR = "seeds/content/portals"`, обход рекурсивно `:204-210`, SKIP только `mc-index.json` и `ticket-banks/index.json`).

Прод-БД (`SELECT`, 23.12):

| что | значение |
|---|---|
| `public.tests` строка | `id=b58608e1-d607-46e9-b16e-b25c670dfd0f`, `source_key=portal_mc_test:chem-book-3-12`, `title=«Шестичленные гетероциклические соединения — тесты (сборник ДВГМУ, тема 3.12)»`, `is_published=true`, `archived_at=null`, `order_index=530` |
| `public.test_questions` | **12** связей (order_index 0…11) |
| `public.questions` c `source_key like 'portal_mc:chem-book-3-12:%'` | **12** строк: id 13,14,15,38,39,40,42,46,47,48,49,51; у всех `answer_status='known'`, `is_published=true`, `module_id=3dfb946f-6b80-4b76-8755-7c858d6f7538` |
| 49 | `answer_status='known'`, `answer='содержит ядро пиридина'` |
| 51 | `answer_status='known'`, `answer='пиррол и пиридин'` |

**Вывод:** студент получает банк из **прод-БД** (12 вопросов), а `seeds/.../mc-chem-book-3-12.json` (35 вопросов) — источник для инструментов и индекса знаний; правка seeds приводит seeds к БД, но на выдачу сайта не влияет (её определяют строки БД).

## 4. 12 в БД против 35 в seeds — не потеря, а неполный импорт черновика

- Прод-БД содержит ровно те 12 id, что лежат в черновике `data/chemistry/book/mc-chem-book-3-12.json` (`count 12`: id 13,14,15,38,39,40,42,46,47,48,49,51; у всех черновых `answer:null`, `selfCheck:true` — проверено чтением файла; то же `docs/CHEM-B277B-2026-12-22.md:7` — «черновики … 3.12: 12 — все `answer: null`»). Т.е. в БД импортирован именно 12-вопросный черновик, а не сайтовый банк 35 вопросов.
- В `seeds/content/portals/mc-index.json:367-375` архивная запись о банке тоже `count: 12`, `archivedAt: "2026-12-10"`, `archivedReason: «Дублирует тесты БД local:t-orgchem-* …»`.
- **23 id из seeds в БД отсутствуют:** 21, 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33, 34, 35, 36, 37, 41, 43, 44, 45, 52, 53. Из них 22 — `kind:"text"` (id 21-37, 41, 43-45, 52, 53), плюс choice **id 28** («Соединение… цитозина и азотистой кислоты», `answer:"урацил"`, `page:null`, `answer_source:"methodichka-2026-12-14"`).
- Предложение (без правок в этом пакете): это архивный банк (`archivedTests`), дыра в БД — следствие импорта черновика, а не потеря ответов. Если банк должен быть доступен в API целиком, координатору нужно решить: (1) дозагрузить 23 вопроса в `public.questions` + `test_questions` (идемпотентно по `source_key=portal_mc:chem-book-3-12:<id>`; для 22 текстовых — `type=short_answer`/`is_closed=false`, у 28 — choice с `options`), либо (2) оставить как есть — банк архивный и в каталог не показывается. Отдельно: строка `tests` в БД `is_published=true`, а `isArchiveBankId` (`src/lib/portalContent.ts:241`) исключает из ленты только `chem-archive-*` и `orgchem-chem-kinetics`, т.е. `chem-book-3-12` из API-каталога не исключается (в отличие от `mc-index.json`, где он в архиве) — стоит проверить, не висит ли он в ленте legacy-MC.

## 5. Пометка про 51 (не утверждать химически)

- Ключ сборника: `otvety.md:471` → «3», вариант 3 в seeds — «пиррол и пиридин»; ровно это и хранит прод-БД (`answer='пиррол и пиридин'`).
- Но, `docs/CHEM-B277B-CHECK-2026-12-23.md` §5 (:131, детали :145-158): варианты задания 51 в книге — **рисунок** `img/m1-p103-t51.png` (вопрос физически на с. 103, т.е. в теме 3.13), ключ «3» с рисунком не сверялся; по химии структурные изомеры — пары **2** (пиразин/пиримидин, C₄H₄N₂) и **5** (хинолин/изохинолин, C₉H₇N), а не 3 (пиррол C₄H₅N и пиридин C₅H₅N — разный состав).
- `methodichka-2026-12-14.json` для `nums:[51]` хранит `answer:"1,2,3,4"` и `topic: 3.13` — сдвиг парсера (там же, :155), независимого подтверждения нет.
- Итог: seeds приведены к БД и к ключу сборника; в `answer_source` это прямо помечено. Ни `answer`, ни отчёт не утверждают, что пара 3 химически изомерна — перед публикацией/показом эталона 51 нужна сверка с рисунком `m1-p103-t51.png` (или замена варианта/ключа).

## 6. Проверки (из корня репозитория, 23.12)

| команда | до правки | после правки |
|---|---|---|
| `node --test test/portal-content.test.mjs` | 11 pass / 0 fail | **11 pass / 0 fail** (tests 11, pass 11, fail 0) |
| `node --test test/architecture-fitness.test.mjs` | 6 pass / 0 fail | **6 pass / 0 fail** (tests 6, pass 6, fail 0) |
| `node tools/knowledge/build_index.mjs --check` | exit **0** — `--check: индекс актуален (42 файлов, 14990329 байт)` | **exit 1** — см. ниже |
| `node --test tools/knowledge/__tests__/idempotent.test.mjs` | 3 pass / 0 fail | **2 pass / 1 fail** — см. ниже |

`--check` после правки (вывод дословно):

```
--check: индекс устарел, пересоберите `node tools/knowledge/build_index.mjs`
  устарел: chemistry/portal-2.json (346800 -> 347127 знаков)
  устарел: chemistry/portal-3.json (368378 -> 368842 знаков)
  устарел: manifest.json (41508 -> 41508 знаков)
```

`idempotent.test.mjs` после правки:

```
ℹ tests 3
ℹ pass 2
ℹ fail 1
✖ индекс на диске совпадает с пересборкой (--check) (1820.8534ms)
  AssertionError [ERR_ASSERTION]: устарел: chemistry/portal-2.json
```

Причина: индекс знаний читает `seeds/content/portals/**` и хранит sha256 входов (`tools/knowledge/build_index.mjs:19`,
`seeds/content/knowledge/manifest.json` → `inputs["seeds/content/portals/mc-chem-book-3-12.json"] = {"sha256":"7df726bd…","bytes":16751}` —
это sha исходной версии; текущая после правки — `f2814433…`, 17065 байт). В шардах `seeds/content/knowledge/chemistry/portal-2.json`
вопросы 49 и 51 сейчас лежат без ответа как `"kind":"portal-selfcheck"`, `"text":"Вопрос для самопроверки: …"` — после пересборки они станут
`portal-question` с «Ответ: …».

**НЕ пересобирал:** `seeds/content/knowledge/**` вне allowlist. **Нужна пересборка индекса координатором:**
`node tools/knowledge/build_index.mjs` (затронет `seeds/content/knowledge/chemistry/portal-2.json`, `portal-3.json`, `manifest.json`).

## 7. Чужие файлы / вне allowlist

- В рабочем дереве на момент правки были чужие изменения (не мои, не трогал): `?? tmp_sc.mjs` (был до старта; к концу прогона в `git status` уже нет), `?? docs/QA-SELFCHECK-LIVE-2-2026-12-23.md` (появился во время прогона — работа pack-304).
- Замечено, но не правилось (вне allowlist): в этом же seeds-файле у choice-вопросов **id 42** (`answer:"изониазид"`, вариант 1; витамин PP — это никотинамид/никотиновая кислота, вариант 1 «никотинамид») и **id 47** (`answer:"этанол"`, вариант 2; лактим-лактамная + кето-енольная таутомерия — урацил, вариант 1) ответы не соответствуют тексту вопроса; те же значения хранит прод-БД (`portal_mc:chem-book-3-12:42` → `изониазид`, `:47` → `этанол`). Кандидаты на отдельный пак.
