# Нормализация «Физика/Математика» → дисциплины (BL-3): план и SQL-черновик

Дата: 2026-12-21 (волна 20, pack-195)
Статус: **отчёт + черновик, НЕ применять, не коммитить**
Режим: прод-БД только SELECT (`scripts/audit-schema.mjs --sql`); миграции не применялись.

Git: на старте `81fa092315e55163463449ea37968c1b9f88295f`; пока шла работа, другие дети/координатор закоммитили свои изменения (перенос `public/content → seeds/content` и docs), HEAD стал `c34f37544d9746e688ae81cc9ae7e35a4597fa78`. Чужие правки не трогал; добавлены только этот файл и SQL-черновик.

---

## 0. Главный вывод (что нужно знать до решения)

1. **Посылка BL-3 неверна.** В `backend/data/curriculum_master.json` (106 позиций, `source: "план.xlsx"`) физика и математика **есть**, причём не как «Физика»/«Математика», а как 4 реальные дисциплины с часами и контролем:
   - `Математический анализ`: s1 108 ч / 3 з.е. / Зачёт + s2 144 ч / 4 з.е. / Экзамен → **252 ч / 7 з.е.**
   - `Механика, электричество`: s1 108 ч / 3 з.е. / Зачёт + s2 144 ч / 4 з.е. / Экзамен → **252 ч / 7 з.е.**
   - `Оптика, атомная физика`: s3 108 ч / 3 з.е. / Зачёт + s4 108 ч / 3 з.е. / Зачёт → **216 ч / 6 з.е.**
   - `Теория вероятности и математическая статистика`: s3 180 ч / 5 з.е. / Экзамен → **180 ч / 5 з.е.**
   Дисциплин «Механика и динамика» и отдельного «Электричество» в плане **нет** — это одна дисциплина «Механика, электричество».
2. **Строки «Физика» и «Математика» в `public.subjects` уже есть**, но это не самостоятельные дисциплины плана: их часы/з.е./контроль — **точные копии** других строк:
   - `physics` (108 ч / 3 з.е. / Зачёт, s3) = копия `Оптика, атомная физика` s3 (`1d0ce209…`);
   - `math` (180 ч / 5 з.е. / Экзамен, s3) = копия `Теория вероятности и математическая статистика` s3 (`5511de1a…`).
3. **Черновик `20261220draft_curriculum_physics_math.sql` применять нельзя:** он предлагает `Физика = 180/5/экзамен`, `Математика = 108/3/зачёт` — это не данные `curriculum_master.json`, а перестановка местами текущих часов (`physics` уже 108/3/зачёт, `math` уже 180/5/экзамен). В `subject_gradebook_entries` для physics/math записей нет, а для всех 4 реальных дисциплин (7 семестровых строк) записи **уже есть**.
4. **Рекомендация: вариант Б** — нормализовать в 4 дисциплины на уже существующих 7 строках `subjects` (они содержат часы мастера и gradebook-записи). `physics`/`math` — временные легаси-контейнеры банков; после переноса контента их нужно погасить. Этап 1 (SQL) — активировать `optics` (s3) и `mechanics_electricity` (s2); это же чинит 28 пар расписания и план `subject_plan:optics`, которые уже сейчас висят на неактивной строке оптики.

---

## (а) Факт: что сейчас в БД и контенте (SELECT 2026-12-21)

### subjects (114 строк: 17 active со slug, 97 inactive slug = null)

| id | slug | name | курс/сем | л/п/с = всего | з.е. | контроль | active | tests | questions |
|---|---|---|---|---:|---:|---|---:|---:|---:|
| `95a82e82-42a7-4bdb-8694-9dddd0d7b4c1` | `physics` | Физика | 2/3 | 18/57/33 = 108 | 3.00 | Зачет | да | 3 | 119 |
| `d4094aa8-0c3a-48a7-965e-8c89585248bf` | `math` | Математика | 2/3 | 28/68/84 = 180 | 5.00 | Экзамен | да | 3 | 40 (27 pub) |
| `5511de1a-ab0f-42e5-8385-b06c2440628d` | `probability` | Теория вероятности и математическая статистика | 2/3 | 28/68/84 = 180 | 5.00 | Экзамен | да | 1 | 27 |
| `9ae0d620-1673-496e-9d35-5be5936fc2b7` | `математический_анализ` | Математический анализ | 1/1 | 20/57/31 = 108 | 3.00 | Зачет | да | 1 | 31 |
| `2b1e2939-bc11-47e5-acc9-c08f8822ec39` | null | Математический анализ | 1/2 | 26/42/76 = 144 | 4.00 | Экзамен | нет | 0 | 0 |
| `b048d072-0b95-416f-8072-981c8052feb5` | null | Механика, электричество | 1/1 | 20/60/28 = 108 | 3.00 | Зачет | нет | 0 | 0 |
| `2771c184-9d13-4cff-ba43-eb59e0461b6e` | null | Механика, электричество | 1/2 | 26/42/76 = 144 | 4.00 | Экзамен | нет | 0 | 0 |
| `1d0ce209-ebae-4503-8201-6727dba66add` | null | Оптика, атомная физика | 2/3 | 18/57/33 = 108 | 3.00 | Зачет | нет | 0 | 0 |
| `b2e317b4-4cc5-42cf-92d6-929a4e6ff539` | null | Оптика, атомная физика | 2/4 | 18/51/39 = 108 | 3.00 | Зачет | нет | 0 | 0 |

Часы и состав пар в `subjects` совпадают с `curriculum_master.json` (s1–s4) один в один.
Дополнительные привязки этих строк:

| строка | gradebook (`subject_gradebook_entries`) | расписание (`schedule_entries`) | exam_questions | прочее |
|---|---:|---:|---:|---|
| `physics` | 0 | 0 | 22 (`subject_slug='physics'`) | 2 `content_collections` (`lecture-set:phys` 13, `ticket-bank:physics` 119), 2 `knowledge_shards` (`lectures`,`portal`), 1 `ticket_banks`, 1 `test_curriculum_map` |
| `math` | 0 | 0 | 0 | 2 `content_collections` (`lecture-set:math` 13, `ticket-bank:math` 71), 2 `knowledge_shards`, 1 `ticket_banks`, 1 `test_curriculum_map` |
| `probability` | 1 (180/5/Экзамен, semester) | 31 | 47 | `site_content` `subject_plan:probability` (31 неделя) |
| `математический_анализ` (s1) | 1 (108/3/Зачет, semester) | 0 | 0 (сами 31 строки привязаны к s2) | — |
| Мат.анализ s2 `2b1e2939` | 1 (144/4/Экзамен) | 0 | 31* (`subject_slug='математический_анализ'`, но `subject_id` этой неактивной строки) | — |
| Механика s1 `b048d072` | 1 (108/3/Зачет) | 0 | 0 | — |
| Механика s2 `2771c184` | 1 (144/4/Экзамен) | 0 | 0 | — |
| Оптика s3 `1d0ce209` | 1 (108/3/Зачет) | **28** (2026-08-31…2027-01-11) | 0 | **`site_content` `subject_plan:optics` (28 недель, «Лекции 18 ч, практические занятия 57 ч… зачёт»)** |
| Оптика s4 `b2e317b4` | 1 (108/3/Зачет) | 0 | 0 | — |

Итого `subject_gradebook_entries` = 77, из них 7 — эти четыре дисциплины; у `physics`/`math` записей нет.
`tests` = 254, `questions` = 9772 (инвентарь 20.12). Все 8 тестов физики/математики опубликованы (`is_published=true`, `archived_at is null`).

### Тесты (SELECT `tests` + `test_questions`)

| slug subjects | test | source_key | вопросов |
|---|---|---|---:|
| physics | Физика — полный тест | `full:legacy_qbs:physics` | 119 |
| physics | Механика — базовый | `portal_mc_test:physics-phys-mech` | 5 |
| physics | Оптика — базовый | `portal_mc_test:physics-phys-optics` | 4 |
| math | Математика — полный тест | `full:legacy_qbs:math` | 40 |
| math | Производная — базовый тест | `portal_mc_test:math-math-derivatives-basic` | 4 |
| math | Векторы — базовый тест | `portal_mc_test:math-math-vectors-basic` | 5 |
| probability | Элементы теории вероятностей | `mbh-probability-elements-theory-20261105` | 27 |
| математический_анализ | Математический анализ — полный тест | `full:legacy_qbs:математический_анализ` | 31 |

Состав банков `seeds/content/portals/ticket-banks/*.json` (после переноса `public/content → seeds/content`, сделанного другими в этой волне):

- `physics.json` — 119: **88 open с непустым `topic`** (по `docs/PHYSICS-MATH-ETALONS-2026-12-05.md` §2.1 дословно совпадают с официальным списком «Механика, электричество», семестр 02), **22 open без темы** (общий курс из `tickets.json`: оптика/атом/термодинамика/ядерная/биофизика), **9 mc** (5 «Механика», 4 «Оптика»).
- `math.json` — 71: **31 open без темы с `subject_slug='математический_анализ'`** + **40 на `math`** (31 open с темами: интегральное исчисление, векторная алгебра, производная, матрицы, СЛАУ, ДУ, частные производные, функции + 9 mc).
- В `questions` у `math` 40 строк: 27 published (18 open + 9 mcq) и **13 unpublished open, чей `text_key` совпадает с вопросами `математический_анализ` (дубли, все 13)**.
- `exam_questions`: `physics` 22 (subject_id = активный physics), `probability` 47, `математический_анализ` 31 — но `subject_id = 2b1e2939…` (неактивная строка s2). API `/exam-questions` читает по `subject_slug` (`workers/api/src/routes/exam-questions.ts:55-59`), поэтому там всё видно; счётчик в карточке предмета (`workers/api/src/routes/subjects.ts:219`) считает по `subject_id` и у активной строки мат.анализа показывает 0.

### Контент/знания

- `content_collections` (70): `lecture-set:phys` (subject_slug physics, 13 items, «Медицинская и биологическая физика»), `ticket-bank:physics` (physics, 119, «Физика»), `lecture-set:math` (math, 13, «Математика»), `ticket-bank:math` (math, 71, «Математический анализ»). У `probability` и `математический_анализ` коллекций нет.
- `knowledge_shards` (41): `subject='physics'` — 2 (`lectures`, `portal`), `subject='math'` — 2 (`lectures`, `portal`); файлы знаний — `seeds/content/knowledge/physics/portal.json`, `…/math/portal.json` (в БД payload ссылается на `public/content/...` — старые пути).
- `site_content` (46): `subject_plan:optics` (slug optics, 28 недель, 18 ч лекций + 57 ч практики, зачёт), `subject_plan:probability` (31 неделя). `subject_plan:physics`/`subject_plan:math` нет.
- В коде `optics` уже ожидается как отдельный slug: `src/lib/subjectSlug.ts:11,37,60,94,116`, `src/lib/learning/modules.ts:164-168`, `workers/api/src/routes/plans.ts:154`, `tools/knowledge/lib/portals.mjs`, `seeds/content/chem/plan-optics-2025-2026.json`. **Но активной строки `subjects.slug='optics'` в БД нет.** По коду `plans.ts:178-216` RPC `medbiohim_get_student_subject_plan('optics')` ищет `subjects.slug='optics' AND is_active`, не находит и отдаёт `subject: null`, после чего fallback-запрос `.eq('slug','optics').eq('is_active',true)` тоже пуст → `/subject-plans/optics` сейчас 404, хотя план в `site_content` лежит.

### curriculum_master.json (факт против BL-3)

- Файл: `backend/data/curriculum_master.json`, 25 994 байт, 106 items, поля `{s: семестр, c: курс, name, p, l, control, self}`; `p + l + self` = всего часов (108 = 3 з.е., 144 = 4, 180 = 5, 216 = 6, 252 = 7 — 36 ч/з.е.).
- Позиции: `Математический анализ` (s1: 57+20+31=108 Зачет; s2: 42+26+76=144 Экзамен), `Механика, электричество` (s1: 60+20+28=108 Зачет; s2: 42+26+76=144 Экзамен), `Оптика, атомная физика` (s3: 57+18+33=108 Зачет; s4: 51+18+39=108 Зачет), `Теория вероятности и математическая статистика` (s3: 68+28+84=180 Экзамен).
- Слов «Физика» и «Математика» как названий дисциплин в items нет; `tracks` содержит только «Органическая и физическая химия».
- `docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md:7` («В curriculum_master.json отсутствуют данные по физике и математике») — **ошибка**. Таблица BL-3 (`:13-14`) и `database/migrations/20261220draft_curriculum_physics_math.sql:16-19` не соответствуют ни мастеру, ни БД.

---

## (б) Две модели

### Вариант А — оставить `physics`/`math` как «кафедральные контейнеры»

Суть: `physics` и `math` остаются единственными активными предметами для своих банков; 4 реальные дисциплины не активируются; часы контейнеров либо остаются текущими копиями, либо считаются «суммарными» (что ломает контроль/з.е.).

| Плюсы | Минусы |
|---|---|
| 0 изменений в `tests.source_key`, `modules/topics`, `content_collections`, `knowledge_shards`, slug-картах кода | Часы/з.е./контроль неверны: `physics` = 108/3/Зачёт (копия Оптики s3), хотя банк — 88 вопросов экзамена «Механика, электричество» + 22 общего курса + 9 mcq; `math` = 180/5/Экзамен (копия Теории вероятностей), хотя содержимое — матанализ/линейная алгебра |
| Расписание/тесты не трогаем | 4 реальные дисциплины остаются мёртвыми (0 вопросов/0 тестов), при этом у них уже есть gradebook-записи, 28 пар расписания (оптика) и `subject_plan:optics`; каталог показывает дубли по часам (physics≡оптика s3, math≡probability) |
| Минимум риска для прод-ссылок | Нельзя корректно вести зачётку/SRS по дисциплинам; `exam_questions` физики (22, общий курс) и 31 мат.анализа не ложатся в модель; противоречит `curriculum_master.json` |
| — | `/subject-plans/optics` остаётся 404; после включения уникального индекса активных slug (см. risks) дубли всё равно придётся разводить |

Совместимость со схемой: технически совместимо (тесты/расписание продолжают работать), академически — нет.

### Вариант Б — разбить на дисциплины (нормализация на существующих строках)

Суть: канон — 4 дисциплины `curriculum_master.json`; используются уже существующие 7 семестровых строк `subjects` (у них верные часы и gradebook-записи). `physics`/`math` временно остаются контейнерами легаси-банков и гасятся после переноса контента.

| Плюсы | Минусы |
|---|---|
| Часы/з.е./контроль совпадают с мастером и уже существуют в БД; новых INSERT в `subjects`/`subject_gradebook_entries` не нужно | Нужна контентная работа: разнести банк физики 119 по дисциплинам (в JSON есть `topic`: 88 open «Механика, электричество», 22 open общего курса — решение владельца, 9 mcq: 5 механика + 4 оптика), убрать 13 дублей в math, перенести тесты/модули/темы |
| Совместимо с `tests`: FK `subject_id` и уникальность `(subject_id, source_key)` позволяют переносить тест UPDATE-ом `subject_id`; `source_key` (`full:legacy_qbs:*`, `portal_mc_test:*`) не меняется | Нужны правки кода/тестов slug-карт (`subjectSlug.ts`, `portalContent.ts`, `learning/modules.ts`, `plans.ts`, `tools/subject-tests/lib/banks.mjs`, knowledge-индекс) и пересборка `knowledge_shards` |
| Совместимо с расписанием: 28 пар оптики уже ссылаются на `1d0ce209…`; после активации строки и slug `optics` всё сходится без правки расписания | `physics`/`math` после архивации: старые URL `/subjects/physics?...`, `/subjects/math?...` (search/model.ts:165-166, lectures-search-index) начнут 404 — нужен редирект/алиас или сохранение контейнеров до переноса |
| `subject_plan:optics` и RPC планов начинают работать без изменений в БД-функции (allowlist уже содержит optics/probability, `20261112_student_subject_plan_more_subjects.sql:56-63`) | Смешанный банк «Физика — полный тест» (119) нельзя разложить одним SQL: нужен контент-импорт с новыми/разделёнными тестами |
| Устраняет дубли в каталоге и позволяет вести зачётку/SRS по дисциплинам | 22 вопроса общего курса и `lecture-set:phys` («Медицинская и биологическая физика») не имеют точного соответствия в мастере — нужно решение владельца, а не догадка |

---

## (в) Рекомендуемый вариант: Б (двухэтапно), конкретные записи

### Канонические записи (после этапа 1)

| Дисциплина (как в curriculum_master) | subjects.id | курс/сем | л/п/с = всего | з.е. | контроль | slug | Статус | Итого по дисциплине |
|---|---|---|---:|---:|---|---|---|---|
| Математический анализ (s1) | `9ae0d620-1673-496e-9d35-5be5936fc2b7` | 1/1 | 20/57/31 = 108 | 3.00 | Зачет | `математический_анализ` (оставить как есть) | active | 252 ч / 7 з.е. (s1+s2) |
| Математический анализ (s2, историч.) | `2b1e2939-bc11-47e5-acc9-c08f8822ec39` | 1/2 | 26/42/76 = 144 | 4.00 | Экзамен | — (slug не нужен) | inactive | — |
| Механика, электричество (s2) | `2771c184-9d13-4cff-ba43-eb59e0461b6e` | 1/2 | 26/42/76 = 144 | 4.00 | Экзамен | `mechanics_electricity` | **inactive → active** | 252 ч / 7 з.е. (s1+s2) |
| Механика, электричество (s1, историч.) | `b048d072-0b95-416f-8072-981c8052feb5` | 1/1 | 20/60/28 = 108 | 3.00 | Зачет | — | inactive | — |
| Оптика, атомная физика (s3) | `1d0ce209-ebae-4503-8201-6727dba66add` | 2/3 | 18/57/33 = 108 | 3.00 | Зачет | `optics` | **inactive → active** | 216 ч / 6 з.е. (s3+s4) |
| Оптика, атомная физика (s4, историч.) | `b2e317b4-4cc5-42cf-92d6-929a4e6ff539` | 2/4 | 18/51/39 = 108 | 3.00 | Зачет | — | inactive | — |
| Теория вероятности и мат. статистика (s3) | `5511de1a-ab0f-42e5-8385-b06c2440628d` | 2/3 | 28/68/84 = 180 | 5.00 | Экзамен | `probability` (оставить как есть) | active | 180 ч / 5 з.е. |

- `механика` канон — строка s2 (144/4/Экзамен): банк 88 вопросов совпадает с официальным списком экзамена «Механика, электричество» (семестр 02) и именно у неё правильные часы экзамена. Альтернатива — s1 (108/3/Зачет, как биология/анатомия), но тогда банк экзамена окажется на зачётной строке; это решение владельцу.
- `оптика` канон — строка s3: на неё уже ссылаются 28 пар расписания и `subject_plan:optics`, у неё gradebook 108/3/Зачет.
- `математический_анализ` и `probability` уже канонические активные строки, менять ничего не надо.
- `physics` (`95a82e82…`) и `math` (`d4094aa8…`) — **не канонические**: gradebook-записей у них нет, часы — копии. После этапа 2 (перенос контента) — `is_active=false, slug=null`; до этого остаются контейнерами, чтобы не потерять тесты/предметные вкладки.
- **Никаких INSERT в `subject_gradebook_entries`**: 7 записей уже есть (по одной на каждую строку выше, часы совпадают с мастером). Черновик BL-3 не применять.

---

## (г) План шагов, SQL-черновик, что править в коде

### Этап 0 — проверки (read-only, уже выполнены)
См. команды/вывод в отчёте и preflight в SQL-черновике.

### Этап 1 — SQL (к применению после ревью): активировать `optics` и `mechanics_electricity`
Черновик: **`database/migrations/20261221draft_subject_normalization_physics_math.sql`** (в конце `rollback;`, не применять).
Шаги:
1. `update subjects set slug='optics', is_active=true where id='1d0ce209-ebae-4503-8201-6727dba66add'` — ожидается 1 строка; `optics` ни у кого нет; строка s3 с 108/3/Зачет.
2. `update subjects set slug='mechanics_electricity', is_active=true where id='2771c184-9d13-4cff-ba43-eb59e0461b6e'` — ожидается 1 строка; строка s2 с 144/4/Экзамен.
3. Postflight: 2 строки со slug `optics`/`mechanics_electricity`; 28 пар расписания теперь на активной оптике; `subject_plan:optics` резолвится.
4. `rollback;` — после ревью заменить на `commit;` и отдельной миграцией зафиксировать.
Черновик также содержит закомментированные блоки этапа 2 (перенос тестов/контента, архивация контейнеров, перенос `exam_questions.subject_id`) с гардами по количествам — их раскомментировать нельзя до выполнения контентной части.

### Этап 2 — перенос контента (контентная задача; после решения владельца)
1. **Математика → `математический_анализ`:**
   - 13 unpublished-дублей в `math` (text_key = вопросы мат.анализа) — архивировать/удалить после сверки;
   - 40 вопросов `math` (18 open + 9 mcq + 13 дублей — см. выше) и тесты `full:legacy_qbs:math` (40), `portal_mc_test:math-math-derivatives-basic` (4), `portal_mc_test:math-math-vectors-basic` (5) перенести на строку `9ae0d620…` (`tests.subject_id`, `questions.subject_id`; `module_id/topic_id` перепривязать к «Математический анализ — банк вопросов», иначе тест будет ссылаться на модуль контейнера);
   - `content_collections`: `lecture-set:math`, `ticket-bank:math` — `subject_slug='математический_анализ'` (либо новые ключи; согласовать с импортом);
   - 31 вопрос из `ticket-bank:math` уже соответствует 31 вопросу мат.анализа — не дублировать.
2. **Физика → `mechanics_electricity` + `optics` (+ решение по общему курсу):**
   - 88 open с непустым `topic` + 5 mcq «Механика — базовый» → `mechanics_electricity` (93 вопроса); 4 mcq «Оптика — базовый» → `optics`;
   - 22 open без темы (общий курс `tickets.json`; из них же 22 `exam_questions` physics) — **решение владельца**: оставить в контейнере `physics` как «общую физику», либо отнести к «Оптике, атомной физике»/«Механике» после ручной классификации. В мастер-плане отдельной дисциплины для них нет;
   - «Физика — полный тест» (119) разделить на тесты по дисциплинам (контент-импорт; для второго теста понадобится новый `source_key`, например `full:legacy_qbs:physics_optics`), `portal_mc_test:physics-phys-mech` (5) → `mechanics_electricity`, `portal_mc_test:physics-phys-optics` (4) → `optics`;
   - `lecture-set:phys` («Медицинская и биологическая физика», 13) — решение владельца (в мастере нет такой дисциплины); `ticket-bank:physics` (119) — разделить/перенести вместе с вопросами;
   - `knowledge_shards` `subject='physics'`/`subject='math'` пересобрать под новые subject-ключи (`tools/knowledge/build_index.mjs`).
3. **Архивация контейнеров (только после п.1–2, когда на них 0 tests и 0 questions):**
   `update subjects set is_active=false, slug=null where id in ('95a82e82-…','d4094aa8-…') and not exists (select 1 from tests t where t.subject_id=subjects.id) and not exists (select 1 from questions q where q.subject_id=subjects.id);` — ожидается 2 строки (гарды в черновике).
4. **`exam_questions`:** 31 мат.анализа сейчас с `subject_id=2b1e2939` (неактивная s2), хотя `subject_slug='математический_анализ'`. Решение: перенести `subject_id` на активную строку `9ae0d620…` (тогда счётчик карточки subjects.ts:219 совпадёт с API) либо оставить как есть, пометив несоответствие. 22 физики — по решению о 22 общих вопросах.

### Код и тесты, которые надо поправить (после этапа 2)

| Файл:строки | Что |
|---|---|
| `src/lib/subjectSlug.ts:11-24` | алиасы: `optics`, `probability`, `physics`, `math` (math алиасит `математический_анализ`); добавить `mechanics_electricity`, убрать/переопределить `physics`/`math` после архивации |
| `src/lib/subjectSlug.ts:26-45` | `SUBJECT_HAS_TICKET_BANK`: `physics`/`math`/`математический_анализ` true, `optics`/`probability` false — пересмотреть под новые банки |
| `src/lib/subjectSlug.ts:55-72, 90-102, 104-129` | display names, `CATALOG_ID_TO_SLUG`, `resolveSubjectSlug` (`оптик/атомн→optics`, `вероятн→probability` уже есть; физика/математика не резолвятся в новые slug) |
| `src/lib/portalContent.ts:131-132` | `LEGACY_PORTALS`: `physics` (lectures `phys`, mcSubjectIds `physics`), `math` — переназначить/оставить для контейнеров |
| `src/lib/portalContent.ts:158-167, 189-196` | комментарий/`LEGACY_TEST_FEEDS` (`physics:true`, `math:true`) — обновить после архивации |
| `src/lib/learning/modules.ts:35-37,157-168,615` | ключи `physics` (сейчас включает и «механика, электричество») и `optics`; добавить `mechanics_electricity` или развести names/prefixes |
| `src/app/admin/questions/page.tsx:21-23` | список предметов админки: `physics`, `math`, `математический_анализ` (добавить optics/mechanics_electricity) |
| `workers/api/src/routes/plans.ts:148-156` | `allowedPlanSlugs` содержит `optics`,`probability` (работает после этапа 1); при плане для механики — добавить |
| `src/components/search/model.ts:165-166` | поиск: `setId math/phys` → `/subjects/math`, `/subjects/physics` (ссылки на контейнеры) |
| `scripts/build-lectures-search-index.mjs:16-17,28-29` | href `/subjects/math`, `/subjects/physics` |
| `tools/knowledge/lib/portals.mjs:55-56,65-67,163`; `tools/knowledge/build_index.mjs:60-61` | мэппинг `lectures-math.json→math`, `lectures-phys.json→physics`; белый список субъектов |
| `tools/subject-tests/lib/banks.mjs:18-24` | `BANKS`: `legacy_qbs:physics`→physics, `legacy_qbs:math`→math, `legacy_qbs:математический_анализ`→математический_анализ; после переноса обновить subject/ключи |
| `tools/content/seed_subject_banks.mjs` | пере-посев банков опирается на `BANKS`/`allow-duplicate-slug`; не запускать вслепую после смены slug |
| `tools/portals/import_questions_to_supabase.mjs:70` | спец-обработка `subject_slug === "математический_анализ"` |
| `tools/content/import_collections.mjs`, `tools/knowledge/lib/portals.mjs:163` | `MC_PORTAL_SUBJECTS`/импорт коллекций по slug |
| Тесты: `src/lib/__tests__/portal-tabs-labels.test.ts:19`, `src/lib/__tests__/portal-mc-content.test.ts:16`, `src/lib/__tests__/subject-plan-next.test.ts:122-137`, `src/components/subjects/__tests__/plans-api.test.tsx:46-116`, `src/components/subjects/__tests__/portal-db-tests-entry.test.tsx`, `src/components/subjects/catalog/__tests__/catalog-dedupe.test.tsx:5,30`, `tools/subject-tests/__tests__/seed-plan.test.mjs:44-45,116-129`, `test/subject-submodules.test.mjs:169-196` | фикстуры/ожидания по `physics`/`math`/`optics` обновить точечно после правок кода (запускать только точечно, не полный прогон) |

Файл `database/migrations/20261220draft_curriculum_physics_math.sql` — устарел/основан на неверной посылке; после решения владельца его стоит помечать «не применять» или удалить отдельной задачей (я его не трогал).

---

## (д) Риски и ограничения

1. **`tests.source_key` и пересев.** При переносе теста UPDATE-ом `subject_id` ключ `source_key` остаётся прежним (`full:legacy_qbs:physics|math`, `portal_mc_test:physics-phys-*`, `portal_mc_test:math-math-*`); уникальность `tests_subject_source_key_uq (subject_id, source_key)` не нарушится. Но `tools/subject-tests/lib/banks.mjs:18-24` и `tools/content/seed_subject_banks.mjs` привязаны к старым subject; повторный посев может снова создать модуль/тест на контейнере или упасть на preflight — сначала обновить `BANKS`.
2. **`knowledge index`/`knowledge_shards`.** Шарды и файлы знаний ключуются по `subject='physics'/'math'` (`knowledge_shards`: по 2 шарда; `seeds/content/knowledge/{physics,math}/portal.json`; `tools/knowledge/build_index.mjs:60-61`). После разделения старые шарды будут отдавать вопросы/ссылки на `/subjects/physics?tab=portal`; нужна пересборка и чистка старых subject-ключей, иначе поиск/SRS ведут на архивные страницы.
3. **Portal-content тесты и legacy-конфиги.** `portalContent.ts` (`LEGACY_PORTALS`, `LEGACY_TEST_FEEDS`), фикстуры `portal-mc-content.test.ts`, `portal-tabs-labels.test.ts`, `plans-api.test.tsx` явно перечисляют `physics`/`math`/`optics`; после архивации контейнеров эти тесты упадут, пока не обновлены. Аналогично `catalog-dedupe.test.tsx` и `seed-plan.test.mjs`.
4. **Старые URL.** `/subjects/physics?tab=portal`, `/subjects/math?tab=portal` (поиск, lectures-search-index, внешние закладки) после `slug=null` у контейнеров начнут 404. Нужно решение: редирект `physics → optics/mechanics_electricity`, `math → математический_анализ` или оставить контейнеры активными дольше этапа 2.
5. **Расписание и `subject_plan:optics`.** 28 пар расписания и план оптики уже привязаны к неактивной строке `1d0ce209…`; до этапа 1 `/subject-plans/optics` отдаёт 404, а расписание ссылается на неактивный предмет. Этап 1 это чинит; без него любые правки контента на оптике бессмысленны.
6. **`exam_questions`: 22 физики и 31 мат.анализа.** 31 мат.анализа имеет `subject_id` неактивной s2-строки (счётчик subjects.ts:219 по `subject_id` даст 0 у активной); 22 физики — вопросы общего курса, для которых в `curriculum_master.json` нет отдельной дисциплины. Не переносить вслепую: решение владельца.
7. **`gradebook`.** Все 7 семестровых записей уже существуют с правильными часами; не применять `20261220draft_curriculum_physics_math.sql` (там 180/5 физике и 108/3 математике — противоречит и мастеру, и текущей БД; для physics/math записей нет, поэтому INSERT пройдёт и создаст неверные данные).
8. **Индекс активного slug.** Миграция `20261217140000_subject_active_slug_unique.sql` (частичный уникальный индекс `subjects_one_active_per_slug`) в ledger отсутствует (последняя запись `20261220100000`) и в `pg_indexes` индекса нет; в `subjects` только неиндексные `subjects_slug_idx`. Перед включением индекса убедиться, что после этапа 1 нет двух активных строк с одним slug (сейчас `optics`/`mechanics_electricity` свободны).
9. **Пути контента.** В БД `content_collections.source_path` всё ещё `public/content/portals/...`, а в репозитории другие в этой волне перенесли `public/content → seeds/content` (HEAD сменился на `c34f3754…`). При правках импорта/индекса учитывать оба пути, не перезаписывая чужие изменения.
10. **Смешанный банк физики и 13 дублей.** 88/22/9 — по `seeds/content/portals/ticket-banks/physics.json`; 13 дублей — по `text_key` `math`↔`математический_анализ` (все 13 `is_published=false`). Если переносить вопросы без архивации дублей, в `математический_анализ` появятся 13 пар-двойников и возможны конфликты `text_key` (уникального индекса сейчас нет, но логика дедупликации/поиска пострадает).
11. **Не проверено этой задачей:** HTTP-ответы `/subject-plans/optics` в прод-рантайме (деплой/вызовы API не выполнялись; вывод о 404 — по коду `plans.ts` и SELECT). Применение какого-либо SQL не выполнялось.

---

## Доказательства (команды + ключевой вывод)

```
# 1. BL-3 против curriculum_master
python3 -c "..." → в items есть:
Математический анализ: s1 p57 l20 self31 control Зачет; s2 p42 l26 self76 Экзамен
Механика, электричество: s1 p60 l20 self28 Зачет; s2 p42 l26 self76 Экзамен
Оптика, атомная физика: s3 p57 l18 self33 Зачет; s4 p51 l18 self39 Зачет
Теория вероятности и математическая статистика: s3 p68 l28 self84 Экзамен
items=106

# 2. subjects (SELECT)
id | slug | name | semester | lecture/practice/self = total | credits | control | active
95a82e82 | physics | Физика | 3 | 18/57/33=108 | 3.00 | Зачет | true
d4094aa8 | math | Математика | 3 | 28/68/84=180 | 5.00 | Экзамен | true
5511de1a | probability | Теория вероятности... | 3 | 28/68/84=180 | 5.00 | Экзамен | true
9ae0d620 | математический_анализ | Математический анализ | 1 | 20/57/31=108 | 3.00 | Зачет | true
2b1e2939 | null | Математический анализ | 2 | 26/42/76=144 | 4.00 | Экзамен | false
b048d072 | null | Механика, электричество | 1 | 20/60/28=108 | 3.00 | Зачет | false
2771c184 | null | Механика, электричество | 2 | 26/42/76=144 | 4.00 | Экзамен | false
1d0ce209 | null | Оптика, атомная физика | 3 | 18/57/33=108 | 3.00 | Зачет | false
b2e317b4 | null | Оптика, атомная физика | 4 | 18/51/39=108 | 3.00 | Зачет | false
subjects: всего 114 (active со slug 17; inactive slug null 97)

# 3. tests по slugs physics/math/probability/математический_анализ
physics: 3 теста (119 / 5 / 4 вопросов), math: 3 (40 / 4 / 5), probability: 1 (27), математический_анализ: 1 (31)

# 4. questions
physics 119 (open 110 + mcq 9), math 40 (published 27: open 18 + mcq 9; unpublished open 13),
probability 27 (mcq), математический_анализ 31 (open).
Дубли math↔математический_анализ по text_key: 13 (все unpublished).

# 5. gradebook/schedule/exam_questions/content/knowledge
gradebook 77: 7 записей у 4 дисциплин; у physics/math — 0.
schedule_entries 349: Оптика s3 1d0ce209 — 28 пар; probability — 31; physics/math — 0.
exam_questions: physics 22 (subject_id активный physics), probability 47, математический_анализ 31 (subject_id 2b1e2939 — неактивная s2!).
content_collections 70: physics 2 (13+119), math 2 (13+71), probability 0, математический_анализ 0.
knowledge_shards 41: physics 2 (lectures, portal), math 2 (lectures, portal).
site_content 46: subject_plan:optics (slug optics, 28 недель), subject_plan:probability (31 неделя); physics/math — нет.
```

---

## Формат отчёта pack-195

| id | статус | файлы:строки | доказательство (команда + вывод) |
|---|---|---|---|
| pack-195.1 | fixed | `docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md` (весь файл) | `test -f …` + `wc -l`; разделы (а)–(д) на месте |
| pack-195.2 | fixed | `database/migrations/20261221draft_subject_normalization_physics_math.sql` (весь файл) | `test -f …`; `rg -n "^(begin|update|rollback)" …` — 2 UPDATE + rollback |
| pack-195.3 | report | `docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md:7,13-14`; `database/migrations/20261220draft_curriculum_physics_math.sql:16-19` | python-разбор `backend/data/curriculum_master.json`: 4 дисциплины с часами; SELECT subjects: physics 108/3/Зачет, math 180/5/Экзамен — черновик BL-3 неверен, не применять |
| pack-195.4 | report | схема `subjects`/`tests`/`gradebook`/`schedule_entries`/`content_collections`/`knowledge_shards` | SELECT-серии из §«Доказательства»: 114 subjects (17 active), 8 тестов, 7 gradebook-записей, 28 пар оптики на неактивной строке, `optics` в БД отсутствует при наличии плана `subject_plan:optics` |

**осталось:**
- решение владельца по варианту (рекомендован Б) и по 22 вопросам общего курса физики + `lecture-set:phys` («Медицинская и биологическая физика»);
- применение этапа 1 (SQL после ревью) и контентный этап 2 (разнесение банка физики 119, удаление 13 дублей math, перенос тестов/модулей/коллекций, пересборка knowledge_shards, архивация контейнеров);
- правки кода/тестов по списку §(г) после этапа 2;
- помета/удаление устаревшего `20261220draft_curriculum_physics_math.sql`;
- проверить, что миграция `20261217140000_subject_active_slug_unique.sql` (частичный уникальный индекс) не забыта и не конфликтует с активацией slug.

**чужой файл:** `workers/api/src/index.ts` — новые маршруты не требуются (ничего не импортировал и `v1.route(...)` не добавлял); `package.json`/`package-lock.json` не трогал.
