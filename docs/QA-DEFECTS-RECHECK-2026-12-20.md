---
tags: [qa, prod, medbiohim, defects, recheck]
date: 2026-12-20
wave: 15
pack: 148
repo_head: 4806b3bd
source: docs/QA-DEFECTS-PROD-2026-12-07.md
---

# QA-DEFECTS-PROD-2026-12-07 — перепроверка 20.12.2026 (pack-148)

Проверка «что из прод-дефектов 07.12 ещё воспроизводимо» на `main` @ `4806b3bd`
(рабочее дерево грязное — 117 записей других паков, не трогалось). Только чтение:
код/контент/тесты + `SELECT` в прод-БД (node + pg, `DB_URL` из `.env.local`, без вывода
строки подключения) + read-only GET к прод-воркеру под QA-учёткой (пароль не печатался).
Ничего в коде, данных и прод-БД не менялось.

Критерии статуса в таблице: **закрыт** — фикс/тест/прод подтверждают; **открыт** —
симптом воспроизводится на `main`/проде; **неясно** — нужен внешний шаг/решение.

## Сводная таблица

| ID | суть | статус | доказательство (commit/test/код/прод) | что делать | в очередь? |
|---|---|---|---|---|---|
| QA-01 | `/materials/:id/file` → 404 при 200 на `file-url` | **открыт** | Живой прод: `file-url` 200 (`candidates_count: 6`, `available: true`), `file` → 404 `FILE_NOT_FOUND` (id `112cd8b2-…`). Код: `workers/api/src/routes/materials/02-file.ts:69` (`available` по числу кандидатов), `:82-180` (`FILE_NOT_FOUND` после Blob+external). В БД: 531 published, `file_id` нет ни у одного; `source_key` = `vuz:*` → кандидаты `vuz:…` не существуют в Blob. 47 материалов с неразрешимым `source_key` без `external_url` → 404; 10 с `external_url` (атласы) → 200 (проверено `HEAD` на `e07970e7-…`) | не считать `candidates_count` признаком наличия файла; либо проверять объект/ `external_url` до ответа `file-url`, либо чинить `source_key` 47 позиций | **да, P1** |
| QA-02 / B-251 | 404 аватара на всех страницах (Worker отставал от `main`) | **закрыт** | `d95a0d40` (19.12): `workers/api/src/routes/auth/03-me.ts:56` отдаёт `has_uploaded_avatar`. Живой прод `/api/v1/auth/me` 200: поле `has_uploaded_avatar: false`, `avatar_key` не отдаётся. Клиент не запрашивает файл при `false`: `src/components/layout/TopBar.tsx:36`, тест `topbar-avatar.test.tsx` | — | нет |
| QA-03 | потерянные α/β в вариантах (q54, q132, q138, q228–230, q257) | **открыт (частично)** | `489b2517` (08.12) + `095ed0f8` (19.12): q54 «γ-глобулинов», q132/q138 «α-глобулина А», q228–q230 `β/α/α, β` — в `public/content/physiology/krov-endokrin.json` ок. **Остался q257**: вариант `"сыворотки, содержащей (( – агглютинины"` | поправить q257 (β-агглютинины) | **да, P1 (1 строка)** |
| QA-04 | римская V → Y (IY/YII/YIII/IУ) | **закрыт** | `489b2517` (08.12), `public/content/physiology/krov-endokrin.json`; `grep -rno "IY\|YII\|YIII\|IУ" public/content/physiology/*.json` → пусто; q181 «IV плазменный фактор…» | — | нет |
| QA-05 | интерактивная «последовательность» недостижима | **закрыт** | `b212cd89` + `c2f16119` (07.12): банки разделены по занятиям, тесты занятия собираются из срезов; вход `src/components/physiology/PhysiologyPractice.tsx:597-600` («2 · Тесты занятия»). Механика: `src/lib/physiologyContent.ts:184`, `src/components/physiology/TestRunner.tsx:59-64`. Живой проклик прода 08.12 — `docs/QA-PHYSIOLOGY-CHEMISTRY-MAP-2026-12-08.md` §3.3 (q8/q9, счётчик «N из M», вердикты). Тесты: `TestRunner.test.tsx` 6/6 pass; эвристика находит 9 ordering-вопросов | — (см. «осталось»: `lesson-tests-resolve.test.tsx` сейчас красный) | нет |
| QA-06 | `/api/v1/profile` → 501 | **открыт** | Живой прод: `GET /api/v1/profile` → 501 `ROUTE_NOT_MIGRATED`. Код: `workers/api/src/index.ts:369-377` (catch-all 501). В текущем клиенте вызовов `/api/v1/profile` не найдено: профиль — `PATCH /settings/profile` (`src/lib/endpoints.ts:511`, `src/lib/settings-api.ts:36`, `workers/api/src/routes/settings/01-profile.ts:29`) | решить: удалить/алиасить мёртвый маршрут или оставить (клиент его не зовёт) | скорее нет (P3) |
| QA-07 | CLS на `/study` (скелетоны 53→2664 px, `#day-goal` после `hub.ready`) | **открыт** | Код не менялся: `src/components/study/AgendaTimeline.tsx:142-147` — скелетон `card p-4` с одной строкой (без `min-h-[360px]`); `src/app/study/page.tsx:99-101` — `#day-goal` рендерится только при `hub.ready`; `src/components/study/DailyGoalCard.tsx:45-58` — скелетон без резерва 228 px. Живого замера 20.12 нет (`PERF-LIGHTHOUSE-RUN-2026-12-20.md` — только локальная страница) | применить правку из QA-07 и перезамерить | **да, P2** |
| QA-08 | потеряны степени ×10¹²/×10⁹ | **закрыт** | `489b2517` (08.12): q85/q86 → `4-5,1×10¹² /л`, q166 → `×10⁹/л`/`×10¹² /л`; `grep "х1012\|х109\|х 109\|10 9/л"` по `public/content/physiology/*.json` → пусто. Мелочь: в q166 вариант «180 - 320 х 10⁹/л» (кириллическая `х` с пробелом) | опционально выровнять q166 | нет |
| QA-09 | нет `h1` на `/` и `/tests` | **неясно (частично)** | `/tests`: `d64dcd73` (10.12), `src/app/tests/page.tsx:29` (sr-only в ожидании) и `:40` (гость); тест `src/components/test-prep/__tests__/tests-page-h1.test.tsx` 2/2 pass. `/`: живой SSR-HTML `GET /` → **0 `<h1>`** (`src/app/page.tsx:22-27` в loading отдаёт только `SkeletonCards`); после гидрации h1 есть у гостя (`HomeSignedOut.tsx:13`) и у вошедшего (`HomeHero.tsx:33`) | добавить sr-only `h1` в loading-ветку `/` (как в `/tests`) | **да, P3** |
| QA-10 | текст вопросов: обрезки, вклейки, пунктуация | **открыт** | Все перечисленные места ещё в `public/content/physiology/krov-endokrin.json` (скан по JSON): q29, q44, q77, q78/q79, q80, q84 (HCI + «Физиология эритроцита»), q89, q110, q117 (вклейка «ФИЗИОЛОГИЯ ЛЕЙКОЦИТОВ»), q120, q137, q145, q147, q153, q162, q165, q209, q234, q253 (~20 позиций). Часть правок 126 OCR-дефектов (`5ce1408b`) эти строки не задела | вынести в контент-пакет (P3), q257/q84/q117 в первую очередь | **да, P3** |
| QA-11 | у студента без группы вкладка «Тесты» пустая (гипотеза) | **закрыт / опровергнут** | `docs/QA-PHYSIOLOGY-CHEMISTRY-MAP-2026-12-08.md` §1: гейт только по `specialty_slug` (`workers/api/src/routes/tests/shared.ts:88-117`); у `physiology`/`chemistry_*` `specialty_slug = NULL` → доступны всем авторизованным; у QA-учётки группа «МБХ 201» есть; на живом API 72 теста физиологии, `TestsHub` — 49 банков / 2887 вопросов | — | нет |
| QA-12 / B-252 | `test:e2e:pages` красный из-за Vercel bot-protection (403) | **неясно / blocked** | `docs/QA-E2E-PAGES-2026-12-20.md`: 20.12 с этого хоста 403 не воспроизводится (17 маршрутов + `/login` → 200, challenge нет), но 07.12 был; `scripts/e2e-live-pages.mjs:51` не отличает 403-challenge от ошибки, нет bypass-заголовка, нет headless-shell на машине; нужны креды `E2E_EMAIL/PASSWORD` | решение владельца: стенд без защиты (`E2E_BASE`) или `VERCEL_AUTOMATION_BYPASS_SECRET` + правка скрипта (3 части в доке) | **да, внешний (владелец Vercel + QA)** |

Связи: B-251 ≡ QA-02, B-252 ≡ QA-12. Соседние P-54/P-113 (из `docs/LOGS-PROBLEMS-2026-11-26.md:4652`):
закрыты 28.11 (503 → честный 404, добавлен фолбэк на `external_url`) — **already-done**; остаточный
404 «при живом `external_url`» — это уже QA-01.

## Детали по открытым (топ-7)

### QA-01 — `/file` 404 при живом `file-url` (живой прод, 20.12)
- `GET /api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file-url` → **200**,
  `object_key: "vuz:99_НЕРАЗОБРАННОЕ_формулы.txt"`, `candidates_count: 6`, `available: true`;
- `GET /api/v1/materials/112cd8b2-…/file` → **404** `FILE_NOT_FOUND`
  «Файл не найден ни в Upstash Blob, ни в исходном хранилище.»
- Причина: `workers/api/src/routes/materials/shared.ts:139` (`resolveSourceMeta`) возвращает
  `sourcePath: key` даже для не-путевых `source_key`; `materialSourceCandidateKeys`
  (`shared.ts:51-96`) строит из него 6 вариантов `vuz:…`; `02-file.ts:69` считает
  `available: candidates.length > 0`, а `02-file.ts:82-180` честно не находит ни одного объекта
  в Blob/Storage и отдаёт 404. В прод-БД: 531 published-материал, `file_id` не заполнен ни у
  одного; 47 материалов с неразрешимым `source_key` (`vuz:*`) и без `external_url` — все дают
  этот симптом. 10 материалов с `external_url` (атласы, `histology-library:*`/`vuz-library:*`)
  отдают **200** (проверено `HEAD` на `e07970e7-…`).

### QA-03 — остался один вариант
`public/content/physiology/krov-endokrin.json`, вопрос 257: `"сыворотки, содержащей (( – агглютинины"`.
Остальные из списка (q54, q132, q138, q228–230) исправлены.

### QA-06 — 501 воспроизводится, клиент не зовёт
Живой запрос → 501 `ROUTE_NOT_MIGRATED` («This endpoint has not been migrated to Cloudflare
Workers yet.»). В `src/` нет обращений к `/api/v1/profile`; используется `/settings/profile`.

### QA-07 — правка из реестра не применена
`AgendaTimeline.tsx:142-147` (скелетон без `min-h`), `study/page.tsx:99-101` (`#day-goal`
только при `hub.ready`), `DailyGoalCard.tsx:45-58` (скелетон без фиксированной высоты).
Нужен повторный замер после правки.

### QA-09 — `/tests` закрыт, `/` остался
SSR `/` (guest, без JS) → 0 `<h1>`; SSR `/tests` → `<h1 class="sr-only">` есть.
После гидрации на `/` h1 появляется (HomeSignedOut/HomeHero), но статический обход (как в
отчёте 07.12) `/` по-прежнему видит страницу без h1.

### QA-10 — контент не чинился
См. список q-номеров в таблице; строки проверены в JSON. Отдельного контракт-теста на эти
строки нет.

### QA-12 — проверка 20.12 не воспроизводит 403
Подробности и предлагаемая правка — `docs/QA-E2E-PAGES-2026-12-20.md` §«Факт-проверка».

## Осталось / наблюдения

1. В очередь (по убыванию): QA-01 (P1, фикс `file-url`/данных), QA-03 q257 (P1-строка),
   QA-07 (P2), QA-09 `/` (P3), QA-10 (P3), QA-06 (решение по мёртвому маршруту),
   QA-12 (решение владельца Vercel + правка `scripts/e2e-live-pages.mjs`).
2. **Попутно:** `npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx`
   на текущем HEAD **красный** — тест падает по таймауту, компонент рендерит «Нет связи с
   сервером» (стаб `fetch` в тесте не срабатывает). Это не дефект QA-05 (механика покрыта
   `TestRunner.test.tsx` 6/6), но тест-страж среза тестов занятия сейчас не зелёный.
3. Рабочее дерево: 117 изменённых/новых путей других паков — не читались как «свои»,
   ничего не трогалось; отчёт создан только этим файлом.
4. Прод-проба: вход QA-учёткой через Supabase password grant (креды из `.env.local`,
   не печатались), далее только GET; в БД — только `SELECT` (`materials/files/subjects/content_sources`).

## Как воспроизвести

```bash
# 1. Контент (QA-03/04/08/10)
grep -rno "IY\|YII\|YIII\|IУ\|(( – агглютинины\|х1012\|132-164 г/\|агранулоциы" public/content/physiology/*.json

# 2. Тесты точечно
npx vitest run src/components/test-prep/__tests__/tests-page-h1.test.tsx   # 2/2
npx vitest run src/components/physiology/__tests__/TestRunner.test.tsx    # 6/6
npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx  # красный (см. п.2)

# 3. Живой прод (под QA-сессией, read-only GET)
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/auth/me       # has_uploaded_avatar: false
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/profile       # 501 ROUTE_NOT_MIGRATED
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file-url  # 200
GET https://medbiohim-api.ryazansevegor.workers.dev/api/v1/materials/112cd8b2-a9ca-4885-a865-4632fc3cece3/file      # 404 FILE_NOT_FOUND
```
