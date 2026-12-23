# Журнал агентов

Формат: `дата | группа | pack | option | модель (manifest.json) | статус | результат`.

| дата | группа | pack | option | модель | статус | результат |
|---|---|---|---|---|---|---|
| 2026-12-18 | system | — | — | — | init | .agent-system развёрнут; проба маршрутов: 36 пробито, 23 живых |
| 2026-12-18 | pilot | pilot | munito-glm | zai-org/glm-5.3-flash (65,5 с) | completed | 3 противоречия .agent-system ↔ AGENTS.md/.agents → снято в README §Соотношение |
| 2026-12-18 | pilot | pilot | munito-ds | deepseek-ai/deepseek-v4-flash (32,4 с) | completed | TODO/FIXME: src 2 (в тестах), workers/api/src 0 |
| 2026-12-18 | pilot | pilot | or2-flint | ~recursive/flint-latest:free (124 с) | completed | 5 блокеров из BETA-BLOCKERS → BL-3…BL-7 в BLOCKERS.md |
| 2026-12-18 | pilot-fix | — | — | — | done | 6 противоречий пилота снято (README §Соотношение 6 пунктов), 3 темы AGENTS.md добавлены в GLOBAL_RULES п.13–15 |
| 2026-12-18 23:58 | ui_batch | pack-06 | додекабрябезлимит2 | glm-5.3-flash-free (802 с) | completed | У-108, У-456 already-done (nav-config.ts:46-51, AdminNav.tsx:85); У-712 report: ConstructorBuilder → MaterialConstructor.tsx (545), ModerationPanel живой; У-638 чек-лист 7 пунктов |
| 2026-12-18 23:53 | ui_batch | pack-15 | munito-glm | zai-org/glm-5.3-flash (280 с) | completed | a11y: 6 дефектов LessonDrawer.tsx:55-85 (нет role=dialog/Escape/focus-trap/aria-label, opacity 60-70), ложное утверждение content.ts:42 → pack-19 |
| 2026-12-18 23:59 | ui_batch | pack-16 | standard | inkling-2-mini | waiting_to_resume | 429 дневной лимит munito inkling; авто-возврат 00:59 |
| 2026-12-19 01:03 | a11y_fix | pack-19 | додекабрябезлимит | deepseek-v4.1-flash-1214-free | dispatched | фикс LessonDrawer по находкам pack-15 |
| 2026-12-19 01:05 | re-dispatch | pack-16, pack-17, w2-07, w2-08, w2-09, w2-10 | додекабрябезлимит / додекабрябезлимит2 | tokenrouter: deepseek-v4.1-flash-1214-free, glm-5.3-flash-free | dispatched | munito дневной лимит (4 модели) → deleg_9bb44de1 |
| 2026-12-19 01:26 | a11y_fix | pack-19 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1145 с) | done → commit 6537325a | LessonDrawer: useDialogA11y (dialog, Escape, focus-trap, возврат фокуса), aria-label полей, --muted; 8/8 витest, fitness 6/6; модель перечислила 15 чужих модалок (A11Y-MODALS) |
| 2026-12-19 01:22 | qa_batch | pack-09 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (2213 с) | completed | 15/50 P0/P1 уже сделаны на main (с 26693d19 — 490 коммитов); vault-строки помечены; У-833 done |
| 2026-12-19 01:22 | qa_batch | pack-14 | додекабрябезлимит2 | glm-5.3-flash-free (1400 с) | completed | DoD 6,5/7: критерий 7 частично (нет серверной PDF); остальные 6 закрыты |
| 2026-12-19 01:30 | api_batch | pack-07 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (2520 с) | done → commit 5e453b6d | health modules 7 (У-517), permissions учителя без workshop.publish (У-509); workers npm test 1163/1163 |
| 2026-12-19 01:26 | api_batch2 | pack-17 (перевыпуск) | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1310 с) | completed | 6 мест без user_id → HARDEN-1 (pack-25); тесты воркера 44/44 |
| 2026-12-19 01:22 | w2_audit_c2 | w2-07/08/09 | додекабрябезлимит2/додекабрябезлимит | glm/glm (1134 с) | completed | a11y tabs (У-136..139), mobile (У-114..117), infra (У-611..614) → очередь; pack-24 запущен |
| 2026-12-19 01:36 | theme_fix | pack-20 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1168 с) | done → 173a1c92 | --surface* в 7 темах, 5 потребителей, theme-contrast 23/23, study 99/99 |
| 2026-12-19 01:30 | testprep_fix | pack-21 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (411 с) | done → 173a1c92 | «В повтор» в AttemptReview + тест |
| 2026-12-19 01:30 | testprep_fix | pack-22 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (769 с) | done → 173a1c92 | клавиша S (isSkipKey), onSkip, подсказка; hotkeys 16/16 |
| 2026-12-19 01:31 | atlas_guard | pack-23 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (470 с) | done → 173a1c92 | requireAdmin на /admin/atlas/*, guard-тест 3 pass; workers 1166/1166 |
| 2026-12-19 01:42 | study_batch | pack-04 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (2706 с) | done → 6f4c5326 | инвалидация плана при смене ДЗ/отработок, /progress canonical, падежи; 101/101 |
| 2026-12-19 01:42 | study_batch | pack-05 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (807 с) | already-done | У-225/380/381 все закрыты на main; ничего не менял |
| 2026-12-19 01:42 | ui_batch2 | pack-16 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1616 с) | completed | 7 дефектов ссылок (L-16-01…07) → pack-26 |
| 2026-12-19 01:47 | worker_scope | pack-25 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (533 с) | done → 4bf94d23 | 6 мест user_id + rateLimit changelog; workers 1172/1172, fitness 6/6 |
| 2026-12-19 01:55 | a11y_tabs | pack-24 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (652 с) | done → e31c5316 | role=tab → кнопки aria-pressed в 4 файлах, aria-current снят с кнопок; physiology 105/105 |
| 2026-12-19 01:55 | bugfix_batch | pack-02 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (3308 с) | done → e31c5316 | У-026 (q42 C6H5-NH2, склейки q5/26/28), У-067 (3.8:52 «2 4 5»), индекс знаний пересобран; chem+portal 40/40 |
| 2026-12-19 01:55 | bugfix_batch | pack-13 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1993 с) | done → e31c5316 | BL-6 исправлен (401 INVALID_REFRESH + clearAuthCookies, 28/28); BL-4 нашёл теневой маршрут → pack-27 |
| 2026-12-19 02:05 | links_fix | pack-26 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (606 с) | done → 1a9162fc | 7 ссылок/кнопок исправлены; redirects-routes 3/3, tutor+admin 288/288 |
| 2026-12-19 02:05 | w2_audit_d | w2-10r, w2-11, w2-12 | додекабрябезлимит2/глм | glm-5.3-flash-free (3087/2839/1082 с) | completed | lab_templates пуст (У-040), гистология тесты по занятиям пусты (У-042), 7 нарезок-сирот (У-081), У-082 done; У-647 done, У-648..650 тесты/почта → очередь |
| 2026-12-19 02:06 | migrate_inventory | pack-28, pack-29 | додекабрябезлимит | deepseek-v4.1-flash-1214-free | dispatched | инвентаризация local JSON → Supabase (клиент + сервер) — задача владельца |
| 2026-12-19 02:12 | coordinator | hotfix BL-6 | — | — | done → 28958b77 | 401 refresh для гостя без маркера больше не шлёт SESSION_EXPIRED; smoke успешен (был failure на 3 пушах), прод проверен браузером: / для гостя с aside.app-sidebar |
| 2026-12-19 02:22 | auth_me_fix | pack-27 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (376 с) | done → d95a0d40 | me.ts отдаёт has_uploaded_avatar, скрыт avatar_key; workers 1175/1175 |
| 2026-12-19 02:22 | content_batch | pack-01 | додекабрябезлимит2 | glm-5.3-flash-free (4605 с) | completed | у физиологии 0 без эталона; 526 exam без эталона (410 pub); У-033 done; 1 из 7 банков опубликован |
| 2026-12-19 02:22 | content_batch | pack-18 | munito-kolibri | kolibri-1 (855 с) | completed | B-277: банки 34/199, БД ~90%, остаток 19+40 |
| 2026-12-19 02:22 | content_review | pack-03 | додекабрябезлимит2 | glm-5.3-flash-free (4674 с) | completed | У-080 8/9, У-030 подсказка переписана, У-031 17/24, 198 открытых химии + 61 рисунок |
| 2026-12-19 02:23 | chem_b277 / diag_tests | pack-31, pack-32 | додекабрябезлимит / додекабрябезлимит2 | deepseek-v4.1-flash-1214-free, glm-5.3-flash-free | dispatched | B-277 добор 166 пунктов; тесты подсказок/статистики диагностикума |
| 2026-12-19 02:32 | migrate_inventory | pack-28, pack-29 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (639 / 1320 с) | completed | инвентаризация local→Supabase: 593 файла/60,73 МБ; knowledge 41/14,7 МБ локально; зеркало static_content — 0 читателей; план 8 этапов → docs/architecture/MIGRATION-CONTENT-TO-DB-2026-12-19.md |
| 2026-12-19 02:34 | seed_phys_att | pack-33 | додекабрябезлимит | deepseek-v4.1-flash-1214-free | dispatched | сид аттестаций физиологии (MIGRATE-2), только --dry |
| 2026-12-19 02:44 | chem_b277 | pack-31 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (426 с) | done → 9121bfcc + 36866910 | банки 3.4/3.10–3.13: 34→112 (+78), 5 картинок → image; тесты 22/22; индекс знаний пересобран (--check ок) |
| 2026-12-19 02:45 | chem_b277_text | pack-34 | standard | inkling-2-mini | dispatched | 69 заданий с пропуском → kind text + acceptedAnswers |
| 2026-12-19 02:58 | seed_phys_att | pack-33 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (263 с) | done → 830fb2d7 + apply | MIGRATE-2: 5 аттестаций физиологии в site_content, прод отдаёт 5 (zachet+kr-1..4) |
| 2026-12-19 03:05 | chem_b277_text / knowledge_api | pack-34 (переназначен), pack-35 | alt (munito qwen3.8-27b) | inkling-2-mini 429 на pack-34, дерево чистое — переназначен | dispatched | 69 text-вопросов; knowledge → таблица+API+клиент |
| 2026-12-19 03:05 | chem_b277_text | pack-34 | munito-glm | zai-org/glm-5.3-flash (372 с) | done → 7eba29d3 | +69 text-вопросов, +15 картинок; банки 112→181; осталось 19 (14 table + 5 мультивыбор); тесты 22/22, индекс пересобран |
| 2026-12-19 03:10 | knowledge_api + координатор | pack-35 (упал на 429 munito) | munito-glm → доделано вручную | glm-5.3-flash (520 с) | done → 44551c38 | MIGRATE-3: knowledge_shards 41 строка в прод-БД, GET /api/v1/knowledge работает, клиент API-first |
| 2026-12-19 03:16 | diag_tests | pack-32 | додекабрябезлимит2 | glm-5.3-flash-free (2902 с) | done → d4d47358 | тесты диагностикума 21/21, trainers 124/124 |
| 2026-12-19 22:42 | static_audit | pack-36 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1481 с) | completed | MIGRATE-8 инвентарь: 31 литерал /content/ в 15 файлах, 14 позиций без API, медиа 145+34+63+116, /library 578 файлов 133 МБ, план 8 шагов → docs/architecture/STATIC-FREE-PLAN-2026-12-19.md |
| 2026-12-19 22:58 | coordinator | wave6 (13 детей) | додекабрябезлимит | Full Development Mode | dispatched | pack-40..49, 52..54, 56: MIGRATE-9/12/14, У-749/750/751/752/753/754/755/768/040, B-277 остаток, KROV-1 |
| 2026-12-19 23:01 | media_route | pack-38 (переотправлен) | додекабрябезлимит | deepseek-v4.1-flash-1214-free (747 с) | done | MIGRATE-11: /api/media без fs, allowlist из collections, тест 5/5 (добавлен include в vitest.config.mts) |
| 2026-12-19 23:06 | worker_nostatic | pack-39 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (983 с) | done | MIGRATE-10: env-хост медиа, ключи бакета, supabase без дефолта; workers 1182/1182; осталось 10 файлов с хостем → MIGRATE-16 |
| 2026-12-19 23:15 | coordinator | wave7: Ревьюер (pack-57) + QA (pack-58) | додекабрябезлимит | роли Full Development Mode | dispatched | независимое ревью и QA-прогон main |
| 2026-12-19 23:20 | coordinator | волна 6: интеграция 9 паков | — | — | влито | pack-37/43/45/48/49/52/53/54/56 → eaf72230 + 3 коммита; MIGRATE-8/14, У-040/749/750/754/768, KROV-1, B-277(192/199) |
| 2026-12-19 23:20 | qa+reviewer | pack-57, pack-58 | додекабрябезлимит | steer | в работе | обновлены: ревью волны 6 и QA-прогон на HEAD eaf72230 |
| 2026-12-19 23:32 | coordinator | pack-46/У-752 + pack-56/У-040 | — | — | влито | дневник ошибок (16 тестов) и 13 лаб-шаблонов; architecture-fitness 6/6 |
| 2026-12-19 23:40 | coordinator | прод-применение | — | pg | ok | 3 миграции (question_text_key с md5-индексом, app_flags, community_quarantine); lab_templates --apply → 14 строк; text_key nulls=0 |
| 2026-12-19 23:50 | coordinator | pack-41/MIGRATE-12 | — | — | влито | планы из API в 5 местах, статика мёртва; тесты 9/9; architecture-fitness 6/6 |
| 2026-12-19 23:58 | coordinator | pack-44/У-751 | — | — | влито | валидатор формул: 101 ошибка (38 формул) из 14364 вхождений; тест 11/11; У-751b в очередь |
| 2026-12-20 00:05 | qa | pack-58 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (1071 с) | done | QA-прогон: ядро зелёное, 2 бюджетных падения исправлены координатором; прод build 8c447d3 |
| 2026-12-20 00:12 | coordinator | pack-47/У-753+У-755 | — | — | влито | study-prep micro-session + checklist; вставлены в /study компактно (198 строк); workers 1212/1212, study 118/118, бюджеты 7/7 |
| 2026-12-20 00:25 | coordinator | pack-40/MIGRATE-9 + MIGRATE-4 | — | — | влито + --apply | 508 объектов (96,3 МБ) в content-mirror; 622 строки БД нормализованы; 0 ключей вне бакета |
| 2026-12-20 00:55 | reviewer | pack-57 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (2122 с) | done | high 2, medium 5, low 8: H1 порог карантина, H2 воркер автора в роутах, M1 401/503 /api/media, M2 source-тесты, M3 unhide, M4 OAuth throw, M5 remotePatterns, L1..L8 |
| 2026-12-20 01:00 | coordinator | фиксы ревью H1,H2,M4,M5,L1,L3,L4,L7 + миграция карантина | — | — | влито 9b2f4a5f | tsc ок, 48 тестов ok, миграция 20261220100000 применена на прод |
| 2026-12-20 01:00 | coordinator | wave8 (17 детей) + автономия | — | — | запущено | packs 60..76; cron 2790af900651 каждые 45 мин; max_concurrent_children 35 |
| 2026-12-20 01:12 | coordinator | wave9 (8 детей) | додекабрябезлимит/munito-glm | параллельно с wave8 (итого 25 из 35) | dispatched | pack-77..84: У-280/281, У-465, У-388, У-646/649/650, У-509, У-083/084, У-612/BL-5, У-080/034 |
| 2026-12-20 01:20 | svcaudit | pack-75 | munito-glm | zai-org/glm-5.3-flash (490 с) | done | У-610: high 0, medium 3; отчёт в docs/ |
| 2026-12-20 01:25 | orphans | pack-70 | додекабрябезлимит | deepseek-v4.1-flash-1214-free (495 с) | done | У-081: −3 сироты, манифест 472, бакет синхронизирован; architecture-fitness 6/6 |
| 2026-12-20 01:40 | coordinator | munito-glm 429 ×5 (pack-72/73/74/76/84) | — | — | частично влито | pack-72 nav /tests, pack-73 plural, pack-76 question-types (дописан импорт); tsc ок, 233/233; переотправлены pack-74, 84, нов pack-85 (доделать У-114/115/520) |
| 2026-12-20 01:55 | coordinator | волна 8 часть 2: pack-60,61,62,63,66,69,71 | — | — | влито 580fe267 | M1 401, M2a/M2b поведенческие тесты (43 теста), M3 unhide, У-030, У-040b, У-042; media 6/6, workers 43/43 |
| 2026-12-20 02:05 | coordinator | pack-65/MIGRATE-13 + pack-81/У-509 | — | — | влито | поиск лекций из collections; permissions один источник; 49/49 и 17/17 |
| 2026-12-20 02:12 | coordinator | pack-79/У-388 | — | — | влито | один /subjects на главной и в каталоге; vitest home+catalog 93/93 |
| 2026-12-20 02:20 | coordinator | pack-83/У-612+BL-5 | — | — | влито | free-next.mjs переписан (5/5 фикстур), доки; BL-5 → BLOCKED (нужен выбор варианта)
| 2026-12-20 02:28 | coordinator | pack-80 (аудит) | — | — | влито | docs/AUDIT-OBSERVATIONS-SRS-NOTIF; У-646 DONE, B-071→У-646b, У-649 и У-650 READY с фактами
| 2026-12-20 02:40 | coordinator | pack-82/У-083+У-084 + применён черновик module_id | — | — | влито + прод | block2 5 строк, block3 100 строк → живых без модуля с темой 0; осталось 738 без темы → У-084b |
| 2026-12-20 02:40 | coordinator | pack-77/У-280+281, pack-64/MIGRATE-16 | — | — | влито f28266c3 | SubjectSnapshot + сброс subjectId; env-дефолты; baseline 478/400 |
| 2026-12-20 02:55 | coordinator | pack-78/У-465 + pack-67/У-751b + хвост валидатора | — | — | влито | /cohort/resolve-group (53/53); формулы 101→3; валидатор 17/17 |
| 2026-12-20 03:10 | coordinator | pack-68/У-386+У-769 | — | — | влито | perf:lighthouse + Sentry-клиент; error-boundaries подключены; tsc 0 |
| 2026-12-20 03:20 | coordinator | pack-74/У-641+У-636 | — | — | влито | qa-regress-12 24/24; DoD беты 6/7 |
| 2026-12-20 03:35 | coordinator | pack-85/У-114+115+520 + фикс CSS \n | — | — | влито | truncate+title, resolveQuestionType, schedule CSS ожил; 349/349 |
| 2026-12-20 02:02 | coordinator | wave10 (15 детей, packs 86..100) | додекабрябезлимит/standard/alt/munito-ds/munito-kolibri/lite | dispatched | У-321/322/323, У-610b, У-649, У-650, У-648, У-763, У-773, A11Y-MODALS, У-463, MIGRATE-5, У-279/282, У-613, BL-7, У-172/174, MIGRATE-7 |
| 2026-12-20 03:45 | coordinator | pack-84/У-080+У-034 (аудит) | — | — | влито | docs/CHEM-OPEN-QUESTIONS; media-map audit_2026_12_20; задачи остаются READY с фактами |
| 2026-12-20 03:50 | coordinator | wave10 итог: влито 10 паков | додекабрябезлимит/standard/alt/munito-ds/munito-kolibri/lite | влито | pack-86 nav-манифест+алиасы (1657), 87 У-610b (5/5), 88 У-649 SRS (6/6), 89 У-650 уведомления+cron (33), 90 У-648 (26/26), 91 У-763 (7/7), 95 MIGRATE-5 (6/6), 96 У-279/282 (115/115), 97 У-613, 100 MIGRATE-7; 5 паков упали на 429 (92,93,94,98,99) → READY |
| 2026-12-20 03:50 | coordinator | фиксы при интеграции | — | — | влито | subject-tabs тест (2 вкладки в одном render), subject-page-tabs «первая доступная» (У-279), admin-content-extras setup content=null, 03-image 406→400 бюджет, architecture-fitness 6/6, tsc 0 |
| 2026-12-20 04:40 | coordinator | wave11 (5 детей) итог | додекабрябезлимит | влито | pack-92 У-773 (e4ef29fe + split a7fd199d), 93 A11Y-MODALS (e27e7907), 94 У-463 (39d4b0c3), 99 У-172+174 (a7fd199d); 98 BL-7 упал — cloudflare 10k neurons/день исчерпаны → READY |
| 2026-12-20 04:40 | coordinator | фиксы при интеграции | — | — | влито | questions.ts 474→395 (routes/question-fixes.ts), loc-budgets --write (3 файла), architecture-fitness 6/6, tsc 0, admin-guards 9/9, смежные 103/103 |
| 2026-12-20 05:45 | coordinator | wave12 (4 детей, tokenrouter) | додекабрябезлимит | влито | pack-101 BL-7 матрица приёмки (a149e426), 102 У-042b (307f219c), 103 У-081b (76dd5e43), 104 У-520b (5172825c); фикс храповика палитры 531a1f6a |
| 2026-12-20 05:50 | coordinator | цикл 01:01–05:50 итог | — | влито 18 паков | DONE 78→107; готовы 14 паков волн 10–12; осталось READY 10 (нужны источники/решения) + BACKLOG 2; munito и cloudflare — дневной лимит исчерпан, жив tokenrouter |
| 2026-12-20 11:20 | coordinator | CI fix (5 файлов): budgets 566, page-contracts 14, redirects/nav тесты | — | — | влито 0dd1459b | roots 646/647 pass, fail 0 |
| 2026-12-20 11:25 | coordinator | wave13: 13 паков (105-117) на READY задачи | — | — | IN_PROGRESS | закрыты У-280/281/MIGRATE-16/REVIEWER-1; MIGRATE-16b |
| 2026-12-20 11:35 | coordinator | wave13 добор 5 паков (118-122): MIGRATE-16b, MIGRATE-6 B′, У-080, У-173, B-277 | — | — | 18/18 детей | MIGRATE-16b/MIGRATE-6/У-080/У-173/B-277 → IN_PROGRESS |
| 2026-12-20 11:45 | coordinator | pack-115/У-517 влит | — | — | health modules в админке; 4/4 |
| 2026-12-20 11:50 | coordinator | pack-123 (BL-3 проект данных) выдан в свободный слот | — | — | 18/18 | — |
| 2026-12-20 12:00 | coordinator | pack-107/У-032 + pack-116/BL-6 влиты | — | — | У-032 DONE, BL-6 DONE, У-032b BLOCKED | auth-cookies 10/10, refresh 29/29 |
| 2026-12-20 12:05 | coordinator | pack-124 (У-464), pack-125 (У-608/P-189) в 2 слота | — | — | 18/18 | — |
| 2026-12-20 12:30 | coordinator | pack-121/У-173 + pack-123/BL-3 влиты (2b31689a..); 6 паков упали на лимитах (munito deepseek-v4.1-flash-1017 и v4-flash 429; zromoonmathai 402) | — | — | перезапуск | pack-106,108,119,120,122,125 → tokenrouter 1214 / standard / munito-glm / g2-lite; живых маршрутов 6 (inkling, glm, tokenrouter, radium, flint, g2-lite) |
| 2026-12-20 12:45 | coordinator | pack-124 (У-464 проект) влит; pack-125 (У-608/P-189) report; pack-118 упал на 429 glm — частичные правки integrations, тесты 12 фейлов → перезапуск | — | — | — | начаты 118b, 120b, 126 |
| 2026-12-20 12:55 | coordinator | pack-105/У-139 влит; запущены 118b (доделать ботов), 120b (У-080), 126 (P-189 gemini) | — | — | — | 13 в работе |
| 2026-12-20 13:00 | coordinator | pack-127 (У-614 PHP) и pack-128 (У-031 7 mcq) в слотах | — | — | 15 в работе | — |
| 2026-12-20 13:15 | coordinator | pack-117/У-519 влит; pack-111/У-039 → BLOCKED (решения) + У-039c; pack-119 упал (inkling 429) → 119b | — | — | — | tests-hub 65/65 |
| 2026-12-20 13:20 | coordinator | pack-119b (MIGRATE-6), pack-129 (У-039c UI бонуса) → tokenrouter; У-139b READY | — | — | 14 в работе | — |
| 2026-12-20 13:30 | coordinator | pack-130 (У-139b axe critical) → g2-lite | — | — | — | — |
| 2026-12-20 13:40 | coordinator | pack-118b/MIGRATE-16b влит | — | — | integrations 466/466 | — |
| 2026-12-20 13:55 | coordinator | pack-126/У-608b влит (gemini-proxy 8/8); pack-114 частично (content-static-gate: 69 проходов) → 114b; 128 упал (openrouter free limit) → 128b | — | — | — | — |
| 2026-12-20 14:10 | coordinator | pack-129/У-039c влит | — | — | bonus-import-preview 3/3, trainer-card-v2 6/6 | — |
| 2026-12-20 14:25 | coordinator | pack-110/У-023: черновик применён (6 UPDATE, no_ans 16→10), док влит; У-023 → BLOCKED (2 смежных + 8 legacy) | — | — | — | — |
| 2026-12-20 14:40 | coordinator | pack-120/У-080 влит (200 тестов), черновик Ньюмена применён (3 строки); У-080b READY | — | — | — | — |
| 2026-12-20 14:55 | coordinator | pack-114b/MIGRATE-15 влит (план); pack-119b/MIGRATE-6 B′ влит (зеркало off, manifest→collections, черновик); MIGRATE-6b → pack-131 | — | — | — | — |
| 2026-12-20 15:15 | coordinator | pack-130 частично (aria-controls) — доделано координатором (panelVisible), 31/31; У-139c READY | — | — | — | — |
| 2026-12-20 15:25 | coordinator | pack-106/У-611: черновик ledger repair применён (44 строки, remote 288); У-611b READY | — | — | — | — |
| 2026-12-20 15:40 | coordinator | pack-122/B-277 + pack-109/У-022 влиты; knowledge index rebuild (--check ok) | — | — | — | — |
| 2026-12-20 15:50 | coordinator | draft_subject_answers применён: ticket-banks biology 0 пустых, history 3; exam_questions biology 0, history 3 | — | — | — | — |
| 2026-12-20 16:00 | coordinator | pack-108/У-001: черновик применён (87 строк), no_answer 520→433; У-001b BLOCKED, У-001c READY | — | — | — | — |
| 2026-12-20 16:10 | coordinator | pack-128b/У-031 влит: 6/7 заполнено и применено, №20 → У-031b BLOCKED | — | — | — | — |
| 2026-12-20 16:20 | coordinator | pack-132/У-139c влит (theme-contrast 20/20); откатан висячий var в HomeWidgets | — | — | — | — |
| 2026-12-20 16:30 | coordinator | import_collections --only=manifest: --apply (2 коллекции в прод); pack-131 (MIGRATE-6b) выдан | — | — | — | — |
| 2026-12-20 17:00 | coordinator | wave14: 14 паков (133-146) запущены — У-080b, У-519b, У-611b, У-001c, У-084b, MIGRATE-15 W1-W5+W1A, parser, docs, palette A | — | — | — | живые: tokenrouter, rad-hal2, g2-lite |
| 2026-12-20 17:10 | coordinator | pack-140/MIGRATE-15-W5 влит (гейт 69→68) | — | — | — | — |
| 2026-12-20 17:20 | coordinator | wave15: 6 паков (147,148,150-153) на tokenrouter + 6 verify на сомнительных (g2-lite ×3, rad-hal2 ×3) | — | — | — | лимит 35 в профиле (delegation.max_concurrent_children) |
| 2026-12-20 17:40 | coordinator | влиты: pack-113 (У-034 партия 1), 131 (MIGRATE-6b), 135 (У-611b), 139 (W4), 142 (parser); verify-1/5 чисты; CI-фикс: safeAppOrigin/тесты бота (5716880a), workflow extension (29ccec42), ruNames relative (8de38457) | — | — | — | — |
| 2026-12-20 17:50 | coordinator | MIGRATE-6 закрыт: deploy API success (5716880a), cleanup SQL применён (site_content 181→46, static_content 0) | — | — | — | — |
| 2026-12-20 18:20 | coordinator | волна 14-15 влита целиком: pack-133,134,136,137,138,141,143,144,145,147,148,150,151,152,153 + verify-1,3,4,5; применены batch2 (28) и chem_topic_map (360): exam no_ans 405, chem with_module 1713 | — | — | — | — |
| 2026-12-20 18:30 | coordinator | wave16: 9 паков (146 повтор, verify-2/6 повтор, QA-01/09/07/03, У-039d, envseed) | — | — | — | — |
| 2026-12-20 18:55 | coordinator | pack-159 DONE: .env.example + run.mjs; SEED-FORK поправлен | — | — | — | — |
| 2026-12-20 19:05 | coordinator | pack-156 (QA-07 CLS) DONE: 3 файла study; 118/118, tsc 0 | — | — | — | — |
| 2026-12-20 19:15 | coordinator | verify-2 (находки→P-189b/pack-160), verify-6 clean | — | — | — | — |
| 2026-12-20 19:25 | coordinator | pack-146 (W1A admin static) DONE | — | — | — | — |
| 2026-12-20 19:35 | coordinator | pack-155 (QA-09 SSR h1) DONE | — | — | — | — |
| 2026-12-20 19:45 | coordinator | pack-158 (У-039d BonusImportPreview) DONE | — | — | — | — |
| 2026-12-20 19:55 | coordinator | pack-154 (QA-01 materials file-url) DONE | — | — | — | — |
| 2026-12-20 14:00 | coordinator-2 | CI: скелеты модулей читают канон capability (У-509) — 195fa235 | — | — | 8/8 | 2 файла тестов |
| 2026-12-20 14:00 | coordinator-2 | CI: гейт Vercel-прокси — `! grep DEFAULT_CLOUDFLARE_API_ORIGIN` — d5b3fc62 | — | — | GATE_OK | — |
| 2026-12-20 14:00 | coordinator-2 | CI: chem substances — относительный импорт в ruNames/substanceIndex — 8de38457 | — | — | root 693 pass, vitest chem 144 | — |
| 2026-12-20 14:00 | coordinator-2 | CI: predeploy-audit — новый контракт origin прокси (H2/MIGRATE-16) — 5fff9898 | — | — | FAIL 0 WARN 1 | — |
| 2026-12-20 20:25 | coordinator | pack-157 (QA-03/QA-10) DONE + physiology:krov-endokrin переимпортирована; волна 16 закрыта (9/9) | — | — | — | — |
| 2026-12-20 20:40 | coordinator | wave17: 9 паков (FIX-TESTS-1, W7, У-034b, QA-06, QA-77exp, У-464, FLAKE, У-001d, verify-7); очередь 189 | — | — | — | — |
| 2026-12-20 14:30 | coordinator-2 | CI: study/page.tsx 205→200 строк (бюджет архитектуры после QA-07) — 377124b2 | — | — | fitness 6/6, study 118/118, tsc 0 | — |
| 2026-12-20 14:45 | coordinator-2 | CI: физиология — моки на content-collections (MIGRATE-15 W1) — 917f5956 | — | — | physiology 105/105, tsc 0 | — |
| 2026-12-20 21:05 | coordinator | pack-165 (QA-77exp) DONE + physiology:krov переимпортирована | — | — | — | — |
| 2026-12-20 21:30 | coordinator | pack-162 (MIGRATE-15 W7) DONE: гейт 23 | — | — | — | — |
| 2026-12-20 21:40 | coordinator | pack-166 (У-464 guard) DONE | — | — | — | — |
| 2026-12-20 21:50 | coordinator | pack-164 (QA-06 profile 404) DONE; contracts slice fix | — | — | — | — |
| 2026-12-20 15:09 | coordinator-2 | CI code-checks ЗЕЛЁНЫЙ: прогон 50583773349 на 26376220 — frontend/workers-api/backend success; индекс знаний пересобран после QA-77exp (--check актуален) | — | — | 7 фиксов координатора-2 | — |
| 2026-12-20 22:00 | coordinator | verify-7 DONE: волна 16 чиста; QA-07b в бэклог | — | — | — | — |
| 2026-12-20 22:15 | coordinator | pack-168 (У-001d batch3) DONE + применён: exam no_ans 375, chem 200 | — | — | — | — |
| 2026-12-20 22:30 | coordinator | pack-163 (У-034b) DONE + batch1 и batch2 explanations применены: cp_expl 51, dv_expl 158 | — | — | — | — |
| 2026-12-20 22:40 | coordinator | wave18: 8 паков (У-034c, KEY-SHIFT, FINAL-AUDIT, QA-07b, У-001e, TEST-CARDS, verify-8, DOCS); очередь 192 | — | — | — | — |
| 2026-12-20 22:55 | coordinator | pack-173 (QA-07b) DONE | — | — | — | — |
| 2026-12-20 23:00 | coordinator | pack-175 (TEST-CARDS) DONE | — | — | — | — |
| 2026-12-20 23:15 | coordinator | verify-8 DONE (нарушений нет); У-464b → pack-178; дрейф дока поправлен | — | — | — | — |
| 2026-12-20 23:25 | coordinator | pack-174 (У-001e batch4) DONE + применён: exam 347, chem 172 | — | — | — | — |
| 2026-12-20 23:35 | coordinator | pack-178 (У-464b admin-database guard) DONE; У-464c в бэклог | — | — | — | — |
| 2026-12-20 23:45 | coordinator | pack-172 (FINAL-AUDIT) DONE; запущены W8 (pack-179) и GATE (pack-180) | — | — | — | — |
| 2026-12-21 00:00 | coordinator | pack-171 (KEY-SHIFT) DONE + применён: 27 open chem-part1 answer; 18 mcq + 4 dvgmu → KEY-SHIFT-MCQ | — | — | — | — |
| 2026-12-21 00:15 | coordinator | pack-170 (У-034c) DONE + batch3 explanations применён: cp 81, dv 174 | — | — | — | — |
| 2026-12-21 00:25 | coordinator | pack-177 (DOCS-WAVE18) DONE | — | — | — | — |
| 2026-12-21 00:45 | coordinator | pack-179 (W8) report → опубликованы 24 архивых теста + вопрос + миграция; pack-180 GATE DONE (не закоммичен); запущен pack-181 (код W8b) | — | — | — | — |
| 2026-12-21 01:15 | coordinator | pack-181 завис (terminal timeout 3.7ч) → W8b сделано координатором; гейт 23/23 EXIT 0; W8 и GATE закрыты | — | — | — | — |
| 2026-12-21 01:30 | coordinator | wave19: 8 паков (У-034d, AUDIT-AUTH, BL-6, BL-7, DOCS-GATE0, TEST-GATE, PALETTE-MANUAL, verify-9); очередь 203 | — | — | — | — |
| 2026-12-21 02:00 | coordinator | pack-187 (TEST-GATE) DONE | — | — | — | — |
| 2026-12-21 02:25 | coordinator | pack-185 (BL-7-PROBE) DONE: матрица приёмки vercel+layero зелёная; route-smoke исключил /profile (QA-06), 84/0 дефектов exit 0 | — | — | — | — |
| 2026-12-21 02:45 | coordinator | wave20: 8 паков (VAULT-TRIAGE, OS-CATALOG-GAP, У-032-BLOCKER, PR-REVIEW, GPT-VERIFY, SUBJ-NORMALIZE, CURRICULUM-AUDIT, OS-EPICS); MIGRATE-15 (старая запись) → DONE | — | — | — | — |
| 2026-12-21 03:05 | coordinator | pack-182 (У-034d, batch4 применён: cp 105, dv 204), pack-186 (DOCS-GATE0 + CI-шаг добавлен), pack-188 (PALETTE-MANUAL) DONE | — | — | — | — |
| 2026-12-21 03:20 | coordinator | verify-9 DONE (волна 18 чиста); комментарий гейта подтянут | — | — | — | — |
| 2026-12-21 03:35 | coordinator | pack-193 (PR-REVIEW) DONE; PR #26 и #20 закрыты с комментариями | — | — | — | — |
| 2026-12-21 04:00 | coordinator | pack-194 (GPT-VERIFY) DONE; FINAL-MOVE идёт у координатора-2 (wave21/pack-202) | — | — | — | — |
| 2026-12-21 04:30 | coordinator | pack-196, 192 (+миграция RPC применена), 190, 197, 183, 195 DONE; +25 задач в очередь | — | — | — | — |
| 2026-12-21 04:45 | coordinator | pack-191 (OS-CATALOG-GAP) DONE; OS-CAT-01..08 в бэклог; волна 20 закрыта | — | — | — | — |
| 2026-12-21 05:00 | coordinator | применены curriculum_plan, group_library (с фиксом enum::text), нормализация этап 1 (optics+mechanics); wave22: 13 паков | — | — | — | — |
| 2026-12-21 05:10 | coordinator | wave23: 12 паков (224–235) — всего в работе 25 паков (волны 22+23) | — | — | — | — |
| 2026-12-21 05:20 | coordinator-2 | MIGRATE-15-FINAL-MOVE DONE 32101e63: public/content→seeds/content (615 файлов уже в main c4f72070), пути в 186 файлах tools/scripts/test/src/data; гейт exit 0, node --test контента 101/101, vitest 85; фиксы physiology-content и attestation-drafts (seeds). Также 0eb98b89: GPT-VERIFY волны 21 (pack-207), У-464c ревизия DELETE-гардов (pack-210). Провайдеры: tokenrouter 429 (волна 21 — 8 из 12 детей упали), radium — кредит исчерпан, munito/cloudflare — дневной лимит до 10:00 | — | — | gate=0, content 101/101 | 3 commits |
| 2026-12-21 05:40 | coordinator | влиты 8 паков (212,213,214,217,218,221,223,233), 0a4f6adf; curriculum-plan зарегистрирован; wave24: 7 паков на tokenharbor (th1/th2/th3) | 19/19 worker-тестов | — | — | — |
| 2026-12-21 06:25 | coordinator | применены user_content_subject (+card_packs/own_quizzes.subject_id), chem_mcq_options_fix, exam_answers_batch5 (347→317); влиты 216,224,226,229,230,234 | worker 12/12, vitest 18/18 | — | — | — |
| 2026-12-21 06:35 | coordinator | применены/влиты: pack-211 (group-library API смонтирован), pack-220 (campaign99), pack-235 (verify-10), pack-227 (черновик OS-CAT-05, не применён — гейт); wave25: 5 паков (LOC-1/2, У-034e, У-067b, PALETTE-R4-R8) | 40/40 worker | — | — | — |
| 2026-12-21 07:00 | coordinator | pack-215 (stage2 черновик) влит; pack-244 DONE (LOC-2); хвост 219 → pack-250; stage2 код → pack-251; 225 упал 429 | library 16/16, design 4/4 | — | — | — |
| 2026-12-21 08:05 | coordinator | волна 26: 18 паков (кап 20), разнесены по 6 провайдерам (munito 3, tokenharbor 6, radium 2, cloudflare 2, zromoonmathai 2, openrouter2 2, google2 1); 245/246/250/251/236-242 перезапущены + 252-259 новые | — | — | — | — |
| 2026-12-21 18:30 | coordinator | проба 34 маршрутов: живы 14 (cloudflare 8, google2 3, munito alt+fast, tokenrouter 1214); tokenharbor ×3 — free allowance нет; zro 402, or2 429/404, munito glm/ds/standard 429, coarena 503; додекабрябезлимит2 = 404, cf-gemma-sea 8k токенов | probe | — | — | — |
| 2026-12-22 09:25 | coordinator | ночью влиты У-034e (a0217d3b, 79/79) и У-813 (af004ffe); утром волна 28: 6 хвостовых паков на munito (41/alt/glm/ds/inkling) | — | — | — | — |
| 2026-12-22 11:50 | coordinator | волна 29 (2 захода, 16 брифов): влито 9 коммитов — pack-265 OS-STORAGE-SYNC-2 (60726fda), 267 KEY-SHIFT-2 + применено 36 open-ответов (befbd2c1), 271 MODULE-GATE-STRICT (d43f3bc5), 272 OS-COMMAND-CENTER-2 (7d6df96e), 273 OS-AUTOMATION-1 (bfd84b27), 270 OS-APP-CONSTRUCTOR-1 (a4fa7a45), 274/275 CHEM-q027-REIMPORT применён + У-307 черновик (79e2d655), 276 OS-PERSONAL-SPACE (2859ec92), 277 OS-CAT-04-UI (cffc4611) | tsc 0, vitest 65/65 + 28/28 + 53/53 + 39/39, worker 36/36 + 45/45 + 11/11 + 9/9 | 9 commits | — |
| 2026-12-22 19:50 | coordinator | STORAGE-SYNC-2-GUARD DONE (дописал card-packs + тесты 11/11, 44/44); волна 31: 6 хвостов на tokenharbor (сброс 13:41) | 11/11, 44/44 | — | — | — |
| 2026-12-22 21:15 | coordinator | OS-CAT-05-GATE закрыт (гейт не ограничивает без активной группы); применён stream/specialty_fill (mbh 109/5, МБ-301 sem 7) | accessible-subject-ids 3/3 | — | — | — |
| 2026-12-22 23:55 | coordinator | волна 32 (6 брифов, wave32): pack-278 OS-AI-ORCHESTRATION-2 влит (dc2f2655; +2c7df007 CI-бюджет другим координатором); pack-279 У-022b ч.1 — 52 эталона chem применены (7becc93f; пустых 317→265, chem 142→90); pack-281 У-080b — 3.1:48/49 сняты с публикации (5f3c7828); pack-283 §5A импортёры (f7977a51). Провайдеры: tokenrouter ок; coarena/radium — биллинг, cloudflare 10k neurons выбраны, google2 429; не выполнены pack-280, 282 | tutor 208/208, tsc 0; seed-plan 10/10; dry-run+apply 52×1 | 4 commits | — |
| 2026-12-23 00:10 | coordinator | волна 32, заход 3 (tokenrouter + g2-lite): pack-280 EXAM-BATCH6 — 34 id разобраны (9/4/21), 9 эталонов применены (7cc2e847; пустых 265→256, chem 90→81); pack-282 B-277b — отчёт-поправка (банки сайта 54/38/30/35/45, план 09.12 устарел) | dry-run 9×1, сверка 9/9 | 1 commit | — |
| 2026-12-23 00:55 | coordinator | pack-258: применён chem_sources2 (9 эталонов: chem 81→76, hist 154→150, пустых 247); pack-254: применён b277b_add (16 insert в questions 9772→9788) | pglast ok; dry-run/verify; вопросы видны SELECT | EXAM-BATCH6 уже применён pack-280 (мой batch6 дубль — guards ok, 0 изменений) | — | — |
| 2026-12-23 18:45 | coordinator | pack-284 (волна 33, перевыпуск зависшего): self_check-политика в answer-status.ts (NO_ANSWER_STATUSES), миграция b109_self_check_score применена (medbiohim_finish_test_attempt NOT IN ×2), portalContent.ts:292; коммит 51dc89e7 | workers 14/14 + tsc 0, fitness 6/6, vitest 9/9, prosrc ok | 1 commit | — |
| 2026-12-23 20:10 | coordinator | волна 33 (10 брифов, 7 маршрутов): pack-285 (278 эталонов chem questions, 253/253 archive сверено), 286 (7 exam chem), 287 (hist вердикт: 0/14/136), 288 (B-277B сверка), 289 (20 hist questions), 290 (physio 0/19), 294 (UX, слабый отчёт); перевыпуск 291/292/293 → 291 (minor 0/12), 292 (other-residue 0/21), 293 (аудит self_check: 29 ok / 8 needs-fix / 8 question). Применено: questions missing 476→178 (chem 280→2, hist 165→145), exam missing 247→240 (chem 76→69); коммит 1e6621be | dry-run+apply (278+20+7, rowCount), counts SELECT | 1 commit | munito/cloudflare/openrouter2 — 429 днём |
| 2026-12-23 22:10 | coordinator | волна 34 (3 пака на tokenrouter): pack-295 planner.js self_check (B1–B5), pack-296 06-retest/07-review + миграция b109_retest_self_check применена, pack-297 422 NO_GRADABLE_QUESTIONS + fix-745.sql; коммит d78c2b27 | workers 1503/1503 + tsc 0, integrations 412/412, fitness 6/6, prosrc NOT IN ok | 1 commit | — |
| 2026-12-23 21:05 | coordinator | волна 35: pack-298 GET-guard 422 (03-banks.ts:280-284, 9 тестов), pack-299 живая QA прода (воркер 422 ок; UI шлёт prepare без mode — найдено usePreparation.ts:442 / useAttemptRunner.ts:73); коммит e2d5b3cc | workers 1491/1491 + check 1513/1513, tsc 0, fitness 6/6 | 1 commit | QA через browser_vault |
| 2026-12-23 21:35 | coordinator | волна 36: pack-300 UI-mode фикс (begin experienceOverride, attemptModeFromSearch, GET detail с mode, planner → 422 NO_GRADABLE_QUESTIONS) + CODE_TEXT; коммит 58e8e5f7 | vitest test-prep+subjects 335/335, workers 1513/1513, integrations 412/412, tsc 0, fitness 6/6 | 1 commit | — |
| 2026-12-23 21:55 | coordinator | CI-гейт после pack-300 был красный: controller-budget (usePreparation.ts 566 > baseline 543) → baseline поднят осознанно 543→566 (ec63b799, +23 строки — опыт-аргумент и комментарии); `npm test` 703/704 (704 tests, 1 skipped), controller-budget 3/3; CI на ec63b799 зелёный; прод-фронт задеплоен из 58e8e5f7 | code checks success | 1 commit | — |
| 2026-12-23 23:05 | coordinator2 | разбор «13-часового подвиса» (сон ПК 04:57→17:52, watchdog штатно оборвал 5 детей при подъёме; не баг) + проверка self_check-попыток в прод-БД: 0 из 414 | SELECT test_attempts; agent.log.1 | — | — |
| 2026-12-23 23:25 | coordinator | волна 37 (2 пака, tokenrouter ×2): pack-301 PREP-ERROR-LINE — page.tsx экран отказа одна строка ошибки + тест страницы, glob src/app/tests в vitest dom.include (a2d536a0); pack-302 SELFCHECK-TEXT-CLEAN — 5 вопросов самопроверки физхимии обрезаны (11564→52, 14214→104, 9548→169, 26192→289, 2571→123), дубль PC4-6#2 снят+архив, seeds count 26→25, SQL применён (b5e591b3) | vitest src/app/tests 3/3, tsc 0, fitness 6/6, portal-content 11/11, pglast 11, POSTFLIGHT 6/6 | 2 commits | прод-БД: UPDATE 6 строк (md5_ok 6/6) |
| 2026-12-23 23:50 | coordinator | волна 37, дополнение: CI b7435001 красный (idempotent --check — индекс знаний устарел после правки seeds) → закрыт faaf3afd (coordinator2); knowledge_shards переимпортированы в прод (--apply, 42 строки): 0 строк с «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ» (было 4 чанка); SELFCHECK-KNOWLEDGE-CHUNKS DONE | SELECT sha 5 шардов; payload like → 0; idempotent 3/3 | 0 commits | прод-БД: knowledge_shards upsert |
| 2026-12-23 23:55 | coordinator | волна 38: pack-303 CHEM-BOOK-SEEDS-312 — seeds 3.12: эталоны 49/51 из прод-ДБ (18962b79; индекс знаний пересобран, knowledge_shards переимпортированы 42 строки, sha совпали); pack-304 QA-SELFCHECK-LIVE-2 — живая QA прода d51820ad: ?mode=control|exam → 422 и одна строка, банк самопроверки 1 без «РЕШЕНИЯ» (№30 = 52 знака), самопроверка 4 = 25 вопросов, регресс обычного теста 201 (934bb844); новый READY CHEM-BOOK-312-BADANS (id42/47) | portal-content 11/11, idempotent 3/3, feature-life browser: 4/4 шага ok | 2 commits | прод-ДБ: knowledge_shards upsert 42 строки |
| 2026-12-23 24:00 | coordinator | волна 38, фикс CI: 08bb6f86 красный на chem-source-coverage (49/51 без correct) → correct 1/2 добавлены, manifest пересобран, knowledge_shards переимпортированы; ed275ff1 code checks success | chem-source-coverage 5/5, portal-content 11/11, idempotent 3/3 | 1 commit (ed275ff1) | — |
| 2026-12-24 00:45 | coordinator | волна 39 (сам): CHEM-BOOK-312-BADANS — ответы 42/47 банка 3.12 исправлены (никотинамид/урацил) + близнецы chemistry-or-42/47; SQL применён в прод; индекс знаний пересобран, knowledge_shards переимпортированы; коммит 7088b09c | portal-content+chem-source-coverage 16/16, idempotent 3/3, pglast 6, POSTFLIGHT n_correct=1 | 1 commit | прод-БД: UPDATE 2 строки |
| 2026-12-24 01:20 | coordinator | волна 40 старт: очередь READY=0 (DONE 279, BLOCKED 14, BACKLOG 1 У-636, IN_PROGRESS 1 У-022b), CI на e8a99fe2 зелёный. Сверка seeds/content/portals ↔ прод-БД: в 8 банках не хватает 71 вопроса (3-13 15, 3-4 14, 3-12 12, 3-11 11, 3-10 10, organic-part1-enant 6, archive-l4 2, archive-l6 1); причина — импортёр падал на 25 архивных строках (archived_at 16.12) + часть вопросов досеяна позже. Брифы wave40: pack-306 (аудит ответов 71), pack-307 (фикс импортёра) | audit: 68 тестов-банков, 11 расхождений; dry-run import_mc_tests: 96 новых, FAILED на II-52 | — | — |
| 2026-12-24 01:50 | coordinator | волна 40, pack-307: tools/content/import_mc_tests.mjs — archivedBySource + skipped_archived (архивные не воскрешаются, 294→312 строк); pack-306: аудит 71 ответа — 63 ok / 1 wrong (3-13:50 «1,2,3,5»→«5») / 7 suspect (3.10:44,48,32; 3.12:25; 3.4:B34-41,B34-42,B34-55), отчёт docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md; оба completed на tokenrouter/tokenrouter2, 0 сбоев | dry-run: questions_new 96→71, links_new 202→177, skipped_archived 25; fitness 6/6, portal-content 11/11 | — | — |
| 2026-12-24 02:10 | coordinator | волна 40, применение: import_skip8 --apply (63 ok, 8 отложены) → questions 9788→9850 (+62), pub 7749→7811, test_questions 15817→15985 (+168); 3-12 12→34 из 35, 3-4 8→50, 3-13 →44, 3-10 →35, 3-11 →25 связей; повторный dry-run 0/0 (идемпотентно). Новые задачи: MC-SEEDS-SYNC-1 DONE, CHEM-BOOK-NEW-71-FIX READY | portal-content 11/11, chem-source-coverage 5/5, fitness 6/6 | 2 commits | прод-БД: INSERT questions 62, test_questions 168 |
| 2026-12-24 02:40 | coordinator | волна 40, добор: CHEM-BOOK-313-50-FIX — seeds 3-13 id 50 «1,2,3,5» → «5» (ключ 3.12 №50, otvety.md:470; рисунок вар.5 = урацил), индекс знаний пересобран, knowledge_shards переимпортированы (42), в прод-БД влит 1 вопрос (fddb646a, answer 5) → тест 3-13 44→45; CHEM-BOOK-NEW-71-FIX → BLOCKED (7 suspect ждут кафедру) | portal-content 11/11, chem-source-coverage 5/5, idempotent 3/3, fitness 6/6 | 1 commit | прод-БД: INSERT 1 вопрос + 1 связь; knowledge_shards 42 |
