# MEDBIOHIM — единый путь развития (сводка на 2026-11-27)

> Рабочий снимок, не истина. Основан на чтении кода/доков, read-only проверках живого сайта и Supabase MCP, а также сверке с `C:\Users\MISTACEN\Desktop\вуз` (по явному запросу). Перед изменениями сверять с `main`, `git status`, живой БД и фактическим поведением.

## 0. База проверки

- **HEAD:** `4343e66df279de4bf57da4d3be58b44244092c30` (`fix(chemistry): три красных теста направления закрыты`).
- **git status на момент аудита:** только `?? docs/EXPLORE-MEDBIOHIM-STRUCTURE.md`, `?? docs/LOGS-PROBLEMS-2026-11-26.md`.
- **Проверки не запускались:** `tsc`, `lint`, `test`, `build` — read-only аудит; опираться на существующие стражи/CI при любом изменении.
- **Живые read-only проверки:** `/library` («Мои файлы»), `/community`, `/teacher`; Supabase project `gnobvyjywtqbdfeejxmf`, только `SELECT`.

## 1. Что это за проект сейчас (факт)

| Слой | Факт | Источник |
|---|---|---|
| Frontend | Next.js App Router, 107 страниц `page.tsx`, 437 компонентов, 223 lib-файла | `node scripts/audit-loc.mjs`, `src/app` |
| API | Cloudflare Worker (Hono) в `workers/api`, 291 файл маршрутов; same-origin proxy `/api/v1/[...path]` | `audit-loc.mjs`, `README`, `ARCHITECTURE` |
| Данные | Supabase Postgres/Auth; Upstash Redis cache; B2/Blob storage; отдельный Telegram worker | `README`, `ARCHITECTURE`, `WORKERS-TOPOLOGY` |
| Тесты/стражи | В docs встречаются разные числа (устаревшие снимки). Актуальность проверять командами из `package.json`/CI, не старыми README. | drift в README/PROJECT-STRUCTURE/ROADMAP |
| LOC-бюджеты | Pages/routes/modules: 0 сверх лимита. Но `components` 10 файлов >600, `lib` 4 файла >600. | `node scripts/audit-loc.mjs` |

### Реальные крупные узлы (не монолиты по route/page лимиту, но зоны риска)

- **Components >600:** `LeukocyteDifferentialTrainer.tsx` (1012), `RichLectureEditor.tsx` (1005), `PhysiologyPractice.tsx` (918), `AdminDatabaseConsole.tsx` (782), `ExamModePanel.tsx` (752), `LectureRenderer.tsx` (712), `StudyTrainer.tsx` (688), `HistologyMaterials.tsx` (670), `ImageLightbox.tsx` (666), `TestsHub.tsx` (601).
- **Lib >600:** `learning/modules.ts` (779), `sim/biochem.ts` (700), `study/program.ts` (616), `sim/catalog_physiology.ts` (611).

## 2. Карта «что где лежит» (операционная)

```text
src/app/                    — маршруты/страницы, тонкие точки входа
src/components/<domain>/    — UI домена
src/lib/api/                — клиентские API-модули; endpoints.ts — канон путей
src/lib/<domain>/           — предметная/учебная логика
src/modules/subjects/       — реестр подмодулей предметов
src/shared/                 — общий код для frontend+worker (осторожно, два контура)
workers/api/src/routes/     — Hono маршруты, barrel + подкаталоги
workers/api/src/lib/        — auth/cache/permissions/idempotency/timing
database/migrations/        — миграции/журнал (см. SUPABASE_SYNC)
docs/                       — много снимков; см. раздел 4 про канон
```

### Где правда о путях/контрактах

- **API пути клиента:** `src/lib/endpoints.ts`.
- **Фактические route-модули:** `workers/api/src/routes/**` + `workers/api/src/index.ts`.
- **Права/доступ:** `src/shared/permissions`, `workers/api/src/lib/permissions`, `teacher-scope`, RLS/SQL — проверять совместно, не по одному слою.
- **Учебный контент:** БД (questions/tests/exam_questions/trainer_feed_cards/preparation_guides/...) + storage/public/static JSON; источник зависит от фичи.

## 3. Что есть / чего нет / где дрейф

### Есть (подтверждено кодом/доками/выборочно живьём)

- Каталог предметов, библиотека, лекции, тесты, тренажёры, расписание, кабинет преподавателя, админка, community, PWA-база.
- Тестовый движок v2, назначения, результаты/аналитика, ручная проверка открытых ответов (по ROADMAP/HANDOFF).
- Диагностикум/подготовка препаратов, химия-разделы, AI-study roadmap фазы отмечены завершёнными в docs.
- PdfMentor bridge пакет задеплоен по HANDOFF; Document Bridge закрыт `MENTOR_ENABLED=0` до решения 152-ФЗ.

### Нет / неполно / риск

| Зона | Статус | Комментарий |
|---|---|---|
| Единый канонический реестр требований (DIA/CHEM/COL/PLAN/CORE/NFR) | нет | Матрица в `LOGS-PROBLEMS-2026-11-26.md` — рабочая, не канон. |
| Приватность «Мои файлы» | разрыв | P-116: download/metadata не проверяют ownership/group/visibility; UI обещает private-only. |
| Лимиты загрузок файлов | нет | P-117: upload/storage upload без rate limit/per-user quota. |
| Assignment limits при старте attempt | не enforced | P-118: `medbiohim_start_test_attempt` не проверяет max_attempts/due_at/window. |
| Subject scope teacher API | не enforced | P-119: `teacher_subjects` не ограничивает создание назначений/тестов. |
| Community скрытый пост | виден в ленте | P-111: фильтрация `is_deleted` неполная. |
| Chemistry exam answers | контентный разрыв | P-120: `exam_questions` chemistry 280/0 with answer; desktop источники имеют ответы/inline keys. |
| Histology exam answers | контентный разрыв | P-121: 366 published / 237 with answer, совпадает с desktop; 129 без эталона. |
| Physiology/colloquium mapping | неясно | P-122: desktop банки есть, в `exam_questions` physiology только 9/1. |
| Docs drift | высокий | README/PROJECT-STRUCTURE/ROADMAP/REDESIGN/HANDOFF содержат конфликтующие счётчики и статусы. |
| Root clutter | есть | `_extract_doc.py`, `decode_db.py`, `dump_bank.py`, `inspect*.py`, `metodichka_db*`, `bank-feedback.png` — выглядят как одноразовые артефакты. |
| Components/lib >600 | есть | Не ломает route/page лимиты, но усложняет сопровождение. |

## 4. Док-дрейф и что считать каноном

### Проблема

Документов много, они датированы и полезны как снимки, но сейчас конкурируют за «истину». Это создаёт мельтешение.

### Единый канон (предлагаемый)

| Уровень | Файл/место | Роль |
|---|---|---|
| Канон направления | `docs/UNIFIED-DEVELOPMENT-PATH-2026-11-27.md` | Что делаем дальше, в каком порядке, что не делаем сейчас. |
| Канон проблем/фактов аудита | `docs/LOGS-PROBLEMS-2026-11-26.md` | Только подтверждённые находки, доказательства, ограничения. |
| Канон архитектуры/контрактов | `docs/ARCHITECTURE.md`, `API-CONTRACTS.md`, `docs/architecture/*`, ADR | Технические контракты, не продуктовый wishlist. |
| Исторические снимки | `docs/archive/*`, датированные handoff/redesign/audit | Не редактировать задним числом как текущую истину; ссылаться с датой. |
| Старые roadmaps/concept | `ROADMAP.md`, `docs/concept/*`, `docs/AI-STUDY-ROADMAP.md`, `docs/REDESIGN-STATUS-2026-11-25.md` | Источник идей/требований; после переноса решения в единый путь помечать как snapshot/reference. |

### Правило

- Новая идея сначала попадает в issue/раздел backlog единого пути или в лог как находка/предложение.
- Не создавать новый «master plan», если можно обновить этот файл.
- Любой датированный doc = снимок. Любой статус в нём проверять по коду/БД/CI.

## 5. Что можно перенести в БД/online вместо хранения на сайте

| Кандидат | Сейчас | Куда перенести | Зачем | Риск/условие |
|---|---|---|---|---|
| `src/data/histology-preparations.json`, `preparations-exam-list-2026-11.json` | Статический JSON в репо | `preparation_guides`/отдельные таблицы + admin editor | Единый источник, правки без релиза | Нужна миграция/совместимость, seed/idempotency |
| `src/data/physiology-colloquium-tests.json` | Статический JSON | `tests/questions/test_questions` или `exam_questions` с явным source/mapping | Убрать расхождение «файл vs БД» | Нужен маппинг формата и проверка дубликатов |
| `src/data/embryology-self-work.json` | Статический JSON | БД контента/банк заданий | Редактирование, поиск, связка с темами | Сначала определить сущность (lecture/material/test) |
| `src/data/external-platforms.ts`, `changelog.ts` | Код/TS | `site_content`/admin-managed таблица | Обновление контента без кода | Нужен простой admin CRUD и кэш-инвалидация |
| `public/library/lectures/gistologiya/preparaty-bonus/*` | Статика в public | Object storage (B2/Blob/Supabase storage) + `imageStatic/url` в БД | Меньше вес репо, единый media pipeline | Нужны стабильные URL/миграция ссылок |
| Большие PDF/DOCX/архивы в `public/content` | Репозиторий | Storage + `materials/files` записи | Репо легче, доступ через ACL | Не ломать существующие ссылки; staged migration |
| Desktop-источники `C:\Users\MISTACEN\Desktop\вуз` | Локальный диск | Не «на сайт», а в нормализованный ingest pipeline: storage + import job + source_key | Единая сверка, воспроизводимость | Нужна явная схема импорта и дедуп; секреты/личные файлы исключить |
| Временные root-скрипты/дампы (`_extract_doc.py`, `metodichka_db*`, `dump_bank.py`, etc.) | Корень репо | `tools/oneoff/` или удалить после переноса ценного | Чистый корень, меньше шума | Сначала убедиться, что не используются CI/доками |

### Что не стоит уносить в БД

- Кодовые реестры, которые являются частью поведения/типов и редко меняются без релиза (`endpoints`, type registries, guards).
- Небольшие чисто UI-константы.
- Секреты/ключи/приватные env — только secret store.

## 6. Новые идеи (только после стабилизации базы)

1. **Content Source Registry:** таблица/реестр «источник → нормализованный импорт → сущность БД → UI-поверхность». Покроет desktop/PDF/docx/json.
2. **Exam Answer Coverage Dashboard:** admin-виджет: сколько `exam_questions`/`questions` без answer/explanation/source, по предметам.
3. **Private Files hardening:** явная модель `private | group | course | public` + ownership checks + signed URLs + quota/rate limit.
4. **Teacher scope enforcement:** обязательный middleware/check по `teacher_subjects` на write-эндпоинтах кабинета.
5. **Assignment attempt policy engine:** единая проверка max_attempts/due_at/window/mode перед `medbiohim_start_test_attempt`.
6. **Unified question bank import:** один importer для docx/json/txt/md с dry-run, dedup, source_key, отчётом расхождений.
7. **Doc canonicalization pass:** заменить старые «master» статусы ссылками на этот файл + датированные снимки.
8. **Static-to-storage migration:** перенести тяжёлые public assets в storage по манифесту, оставить совместимые redirects/URL map.

## 7. Единый путь развития (один порядок)

### Фаза A — Стабилизация и доверие (сначала)

1. **Закрыть P0/P1 безопасность/доступ:** P-116, P-117, P-118, P-119, P-111. Никаких новых фич поверх дыр.
2. **Канонизировать доки:** этот файл = направление; `LOGS-PROBLEMS` = факты; старые ROADMAP/REDESIGN пометить ссылками/снимками.
3. **Чистка корня:** разобрать одноразовые скрипты/дампы в `tools/oneoff/` или удалить после подтверждения.

### Фаза B — Контентная целостность

4. **Сверка источников с БД:** chemistry/histology/physiology exam banks, коллоквиумы ЦНС, билеты. Сначала отчёт маппинга, потом точечный импорт.
5. **Ответы/эталоны:** закрыть P-120/P-121 через нормальный import/source-of-truth, не ручной хаос.
6. **Exam/colloquium model:** решить, где живут билеты/коллоквиумы/экзаменационные вопросы — одна модель, понятные поля.

### Фаза C — Архитектурная расчистка

7. **Большие компоненты/lib >600:** пилить только при касании или когда мешают фиче; не рефакторить всё подряд.
8. **Static data → DB/admin:** по таблице раздела 5, маленькими миграциями.
9. **Storage migration:** тяжёлые public assets → object storage с совместимостью URL.

### Фаза D — Продуктовые приоритеты (после A-C)

10. **Диагностикум/препараты** — довести до полного цикла изучение→повторение→самодиагностика→экзамен (concept 01).
11. **Химия + единая тестовая система** — Chemical Core, проверка, эталоны, сверка банка (concept 02).
12. **Коллоквиумы/физиология** — развёрнутые ответы, схемы, критерии, билеты (concept 03).
13. **Адаптивный индивидуальный план** — только когда данные прогресса/ошибок/расписания достоверны (concept 00, приоритет 4).

## 8. Что не делать параллельно

- Не начинать новый большой редизайн, пока есть P0/P1 дыры доступа и контентные расхождения.
- Не плодить новые “master plan” документы.
- Не импортировать desktop-источники вслепую в БД без source_key/dry-run/dedup отчёта.
- Не переносить статику в storage без карты URL и проверки старых ссылок.
- Не считать старые числа в README/ROADMAP актуальными без прогона команд.

## 9. Ближайший следующий проход (аудит/логи)

1. Закрыть хвост сверки `C:\Users\MISTACEN\Desktop\вуз`: химия part I docx ответы, histology/physiology коллоквиумы, билеты/экзамены — выборочно, с точными совпадениями/расхождениями.
2. Проверить `exam_questions` UI/API использование: где ответы берутся, почему chemistry пустая.
3. Для P-116/P-117/P-118/P-119 подготовить отдельные patch-планы (не фиксить в этом read-only проходе).
4. Вернуться в `docs/LOGS-PROBLEMS-2026-11-26.md` и фиксировать только подтверждённые факты.
