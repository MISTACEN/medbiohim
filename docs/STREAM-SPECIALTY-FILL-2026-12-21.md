# STREAM-SPECIALTY-FILL: `groups.semester` / `groups.stream` и `subjects.specialty_slug` (черновик данных)

- Дата: 21.12.2026, волна 23, pack-227 (OS-CAT-05, data-пак CURR-07).
- Репозиторий: `C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main`, ветка `main`.
- `git rev-parse HEAD` на старте: `f6514b9fab8a0ccefe3fa0437750c46667791407`; к сдаче отчёта: `0a4f6adffa18c43b80f8da4e56d2f08340ee2fb8` (другие дети волны закоммитили своё).
- `git status --short` на старте: ~185 чужих `M` (data/chemistry, scripts/**, tools/**, src/components/**, workers/api/src/env.ts и др.) и `?? docs/ADMIN-DESTRUCTIVE-GUARD-REVISION-2026-12-21.md`, `?? docs/GPT-VERIFY-2026-12-21.md`, `?? src/components/test-prep/__tests__/answer-draft-wiring.test.tsx` — не трогались.
- Режим: только чтение + `begin … rollback` dry-run. Прод-БД — `SELECT`-ы и прогон черновика в транзакции с откатом (`pg` из `node_modules`, `DB_URL` из `.env.local`, `sslmode` снят, `ssl:{rejectUnauthorized:false}`, строка подключения не печаталась). Скрипты — `.tmp/pack227_*.mjs` (`.tmp/` в `.gitignore`).
- Созданы 2 файла: `database/migrations/20261221draft_stream_specialty_fill.sql` (ЧЕРНОВИК, внутри `begin; … rollback;`, НЕ применялся) и этот отчёт. Ничего не коммитилось; код, `package.json`, `workers/api/src/index.ts` не менялись.

## 0. TL;DR

| id | что | статус | где |
|---|---|---|---|
| OS-CAT-05 / groups.semester | `МБ-301` (4 курс): `semester` NULL → **7** | **fixed** (черновик, 1 строка) | SQL:131–138 |
| OS-CAT-05 / groups.semester | `МБХ-201` (2 курс): `semester` уже 3 | **already-done** (0 строк) | SQL:140–141 (комментарий) |
| OS-CAT-05 / groups.stream | `stream` остаётся `NULL` у обеих активных групп: по модели `curriculum_plan` `NULL` = «общий поток», параллельных групп нет; guard падает, если появится >1 активной группы в одном (спец, курс, семестр) с `stream IS NULL` | **report** (правило, не заполняется) | SQL:143–150, preflight 0.4 (SQL:92–103) |
| OS-CAT-05 / groups: обрубки | «лд» (`67`) и «пар» (`ре`): неактивны, курс/семестр/специальность NULL — не трогаем (CURR-09) | **report** | §6 |
| OS-CAT-05 / subjects по плану | `specialty_slug = 'mbh'` из `curriculum_plan.subject_id` (1:1) | **fixed** (черновик, 103 строки) | SQL:156–168 |
| OS-CAT-05 / subjects дубль 2/3 | неактивный дубль «Элективные курсы…» 2/3 без прямой привязки → `'mbh'` по совпадению (name, course, semester) с единственной специальностью плана | **fixed** (черновик, 1 строка) | SQL:170–184 |
| OS-CAT-05 / subjects контейнеры кафедры | активные `math` и `physics` (2/3, в плане их нет, BL-3) → `'mbh'`; явный блок, удаляется если владелец решит «не признавать контейнеры» | **fixed** (черновик, 2 строки; решение BL-3) | SQL:186–197 |
| OS-CAT-05 / subjects без соответствия | 4 плейсхолдера `b1000000-…` + «нг» остаются `NULL` | **report** (5 строк) | §6 |
| OS-CAT-05 / побочный эффект | после заполнения гейт `accessibleSubjectIds` (`tests/shared.ts:118-147`) начнёт требовать активное mbh-членство для **всех** предметов: 47 → 248 опубл. тестов; членство есть у 10 из 40 users | **report** (условие применения, §5) | §5 |

Итог черновика: `groups` — 1 строка; `subjects.specialty_slug` — 106 из 111 NULL (103 + 1 + 2); после: `mbh` 109, `NULL` 5 (было 3 / 111).

## 1. Замер прод-БД (SELECT-ы, 2026-12-21)

Скрипты: `.tmp/pack227_probe.mjs`, `probe2.mjs`, `probe3.mjs`, `probe4.mjs` (только SELECT). Время БД на момент прогона: `2026-12-20 13:43 UTC` (= 21.12.2026 00:43 RTZ+10).

### 1.1 `public.groups` — 4 строки

| id | code | name | specialty_slug | course | semester | stream | admission_year | is_active | членств (активных) |
|---|---|---|---|---|---|---|---|---|---|
| `a1000000-0000-4000-8000-000000000002` | `МБХ-201` | МБХ 201 | `mbh` | 2 | **3** | null | null | true | 15 (10) |
| `a1000000-0000-4000-8000-000000000001` | `МБ-301` | Медико-биологический 301 | `mbh` | 4 | **null** | null | 2023 | true | 0 |
| `d11bf25b-af2e-461b-8d3a-7417b5a36c0d` | `67` | лд | null | null | null | null | null | false | 0 |
| `83141daa-7397-4fc0-814e-9920b99f99f4` | `ре` | пар | null | null | null | null | null | false | 1 (0) |

Колонки: `id, code (NOT NULL, UNIQUE), name, course_number smallint CHECK 1..6, admission_year, academic_program_name, is_active, created_at, specialty_slug, stream, semester smallint`. Ограничений CHECK на `stream`/`semester` нет.
Отличия от брифа (там «МБХ-201: stream null», «МБ-301: course 4, stream null»): в БД у МБХ-201 `semester = 3` уже стоит, а `specialty_slug = 'mbh'` стоит у **обеих** активных групп. У `МБ-301` `academic_program_name = 'Медико-биологическое дело'` (текст не совпадает с названием специальности `mbh` = 30.05.01 «Медицинская биохимия») — не менялось, наблюдение.

### 1.2 Специальности и учебный план

| Факт | Значение |
|---|---|
| `public.specialties` | **1 строка**: `30.05.01`, «Медицинская биохимия», `slug = 'mbh'` (других специальностей в БД нет; `docs/vault` в репо отсутствует, значение `'mbh'` подтверждено таблицей `specialties` и кодом: `useContentPackagePanel.ts:12`, `files.ts:109`, `tests/shared.ts:137-145`) |
| `public.curriculum_plan` (применён pack-196) | **106** позиций; `specialty_slug = 'mbh'` у всех 106; `stream` null у всех 106; `subject_id` заполнен у всех 106 и указывает на **106 разных** строк `subjects` (1:1, ни одна строка не связана с двумя специальностями) |
| Раскладка плана | 1/1–6/12; курс 2 → семестры 3 и 4; курс 4 → семестры 7 и 8 |

### 1.3 `public.subjects` — 114 строк, `specialty_slug` 3/114

| Срез | Кол-во |
|---|---|
| Всего / `specialty_slug IS NOT NULL` / `NULL` / активных | 114 / **3** / **111** / 19 |
| Уже `mbh` (3) | «Гистология, цитология» 2/3 (`977d78ca-…`, активна, `histology`); «Гистология, цитология» 2/4 (`6833cf01-…`, неактивна); «Теория вероятности и математическая статистика» 2/3 (`5511de1a-…`, активна, `probability`) |
| NULL с прямой привязкой к плану (`curriculum_plan.subject_id`) | **103** |
| NULL без прямой привязки | **8**: `math` (2/3, активен), `physics` (2/3, активен), «Элективные курсы…» 2/3 (`a80528cd-…`, неактивен, дубль активного `1a50a79e-…`), «Анатомия», «Биохимия», «Физиология», «Микробиология» (`b1000000-…-0001..0004`, курс/семестр null, неактивны), «нг» (1/–, неактивен) |
| NULL, совпадающие с планом по (lower(name), course, semester) | 104 → из них 103 уже по прямой привязке; лишняя — `a80528cd-…` (дубль «Элективные курсы…» 2/3) |

### 1.4 Календарь (для правила семестра)

- `academic_years`: `2026/2027` — `is_current = true`.
- `academic_sessions` `is_current = true`: **2 курс, 3 семестр** (31.08.2026 14:00Z → 29.01.2027 14:00Z; «теоретическое обучение 01.09.2026–21.01.2027… весенний семестр с 08.02.2027»).
- `academic_calendar_periods` `is_current = true`: «Теоретическое обучение», 2 курс, 3 семестр (осенний семестр 2026/2027).
- `academic_sessions` по 4 курсу есть только за 2025/2026 (7 и 8 семестры) — для 2026/2027 запись на 4 курс ещё не заведена.

## 2. Правила заполнения

### 2.1 `groups.semester` (П1)
- Текущий период — осенний семестр 2026/2027, у 2 курса это семестр 3 (`academic_sessions.is_current`), т.е. для осеннего семестра `semester = 2N − 1` (у 2 курса 3 ✓).
- `МБ-301`: 4 курс → `2·4 − 1 = 7`. Подтверждения: `admission_year = 2023` (2023/24 — 1 курс, 2026/27 — 4-й); в `curriculum_plan` у 4 курса семестры 7 и 8; осенний семестр 4 курса — нечётный, т.е. 7. → **7**.
- `МБХ-201`: уже 3 → UPDATE не нужен (`semester IS NULL` дал бы 0 строк).
- Защита: preflight 0.3 требует, чтобы текущая сессия была осенней (нечётной) — иначе exception; preflight 0.5 требует активную МБХ-201 (2 курс, семестр 3) — снимок 2026-12-21.

### 2.2 `groups.stream` (П2)
- По модели `public.curriculum_plan` (pack-196, §4.1): `stream IS NULL` = «общий поток»; потоковая позиция = отдельная строка плана с меткой `stream`, совпадающей с `groups.stream`.
- Активных групп две, каждая — **единственная** в своём `(specialty_slug, course_number, semester)`: `mbh/2/3` и `mbh/4/7` (после П1). Параллельных групп нет → ярлык потока не нужен и не придумывается: `stream` остаётся `NULL` у обеих (и у двух неактивных обрубков — тоже).
- Guard (preflight 0.4): если в одном `(спец, курс, семестр)` окажется >1 активной группы с `stream IS NULL` — exception «assign stream first». Применимость правила «null = общий поток» гарантирована этим guard-ом.
- В `curriculum_plan` `stream = null` у всех 106 позиций → потоковых позиций нет; потоковые метки вводить не из чего (не выдумываем).
- Шаблон на будущее (когда появятся 2+ группы на курсе) — в комментарии SQL:143–150: `update public.groups set stream = '<метка>' where id = '<uuid>' and stream is null;` + парные потоковые позиции в `curriculum_plan` с тем же `stream`.

### 2.3 `subjects.specialty_slug` (П4) — все UPDATE с `WHERE s.specialty_slug IS NULL`
1. **2.1 основное** (SQL:156–168): `subjects` привязан к позиции плана (`curriculum_plan.subject_id = subjects.id`) → `specialty_slug` позиции плана (`mbh`). Условие однозначности: у `subject_id` ровно одна специальность в плане (`having count(distinct specialty_slug) = 1`; в БД уже 0 конфликтов + preflight 0.6). Ожидаемо **103**.
2. **2.2 запасное** (SQL:170–184): `specialty_slug IS NULL`, прямой привязки к плану нет, но `(lower(btrim(name)), course_number, semester)` совпадает ровно с одной специальностью плана → её `specialty_slug`. Ожидаемо **1** (`a80528cd-…`, неактивный дубль «Элективные курсы…» 2/3; позиция плана 2/3 привязана к активному двойнику `1a50a79e-…`).
3. **2.3 контейнеры кафедры** (SQL:186–197): активные `subjects` со `slug IN ('math','physics')`, курс 2/семестр 3, `specialty_slug IS NULL` → `'mbh'`, при условии, что в `specialties` ровно одна строка `'mbh'`. Ожидаемо **2**. Основание: 2/3 — курс/семестр активной группы МБХ-201 (`mbh`), часы контейнеров — донорские из плана (BL-3: `physics` 108 ч/3 з.е., `math` 180 ч/5 з.е.), в `curriculum_plan` их нет. Решение владельца по BL-3 («признать контейнеры позициями плана или переименовать», pack-195) не принято → блок выделен отдельно и помечен «удалить, если „не признавать“» (тогда ожидается 104, а не 106, и postflight-assert 109/5 надо поправить на 107/7).
- Не заполняются (остаются NULL): 4 плейсхолдера `b1000000-…` (без курса/семестра, неактивны, в плане соответствий нет) и «нг» (1 курс, semester null) — см. §6.

## 3. SQL-черновик: карта файла

`database/migrations/20261221draft_stream_specialty_fill.sql` (291 строка; в заголовке — правила и список побочных эффектов):

| Строки | Что |
|---|---|
| 1–55 | шапка: снимок, правила П1–П4, побочный эффект, «НЕ ПРИМЕНЯТЬ» |
| 57 | `begin;` |
| 62–124 | preflight-DO: 0.1 одна специальность `mbh`; 0.2 пары 2/3 и 4/7 в плане; 0.3 текущая сессия осенняя; 0.4 нет >1 активной группы с `stream IS NULL` в одном (спец, курс, сем); 0.5 МБХ-201 = 2/3; 0.6 план 1:1 без разных специальностей; `raise notice` со счётчиками «до» |
| 131–138 | `update groups set semester = 7` — МБ-301, `… and semester is null` |
| 143–150 | `groups.stream`: комментарий-правило + шаблон на будущее (активного UPDATE нет) |
| 158–168 | `update subjects … from curriculum_plan` (правило 2.1) |
| 172–184 | `update subjects …` запасное по (name, course, semester) (правило 2.2) |
| 189–198 | `update subjects …` math/physics → `'mbh'` (правило 2.3) |
| 202–244 | postflight-DO: `subjects NULL = 5`, `mbh = 109`, все привязанные к плану совпадают с планом по специальности, МБ-301 sem 7, МБХ-201 sem 3, обрубки «лд»/«пар» не изменены; `raise notice` со счётчиками «после» |
| 246–266 | контрольные SELECT-ы (комментарии) для оператора |
| 270–287 | откат после применения (комментарий, `begin; … commit;`): МБ-301 semester → NULL; `specialty_slug = NULL` у всех `mbh`, кроме трёх исходных id |
| 291 | `rollback;` |

## 4. Dry-run: доказательства

Все прогоны — на прод-БД, в транзакции с `ROLLBACK`; состояние до и после совпадает (ничего не сохранено).

1) **Файл целиком «как есть»** (`begin; … rollback;` одним запросом) + отдельный прогон «тело без begin/rollback, затем postflight-SELECT-ы в той же транзакции, затем ROLLBACK» — `.tmp/pack227_dryrun.mjs`:

```
$ node .tmp/pack227_dryrun.mjs
error: null ; verbatimOk: true ; verbatimErr: null ; unchanged: true
notices:
  pack-227 preflight ok: current session 2/3, curriculum_plan=106, subjects spec=3, null=111
  pack-227 postflight ok: subjects null=5, mbh=109, groups: МБХ-201 sem=3, МБ-301 sem=7
MID (в транзакции, до ROLLBACK):
  specDist: mbh 109 | (null) 5
  groups: МБ-301 semester 7, МБХ-201 semester 3, stream null у обеих, «лд»/«пар» неактивны
  planSame: linked 106 | same_spec 106
  nullList (5): Анатомия, Биохимия, Микробиология, нг, Физиология
AFTER (после ROLLBACK):
  specDist: (null) 111 | mbh 3 ; МБ-301 semester null → unchanged: true
```

2) **Rowcount каждого UPDATE** (по одному, в одной транзакции, затем ROLLBACK) — `.tmp/pack227_counts.mjs`:

```
$ node .tmp/pack227_counts.mjs
{ "count": 4, "rows": [
  { "stmt": "update public.groups g",     "rowCount": 1 },
  { "stmt": "update public.subjects s",   "rowCount": 103 },
  { "stmt": "update public.subjects s",   "rowCount": 1 },
  { "stmt": "update public.subjects s",   "rowCount": 2 } ],
  "afterNull": 5, "afterRollbackNull": 111,
  "afterRollbackGroup": { "code": "МБ-301", "semester": null } }
```

3) **Идемпотентность** (тело дважды в одной транзакции, затем ROLLBACK) — `.tmp/pack227_idem.mjs`:

```
run1: ok ; run2: ok (idempotent) ; nullAfter2: 5
notices: preflight(… spec=3, null=111) → postflight(null=5, mbh=109) → preflight(… spec=109, null=5) → postflight(null=5, mbh=109)
finalNull: 111 ; finalMbh301: { semester: null }
```

4) **Исходные SELECT-ы** — `.tmp/pack227_probe.mjs`, `probe2.mjs`, `probe3.mjs`, `probe4.mjs` (результаты сведены в §1). Ключевые:

```
subjects_total: { n: 114, with_spec: 3, active: 19 }
curriculum_plan: n=106, with_spec=106, with_stream=0, linked=106, containers=106 ; по спец: mbh 106
subjects null с привязкой к плану: n=103 ; совпадение по name+course+semester: 104
subjects null без привязки: 8 (math, physics, 4 × b1000000-…, нг, Элективные… a80528cd)
specialties: [{ code: "30.05.01", name: "Медицинская биохимия", slug: "mbh" }]
academic_sessions is_current: course 2, semester 3
```

Синтаксис SQL проверен исполнением на PostgreSQL (dry-run): ошибок нет, всё тело выполнилось, notice-ы preflight/postflight сработали.

## 5. Побочный эффект заполнения: гейт по специальности в тестах (важно для решения о применении)

`workers/api/src/routes/tests/shared.ts:118-147` (`accessibleSubjectIds`): если у предмета `specialty_slug` непустой, пользователь видит тесты/вопросы предмета только при наличии **активного членства в активной группе той же специальности** (`group_memberships.is_active and groups.is_active and groups.specialty_slug = subjects.specialty_slug`), без обхода для ролей. Той же функцией гейтятся: каталог и банки тестов (`tests/01-catalog.ts:53`, `tests/03-banks.ts:126,192`) и AI-разбор вопроса (`ai/breakdown.ts:241` → 403 «Этот вопрос недоступен для вашей специальности»).

Факт до/после (SELECT, 2026-12-21):

| | до заполнения | после заполнения |
|---|---|---|
| предметов с `specialty_slug` | 3 | 106 (109 строк с учётом неактивных) |
| опубликованных тестов на активных предметах, под гейтом | 47 (из 248; 201 — на предметах без `specialty_slug`) | 248 (все 13 активных предметов) |
| вопросов на активных предметах без `specialty_slug` | 8 113 | 0 |
| users с активным mbh-членством | 10 из 40 (МБХ-201: 10 активных членств, из них 7 users с профилем 2/3) | те же 10 из 40 |

Т.е. после применения тесты станут недоступны ~30 из 40 пользователей без активного членства в МБХ-201 (включая преподавателей/админов без членства — обхода по роли в `accessibleSubjectIds` нет), пока им не выдано членство. Побочный эффект не создаётся этим паком: `specialty_slug = 'mbh'` уже стоит у гистологии и теории вероятности (самые наполненные предметы), гейт уже работает для них.

**Рекомендация (чужой файл, отдельным паком до применения этого черновика):** в `accessibleSubjectIds` добавить обход для ролей staff/teacher/admin (через `getCallerRoles`, как в `files.ts:54,97-98`) и/или трактовать «нет активного членства ни в одной группе → нет ограничения по специальности»; либо перед применением выдать активное членство в МБХ-201 всем пользователям, кому нужны тесты. Черновик написан так, чтобы данные можно было применить сразу после этого решения; предупреждение вынесено в шапку SQL (строки 47–53) и в postflight не влияет.

Прочее: `files.ts:108-129` — для файла, привязанного к материалу с предметом `mbh`, доступ к скачиванию проверяется той же логикой членства (`hasSpecialtyAccess`, без ролевого обхода) — но в прод-БД `materials.file_id` пуст (по отчёту pack-196), поэтому на сегодня эффекта нет; `subjects.specialty_slug` в `subjects.ts` — только select/запись админом, фильтров доступа нет.

## 6. Report: что осознанно не заполнено / не тронуто

1. **`groups.stream`** — `NULL` у всех 4 групп; по правилу «null = общий поток» у единственных активных групп на курсе менять нечего (§2.2). Нужен, только когда появятся параллельные группы; тогда же — потоковые позиции `curriculum_plan`.
2. **Неактивные группы «лд» (`67`, id `d11bf25b-…`) и «пар» (`ре`, id `83141daa-…`)** — курс, семестр, специальность, поток `NULL`; заполнить нечего (нет курса), трогать не стал; у «пар» 1 неактивное членство. Кандидаты в CURR-09 (чистка).
3. **`МБ-301.academic_program_name = 'Медико-биологическое дело'`** при `specialty_slug = 'mbh'` (30.05.01 «Медицинская биохимия») — текст не менялся, нужно решение владельца, это название программы или устаревший текст.
4. **5 строк `subjects` с `specialty_slug IS NULL` после заполнения** (вне плана, не контейнеры): 4 плейсхолдера `b1000000-0000-4000-8000-000000000001..0004` («Биохимия», «Анатомия», «Физиология», «Микробиология»; курс/семестр NULL, неактивны, у Биохимии 2 модуля и у Анатомии 1 модуль — сироты) и «нг» (`ee95cc39-…`, 1 курс, semester NULL, неактивен, 1 занятие в расписании). Специальность для них не выводится из плана; CURR-09.
5. **`math` и `physics`** — заполнены по правилу 2.3 (`report`-решение BL-3, см. §2.3); если владелец решит иначе — удалить блок SQL:186–197 (и поправить ожидания postflight: 104 заполнено, `mbh` 107, `NULL` 7).
6. **`users.course_number`/`users.semester`** — не относятся к паку; не трогались (у 2 членов МБХ-201 профиль без курса/семестра).

## 7. Чужие файлы

- `workers/api/src/index.ts` — **не трогался**. Новых маршрутов этот пак не вводит (только SQL-данные + отчёт), поэтому строк для регистрации координатору добавлять не нужно: чужой файл: `workers/api/src/index.ts` — без изменений.
- `package.json` / `package-lock.json` — не трогались, изменений не требуется.
- `workers/api/src/routes/tests/shared.ts` — не мой файл и не мой пак; предлагаю отдельным паком обход гейта по ролям перед применением черновика (§5).
- `data/chemistry/part1-collection-2026-11.json` (pack-216), `src/components/{admin,teacher,physiology,portals}` (pack-221), `src/components/search/**` (pack-223), `src/components/subjects/**` (pack-214), `src/app/subjects/**`, `src/lib/api/subjects.ts` — не трогались.
- `database/migrations/20261220draft_curriculum_catalog.sql`, `docs/CATALOG-CURRICULUM-AUDIT-2026-12-21.md`, `docs/MEDBIOHIM-OS-CATALOG-GAP-2026-12-21.md` — pack-196/191, только читал (источник модели `curriculum_plan`).

## 8. Осталось / не проверялось

- Применение черновика (сознательно: пак — черновик + отчёт; и см. §5 — сначала решение по гейту и по BL-3).
- Живой UI/API-прогон после заполнения (браузер, каталог тестов для пользователя без группы) — не делался; эффект гейта оценён по коду и SELECT-ам.
- «Фильтр каталога по группе студента» и «позиция потока → свой `subject_id`» (вторая половина OS-CAT-05) — это код API/UI (план-режим каталога, CURR-02/CURR-03), в этот data-пак не входят.
- `backend/data/curriculum_master.json` сверялся через `curriculum_plan` (106 позиций уже в БД); сам JSON не парсил повторно — расхождений нет по отчёту pack-196 и данным плана.
- Не проверялось, есть ли `users`-записи без членства, которым по смыслу нужны тесты уже сейчас (30 из 40 без активного mbh-членства — цифра из §5; кто из них студент/преподаватель — в `users` роли не хранятся в колонке таблицы, роли в другом месте).
