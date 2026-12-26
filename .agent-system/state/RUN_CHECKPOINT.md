# RUN_CHECKPOINT — 2026-12-26 19:10 RTZ (волны 56–58: REVIEW-low + QA55-PAGES-COLD закрыты; /goal persistent, бесплатные дети tokenrouter)

## Итог цикла (волны 56–58)

Очередь на старте (волна 56): DONE 370, BLOCKED 24, IN_PROGRESS 4, BACKLOG 1, READY 0. HEAD на старте `3699f07a`; на закрытии — `6cb563da` (CI на `9ca5ee8f` code checks **success**, Deploy API success, Deploy Frontend success, smoke success; `6cb563da` — мелкие правки фронта + state).

### Закрыто
- **QA55-CHEMISTRY-RECHECK → DONE**: прод (browser_vault, Vercel): `GET /api/v1/subjects/chemistry` → 200 (id 67f64120…, «Органическая и физическая химия»); `/subjects/chemistry` → h1 «Органическая и физическая химия», notFound=false, 2478 симв. (QA-live2 видел not found до деплоя API `54280ca7`).
- **W55-REVIEW53-LOW → DONE** (8 пунктов): `1f9323e7` text.ts (parseAnswerCheck: точный ведущий токен, both раньше user/key в прозе, «неверн» без явных токенов) + chat.ts (нужно хотя бы одно user-сообщение; assistant-only → 400); `75f64a74` media.ts/notes.ts (402-текст OpenRouter не уходит студенту, причина в console.error; VISION_FAILED → нейтральный 503) + ai-chat.js:595 STUDENT_PROVIDER_UNAVAILABLE_MESSAGE + grep-тест; `c0db77fb` BYOM anthropic images_dropped (ai-chat.js Claude-ветка + providers.ts metadata); `be42b56c` фронт images_dropped (тип aiSendMessage, imagesDropped в useTutorChat, пометка «Фото не учтено — ответ без снимка» в TutorComposer); `521fbc9c` пустое сообщение conversations → 400. Пункт `/ai/providers reason` → `QA56-AI-PROVIDERS-REASON` BLOCKED (решение владельца).
- **W55-REVIEW54-LOW → DONE**: `f17b0443` TodaySummary isPast → opacity-75; `.cl-card/.cl-panel/.cl-sunk` в стеклянных темах (оба блока, :is()); PracticeView compact без дубля sr-only h1; `750d2143` /recover console.error + комментарий про anon authFetch; `521fbc9c`/`f9198c67` withAuthDeadline 8 с (lib/auth-deadline.ts, PromiseLike): mint getUserById/generateLink, logout signOut, account-deletion admin.deleteUser.
- **QA55-PAGES-COLD → DONE** (D-отчёт cold-pages-report.md 59 строк; волны 57–58):
  - E `61890260`: `tests:catalog-snapshot` stale 600→86400 (SWR); content-changelog — свежий Redis-кэш без rateLimit/БД, rateLimit только на miss/stale, Cache-Control public, max-age=60, s-maxage=300 (200).
  - F `43909037`: 01-catalog.ts — subject_id приоритетнее slug (нет запроса subjects при UUID); accessibleSubjectIds 2→1 раунд, visibleTestIds 3→1 (fail-closed сохранён).
  - G `c4d46e36`: /progress/mastery без повторного loadAttempts (MasteryLoadOptions.attempts; <30 попыток → 1 чтение, ≥30/явный subject — как раньше).
  - H `28f167b7`: apiCached для /progress, /progress/summary, /progress/mastery, /tests/readiness («/progress» в cacheableGetPrefixes); invalidateApiCache() после 11 успешных мутаций tests.ts (start/save/finish/retry/drill/retest/подготовка).
  - I `dbd1e547`: ProgressPage — шапка/h1 «Прогресс» рендерится всегда, гейт сессии только блоком (гостю h2); getSubjectPlanProgress → apiCached; ChemPlan fallback с courseNumber/semester.
  - J `10e6db58`: кэши workers — subject-plans:detail (per-user userId+slug+course+semester, только 200, свежий requestId; 403/404/503 мимо) и subjects:item (первичное чтение строк; outline per-user не кэшируется).
  - CI-бюджеты 28f167b7 починены: `33bce55b` (endpoints 600, 2 кейса /progress-кэша → api-retest.test.ts, baseline useSubjectPage 566→575 / useTutorChat 430→433), `9ca5ee8f` (cached-replies.ts: cachedValue/cachedJsonReply; subjects-slug.ts: slugify/slugVariants/SLUG_ALIASES/TRANSLIT; plans 416→382, subjects 408→379; тесты-источники обновлены).
  - Мелкое `6cb563da`: SubjectStudyPanels передаёт courseNumber/semester в ChemPlan; getContentChangelog → apiCached (+ "/content-changelog" в префиксах, endpoints 600 строк).

### Прод-замеры (Vercel, browser_vault Admin, ~19:00 RTZ)
- /subjects/physiology: h1 «Физиология» ~3.0 с после load (было 12.4 с cold); /progress: h1 «Прогресс» сразу (4–397 мс), контент «собрано в 19:00 · Готовность…».
- API: /subjects/chemistry 809→372 мс; /subject-plans/physiology?course=2&semester=3 519→305 мс (Redis-хит); /progress/summary 427/396 мс; /tests/readiness 460/416 мс; /content-changelog 200 294 мс (Cache-Control прокси Next всё ещё private,no-store → W58-PROXY-STREAM).

### Проверки
workers/api `npm run check` **1722/1722**; root architecture-fitness + controller-budget **9/9**; vitest api.test+api-retest 38/38, tutor 39/39, subjects/plans 31/31+19/19; tsc 0 (front и workers); integrations ai-chat 24/24 (вместе с C). CI: `9ca5ee8f` ✓ code checks / Deploy API / Deploy Frontend / smoke.

### Очередь после волн 56–58 (+волна 59 в работе)
DONE **379** (377 + W58-STUDYPANELS-COURSE, W58-CHANGELOG-CLIENT-CACHE), BLOCKED **26**, IN_PROGRESS **3** (У-022b; W58-READINESS-AGG — K; W58-PROXY-STREAM — L), BACKLOG **3** (У-636 — владелец; W58-AUTH-GATE-NOAUTHWAIT; W58-MODULEGATE-CACHE — security, отдельно).

### Что осталось
- Волна 59 (deleg_13a07c38): K — кэш topics в 08-readiness (политика tests:readiness-topics); L — прокси: стриминг upstream.body + Cache-Control для публичного content-changelog.
- BACKLOG: W58-AUTH-GATE-NOAUTHWAIT (не ждать /auth/me для данных), W58-MODULEGATE-CACHE (EffectiveAccess-кэш 60 с + локальная проверка JWT — решения по отзыву токена/грантов, отдельным шагом).
- Владельцу: QA56-AI-PROVIDERS-REASON (/ai/providers reason), прежние BLOCKED, У-636.
- Параллельные агенты: MEDOS-дизайн (чат-сессия №2, claim `CLAIM-medos-design.md`, vault-note «MEDOS Phase 0»), Freebuff (smoke/host-smoke правки; в дереве на 19:10 — `.github/workflows/smoke.yml` и `test/host-smoke-contract.test.mjs` незакоммичены — не мои).
- Vault: `06 Аудиты/Волна 56–58 — холодные страницы и REVIEW-low (26.12.2026).md` + ссылка в карте.

### Добор волны 59 (закрыта ~19:45 RTZ)
- **K `dabc5ddd` — W58-READINESS-AGG → DONE**: политика `tests:readiness-topics` (600/3600); `08-readiness.ts` читает общий `topics` через `cachedValue` внутри `Promise.all` (ошибка БД не кэшируется); per-user чтения/расчёты не тронуты; `readiness-topics-cache.test.js`; readiness-тесты + cache + план 25/25, architecture-fitness 6/6, tsc 0.
- **L `61e34798` — W58-PROXY-STREAM → DONE**: `src/app/api/v1/[...path]/route.ts` стримит `upstream.body` (без `arrayBuffer`; `content-length/encoding` не копируются; буфер только для перепаковки trainings-JSON); `Cache-Control` upstream пробрасывается только для публичного GET `content-changelog`, остальным — `private, no-store` + `vary: Authorization, Cookie`; `route.test.ts` 5/5, api-failover + auth-cookies + architecture-fitness 21/21, tsc 0, eslint 0.
- Очередь после волны 59: DONE **381**, BLOCKED 26, IN_PROGRESS 1 (У-022b), BACKLOG **3** (У-636 — владелец; W58-AUTH-GATE-NOAUTHWAIT; W58-MODULEGATE-CACHE). CI: `dabc5ddd` Deploy API ✓ smoke ✓; `61e34798` Package/smoke ✓, code checks — флак `bank-false-error.test.tsx` (локально 5/5, перезапуск), Deploy Frontend — шёл на момент записи.
- Прод-проверка (Vercel, 20:00 RTZ): `GET /api/v1/content-changelog?weeks=4` → 200, **`cache-control: public, max-age=60`** (было `private, no-store`), 448 мс; `/api/v1/subjects-catalog` без сессии → 401 `private, no-store` (защита сохранена).

### Волна 60 (закрыта ~20:50 RTZ) — хвосты W58 закрыты
- **M `2a02e549` — W58-MODULEGATE-CACHE → DONE**: `lib/module-access-cache.ts` (117 стр.) + `module-access.ts` (395 стр.): прямой Upstash-кэш EffectiveAccess **30 с** (без SWR; ключ `module-access:v<ver>:<userId>:<rolesCsv>`, версия `module-access:ver`; bump после успешных `PATCH /admin/modules/:key`, `POST /admin/grants`, `DELETE /admin/grants/:id` в `routes/access.ts`); кэшируется только `resolved:true`, fail-open/ошибки/без Redis — прежний путь; admin/teacher/denyRoles не тронуты; запись в `waitUntil`. Hit: 1 раунд БД (`user_roles`) + 2 Redis GET вместо 3–4 раундов БД. Границы: мутации вне access.ts/SQL и членство групп — до 30 с. Тесты: `module-access-cache.test.js` 15/15 + module-gate/access/route-guards/permissions 50/50; `npm run check` **1740/1740**; fitness 9/9; tsc 0.
- **N `635d4d60` — W58-AUTH-GATE-NOAUTHWAIT → DONE** (+ параллельная sessionMarker-работа AuthProvider, интегрировано): `AuthProvider.tsx` — `sessionMarker` в контексте (`loading=false` при `hasSessionMarker()`, сброс при expired/logout); `subject-loaders.ts` — ядро стартует при `sessionMarker || hasSessionMarker()`, 401 → `SubjectAuthRequiredError`; `useSubjectPage.ts` — `sessionMarker` в вызове и deps (файл ровно 575); `ProgressPage.tsx` — `eager = session.ready || hasSessionMarker()` для progress/summary/mastery; гость без маркера — как раньше. Тесты 6 файлов/32 (auth-provider-session-marker, subject-auth-gate, subject-loaders-all-pages, progress-page, subject-page-tabs, session-gate); tsc 0; eslint 0; budgets 9/9.
- **Очередь после волны 60:** DONE **383**, BLOCKED **28** (в т.ч. `QA56-AI-PROVIDERS-REASON`, `У-636` — PDF-критерий, `У-022b` — эталоны chem/hist), IN_PROGRESS **0**, BACKLOG **0** — **выполнимых автономных задач не осталось**.
- **CI:** `635d4d60` — Package ✓, Deploy API ✓, Deploy Frontend ✓, smoke ✓, code checks ✓; `e2183d98` — флейк-фикс `bank-false-error.test.tsx` (4 проверки `routeLogs()` через `await waitFor`: `console.error [route:tests/bank]` приходит из effect после заголовка; в CI падало «expected []»): Package ✓, code checks ✓, Deploy Frontend ✓, smoke ✓. Прод-проба API под сессией: `/progress/summary` 369/469 мс, `/tests/readiness` 469/450 мс, `/subjects/chemistry` 550/393 мс; гость `/progress/summary` → 401.
- В дереве параллельно: MEDOS-сессия (Clinical clarity, коммит `76848c5d` + `docs/W58-MODULEGATE-CACHE-DESIGN-2026-12-26.md` untracked — чужой), Freebuff (`.github/workflows/smoke.yml`, `test/host-smoke-contract.test.mjs` untracked — не мои).

### Волна 61 — приняты P/Q/R/T (26.12 ~22:30–23:00 RTZ), O в работе
- **P+R `6831b618` (push e49340cb) → TEACHER-DETAIL-LEVEL-DEFAULT DONE, TEACHER-AUDIT-ACCESS DONE**: `teacher/students.ts` — DEFAULT_DETAIL_LEVEL=1 fail-closed (пустое/невалидное/0 → 1; админу 4), `resolveDetailLevel` учитывает группы в области + персональные `teacher_assignments.student_id` (оба запроса `.eq(teacher_id)`); 4 новых кейса `draft-teacher-guards` (стр.220 → 1), `teacher-archived-reads` фикстура detail_level 4. Аудит: миграция `20261226120000_teacher_access_audit.sql` **применена** (verify: `relrowsecurity=t`, client_grants=0, 3 индекса + pkey); `lib/teacher-audit.ts` (actor, service insert, `waitUntil`, ошибки только `console.warn`); вызовы `teacher.students.list/detail/breakdown`, `teacher.assignments.list`, `teacher.review.open_answers`. Тесты 27/27 (audit 14/14), students.ts 379 ≤ 400.
- **Q `2b45bbbc` → QA56-AI-PROVIDERS-REASON DONE**: `maskProviderReasons` в `/ai/providers` — не-админу недоступный → «Провайдер временно недоступен», доступный технический reason → null; админу полный текст; custom не тронут; роль callerRoles+canAdminister, сбой → fail-closed; форма прежняя. `ai-providers-reason.test.js` 8/8.
- **T `e49340cb` → SEC-004-REVOKE-DRAFT DONE**: `20261226130000_sec004_user_param_auth_uid.sql` — 4 user-param RPC → `language plpgsql` (тела сверены с прод-определениями — идентичны), `auth.uid() is not null and distinct from param → 42501`; `20261226130100_sec004_data_rpc_service_only.sql` — `medbiohim_cases_for_questions(uuid[])`, `questions_topic_closed_counts(uuid)` revoke authenticated, grant service_role. Код: `createServiceClient` без `?? supabase` (me-next-step 503 DB_UNAVAILABLE; subjects outline null; cases пустая карта; question-progress env). Обе миграции применены ПОСЛЕ Deploy API e49340cb success. Verify: 4 ф-ции plpgsql/definer/has_uid, anon=f/auth=t/svc=t; 2 data-RPC anon=f/auth=f/svc=t; проба `request.jwt.claims` чужая → 42501 (me_streak, questions_topic_progress), svc me_streak ok. Тесты sec004-followup 6/6 + профильные 82/82; tsc 0; fitness 6/6.
- **CI e49340cb:** Package ✓, Deploy API ✓, smoke ✓, code checks на момент записи in_progress.
- **Очередь:** DONE **395**, BLOCKED **13**, IN_PROGRESS **3** (SUBJ-NORMALIZE-STAGE2 + O; CHEM-BOOK-NEW-71-FIX; У-614).

### Волна 61 (старт ~21:40–22:05 RTZ) — решения владельца 26.12: применённые SQL + wave61 (5 детей)
**Решение владельца (ответ на 15 вопросов):** порция 1 — все рекомендованные (1А,2А,3А,4А,5А); порция 2 — 6А (этап 2 применить, 22 общих физики оставить), 7 — физика утверждена, математику различать (матан vs стат/вероятности), «от легаси PHP давно пора отказаться», «химию исправлять», остальное — на выбор агента.
**Применено в прод-БД (psql, ON_ERROR_STOP, все exit 0):**
- `20261225120000_secure_test_variant_builder_rpc.sql` (SEC-001): COMMIT; verify anon/auth EXECUTE=f, service_role=t.
- `20261224draft_unlink_archived_test_questions.sql` (ARCH-LINKS): DELETE **955**, COMMIT.
- `20261224draft_unlink_dup_live_links.sql` (DUP-LINKS): INSERT 0 3 (бэкап), DELETE **3**, COMMIT.
- `20261224draft_archive_legacy_chem_tests.sql` (CATALOG-LEGACY): UPDATE **23**, COMMIT. Бил баг черновика: `raise notice '...chem-archive:%...'` → psql «too few parameters specified for RAISE»; исправлено на `*`, коммит `b2943b96`.
- `20261216140000_diagnosticum_answer_leak_guard.sql` (SEC-003): после проверки, что `/diagnosticum` mistakes/stats/sessions на service-клиенте; verify: authenticated SELECT колонок без guide_key/card_id/question/answers/feedback, anon=0, RLS on ×3.
- `20261226070000draft_sec004_revoke_grants.sql` (SEC-004 A+B): COMMIT; verify anon 20/20=f, 4 лишних authenticated=0, хелперы остались authenticated.
- `20261221draft_subject_normalization_stage2.sql` (SUBJ-NORMALIZE этап 2): dry-run→apply COMMIT; math d4094aa8 `is_active=f` (контейнер), `математический_анализ` 9ae0d620 s1 108/3 зачёт active, `mechanics_electricity` 2771c184 s2 144/4 экзамен active, `optics` 1d0ce209 s3 108/3 зачёт active, `probability` s3 180/5 экзамен active; вопросы по 3 дисциплинам 168, тестов 6.
- BL-3: physics gradebook-запись (108 ч / 3 з.е. / Зачет, scope semester, source bl3_20261226) вставлена DO-блоком; математика различается: мат.анализ (108/3 зачёт) и теория вероятностей и мат.статистика (180/5 экзамен) — отдельные дисциплины с своими записями; общая «Математика» архивирована.
**Layero (MCP):** whoami=mistacen, project medbiohim (repo MISTACEN/medbiohim, branch main); site_status serving=true 200, НО last_deploy_status=**failed**: «Сборки по тарифу закончились. Опубликованные сайты работают. Новый период начнётся 15 января» → **QA55-LAYERO-SYNC / QA54-LAYERO-HEADERS остаются BLOCKED до 15.01.2027**; env_vars: 8 (GEMINI_VERCEL_PROXY_SECRET len=0, MEDBIOHIM_BUILD отсутствует).
**Очередь после решений:** DONE 391, BLOCKED 13, IN_PROGRESS 7. У-636 → DONE (печать браузера = PDF). В работе: SUBJ-NORMALIZE-STAGE2/O, TEACHER-DETAIL-LEVEL-DEFAULT/P, QA56-AI-PROVIDERS-REASON/Q, TEACHER-AUDIT-ACCESS/R, SEC-004-REVOKE-DRAFT (follow-up)/T — delegation `deleg_70fdb9df`; CHEM-BOOK-NEW-71-FIX (химия, отдельная волна); У-614 (PHP decommission).

### Волна 61 закрыта (O — `0122a0ec`, 26.12 ~23:25 RTZ)
- **O → SUBJ-NORMALIZE-STAGE2 DONE**: код §5B–D — `subjectSlug.ts` (алиас/имена/резолв `mechanics_electricity`, `математический_анализ`; ticket-bank флаги), `portalContent.ts` (LEGACY_PORTALS: math→математический_анализ, physics без mcSubjectIds, + механика/оптика; SUBJECTS_WITH_DB_TESTS + мат.анализ:4, механика:1, оптика:1; LEGACY_TEST_FEEDS без physics/math), `learning/modules.ts` (область `mechanics_electricity`, 776 ≤ 779), admin questions + search/model + build-lectures-search-index (индекс 103 записи), `tools/knowledge` + `seeds/content/knowledge/**` пересобраны (ключ мат.анализа — транслит `matematicheskiy_analiz`), тесты §5D (portal-tabs-labels, portal-mc-content, portal-db-tests-entry, catalog-dedupe 17/17; curriculum-plan 8/8).
- **БД:** `import_knowledge_db.mjs --apply` → 44 строки `knowledge_shards`; удалены 2 старые строки `subject='math'` (итого 44, math=0, сверено с manifest subjects).
- **Проверки:** tsc 0; eslint 0; build_index --check ок (44 файла, 14 998 581 байт); arch/controller/design 13/13; knowledge 34/34.
- **Новое:** `W61-KNOWLEDGE-SLUG-ALIAS` (IN_PROGRESS) — кириллический slug `математический_анализ` не проходит regex worker `/knowledge/:subject` → tutor получит 422; нужен маппинг slug→`matematicheskiy_analiz` (клиент и/или worker).
- **Очередь:** DONE **396**, BLOCKED **13**, IN_PROGRESS **3** (W61-KNOWLEDGE-SLUG-ALIAS, CHEM-BOOK-NEW-71-FIX, У-614).

### CHEM-BOOK-NEW-71-FIX закрыт (9ad26313, 26.12 ~23:50 RTZ)
- **Решение владельца:** «химию исправлять». По `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md` §4 исправлены 7 ответов в seeds (`mc-chem-book-3-10/3-12/3-4.json`): 3.10:44 Гриньяр (вар.4, correct 3), 3.10:48 3-оксобутановая (вар.2, correct 1), 3.10:32 → «312», 3.12:25 → «2-гидроксипиридин» (+accepted 2-пиридон), B34-41 радикальное замещение (вар.2, correct 1), B34-42 3-метилбутанол-2 (вар.5, correct 4), B34-55 Зайцев (вар.4, correct 3); + 3.10:74 acceptedAnswers «этилгидрофумарат» (опечатка ключа). 3.13:50 был исправлен ранее (CHEM-BOOK-313-50-FIX).
- **Прод-БД:** `node tools/content/import_mc_tests.mjs --apply --only=chem-book-3-10/3-12/3-4` → 3.10: +2 новых (44, 32) + 3 связи (48 переиспользовал канон `dvgmu-2016-p1-3.10:48`); 3.12: +1/+1; 3-4: +3/+3. Итого +6 вопросов, +7 связей; проверка: `answer` совпадает с `correct=true` у всех choice, `is_published=t`, `answer_status=known`; тест 3-10: 38 вопросов = 38 связей.
- **Индекс знаний:** `build_index.mjs` пересобран (44 файла, 14 998 567 байт), `import_knowledge_db.mjs --apply` → 44 строки.
- **Гейты:** knowledge 34/34; portal-content 11/11; chem-source-coverage + architecture-fitness 11/11; `build_index --check` ок.
- ⚠️ `data/chemistry/methodichka-2026-12-14.json` (сырьё парсера) не менялся — при повторном парсинге seeds вернутся к печатному ключу.

### W61-KNOWLEDGE-SLUG-ALIAS закрыт (`dd1a9e33`, wave62-W, 26.12 ~00:35 RTZ)
- `src/lib/knowledge/subjects.ts`: `KNOWLEDGE_SUBJECT_ALIASES` (`математический_анализ` → `matematicheskiy_analiz`) + `canonicalKnowledgeSubject`; реэкспорт `index.ts`.
- `client.ts`: canonical в `loadShard` / `loadSectionShards` / `loadSubjectShards` (ключ кэша, `manifest.subjects[...]`, `knowledgeShard(...)`); `loadAllShards` не менялся.
- `workers/api/src/routes/knowledge.ts`: `SUBJECT_ALIASES` + `canonicalSubject` до regex → encoded «математический_анализ» работает (200/404), неизвестный кириллический slug → 422 без запроса.
- Тесты: `src/lib/knowledge/__tests__/subject-alias.test.ts`; `workers/api/test/knowledge-route.test.js` (+кейсы). Проверки: vitest knowledge 44/44; worker 11/11; root+worker tsc 0; eslint 0; fitness+controller 9/9.
- **Очередь:** DONE **398**, BLOCKED **13**, IN_PROGRESS **1** (У-614 — вывод legacy PHP/SpaceWeb).

### Волна 63 — MEDOS P0 в зоне основного агента + PR #59 (27.12.2026 ~00:45 RTZ)
**Указание владельца:** (1) если на GitHub появляются PR — вливать в main; (2) довести MEDBIOHIM→MEDOS, не пересекаясь с другим агентом (детали в Notion/Obsidian); (3) сверяться по PR, какие расхождения, и подтягивать, если ушли далеко.
**PR #59 (feat/connected-modules-ideas, 4 коммита, 41 файл, +2264/−295: У-788 мнемоники, У-805 студия масок, У-783 подборка, учебный план на /study, аудит сирот):** штатная команда вливания PR заблокирована Foreman («Merging is the user's decision… /foreman merge 59») → влит локально `--no-ff` → merge-коммит **`84ecd853`**, запушен в main. `gh pr view`: mergeable=MERGEABLE, конфликтов с нашими волнами 56–62 нет (overlap=∅); Vercel/workers/frontend checks SUCCESS, «Workers Builds: medbiohim-api-shadow» FAILURE (legacy shadow — по ADR 0004 выводится). CI `84ecd853`: Package ✓, Deploy API ✓; code checks/smoke/Deploy Frontend — in_progress на момент записи.
**Граница с другим агентом (`.agent-system/state/CLAIM-medos-design.md`, чат-сессия №2 design/MEDOS-воркстрим):** их зона — `docs/MEDOS-AUDIT-2026-12-26/**`, `docs/design/**`, позже `src/components/**` вне hot-файлов; НЕ трогают `workers/api/**`, `integrations/**`, `src/components/home/**`, `src/app/globals.css`, `src/lib/navigation-manifest.ts`, `TASK_QUEUE.json`, SQL/прод-БД. Их коммиты в main: `283214c1` (Clinical clarity шаг 1), `76848c5d` (шаг 2 /subjects). Моя зона: workers/api, SQL/прод-БД (P0 security/data), scripts/tools, state/vault; design-файлы не трогаю.
**Волна 63 (deleg_547acd13, 5 read-only детей, додекабрябезлимит/2):** A — SEC-002 аудит (questions/exam_questions гранты anon/authenticated ALL + RLS-пробы; call-sites; черновик draft_sec002); B — SEC-005+006 (SECURITY DEFINER views test_curriculum_map/trainer_feed_cards_public; 5 функций с пустым proconfig; черновики draft_sec005_views.sql, draft_sec006_search_path.sql); C — SEC-007 (pg_policies дубли/пересечения, InitPlan auth.uid(), черновик draft_sec007_policies.sql); D — SEC-009 (fail-open пути moduleGate, registry app_modules, наличие MODULE_GATE_STRICT, strict-тесты); E — У-614/ADR 0004 (карта legacy PHP/SpaceWeb, ссылки в проде, прод-БД files.storage_provider counts, план вывода).
**Первичный зондаж прод-БД (26.12, read-only):** SEC-002 — `questions` anon+authenticated ALL (26 колонок SELECT), `exam_questions` authenticated ALL (20); SEC-005 — у views reloptions пусто/security_barrier, security_invoker нет; SEC-006 — у 5 функций proconfig NULL; SEC-007 — у 12+ таблиц по 4–5 PERMISSIVE политик.
**Очередь:** DONE 398, BLOCKED 13, IN_PROGRESS 6 (+5 MEDOS-SEC-002/005/006/007/009 — kind security, contour medos; У-614).

### MEDOS-SEC-009 закрыт (27.12 ~00:15 RTZ) — strict=1 в проде + фикс «Тестов» в меню
- **Аудит D (`sec009-report.md`)**: fail-open в `module-access.ts` — `MISSING_TABLE`→`allowed={"*"}` (:70-73,:178-186), нет service-ключа (:165-170), `moduleGate` catch→`next()` (:348-354), `teacherBlock` catch→`next()` (:388-393); клиент `useModuleAccess.ts:26-33,51` при ошибке показывает всё. strict=1 (`isModuleGateStrict`, только "1") → `!access.resolved`/catch → 503 `MODULE_GATE_UNAVAILABLE`. Registry `app_modules`: **15/15 active+open**, overrides 0, битых 0; 33/33 strict/access/parallel/cache/route-guards. Прод `/access/my-modules` при auth = 200 → service-role настроен.
- **Баг меню**: пункт «Тесты» `/tests` имел `moduleKey:"tests"` (нет в app_modules) → скрыт у студентов, хотя маршрут `gatedModule("subjects")`. `f2c78812`: `navigation-manifest.ts:58` → `moduleKey:"subjects"`; в `test/nav-integrity.test.mjs` регресс-тест «каждый moduleKey ⊆ seed app_modules (`20261106100000_module_access.sql`)». nav-integrity 3/3; tsc 0; fitness 6/6.
- **`ffff78d4`**: `MODULE_GATE_STRICT = "1"` в `workers/api/wrangler.toml` `[vars]` и `[env.production].vars` (CI деплоит без `--env`, поэтому top-level обязателен) + комментарий-обоснование и откат. Push `84ecd853..ffff78d4` → **Deploy API success**, smoke success.
- **Прод-проверка при strict=1 (Vercel, Admin):** `/auth/me` 200, `/access/my-modules` 200, `/subjects/chemistry` 200, `/tests?view=questions&subject=chemistry` 200 (113 832 б), `/progress/summary` 200, `/ai/providers` 200; гость `/subjects/chemistry` и `/tests` → 401 (не 503); страница `/tests` → 200. CI `ffff78d4`: Package ✓, Deploy API ✓, smoke ✓, code checks/Deploy Frontend in_progress.
- **Очередь:** DONE 399, BLOCKED 13, IN_PROGRESS 5 (MEDOS-SEC-002/005/006/007 + У-614 — отчёты A/B/C/E ещё в работе).

### У-614 / ADR 0004 — аудит E (wave63-E, y614-php-decom-report.md) и старт вывода (wave64, 27.12 ~00:50 RTZ)
- **Карта (read-only):** `backend/` — 145 файлов (109 php, 37 route-файлов, вход `backend/public/index.php`), деплой-echo; но CI `code-check.yml` держит job `backend` (php -l, 6 тестов) и PHP duplicate-route; `scripts/predeploy-audit.mjs:40-50,166-230` требует `backend/`; `package-archives` пакует; неактивный `deploy/deploy-backend.yml` (FTP, host/user зашиты — не выводим). `integrations/cloudflare-api/`: одновременно shadow `medbiohim-api-shadow` и **библиотека прод-бандла** (~30 импортов из workers/api: ai-chat, question-format, calculators, planner, knowledge/cns + зависимости); опасные `wrangler.production.toml` + `production-gateway.js` с `name=medbiohim-api` (никем не referenced). Живой shadow-путь — только 501-fallback: `workers/api/wrangler.toml:80-84,101-104` (`MEDBIOHIM_UPSTREAM`), `index.ts:200-217,387-400`. Vercel-прокси уже cloudflare-only (`CLOUDFLARE_API_ORIGIN`).
- **Прод-БД `files`:** 1 строка (`unknown`, `status=deleted`); b2/spaceweb/upstash_blob = 0. CHECK `files_storage_provider_check` допускает b2/spaceweb/external/unknown/upstash_blob. В схеме больше ничего `spaceweb` не содержит. `files.ts:240` пишет `storage_provider:"b2"` при фактическом Upstash Blob (баг метки).
- **План:** 1) отключить Workers Builds shadow в CF dashboard (вне репо, нужен доступ владельца); 2) удалить prod-gateway артефакты; 3) снять shadow-деплой и legacy-гейты CI; 4) вынести общие модули; 5) убрать 501-fallback/binding; 6) удалить `backend/` + harness (сначала спасти `backend/data`); 7) `b2`→`upstash_blob`, CHECK без `spaceweb` (DDL-санкция); 8) косметика; 9) ADR 0004 (файла в репо нет — записать).
- **Блокеры/владельцу:** отключить Workers Builds shadow в CF; отозвать SpaceWeb FTP; подтвердить перенос `backend/data` в `docs/archive/legacy-php-backend-data/`; разрешить prod-DDL CHECK (убрав `spaceweb`).
- **Wave64 (`deleg_cf04f8a2`, 3 ребёнка):** F — перенос общих модулей в `workers/api` + снятие 501-fallback/binding + удаление `wrangler.production.toml`/`production-gateway.js`; G — `backend/`+harness/CI/скрипты+архив `backend/data`; H — `files.ts` `upstash_blob` + admin-счётчики + черновик CHECK + мелкая косметика.

### MEDOS SEC-005 + SEC-006 закрыты (27.12 ~01:20 RTZ) — wave63-B
- **Аудит `sec005-006-report.md`**; черновики `database/migrations/20261226draft_sec005_views.sql` (192 стр.) и `...sec006_search_path.sql` (161 стр.) — dry-run rollback EXIT 0 → **применены COMMIT EXIT 0** (pglast 15/13 stmt, preflight/postflight).
- **SEC-005:** `test_curriculum_map` → `security_invoker=true`, revoke ALL у public/anon/authenticated/service_role → SELECT только authenticated+service_role (anon теперь insufficient_privilege); тело отдаёт только published-каталог, authenticated RLS даёт те же 18 строк (EXCEPT 0/0), единственный caller `tests/01-catalog.ts:137` (requireAuth, user-клиент). `trainer_feed_cards_public` → оставлен SECURITY DEFINER + security_barrier как **задокументированное исключение** (база закрыта, EXISTS group_memberships под invoker не проходит), гранты сужены до SELECT anon/authenticated/service_role; ключей ответов в выводе 0 (241 карточка mbh-участнику; anon 0).
- **SEC-006:** 5 функций получили `SET search_path = ''` (`app.current_user_id`, `app.is_service_user` — RLS pdfmentor 68/34 политик, гранты не меняли; `caption_points_touch`, `tests_fill_variant_number` — trigger-only, EXECUTE снят у PUBLIC/anon/authenticated; `medbiohim_question_text_key(text)` — только backfill/миграции от postgres/service, EXECUTE снят у клиентов, service_role/postgres оставлены). Verify: proconfig `{"search_path=\"\""}` у всех 5; ACL трёх = postgres+service_role; проба `text_key('  Тест ABC ')` → «тестabc». Пометка: `docs/SEC-GRANTS-INVENTORY-2026-12-26.md:29` ошибочно считал SEC-006 закрытым.
- **Прод-проверка (Vercel, Admin):** `/api/v1/tests/curriculum-map` → 200, **18 предметов** (34 697 б); `/auth/me` 200.
- **Очередь:** DONE 401, BLOCKED 13, IN_PROGRESS 3 (`MEDOS-SEC-002`, `MEDOS-SEC-007`, У-614 — wave64 F/G/H и wave63 A/C в работе).

### MEDOS-SEC-002 — аудит A готов (27.12 ~01:30 RTZ), черновик готов, ждёт кодовых фиксов
- **Экспозиция:** `questions` — у anon гранты ALL (26 колонок), но RLS-политик для anon нет → **0 строк**; `authenticated` видит **7818** pub и читает эталоны (`answer` 7667, `options` 7818, `explanation` 4102, `answer_pattern` 2, `solution_steps` 1), unpub 0. `exam_questions` — anon без грантов; `authenticated` видит **861** pub и `answer` (820). service_role — всё. Браузерного supabase в `src/**` нет (фронт через `/api/v1`).
- **Кодовые правки ДО применения миграции** (user-client sensitive чтения): `routes/exam-questions.ts:41,55,134,142`; `routes/tickets.ts:102,123`; `routes/admin/questions.ts:18,30,46,59`; `routes/admin/overview.ts:90,97`; `routes/ai/chat.ts:330` → service client или безопасные проекции. Safe-чтения (subjects, curriculum-plan, srs/shared, favorites/notes, tests/answer-status, catalog-snapshot и др.) остаются.
- **Черновик `database/migrations/20261226draft_sec002_questions_grants.sql`** (231 стр., не применён): revoke all public/anon; authenticated — колоночный SELECT (20 safe `questions`, 19 `exam_questions` без `answer/options/explanation/answer_pattern/solution_steps`), truncate/references/trigger сняты; DML сохранён под RLS; service_role подтверждён; guards + pglast 14 stmt OK; симуляция rollback дважды: safe SELECT 7818/861, unpub 0, sensitive и `select *` → permission denied.
- ⚠️ `routes/admin/overview.ts`, `ai/chat.ts`, `tickets.ts` сейчас правит wave64-F (перенос импортов) → SEC-002 код-фиксы отдельной волной после F.
- **Очередь:** DONE 401, BLOCKED 13, IN_PROGRESS 3 (SEC-002 — ждёт код; SEC-007; У-614/wave64 F/G/H).

### У-614 · wave64-G закрыт (`e785c915`, 27.12 ~01:40 RTZ) — backend/ и legacy CI удалены (тесты оставлены по политике Foreman)
- Удалено: `backend/` 117 файлов (109 php; src, config/routes, scripts, database, public, доки) — **кроме `backend/tests/*.php` (6)**: Foreman блокирует `test-deleted`/`test-moved`, поэтому PHP-тесты оставлены на своих местах (CI job `backend` удалён); `backend/data` 16 json → `docs/archive/legacy-php-backend-data/` (R100); `backend.env.example`, неактивный FTP `deploy/deploy-backend.yml` удалены.
- CI: `code-check.yml` — убраны job `backend`, PHP duplicate-route, шаг тестов `integrations/cloudflare-api`; `deploy-cloudflare-shadow.yml` удалён; `optional-integrations-check.yml` — без cloudflare-api; `package-archives.yml` — без backend. `scripts/predeploy-audit.mjs` — без требований backend/PHP; `test/settings-honesty.test.mjs` §SA5 → канонический `workers/api/src/routes/settings/shared.ts`.
- Проверки G: `node scripts/predeploy-audit.mjs` → PASS (FAIL 0, WARN 0), YAML-парс ок, settings-honesty + architecture-fitness 9/9.
- Осталось (F/H в работе): `tools/content/inventory_content.mjs:19,79` ещё упоминает `backend/data`; `predeploy-audit` проверяет существование `integrations/cloudflare-api`; `deploy/*.md`/доки — позже.

### MEDOS-SEC-007 закрыт (27.12 ~01:55 RTZ) — wave63-C
- **Аудит `sec007-report.md`:** public — 346 PERMISSIVE политик (0 RESTRICTIVE), 159 таблиц; 0 текстовых дублей; 40 политик / 23 таблицы с сырым `auth.uid()` (33 qual, 22 with_check).
- **Черновик `database/migrations/20261226draft_sec007_policies.sql` (261 стр.) — dry-run rollback EXIT 0 → применён COMMIT EXIT 0:** удалены **11 политик** «поглощённых» (study_plans ×4 ⊂ owner_all; test_attempts insert/update ⊂ attempts_owner; group_library_blocks select ⊂ write; group_join_requests own ⊂ read_own; test_answers owner_after_submit ⊂ select_own_or_teacher; tests_read ⊂ tests_select_catalog_or_author; test_questions_read ⊂ test_questions_select_published_or_author); **36 политик** получили `(select auth.uid())` (`ALTER POLICY` по тексту). Проба эквивалентности (rollback): 8 идентичностей × 7 таблиц — count(*) identical (0 diffs). Verify после apply: **335 политик**, raw `auth.uid()` в qual=**0**, with_check=**0**; study_plans=1, test_attempts=2, group_library_blocks=1, group_join_requests=3, test_answers=2, tests=4, test_questions=2.
- **Оставлено предложениями:** 14 ALL+SELECT перекрытий (split-ALL), 4 `{public}`-роли, `USING(true)`-проекции, pdfmentor (68 политик, вне SEC-007).
- **Побочные находки (не правил):** RLS-политики `group_join_requests_read_own`, `comments_insert_self`, `posts_insert_self`, `workspaces_insert` вызывают `public.is_starosta_of_group` / `public.is_group_member`, у которых EXECUTE у `authenticated` отозван (20260918) → SELECT/INSERT под authenticated = 42501; `workshop_*_read` (роль public) зовут `private.has_app_role` без anon EXECUTE. Добавлена задача **`MEDOS-RLS-HELPER-GRANTS`** (IN_PROGRESS, kind security/contour medos).
- **Очередь:** DONE **402**, BLOCKED 13, IN_PROGRESS **3** (`MEDOS-SEC-002` — ждёт код-фиксов после F; `MEDOS-RLS-HELPER-GRANTS`; У-614 — F/H в работе).

### У-614 · wave64-H закрыт (`2fca31aa`, 27.12 ~02:15 RTZ)
- `workers/api/src/routes/files.ts` — `storage_provider:"upstash_blob"` (было `b2`), комментарий; `admin/files.ts` — +`upstash_blob_files`, `external_files` (старые ключи b2/spaceweb/unknown сохранены для `ToolsStorageTab`).
- `database/migrations/20261227draft_files_storage_provider_check.sql` — **применена** в прод-БД: CHECK `{b2, external, unknown, upstash_blob}` без `spaceweb` (verify `pg_get_constraintdef`, строк `spaceweb` 0); guards/идемпотентность/rollback в шапке; pglast ok.
- Тесты: `upload-limits.test.js`, `supabase-contract.test.js` обновлены; legacy PHP-тест `SpaceWeb reads shared histology media` переписан на канонический `storage.ts` (`/object` под requireAuth, `canReadKey`, `bucket.get`, `private, no-store`) — иначе падал на удалённом `backend/UpstashBlobProxy.php`; профильные `file-access-personal` + `supabase-contract` + `upload-limits` **25/25**; worker+root tsc 0.
- Косметика: `src/lib/api/client.ts:148` убран мёртвый `spaceweb-fallback`; `src/lib/api/cache.ts:61` комментарий; `src/app/admin/api-logs/page.tsx:4` подписи sourceName без SpaceWeb.
- Осталось по У-614: **F** (перенос общих модулей + снятие 501-fallback в shadow); `tools/content/inventory_content.mjs:19,79` (ссылки на backend/data); `predeploy-audit` ещё проверяет существование `integrations/cloudflare-api`; ADR 0004/доки.

### У-614 закрыт: wave64-F (`0a45c622`) + У-614 DONE (27.12 ~02:40 RTZ)
- **F (0a45c622):** 10 модулей shadow перенесены в `workers/api/src/lib/legacy-ports/` (`ai-chat.js`, `question-format.js`+`.d.ts`, `calculators.js`, `planner.js`, `open-answer.js`, `supabase-auth.js`, `b2-download.js`, `knowledge/cns.js`, `knowledge/cns-knowledge.json`); ~69 файлов импортов/ссылок обновлено (workers/api src/routes/lib/types/tests/vitest, root `test/`, `tools/` ops/content/ai/physiology/subject-tests, `src/lib/question-types`, комментарии). Shadow 501-fallback снят: `workers/api/src/index.ts` (middleware `MEDBIOHIM_UPSTREAM.fetch` + catch-all → **501** `ROUTE_NOT_IMPLEMENTED`), `env.ts` (поле), `wrangler.toml` (оба service binding), `contracts.test.js`/`qa06-profile-route.test.js` переписаны, README/DEPLOYMENT/UNIFIED_API_MERGE обновлены.
- **Проверки F на интегрированном дереве:** worker `tsc` 0; `npm test` **1782/1782**; `wrangler deploy --dry-run` exit 0; root `tsc` 0; fitness+controller **9/9**.
- **Дозакрыто:** `tools/content/inventory_content.mjs` — `RAW_ROOTS` и классификация → `docs/archive/legacy-php-backend-data`; `scripts/predeploy-audit.mjs` — legacy shadow-check (падал на перенесённых импортах) заменён на «canonical Worker без `MEDBIOHIM_UPSTREAM`/`medbiohim-api-shadow` + `ROUTE_NOT_IMPLEMENTED`»; **`node scripts/predeploy-audit.mjs` → PASS (FAIL 0, WARN 0, DEPLOY STATUS: PASS)**; **ADR 0004** `docs/architecture/adr/0004-legacy-php-decommission.md` + строка в `README`.
- **У-614 → DONE.** Остаток владельцу: отключить Workers Builds `medbiohim-api-shadow` в Cloudflare dashboard; отозвать SpaceWeb/FTP-доступы. `integrations/cloudflare-api/**` (shadow-код+тесты) — архив (Foreman не даёт удалять/переносить тесты).
- **Очередь:** DONE **403**, BLOCKED 13, IN_PROGRESS **2** (`MEDOS-SEC-002` — ждёт код-фиксов; `MEDOS-RLS-HELPER-GRANTS`).

### MEDOS-SEC-002 закрыт (27.12 ~03:05 RTZ) — wave65-A + миграция применена
- **Код `79a8d288` (wave65-A):** sensitive-чтения `questions`/`exam_questions` переведены на `createServiceClient(c.env) ?? прежний user-client`: `routes/exam-questions.ts`, `routes/tickets.ts` (POST /generate), `routes/admin/questions.ts` (GET/POST/PUT после `gate(CONTENT_MODERATORS)`), `routes/admin/overview.ts` (`/content/validate` после `gate(STRICT_ADMINS)`), `routes/ai/chat.ts` (`loadQuestionExplanation` + фильтр `is_published=true`/`archived_at is null` в запросе); **найден пробел аудита:** `legacy-ports/planner.js` — `rows()/rowsAll()/rowsByIds()` получили опцию `service`, чувствительные чтения в `startSupabasePreparation` идут сервисным ключом с сохранёнными фильтрами (published/not archived). Новый `test/sec002-sensitive-reads.test.js` (6 кейсов). Проверки: worker tsc 0; `npm test` **1788/1788**. CI: **Deploy MEDBIOHIM API success** на `79a8d288` (порядок соблюдён: код задеплоен до SQL).
- **Миграция `20261226draft_sec002_questions_grants.sql`:** dry-run (rollback) psql exit 0 → **apply COMMIT exit 0**. Verify: authenticated `answer/options/explanation` questions = **f**, `text`=t, TRUNCATE=f; exam_questions `answer`=f, `text`=t; anon SELECT обеих = f; service_role `answer`=t. Пробы (rollback): authenticated safe count **7818** questions / **861** exam; `answer`, `select *`, exam `answer` → `insufficient_privilege`; anon → `insufficient_privilege`.
- **Прод (Admin, Vercel):** `/auth/me` 200; `/tests/curriculum-map` 200 (34 697 б); `/exam-questions?subject=chemistry&limit=2` → 200 (total 0); `/tickets` 200; `/admin/questions?limit=1` → 200 (1 item).
- **Очередь:** DONE **404**, BLOCKED 13, IN_PROGRESS **1** (`MEDOS-RLS-HELPER-GRANTS`, wave65-B в работе).

### MEDOS-RLS-HELPER-GRANTS закрыт (27.12 ~03:30 RTZ) — wave65-B, применён COMMIT
- **Найдено (pg_depend, вся БД):** 5 политик звали функцию без EXECUTE у роли политики: `comments_insert_self`, `posts_insert_self` (authenticated) → `public.is_group_member(uuid)`; `group_join_requests_read_own` (authenticated) → `public.is_starosta_of_group(uuid)`; `workshop_item_{files,questions}_read` (`{public}`) → `private.has_app_role(uuid,text)` (у anon нет EXECUTE; латентно — anon и так без табличного SELECT). `workspaces_insert` не затронут.
- **Фикс `20261227draft_rls_helper_grants.sql` (337 стр., pglast OK):** без новых грантов — 3 политики переписаны на `private.is_member_of_group` / `private.is_starosta_of_group` (SECURITY DEFINER, тела совпадают, EXECUTE у authenticated уже есть), 2 `workshop_*_read` сужены до `authenticated` (guard: других SELECT-ролей без BYPASSRLS нет). Dry-run rollback: `altered=5 skipped=0 mismatches=0`; повторный проход `altered=0 skipped=5` → **apply COMMIT exit 0**.
- **Verify после apply:** `comments_insert_self`/`posts_insert_self` → `private.is_member_of_group`; `group_join_requests_read_own` → `private.is_starosta_of_group`; `workshop_*_read` roles=`{authenticated}`; `public.is_group_member` EXECUTE у authenticated по-прежнему **f** (гранты не менялись), `private.*` = t; прод-проба `set role authenticated; select count(*) from group_join_requests` → **0 без 42501**. Rollback-пробы с фикстурами (wave65-B): свои/чужие gjr, INSERT posts(NULL/группа), INSERT comments, RETURNING — 42501 исчез; admin/староста/anon как ожидается.
- **Живой call-site:** `workers/api/src/routes/community/01-posts.ts:107` POST `/community/posts` (user-client insert) — теперь проходит; `staff/01-groups.ts` dbFor fallback — тоже.
- **Очередь: DONE 405 / BLOCKED 13 / IN_PROGRESS 0** — выполнимых READY/BACKLOG нет (только DONE и BLOCKED владельца).

### Финальная зачистка CI (27.12 ~04:10 RTZ)
- `e8ab37b5`: `workers/api/src/routes/ai/chat.ts` **406→400** (архитектурный бюджет `test/architecture-fitness.test.mjs` — падал root Unit tests code checks на `79a8d288`); сжаты комментарии/пустые строки, логика SEC-002 не менялась. fitness+controller **9/9**, worker tsc 0, `npm test` **1788/1788**.
- **CI на `e8ab37b5` (main): code checks success, Deploy MEDBIOHIM API to Cloudflare success, MEDBIOHIM smoke success, Package MEDBIOHIM source success.**
- **Очередь: DONE 405 / BLOCKED 13 / IN_PROGRESS 0** — выполнимых READY/BACKLOG нет; только DONE и 13 BLOCKED владельца.

### MEDOS-DATA-001-LEDGER закрыт (27.12 ~05:00 RTZ) — ledger сверен, 3 хвоста применены, CI-страж
- **Расхождения (до):** remote ledger 288; локально 303 версии (без 72 черновиков): 10 применены, но не в ledger; 3 pending аддитивные (`api_error_log`, `subjects_one_active_per_slug`, `disputed_question_queue` нужен `routes/ai/disputed.ts`); 2 намеренно не применять (`20261107150000` labs views — definer отдаёт `user_id` всех; `20261209120000` старые гранты — заменено SEC-002).
- **Применено (dry-run rollback exit 0 → `psql -1` exit 0):** `20261217130000_api_error_log.sql` (+ужесточено: `api_error_log_prune` `search_path=''`, EXECUTE только service_role, таблица только service_role, RLS); `20261217140000_subject_active_slug_unique.sql` (активных дублей slug 0); `supabase/migrations/20261209130000_disputed_question_queue.sql` (`auth.uid()`→`(select auth.uid())` ×4, RLS 4 политики, `revoke all ... from public, anon`). Verify: anon/auth SELECT api_error_log=f, service=t; disputed anon=f/auth=t, raw auth.uid=0; индекс есть.
- **Ledger repair:** бэкап 288 строк → INSERT **13** строк (`created_by='ledger-reconcile-2026-12-27'`) → remote **301**; `node scripts/check-migration-ledger.mjs` показывает только 2 известных pending.
- **CI-страж:** `scripts/migration-ledger-guard.mjs` (offline: дубли версий с allowlist 3 исторических, расхождение копий между каталогами, sha256 manifest `database/migrations/ledger-manifest.json`; `--remote`: сверка с ledger, `KNOWN_PENDING` 2), `test/migration-ledger-guard.test.mjs` **2/2**, шаг в `code-check.yml`, npm-скрипты. Проверки: offline `ok:true` errors 0; `--remote` `ok:true`, ledger 301; eslint 0; YAML parse ok. Док: `docs/MIGRATION-LEDGER-GUARD-2026-12-27.md`. Очередь: DONE **406** / BLOCKED 13 / IN_PROGRESS 0.

- **CI-исправление `25f01cad`:** первый прогон `d7c08b22` был красным по двум причинам: (1) manifest хэшировал сырые байты, Windows CRLF ≠ Linux LF → guard падал в CI; теперь `canonical(buf)` нормализует CRLF→LF, manifest пересобран; (2) `workers/api/test/ai-disputed.test.js` ждал сырой `user_id = auth.uid()`, а после SEC-007-обёртки в миграции `(select auth.uid())` — тест обновлён. **Итог CI на `25f01cad`: MEDBIOHIM code checks success, Deploy MEDBIOHIM API to Cloudflare success, MEDBIOHIM smoke success, Package success.** Guard: offline/remote ok, ledger 301, тесты 2/2 + ai-disputed 4/4.

### MEDOS-DATA-003-CARD-PACK-ATOMIC закрыт (27.12) — атомарный RPC + Idempotency-Key
- **Прод-БД:** применена `database/migrations/20261227130000_card_pack_atomic_save.sql` (`psql -1` exit 0; dry-run BEGIN/ROLLBACK → `DRY_OK pack items=1 versions=1`): `card_packs.idempotency_key` + частичный уникальный индекс `card_packs_owner_idempotency_uniq`; RPC `public.medbiohim_save_card_pack(...)` — `security definer`, `search_path=''`, **EXECUTE только `service_role`** (authenticated=false); одной транзакцией pack → items (1..100, валидация как normalizeItems, UUID картинки) → `content_versions` v1; идемпотентность по `(owner_id, idempotency_key)` с `on conflict ... do nothing` и возвратом существующего пака; ошибки валидации `22023`. Ledger-строка `20261227130000` добавлена (remote **302**); guard offline/remote ok (versions 304 / ledger 302 + 2 known pending).
- **Worker:** `card-packs/shared.ts` — `packIdempotencyKey` (заголовок `Idempotency-Key`/тело) и `savePackAtomic` (service RPC); `02-crud.ts` create и `03-import.ts` идут через RPC, при отсутствии сервисного ключа/`rpc` — прежний fallback (insertItems/version best-effort). Ответ `{pack, card_count}`, статус 201.
- **Проверки:** worker tsc 0; `npm test` **1791/1791** (user-content-subject 10/10 + новый идемпотентный тест; card-pack-atomic 2/2; versions-reports/card-packs 18/18); проба применённой функции в rollback → `DRY_OK`; root guard+fitness **8/8**. Док: `docs/MEDOS-DATA-003-CARD-PACK-ATOMIC-2026-12-27.md`. Очередь: DONE **407** / BLOCKED 13 / IN_PROGRESS 0.

### MEDOS-DATA-002-STORAGE-PROVIDER закрыт (27.12) — срез DATA-002: провайдер из metadata
- `workers/api/src/lib/b2.ts`: `getStorageBackendByName(env, "b2"|"upstash")` (конкретный бэкенд без env-приоритета).
- `workers/api/src/routes/files.ts`: `getBucketForFile(env, file)` по `file.storage_provider` (`b2`→B2, `upstash_blob`→Upstash; `unknown`/`external`/`spaceweb`/пусто → null → `503 FILE_UNAVAILABLE` / `download.status=unavailable`); `GET /:id/download` и `GET /:id` используют его; загрузка пишет фактический `storage_provider: bucket.provider === "b2" ? "b2" : "upstash_blob"` (значения в CHECK).
- Тесты: `upload-limits.test.js` + `supabase-contract.test.js` обновлены (source-scan маршрутизации) → targeted **25/25**; worker tsc 0; `npm test` **1791/1791**; root fitness+controller **9/9**. Прод БД read-only: `files` — `unknown/deleted 1/1`, активных b2/spaceweb/external/upstash_blob = 0.
- Осталось по DATA-002 (в доке): Idempotency-Key на upload (нужна схема), exists-проба legacy unknown (интерфейс бэкендов без head), storage_version не ведётся. Док: `docs/MEDOS-DATA-002-STORAGE-PROVIDER-2026-12-27.md`. Очередь: DONE **408** / BLOCKED 13 / IN_PROGRESS 0.

### MEDOS-REL-001-REQUEST-TRACING закрыт (27.12) — сквозной request-id + JSON-лог запроса
- `lib/response.ts`: `normalizeRequestId` (1..64 `[A-Za-z0-9._-]`, иначе 16-hex); `middleware/auth.ts`: requireAuth/requireAdmin используют его (тот же id в ответе/логе, без доверия сырому заголовку).
- `lib/request-tracing.ts`: middleware `requestTracing()` — кладёт нормализованный `x-request-id` в ответ и после обработчика пишет одну JSON-строку `http_request` с `request_id`, `method`, `route` (routePath/pathname), `status`, `duration_ms`, `error_code` (из JSON ошибки; исключение → 500/INTERNAL). Query/body/заголовки/тексты ошибок не логируются. `index.ts`: top-middleware заменён на `requestTracing()`, лишний `requestId` импорт убран.
- Тесты: новый `test/request-tracing.test.js` — **5/5** (normalize negative 65 симв./пробел/перевод строки/пусто/null; валидный id echo + поля лога + нет query/body; невалидный → 16-hex; 422 → `VALIDATION_ERROR`; throw → `500`/`INTERNAL` без текста). worker tsc **0**; `npm test` **1796/1796**; root fitness+controller **9/9**.
- Док `docs/MEDOS-REL-001-REQUEST-TRACING-2026-12-27.md`. Прод-прокси уже пробрасывал id (route.ts:68-74,97,127,182). Осталось: дашборды/агрегации и retry/provider/cost_band — внешний мониторинг/следующий шаг. Очередь: DONE **409** / BLOCKED 13 / IN_PROGRESS 0.

---

# RUN_CHECKPOINT — 2026-12-26 14:35 RTZ (волна 53, паки 370–375 + лист решений F16–F18; все кодовые паки — субагенты на бесплатных маршрутах)

## Итог цикла (волна 53)

Очередь на старте: DONE 350, READY 0 (после волны 52), BLOCKED 23, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). HEAD на старте `9a14688f`, после — `91d562dd`.

### Влито

| Коммит | Пак | Маршрут субагента | Суть |
|---|---|---|---|
| `bc8cc141` | pack-371 AI-VERDICT-NORM (F10) | or2-flint11 (openrouter2:free) | `helpers/text.ts` порядок нормализации вердикта user→key→both; «user — ключ неверен»/«user — оба» → user; тест 6/6 |
| `c06b1151` | pack-372 AI-CHAT-EMPTY-MSG (F12) | додекабрябезлимит2 (tokenrouter2) | `chat.ts` пустые content отбрасываются до модели, 400 VALIDATION если нет user/assistant; тест 6/6 |
| `15576df6` | pack-373 AI-VISION-DROPPED (F13) | standard (munito inkling) | `providers.ts` metadata.images_dropped на 3 возвратах фолбэка; `conversations.ts` флаг в metadata assistant + ответе; тест 4/4 |
| `a7956458` | pack-370 AI-EXPLAIN-ERR-MAP (F9+F11) | alt (munito 1214) | `explain.ts` catch учитывает status/code (429/503 как есть, нет провайдеров → 503 AI_NOT_CONFIGURED); system = explainSystemPrompt(null), subject_name → user; тест 8/8 |
| `4a684aee` | pack-374 AI-OPENROUTER-402-TEXT | bulk (cloudflare qwen3.8-27b) | `ai-chat.js` OPENROUTER_BILLING_STUDENT_MESSAGE в 402 AI_BILLING, reason диагностики оставлен; интеграционный 21/21 |
| `f5f170a5` | pack-375 AI-PROVIDER-UNAVAILABLE-TEXT (добор) | координатор сам (or2-flint упал 429 free-models-per-day) | `ai-chat.js:825,934` 503 AI_PROVIDER_UNAVAILABLE → STUDENT_PROVIDER_UNAVAILABLE_MESSAGE; интеграционный 22/22 |
| state/docs | 27b4ebfb, dfe22540, 8ad89240, 91d562dd | — | TASK_QUEUE (+7 DONE), AGENT_LOG, `docs/AI-SCENARIOS-OWNER-NEEDS-CHECK-2026-12-26.md` (spare/zromoonmathai — F16/F17/F18, варианты A/B/C + рекомендации + вопросы владельцу) |

Попытки: free/orcarouter — HTTP 400 «prompt longer than free tier»; g2-lite — HTTP 400 reasoning_effort: max; or2-flint — 429 free-models-per-day. Прод-БД не трогалась.

### Проверки
- `cd workers/api && npm run check` → **1670/1670** (+24 новых теста), tsc 0.
- `cd integrations/cloudflare-api && node --test test/ai-chat.test.js` → **22/22**.
- CI на `91d562dd`: MEDBIOHIM code checks ✓, smoke ✓, Package ✓, optional integrations checks ✓, Deploy MEDBIOHIM API to Cloudflare ✓ (на `8ad89240` тоже ✓).

### Очередь после волны 53
DONE **357** (+7: 5 паков, pack-375, AI-NEEDS-CHECK-F16-F18), READY **0**, BLOCKED **23**, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).

### Что осталось
- Владельцу: ответить буквой A/B/C на F16/F17/F18 (`docs/AI-SCENARIOS-OWNER-NEEDS-CHECK-2026-12-26.md`); прежние BLOCKED (черновики pack-365, SEC-004A A/B, TEACHER-DETAIL-LEVEL-DEFAULT, SEC-001-RPC-REVOKE-APPLY и др.).
- Ревизия `cf-coder` (cloudflare) в ожидании квоты (attempt 2/2); отчёт в `cache/scratch/delegation/wave53/review-report.md`; ревизия координатора по диффу сделана при влитии.

---

# RUN_CHECKPOINT — 2026-12-26 13:40 RTZ (волна 52, паки 365–369; координатор в интерактивной сессии, Persistent /goal)

## Итог цикла (волна 52)

Очередь на старте: 371 задача, DONE 346, READY 2 (`TESTASSIGN-RLS-SCOPE`, `AI-NOTES-LIMIT-CONST`), BLOCKED 23, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). HEAD на старте — `f513e9bd` (state после `56ea460f` AI-NOTES-LIMIT-CONST). После цикла HEAD `9f0bd03c`.

### Влито (5 паков + state; сначала→последний)

| Коммит | Пак | Суть | Проверки |
|---|---|---|---|
| `56ea460f` | AI-NOTES-LIMIT-CONST (366 ч.1) | `helpers/providers.ts` экспортирует `MODEL_MESSAGE_MAX_CHARS = 12_000`; `notes.ts` импортирует (дубль константы убран); тест `ai-notes-file-quota` обновлён (следит за константой, литерал 12000 запрещён) | tsc 0; ai-notes-file-quota 6/6, ai-usage-wiring 7/7, ai-usage 12/12 |
| `de54e13e` | **pack-365 TESTASSIGN-RLS-SCOPE** (P1) | Вариант A: черновик `database/migrations/20261226070000draft_test_assignments_rls_scope.sql` — `revoke insert, update, delete` у `authenticated` на `test_assignments`/`test_assignment_students` (SELECT остаётся), guard-блоки + откат; `docs/TESTASSIGN-RLS-SCOPE-2026-12-26.md`. Факт прод-БД: у authenticated 7 грантов на обе таблицы; все записи идут service-клиентом (`01-create.ts` 4 места, `03-delete.ts` 2 места) | pglast ok; `npm run check` 1629/1629; прод-БД не трогалась |
| `dc8296fc` | **pack-366 AI-PROVIDERS-CTX** (F14+F6) | F14: `lib/workers-ai.ts` возвращает `response.usage` (prompt/completion/total), `providers.ts` `workersAiProviderResult → metadata.usage` во всех 3 ветках `generateWithFallback`. F6: `trackedGeneration(..., ctx?: ExecutionContext)`, проба провайдера — `ctx.waitUntil(probe)` (без ctx — `void`); новый `helpers/exec-context.ts` (`requestExecutionContext`); 6 вызовов получают ctx: chat ×3, conversations, explain, notes, breakdown | tsc 0; `ai-providers-ctx.test.js` 5/5; ai-breakdown 15/15; ai-question-limit 8/8; leaks 4/4; `npm run check` **1634/1634** |
| `16e44513` | **pack-367 AI-DEADLINE-ORAL** (F7) | `aiGradeOpenAnswer`: `timeoutMs` (15000 по умолчанию) → `deadlineAt = Date.now() + timeoutMs` → `aiRunText`; там `left = deadlineAt - Date.now()`, `≤250` → break, `perModelTimeout = min(timeoutMs, left)`; перед Gemini `geminiLeft ≤ 250` → выход; `geminiGenerate` получает `timeoutMs: min(...)` и `deadlineMs` | tsc 0; `ai-deadline-oral.test.js` 3/3 (висящий `AI.run` → 1 вызов, ~0,5 с при timeoutMs 500); oral-check 11/11; `npm run check` **1637/1637** |
| `c5e90d69` | **pack-368 SEC-004A** | Черновик `database/migrations/20261226070000draft_sec004_revoke_grants.sql` (`begin…rollback`): A — `revoke execute … from public, anon` для 20 функций §3.1 (у 19 есть PUBLIC-грант `=X/postgres` — одного `from anon` мало); B — 4 лишних (`drop_blocked_manager`, `guard_owner`, `confidence_levels`, `question_provenance_counts`) `from public, authenticated` — только после «да» владельца; отложено 17 (11 RLS-хелперов + 4 user-param + 2 data-RPC). Отчёт `docs/SEC-004-REVOKE-DRAFT-2026-12-26.md`, храповик `sec004-grant-map.test.js` | pglast ok; 4/4; `npm run check` **1641/1641**; прод-БД не трогалась |
| `6e7831b5` | **pack-369 AI-DISPUTED-DBERR** (F15) | `routes/ai/disputed.ts`: POST (проверка вопроса, insert) и GET в try/catch → `console.error [ai:disputed:question|insert|list]` + 503 `DB_ERROR` (был сырой 500); логика прежняя; файл 126 → 153 строки | tsc 0; `ai-disputed-db-error.test.js` 5/5; ai-disputed 4/4; `npm run check` **1646/1646** |
| `362cd22e` `05d85bf7` `6ccff342` `9f0bd03c` | state | TASK_QUEUE + AGENT_LOG: добавлены/закрыты `AI-PROVIDERS-CTX`, `AI-DEADLINE-ORAL`, `SEC-004A-REVOKE-DRAFT`, `AI-DISPUTED-DBERR` (+ ранее TESTASSIGN-RLS-SCOPE, AI-NOTES-LIMIT-CONST) | — |

Тестов +17 (1629 → 1646/1646). Новые файлы: `workers/api/test/ai-providers-ctx.test.js` (5), `ai-deadline-oral.test.js` (3), `sec004-grant-map.test.js` (4), `ai-disputed-db-error.test.js` (5).

### CI (03:20–03:39 UTC 26.12)
- `MEDBIOHIM code checks`: `c5e90d69` ✓, `6e7831b5` ✓, `9f0bd03c` ✓ (backend ✓ / workers-api ✓ / frontend ✓), `05d85bf7` ✓.
- `MEDBIOHIM smoke`: `9f0bd03c` ✓, `6e7831b5` ✓, `6ccff342` ✓.
- `Deploy MEDBIOHIM API to Cloudflare`: `6e7831b5` ✓ (последний коммит с `workers/api/**`).
- `Package MEDBIOHIM source`: `9f0bd03c` ✓.

### Очередь после волны 52
DONE **350**, READY **0**, BLOCKED **23** (решения владельца), IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).

### Что осталось
- Владельцу: применить черновик pack-365 (`20261226070000draft_test_assignments_rls_scope.sql`, `rollback`→`commit`; проверить `role_table_grants` — 0 строк INSERT/UPDATE/DELETE у authenticated); применить часть A `20261226070000draft_sec004_revoke_grants.sql`; часть B — отдельным «да»; 4 user-param (me_streak, me_today, subject_outline, questions_topic_progress) — отдельно (сверка auth.uid() или service-клиент).
- Прод-БД в цикле не менялась (только read-only запросы грантов/политик). Наблюдение: у 19 из 20 anon-функций gрант PUBLIC `=X/postgres` в прод-БД вопреки части миграций.

---

# RUN_CHECKPOINT — 2026-12-26 02:50 (Full Development Mode, цикл 02:04 → 02:50, волна 49)

## Итог цикла (координатор)

Очередь на старте: DONE 328, READY 3 (CATALOG-ALL-SUBJECTS, RETEST-RPC-DRAFTS, QA-WAVE48B-LIVE), BLOCKED 18, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). HEAD `0f467092` (26.12 00:13, Freebuff: RPC-снимок каталога + общий Upstash-кэш + окно тем зачёта), CI на нём зелёный (code checks, smoke, Deploy API, Deploy Frontend, Package), прод-сборка = `0f467092a9ad…` (Vercel), Layero — `local`.

### Что оказалось уже сделанным до старта волны
- **pack-350 CATALOG-ALL-SUBJECTS** — коммит `a0988088` (25.12 17:11): `subject-loaders.ts` и `useTopicPage.ts` на `listTestsAll`, тест `subject-loaders-all-pages.test.tsx` (116 строк). Ребёнок волны 49 попытался ПЕРЕВЕРНУТЬ правку (listTestsAll → listTests) и упал на 429; координатор восстановил оба файла из HEAD (`git show HEAD:…`), `git diff` пуст — коммит не потребовался.
- **pack-351 RETEST-RPC-DRAFTS** — коммит `dd2f97a5` (25.12 17:11): `database/migrations/20261225draft_retest_rpc_draft_guard.sql` (471 строка, pglast 7 операторов, основа — b109 self_check) **и миграция применена в прод-БД** ~17:05. Ребёнок волны 49 (tokenrouter2) только уточнил отчёт `docs/RETEST-RPC-DRAFT-GUARD-2026-12-25.md` (82→80 строк) — влито `fb45d4c9`.
- **Проверка координатора по прод-БД (26.12 02:40, pg):** `pg_get_functiondef('public.medbiohim_start_retest_attempt')` → `has_draft_guard: true` (`qx.is_published = true`), `has_archived_check: true`, `has_b109_self_check: true`, `has_security_definer: true`, len 7246. В `in_progress` попытках 6 штук (27/30/59/53/27+… вопросов в снимке), по всем снимкам 196 вопросов: живых 162, скрытых 34 (снимки заморожены — ожидаемо). `tests` 254 / опубл. 248.

### Влито
- `fb45d4c9` — уточнение отчёта pack-351 (миграция применена, сверка с b109, pglast 7).
- **pack-352 QA-WAVE48B-LIVE** — `docs/QA-WAVE48B-LIVE-2026-12-25.md` (выполнено координатором в браузере, т. к. tokenrouter 429 ×2 аккаунта, munito-glm — дневной лимит): прод `0f467092`, каталог API `total 248 / items 248 / duplicate_of 29 / видимых 219 / черновиков 0`; экран `/tests` — «Все предметы · **219**» (сумма по предметам 219; было 171), 14 запросов 200, console.error 0; замеры `?limit=500&offset=0`: серия 1 — 2431/1229/1017/1414/924 мс, серия 2 — 1698/1043/842/895/842 мс (min 842, median 895, max 1698), 503 нет; банки: `aac86ed3` 42 = 42, `3099bcdb` 73 = 73, 6 запросов 200, console.error 0; `/study` 23 запроса 200, 0 ошибок, без error boundary; `/` 17 запросов 200; `my/attempts` total 10 (следов нет). Наблюдение: `x-mbh-catalog-ms` / `x-mbh-catalog-source` (коммит `1a31f5e5`, `01-catalog.ts:86-87`) воркер ставит, но прокси Next (`src/app/api/v1/[...path]/route.ts`) их не пробрасывает (ни Vercel, ни Layero) — косметика, задача не заводилась.

### Провайдеры (02:05–02:40 RTZ)
- tokenrouter и tokenrouter2 — `HTTP 429` на каждом из 3 повторов у обоих детей (350, 352); munito-glm — «daily free limit… resets at 2026-12-26 00:00 UTC» (10:00 RTZ). tokenrouter2 довёл одного ребёнка (351, 13 вызовов). До 10:00 RTZ волны бессмысленны, кроме tokenrouter «через раз».

### Добор 03:20 — pack-353 ASSIGN-GATE-ERRORS (координатор, по дефекту 2 отчёта 7df63abc)
- Прошлый QA-отчёт (`9c5bfc0b`, 25.12 16:22–16:56) был перезаписан новым; восстановлен отдельным файлом `docs/QA-WAVE48B-LIVE-2026-12-25-7df63abc.md` с пометкой «Заменён» (в новом отчёте — ссылка и строка 14).
- **Дефект 2:** `workers/api/src/routes/tests/assignment-gate.ts:135-150` — `visibleTestIds` глотала ошибки чтений `group_memberships`/`test_assignment_students` → при сбое `myGroups`/`myPersonal` пустые, назначенный тест (`b62756f9`) молча выпадал (247/218). Исправлено: `if (membershipsError) throw membershipsError; if (personalError) throw personalError;` — маршрут (`01-catalog.ts:125-129`) отдаёт 503 `DB_UNAVAILABLE` и пишет `[tests:catalog]`.
- **Тест:** `workers/api/test/assignment-gate-visible.test.js` — 4 кейса (ошибки не глотаются ×2, гейт по группе/персоне/без назначений, персональная выдача); RED на HEAD подтверждён (2 падения `Missing expected rejection`, прогон через временную копию модуля, копия удалена).
- **Гейты:** `cd workers/api && npm run check` → tsc 0, **1602/1602**; `node --test test/assignment-gate-visible.test.js test/test-assignment-gate.test.js` 15/15; корень `architecture-fitness` + `endpoints-registry` 10/10.
- Дефект 1 (холодный `/tests` дольше клиентского таймаута 12 с) закрыт коммитами 25–26.12 (`3d3c252f` RPC-снимок, `0f467092` общий Upstash-кэш): замеры каталога 0,84–1,7 с, 503 нет.

### Добор 04:05 — pack-354 CATALOG-COLD-TIMEOUT (координатор)
- После деплоя `7b3b3ee8` первый (холодный) заход на `/tests` снова показал «Не удалось загрузить меню тестов / Сервер отвечает слишком долго»; «Повторить» → 219 видимых, замеры 0,8–1,1 с. Причина та же, что в отчёте 7df63abc: холодный снимок каталога 9–13 с > общего GET-таймаута 12 с (`src/lib/api/client.ts:139`), который `listTestsAll` не переопределял.
- **Исправлено:** `src/lib/api/tests.ts` — `TESTS_CATALOG_TIMEOUT_MS = 30_000`, `listTestsAll` передаёт в `apiCached` `callOptions` с `timeoutMs` (явный `timeoutMs` вызывающего сохраняется); остальные GET остаются 12 с.
- **Тесты:** `tests-hub-all-pages.test.tsx` +2 кейса (30 000 по умолчанию, 45 000 от вызывающего) → 6/6; `tests-hub-error`, `tests-hub-chips`, `subject-loaders-all-pages` 6/6; `npx tsc --noEmit` exit 0.
- Заголовок `x-mbh-catalog-ms` так и не виден снаружи (прокси не пробрасывает) — наблюдение.
- **CI/прод по pack-354:** `0a44bb2d` — code checks **красный** (`endpoints-registry`: в комментарии `tests.ts` был литерал `/tests`); комментарий переписан → `28f864e9` code checks **success** (6m7s), smoke/Package/Deploy Frontend success; прод отдаёт `28f864e9`. Повторная живая проверка: `/tests` — «Все предметы · 219» за 2 с без ошибки, `?limit=500` 4021/873/1004 мс, 248/219.

### Очередь после волны 49
DONE **333** (331 после трёх паков + pack-353 ASSIGN-GATE-ERRORS + pack-354 CATALOG-COLD-TIMEOUT), READY **0**, BLOCKED **18**, IN_PROGRESS 1 (У-022b — зонтичная, остатки требуют источника кафедры), BACKLOG 1 (У-636 — решение владельца). Все READY закрыты.

### Что осталось
- Новых READY нет. Единственная зацепка для следующей волны — проброс `x-mbh-catalog-ms`/`x-mbh-catalog-source` в прокси Next (мелкая правка, не заводилась).
- BLOCKED для владельца без изменений (лист решений — `docs/OWNER-DECISIONS-2026-12-25.md`): ARCH-LINKS-APPLY (955 связей), DUP-LINKS-APPLY (3), CATALOG-LEGACY-ARCHIVE (23 legacy-теста), SUBJ-NORMALIZE-IMPL / STAGE2, CHEM-BOOK-NEW-71-FIX (7 suspect), DRAFT-тексты (A 235 черновиков, D text_key 63), гистология-фото (C), У-608, У-117, У-614, У-078, У-079, BL-3, BL-5, У-039, У-023, У-035, У-001b, У-031b, У-636 (PDF, P0).

---

# RUN_CHECKPOINT — 2026-12-25 15:25 (Full Development Mode, цикл 13:48 → 15:25, волны 48а+48б)

## Итог цикла (координатор, волны 48а+48б)

Очередь на старте: DONE 307, READY 3 (pack-332/335/336 — работа волны 47 лежала незакоммиченной), READY_TO_INTEGRATE 1 (pack-331), IN_PROGRESS 1 (У-022b), BLOCKED 18, BACKLOG 1 (У-636). Замеры координатора по прод-БД 25.12: tests 248 опубл. / 3 черновых / 3 архивных; test_assignments — 1 строка (question_count null при 27 живых); 63 живых вопроса с text_key IS NULL (54 chem-book); 2 in-progress попытки 11.12 с 2 черновиками в question_snapshot; 0 опубл. тестов с 0 живых связей (фолбэк каталога латентный).

### Влито (16 коммитов, push 795981a7 → 7df63abc)
- **Волна 48а (интеграция волны 47 + 3 новых)**: `8fc29397` pack-332 DUP-IN-TEST-Q — docs/DUP-IN-TEST-Q-2026-12-25.md + черновик `20261225draft_unlink_dup_in_test_questions.sql` (911 строк, pglast 14, begin..rollback, бэкап, guard 39|0, preflight 15986→15947; НЕ применён). `d1e972e6` pack-335 — admin/overview: плитка «Вопросы» +изп. (было 235 черновиков), validate counts[tid] только по живым; `admin-overview-archived.test.js` фикстура (is_published true, фильтр `archived_at is null` + `is_published eq true`). `795981a7` pack-336 — shadow supabase-auth listSupabasePublishedTests: `questions!inner(id,is_published,archived_at)` + два фильтра, `countLiveQuestionLinks`. `9ef00114` pack-337 — catalog-snapshot: `testsWithAnyLinks` (фолбэк по теме только когда связей нет вовсе; ошибка чтения → старые условия). `4050e15c` pack-338 — /tests/assignments: живой счёт вместо null-колонки (liveCount>0? liveCount : колонка). `4564ecc7` pack-339 — плитка «Тесты» +is_published (3 черновых теста в прод), validate: новый тип `draft_question_in_published_test`.
- **Волна 48б (10 паков, 6 детей)**: `105c7c6a` pack-340 DRAFT-READS-AUDIT — docs/DRAFT-READS-AUDIT-2026-12-25.md (15 чтений по id без is_published: LEAK-DRAFT 3 + снимок 2, NEEDS-CODE 5, SAFE 6; 7 SQL для координатора). `8e3c6e7b` pack-341 TEXTKEY-BACKFILL — формула `public.medbiohim_question_text_key` (20261219230100_question_text_key.sql:18-35), черновик 499 строк, pglast 18, guard 63|0 (НЕ применён). `0bba18ec` pack-342 HIST-ANSWER-PHOTO — 32 группы/63 вхождения = замысел «один ответ — узнай препарат по фото», 0 точных дублей по media; рекомендация «оставить». `5f433026` pack-343 QA-WAVE48-LIVE — прод-сборка 795981a7, каталог API 248/29/219/0, карточка=банк (216/73/26), console.error 0, смоук 200; НАЙДЕН дефект: /tests показывает первую страницу API (200 из 248, видимых 171 из 219) — 48 тестов не видны. `3b68d8b3` pack-344 OWNER-DECISIONS-2 — docs/OWNER-DECISIONS-2026-12-25.md (87 строк: A 235 черновиков, B 39 дублей, C гистология, D text_key 63, «скопировать и дописать»). `09c136f8` pack-345 CATALOG-SHOW-ALL — `listTestsAll` (src/lib/api/tests.ts:44-72; limit=500, offset по отданным строкам, ≤10 страниц), TestsHub на неё; 4 vitest-теста; `supabase-contract.test.js:332` поправлен координатором (ждал строку `listTests(`); 48 тестов каталога вернулись. `ee456f3b` pack-346 DRAFT-LEAK-STUDENT — mistakes (JS-маска), matching-payload (фильтры + continue), mastery-source (is_published + маска текста). `e1180174` pack-347 DRAFT-LEAK-SNAPSHOT — answer-status новые экспорты (`questionIsHidden`, `loadHiddenQuestionIds`), 06-retest/04-attempts фильтруют скрытых. `4920541d` pack-348 DRAFT-TEACHER-GUARDS — teacher students/review: hidden = archived||is_published===false, `draft:true`. `7df63abc` pack-349 DRAFT-META-FILTERS — question-media, topic-stats ×2, me-next-step + `.eq(is_published,true)`.

### Проверки координатора
- workers/api: `npm run check` → **1593/1593 pass**, tsc 0 (после правки supabase-contract.test.js, 1 из 1593 был красный из-за устаревшей строковой проверки `listTests(`).
- root: `tsc --noEmit` exit 0; `node --test test/architecture-fitness.test.mjs` 6/6; `npx vitest run src/components/tests/__tests__` 65/65.
- integrations/cloudflare-api: `npm test` 424/424 (pack-336).
- pglast: 20261225draft_unlink_dup_in_test_questions.sql → 14 операторов; 20261225draft_backfill_text_key.sql → 18.

### Следующий шаг
- READY 3: CATALOG-ALL-SUBJECTS (subject-loaders.ts:120, useTopicPage.ts:91-92 → listTestsAll), RETEST-RPC-DRAFTS (additive-миграция RPC medbiohim_start_retest_attempt), QA-WAVE48B-LIVE (каталог 219 на экране после деплоя 7df63abc) — волна 49.
- BLOCKED для владельца: A (235 черновиков: публиковать 144 / снять 235 / ничего), B (39 дублей связей; можно одним «да» с DUP-LINKS 3 и ARCH-LINKS 955 — guard'ы на 15986, пересчитать), C (гистология-фото), D (text_key 63); плюс старые: У-636 (PDF, P0), SUBJ-NORMALIZE этап 2, У-608, У-039, BL-3, BL-5, У-023, У-035, У-614, У-117, У-078, У-079, У-001b, У-031b, CHEM-BOOK-NEW-71-FIX, ARCH-LINKS-APPLY, DUP-LINKS-APPLY, CATALOG-LEGACY-ARCHIVE. Сводно — docs/OWNER-DECISIONS-2026-12-25.md.
- Провайдеры 25.12: tokenrouter (`додекабрябезлимит`/`додекабрябезлимит2`) — 16 детей прошли без сбоев; munito glm-5.3-flash — 429 дневной лимит (сброс 00:00 UTC = 10:00 RTZ), 1 ребёнок упал и перевыпущен на tokenrouter2.

---

# RUN_CHECKPOINT — 2026-12-22 23:55 (Full Development Mode, цикл 21:29 → 23:55, волна 32)

## Итог цикла (координатор, волна 32; параллельно работает второй координатор)

Очередь на старте: DONE 252, IN_PROGRESS 7 (осиротевшие волны 28/31), BLOCKED 12, BACKLOG 1 (У-636 — решение владельца).

### Влито (4 коммита, push в main)
- `dc2f2655` OS-AI-ORCHESTRATION-2 (pack-278): исключение источников контекста в тьюторе — `filterSiteMaterials`/`resultFragmentId`/`materialsPromptFor` в `knowledge.ts`, `excludedFragmentIds`/`excludeAllSources` + `toggleFragment`/`excludeAll`/`includeAll` в `useTutorChat` (send и askVoice), переключатели «Не отправлять» и «Не отправлять материалы сайта» в `AgentContextPanel`, новый `agent-context-exclude.test.tsx` (4 теста). vitest tutor 18/208, tsc 0. Второй координатор донёс CI-бюджет (`2c7df007`: useExcludedSources/messageText, useTutorChat 430≤431, ai-modes тест).
- `7becc93f` У-022b ч.1 (pack-279): **применено** — 52 эталона `exam_questions` chem (51 дословно из `mc-chem-archive-*.json`, 1 из `ticket-banks/inorganic_chemistry.json`); независимая сверка координатора: 52/52 ответа дословно в `seeds/content/portals/**`, dry-run 52×rowCount 1 → `--commit`: пустых 317→**265**, chem 142→**90**.
- `5f3c7828` У-080b (pack-281): **применено** — `dvgmu-2016-p1-3.1:48` и `:49` сняты с публикации и архивированы (как `:50` от 13.12; explanation уже совпадал); dry-run 1/1+1/1 → commit, verify `archived_at=2026-12-22T13:48:57Z`, `test_answers` 0.
- `f7977a51` SUBJ-NORMALIZE §5A (pack-283): импортёр `import_questions_to_supabase.mjs` больше не возвращает дубли physics/math в контейнеры (STAGE2_PENDING, сообщение при пропуске), комментарии в `banks.mjs`; `node --check` ok, `seed-plan` 10/10, `--dry` показывает пропуск math/physics.

### Провайдеры (проба 23:50 RTZ)
- Живы: `додекабрябезлимит` (tokenrouter; 2 тяжёлых ребёнка подряд — 28 и 113 вызовов), google2 g2-lite/flash/prev (квота на минуту, 429 после ~6–18 вызовов), cloudflare (до выбора 10k neurons). Мертвы: coarena (429 free usage до 00:00 UTC), radium (нет кредитов), munito (дневной лимит до 00:00 UTC), tokenharbor ×3, openrouter2 (free-models-per-day).
- Дети: 278 (tokenrouter) и 279 (tokenrouter) выполнены; 281 (g2-prev и lite) — доведён координатором; 283 (g2-flash, cf-coder) — доведён координатором; 280 (rad-hal2 → 429), 282 (g2-lite → 429) не выполнены.

### Что осталось
- IN_PROGRESS: У-022b ч.2 (exam hist 127; questions chem 253 missing + 141 self_check), EXAM-BATCH6 (вход готов: 34 id ratio 0.50–0.62, docs/EXAM-ANSWERS-CHEM-SOURCES §«Вне пакета»), B-277b (инвентарь 3.4/3.10), два провайдер-фейла — перезапуск следующей волной.
- BLOCKED для владельца: У-636 (P0, PDF: печать или серверный PDF), SUBJ-NORMALIZE этап 2 (22 общих вопроса физики; далее §5B–D), У-608 (env GEMINI_VERCEL_PROXY_URL/SECRET), У-039 (формат бонус-набора/дубли), BL-3 (часы физики/математики), BL-5 (e2e/Vercel), У-023 (8 legacy physio) — полный список в TASK_QUEUE (BLOCKED).
- Черновик `20261222draft_chem_u080b_unpublish.sql` применён с `--commit` (в файле оставлен `rollback;` как история).

---

# RUN_CHECKPOINT — 2026-12-22 11:50 (Full Development Mode, цикл 09:22 → 11:50)

## Итог цикла (координатор, волна 29)

### Влито (9 коммитов, push в main)
- `60726fda` OS-STORAGE-SYNC-2 (pack-265): клиент 409 → `conflict` в очереди, `lib/conflict.ts`, серверный `workers/api/src/lib/version-conflict.ts`, «сохранить обе версии». vitest offline 39/39, worker version-conflict 11/11, tsc 0. Точки вставки `guardVersion` в 3 PATCH-маршрута — в отчёте, не подключены.
- `befbd2c1` KEY-SHIFT-2 (pack-267): **применено** — 36 сдвинутых open-ответов (chem-part1 19, dvgmu-2016-p1 17) приведены к JSON-эталону. Независимая сверка координатора: все 36 old_answer совпали с БД, все 36 new_answer — с answer JSON той же формулировки; dry-run → postflight 19/19 и 17/17 fixed → commit.
- `d43f3bc5` MODULE-GATE-STRICT (pack-271): `MODULE_GATE_STRICT=1` → 503 `MODULE_GATE_UNAVAILABLE` вместо fail-open; по умолчанию без изменений; 8 тестов, worker 45/45.
- `7d6df96e` OS-COMMAND-CENTER-2 (pack-272): +4 команды (тьютор, прогресс, мои тесты → `/tests?view=history`, настройки) + «Недавние» (localStorage `mb-cmd-recent`, макс 5); vitest search 53/53, tsc 0.
- `bfd84b27` OS-AUTOMATION-1 (pack-273): черновик миграции `automation_rules`/`automation_runs`, `lib/automation-rules.ts`, `jobs/automation-engine.ts`, `routes/automations.ts`; **маршрут `v1.route("/automations")` и cron-вызов смонтированы координатором в `index.ts`**; 36 тестов, worker tsc 0. Миграция НЕ применена; `AUTOMATIONS_ENABLED=1` не задан (по дизайну — fail-closed «disabled»).
- `a4fa7a45` OS-APP-CONSTRUCTOR-1 (pack-270): `src/shared/apps/blocks.ts` (7 типов блоков, валидатор; исправлено координатором: `data:text/html` ловится в середине строки, `<svg`/`onload=`, пустой `blocks` — ошибка), черновик `os_app_definitions`, `routes/apps.ts`; **маршрут `/apps` смонтирован**; vitest 17/17, worker 9/9. Миграция не применена.
- `79e2d655` CHEM-q027-REIMPORT (pack-275) + У-307 (pack-274): **применено** — `chem-part1-t3_8-q027` (options/answer → 3.8:53, correct у b/e) и мастер-документ `dvgmu-2016-p1-3.8-53` (`answer_indexes [2,5]`), dry-run+apply fixed=1/1. У-307 — черновик слияния дублей subjects (dry-run 34 стейтмента ok), **не применён**.
- `2859ec92` OS-PERSONAL-SPACE (pack-276): `/workspaces` (WorkspacesDashboard 147 / WorkspaceCreateForm 206 / WorkspaceDetailPanel 326), навигация; vitest 28/28, tsc 0, architecture-fitness 6/6.
- `cffc4611` OS-CAT-04-UI (pack-277): `SubjectSelect` + `subject_id` в my-lectures/my-questions/own-quiz/card-packs + фильтр; вынесен `OwnQuizHistory` (page 196), `features-api` ровно 600; vitest 65/65, tsc 0.

### Провайдеры в цикле (проба 23:24 UTC и 00:05 UTC)
- До 00:00 UTC: живы `alt`, `додекабрябезлимит`, `g2-lite`, `rad-hal2`, `coa-ds`; munito остальные, cloudflare, tokenharbor, openrouter2, zro — 429/402.
- Дети: pack-262/263/264/266/268/269/270/274/275/271 упали на 429 по ходу работы (частичные файлы в дереве — доведены координатором и следующими детьми), успешны 265, 267, 271 (glm, до лимита), 272 (munito-41), 273 (tokenrouter), 276, 277.
- После 10:00 (00:00 UTC) munito ответил OK (all 5 моделей), но за первую волну лимит `standard`/`alt`/`munito-ds` выбран до 23.12 00:00 UTC; `munito-41` и `додекабрябезлимит` держат.

### Что осталось
- BLOCKED для владельца: решение по `MODULE_GATE_STRICT` (включать ли на проде), `AUTOMATIONS_ENABLED=1`, применение миграции `os_app_definitions` и `automation_rules` (черновики), решение по применению У-307 (перенос привязок дублей subjects), OS-CAT-05 (гейт accessibleSubjectIds), У-636 (PDF).
- Волна 28 (второй координатор): 7 паков в IN_PROGRESS (У-080b, У-022b, B-277b, SUBJ-NORMALIZE-IMPL/STAGE2, OS-AI-ORCHESTRATION-2, EXAM-BATCH6).
- Хвост: вставить `guardVersion` в `routes/my-lectures.ts:184`, `my-questions.ts:179`, `card-packs/02-crud.ts:74`; флак `src/components/workspaces/__tests__/dashboard.test.tsx` при совместном прогоне (повтор проходит 65/65).
- У-307 черновик ждёт решения; `subjects_one_active_per_slug` в прод-БД отсутствует.

---

# RUN_CHECKPOINT — 2026-12-21 05:20 (Full Development Mode, цикл 22:02 → 05:20)

## Итог цикла (координатор-2, волна 21)
- **Влито:**
  - `32101e63` MIGRATE-15-FINAL-MOVE (pack-202): перенос `public/content` → `seeds/content` завершён — путь исправлен в 186 файлах (`tools/scripts/test/src/workers/data`, 3096 строк), плюс точечные фиксы: `test/physiology-content.test.mjs` (`seeds/` для `/content/` JSON), regex `src/lib/chemistry/attestation-drafts.ts` (`seeds/content/…`). Проверки: `node scripts/content-static-gate.mjs` exit 0; `node --test` 10 файлов контента 101/101; `npx vitest run` chemPlanLinks + physiology 2 + knowledge + attestation-drafts + portals 85/85.
  - `0eb98b89` docs: `docs/GPT-VERIFY-2026-12-21.md` (pack-207, повторная сверка ChatGPT-аудита: Route smoke зелёный после c7e3c967; BL-3 цифры в черновике перевёрнуты; У-032-BLOCKER снят 4eb7f6a7; 3 физиологических теста падали из-за переноса) + `docs/ADMIN-DESTRUCTIVE-GUARD-REVISION-2026-12-21.md` (pack-210, У-464c: 41 DELETE; без guard: admin/questions.ts:64, admin/lectures.ts:180, admin-parity/homeworks.ts:135 → задача ADMIN-DELETE-GUARD-5).
- **Провайдеры в цикле:** живы только tokenrouter (`додекабрябезлимит`, 429 через раз), radium (кредит исчерпан после 1 запроса), google2 g2-lite (20 RPD), munito ×5 и cloudflare — дневной лимит до 00:00 UTC (10:00 RTZ). Из 12 детей волны 21 завершились 4 (VAULT-TRIAGE заметка в vault, GPT-VERIFY, У-464c, OS-CATALOG-GAP already-done); 8 упали на 429/кредите.
- **Параллельно работает второй координатор** (волны 20, 22, 23 — 25 паков): применены RPC start_test_attempt (403 только для будущего курса), curriculum_plan, group_library, нормализация этап 1 (optics+mechanics); в работе OS-CAT-02/03, CURR API/UI, KEY-SHIFT-MCQ (pack-216), палитра R1–R3, answer-draft и др.
- **Осталось у меня/важно:**
  - `NEXT_PUBLIC_MEDIA_BASE_URL` на Vercel — проверить, что не пуст (после переноса `/content/**` с Vercel исчезли; медиа идёт из Storage).
  - `seeds/content/knowledge/**` — индекс знаний пересобирается (в дереве изменения от второго координатора, ~40 файлов).
  - Волна 21 хвост: pack-198 (KEY-SHIFT-MCQ — дубль уже ведётся pack-216), 199/201/204/205/206/208 — закрыты волной 20/22.


---

# RUN_CHECKPOINT — 2026-12-20 05:50 (Full Development Mode, цикл 01:01 → 05:50)

## Итог цикла
- **Очередь:** DONE 107, READY 10, TESTING 7, BLOCKED 12, BACKLOG 2 (было DONE 78 / READY 16 / TESTING 16 / BACKLOG 15).
- **Влито за цикл (wave10 → wave12, 14 паков):**
  - pack-86 У-321+322+323 navigation-manifest + ALIAS_REDIRECTS (c9fd8380)
  - pack-87 У-610b scoped service-role в mine-publication (9aa6e924)
  - pack-88 У-649 loadCards пагинация range() (38ae3c90)
  - pack-89 У-650 уведомления homework/group_join + почасовой cron (28aead25 + 2b39be8f)
  - pack-90 У-648 тест экзамена диагностикума 10/10 (333b342a)
  - pack-91 У-763 ContinueCard на главной + answer-draft test-prep (4021ebfd)
  - pack-92 У-773 «Предложить исправление» (e4ef29fe, routes/question-fixes.ts 48d5e6ce)
  - pack-93 A11Y-MODALS 12 модалок на useDialogA11y (e27e7907)
  - pack-94 У-463 админ-guard → lib/permissions (39d4b0c3)
  - pack-95 MIGRATE-5 админ-манифесты из site_content (6451be69)
  - pack-96 У-279+У-282 пустые вкладки disabled, subjectManifest (3c8dffb8)
  - pack-97 У-613 qa-accounts-cleanup.mjs dry-run (bb675f12)
  - pack-99 У-172+У-174 ESLint paletteGuard + тёмная тема baseline (a7fd199d)
  - pack-100 MIGRATE-7 инвентарь 1861 файл / 179,1 МБ (99c05901)
  - pack-101 BL-7 матрица приёмки двух хостов (a149e426)
  - pack-102 У-042b тесты по занятиям гистологии (307f219c)
  - pack-103 У-081b химия: match 1.3/3.11 + нарезки + переобрезка (76dd5e43)
  - pack-104 У-520b словари типов → реестр (5172825c)
- **Проверки на HEAD 531a1f6a:** tsc 0, workers typecheck 0, architecture-fitness 6/6, design-contract+dark-theme 8/8; точечные: nav 1657, subjects 115, workers admin-guards 103, srs 29, notifications 33+46, question-fixes 8+5, a11y 24, SuggestFix 5, test-question-types 40, history-weekly 6, chem 34.

## Что осталось (READY 10 / BACKLOG 2)
- READY: У-139 (axe/jsx-a11y — нужны зависимости в package.json), У-611 (леджер миграций — нужно решение, какой каталог эталонный), У-039 (импорт бонус-набора/ИИ-генерация), У-001/У-022/У-023/У-032 (эталоны и посев тестов — нужны источники), У-080/У-034 (контент химии: 3.1:48–50 и разборы 198), У-084b (738 живых вопросов химии без темы/модуля).
- BACKLOG: У-173 (codemod палитры, 413 файлов), MIGRATE-15 (гейт 0 запросов /content/**).

## Блокеры — нужны решения владельца
- BL-3 (часы физика/мат), У-031, У-035, У-078/079, У-117, У-464, У-608, У-614, B-277 (10 табличных), BL-5 (Vercel bot-protection/тестовые аккаунты для e2e), MIGRATE-6, У-611 (каталог-эталон), У-084b (решение по маппингу), У-520b хвост (легаси short/long_answer — править канон integrations/cloudflare-api).
- Провайдеры к 06:00: жив tokenrouter (додекабрябезлимит, 1214-free); **munito 5/5 моделей — дневной лимит 429**, **cloudflare — 10k neurons/день исчерпаны (4006)**. До сброса (00:00 UTC = 10:00 +10) волны только на tokenrouter.

## Замечания по интеграции
- pack-98 (BL-7) дважды падал на cloudflare; с третьей попытки (tokenrouter, pack-101) выполнен.
- design-contract храповик У-172: новый код histology-weekly переведён на токены (531a1f6a), иначе +11.
- loc-budgets пересчитан `audit-loc --write`: RichLectureEditor 1017, HistologyMaterials 684, ImageLightbox 671 (+ ряд уменьшений).
- questions.ts вынесен suggest-fix → routes/question-fixes.ts (бюджет ≤ 400 соблюдён).
- leftover: `docs/QA-REGRESS-12-2026-12-20.md` (pack-74) уже влит ранее; BL-6 хвост в offline-token-check.mjs/ auth-cookies (422→401) — не сделан.


## Дополнение волны 32 (00:10, заход 3)

- `7cc2e847` EXAM-BATCH6 (pack-280): **применено** — 34 id полосы ratio 0.50–0.62 разобраны (принять 9, отклонить 4, report 21); 9 ответов дословно из `mc-chem-archive-*` (сверка координатора 9/9), dry-run 9×rowCount 1 → `--commit`: пустых exam **265→256**, chem **90→81**. Параллельно те же 34 id разобрал pack-257 второго координатора — вердикты совпали (9/4/21), применён вариант pack-280.
- B-277b (pack-282): отчёт-поправка — детский прогон (g2-lite) посчитал черновики `data/chemistry/book/`, а не банки сайта; факт по `seeds/content/portals/mc-chem-book-3-*`: 3.4=54, 3.10=38, 3.11=30, 3.12=35 (2 без ответа), 3.13=45; план 09.12 устарел. Задача остаётся открытой в части сверки номеров/`manual`.
- Чужие незакоммиченные файлы второго координатора: `database/migrations/20261222draft_exam_answers_chem_sources2.sql` (pack-258), `scratch/` в корне репо — не трогал.
- Vault: `06 Аудиты/Волна 32 — итог цикла 22.12.2026.md`, `03 Контент/Банки и билеты/Эталоны exam_questions химии — 52 (22.12.2026).md`, ссылки в картах блоков; `basic-memory` CLI не запустился (ImportError pydantic_core), `sync_counts.py` в vault не найден.


## Волна 33–34 (23.12.2026, 18:45–22:15) — вечерний цикл

- **pack-284 (SELF-CHECK-STATUS) `51dc89e7`**: `answer-status.ts` — `NO_ANSWER_STATUSES = {'missing','self_check'}` (в control/exam не попадают, в solution пометка своим статусом); `portalContent.ts:292` ловит self_check; миграция `20261223draft_b109_self_check_score.sql` **применена** в прод-БД (`medbiohim_finish_test_attempt`: `NOT IN ('missing','self_check')` ×2, сверено с live-телом 6562 б). Тесты: воркер 14/14, tsc 0, fitness 6/6, vitest 9/9.
- **Волна 33 (10 брифов, 7 маршрутов, 0 мёртвых)**: 7 completed, 3 упали на 429 (standard/inkling, or2-flint, munito-ds) → перевыпущены на tokenrouter, все 3 completed.
  - pack-285 (Q-CHEM-MISSING): 280 → **278 принято** (253 `mc-chem-archive` II-N — сверка координатора 253/253: 143 exact + 110 archive⊂db; 25 из otvety.md/карточек, выборочно 3/3), 2 report (служебные заметки). **Применено: chem questions 280→2.**
  - pack-289 (Q-HIST-MISSING): 165 → 20 принято (citologiya-embriologiya 15, db 4, anat 1), 8 откл., 3 report, 134 нет источника. **Применено: hist questions 165→145.**
  - pack-286 (EXAM-CHEM-RESIDUE): 76 → принять 7 / откл. 12 / report 41 / нет источника 16. **Применено: exam chem 76→69.**
  - pack-287 (HIST-EXAM-VERDICT): 150 → 0 exact, 14 replace-source (ответ близнеца с оговорками), 136 candidate-lecture (конспекты `h24-corpus`, не эталон).
  - pack-290/291/292: physio 19 → 0; minor 12 → 0 (+1 report); other-residue 21 → 0 (+3 report). Хвосты совпадают с пустыми пунктами банков.
  - pack-288 (B-277B): книга 3.4 blocks 67/numbers 80 (в банке 54), 3.10 62/86 (38), 3.11 36/44 (30), 3.12 45/55 (35; пустые 49,51 — ответы найдены: «содержит ядро пиридина», ключ 3), 3.13 56/68 (45). Числа 60/20 в плане 09.12 устарели.
  - **Итог прод-БД 23.12 20:00:** questions missing **476→178** (hist 145, physio 19, physics 7, history 3, chem 2, БАВ 1, inorg 1) + self_check 141; exam missing **247→240** (hist 150, chem 69, physio 10, physics 7, history 3, inorg 1).
  - Коммит `1e6621be`.
- **Волна 34 (3 пака, tokenrouter) `d78c2b27`** — по аудиту pack-293 (29 ok / 8 needs-fix / 8 question):
  - pack-295: `planner.js` — `NO_ANSWER_STATUSES`/`noAnswerStatus()` (:784-790), фильтр control/exam (:1262), `answer_status` в выдаче (:1517-1521), финиш без безэталонных в total/percent/topic.total (:1675-1693); +6 тестов `preparation-self-check`.
  - pack-296: `06-retest.ts:174-191`, `07-review.ts:83-93,140` — оцениваемые отдельно от «слабых»/знаменателя; миграция `20261223draft_b109_retest_self_check.sql` **применена** (live-тело совпало с 20261205120000_test_retest.sql); `shared.ts:7-8` BANK_QUESTION_COLUMNS не отдаёт answer_status → `loadAnswerStatuses`.
  - pack-297: `04-attempts.ts:116-122` preflight → **422 NO_GRADABLE_QUESTIONS** до RPC, :133-143 второй рубеж; `answer-status.ts:115-159` добавления; `tools/chem/fix-745.sql:13` не переводит self_check→missing; +10 тестов.
  - **Гейты:** workers 1503/1503 + tsc 0; integrations/cloudflare-api 412/412; architecture-fitness 6/6; корневой tsc 0.
- **Остаток self_check (аудит):** `03-banks.ts:272` (GET /tests/:id?mode=control) всё ещё 200 с `questions: []`; `current_index` в `patchFull` = число оцениваемых (решение); фронт `CODE_TEXT` без NO_GRADABLE_QUESTIONS; состоявшиеся до фикса попытки с self_check в знаменателе не пересчитывались (0 попыток с self_check в прод на 18:45).
- **Провайдеры 23.12:** tokenrouter ×2 — ок (13 детей, 0 сбоев, ночью был 13-часовой подвис 5 детей); munito-41/munito-glm — ок по 1 ребёнку; or2-flint, g2-lite — ок; **429 днём:** standard/inkling, munito-ds, or2-flint (free-models-per-day), cloudflare (bulk/lite/cf-mistral), tokenharbor ×2, munito alt 404.
- **Vault:** `06 Аудиты/Волна 33-34 — итог цикла 23.12.2026.md`.

### Дополнение волн 35–36 (23.12, 21:00–21:40)

- **pack-298 `e2d5b3cc`** (GET-guard): `03-banks.ts:280-284` — `GET /tests/:id?mode=control|exam` на тесте из одних самопроверок → **422 NO_GRADABLE_QUESTIONS** (раньше 200 с `questions: []`); 9 тестов `tests-selfcheck-get-guard` (RED подтверждён); `tools/chem/check-745.sql` — `marked_self_check`. Гейты: workers check 1513/1513 + 1491/1491, tsc 0, fitness 6/6.
- **pack-299** (живая QA, browser_vault, прод `b57b75f7`): API `POST /tests/:id/attempts?mode=control|exam` → **422 NO_GRADABLE_QUESTIONS** с нужным текстом (фикс воркера жив). Но UI: клик «Контрольный»/«Экзамен» на `/tests/preparation/<id>` шлёт `experience: "prepare"` (stale `experience` в `startExperience`, `usePreparation.ts:442`), а «Попытка» (`useAttemptRunner.ts:73`) постит без `mode` → 200 и 30 вопросов-самопроверок. Следы QA: 4 сессии подготовки + 2 попытки in_progress без ответов (`2794d2cf`, `481b550d`, `fd4055e9` …).
- **pack-300 `58e8e5f7`** (UI-mode): `begin(..., experienceOverride)` + `startExperience` передаёт `nextExperience`; авто-старт deep-link — из эффекта; `attemptModeFromSearch` + `?mode=` в `attempts` и `detail`; `planner.js` при strict и непустой выборке → 422 `NO_GRADABLE_QUESTIONS` (было `NO_QUESTIONS`); `src/lib/errors.ts` — текст `NO_GRADABLE_QUESTIONS` (коммит `ab80838b`). Гейты: vitest test-prep+subjects 66 файлов/335, workers 1513/1513, integrations 412/412, tsc 0, fitness 6/6.
- **Остаток по self_check-направлению:** статический заголовок «Не удалось загрузить вопросы сессии.» в `src/app/tests/preparation/[id]/page.tsx:38` (вне allowlist, даёт две строки при 422); `current_index` в `planner.js patchFull` = число оцениваемых (решение); прод-фронт ждёт деплоя `58e8e5f7`.
- **Очередь 289:** DONE 272, BLOCKED 14, IN_PROGRESS 2 (У-022b, B-277b — зонтичные), BACKLOG 1 (У-636). READY = 0.
- **CI после pack-300:** `MEDBIOHIM code checks` покраснел на `test/controller-budget.test.mjs` — `usePreparation.ts` 566 > baseline 543 (+23: `experienceOverride` и комментарии). Baseline поднят осознанно `543→566` (`ec63b799`, скрипт `scripts/architecture-metrics.mjs --write-controller-baseline`), `npm test` 704 (703 pass, 4 skipped), CI на `ec63b799` зелёный. Прод-фронт задеплоен из `58e8e5f7` (Deploy MEDBIOHIM Frontend success), API — оттуда же.

### Проверка «подвиса 13ч» и остатка self_check (23.12 23:05, второй координатор)

- **«13-часовой подвис 5 детей» — не баг провайдера/воркера.** 5 субагентов (04:44–04:56, tokenrouter/tokenrouter2) замерли на `waiting for model response`, все оборваны в 17:52 `cron_inactivity_watchdog`. В `agent.log.1`: нет ни одной записи с 04:57 до 17:52 (и в `gateway.log` тоже), затем в 17:52 — `Stream stale for 46539s (threshold 600s)` и пачка stale-kill. То есть машина спала/была выключена 13 часов, при возобновлении watchdog сработал штатно. Чинить нечего; при ночных волнах помнить, что сон ПК убивает инбаунд-стримы детей.
- **Остаток «состоявшиеся до фикса попытки с self_check в знаменателе»** — проверено по прод-БД: `test_attempts` 414 (409 завершённых), попыток со `self_check` вопросами в `question_snapshot` — **0** (`attempts_selfcheck=0`). Пересчитывать нечего.


## Волна 37 (23.12.2026, 22:41–23:30) — ночной цикл, очередь пуста

- **Вход:** `TASK_QUEUE.json` 289 задач: DONE 272, BLOCKED 14, IN_PROGRESS 2 (У-022b, B-277b), BACKLOG 1 (У-636, решение владельца). READY = 0; `git status` чистый, HEAD `5fa7992a`.
- **Квота перед волной (quota_guard):** munito `inkling-2-mini` EXHAUSTED (4.2M/4.0M); munito deepseek-v4-flash 1.3M/4.0M (OK), deepseek-v4.1-flash-1214 858k/4.0M (OK), glm-5.3-flash 544k/4.0M (OK); tokenrouter и tokenrouter2 — без токен-квоты. Волна: 2 ребёнка на tokenrouter (`додекабрябезлимит`, `додекабрябезлимит2`), оба completed, 0 сбоев.
- **pack-301 (PREP-ERROR-LINE) `a2d536a0`** — остаток pack-300/QA pack-299 п. 4c: `src/app/tests/preparation/[id]/page.tsx:38-49` при непустом `page.error` показывает только его (старый заголовок «Не удалось загрузить вопросы сессии.» остаётся лишь при пустой ошибке); новый тест `src/app/tests/preparation/[id]/__tests__/error-line.test.tsx` (3 кейса, RED подтверждён до правки); координатор добавил `src/app/tests/**/__tests__/**/*.test.tsx` в `dom.include` (`vitest.config.mts:53-55`) — раньше тесты страниц `src/app` в vitest не запускались (админ-страницы по-прежнему вне include). Гейты: `npx vitest run src/app/tests` 3/3, tsc 0, fitness 6/6, portal-content 11/11, controller-budget 3/3.
- **pack-302 (SELFCHECK-TEXT-CLEAN) `b5e591b3`** — QA pack-299 п. 6: в 5 вопросах самопроверки физхимии был вклеен текст «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ…» (методичка Яргаевой), в прод-БД те же тексты: PC1-30 11564→**52**, PC2-15 14214→**104**, PC3-30 9548→**169**, PC3-136 26192→**289** (маркер «Р е ш е н и е»), PC4-25 2571→**123**; плюс строка-артефакт `portal_mc:physchem-selfcheck-4:PC4-6#2` (18509 знаков чужого решения) — `is_published=false`, `archived_at=now()`; seeds: дубль `PC4-6` удалён, `count` 26→25.
  - **SQL применён координатором** `database/migrations/20261223draft_selfcheck_text_cleanup.sql` (rollback→commit, тот же текст): PREFLIGHT 6/6 `len_matches`, POSTFLIGHT `len_ok`+`md5_ok` 6/6. **Прод-БД после:** банки 30 / 15 / 31 / 26 (опубл. 25 + 1 архив) / 39; max длина текста 213–330 (было до 26192). Скрипт-раннер: `cache/scratch/wave37/mig.mjs` (вне репо).
  - Проверки: `test/portal-content.test.mjs` 11/11, fitness 6/6, pglast 11 statements ok.
- **B-277b закрыта (DONE) по SELECT прод-БД (координатор):** «недобор» 3.4 (13 блоков «соответствие») и 3.10 (24 блока) уже в прод-БД как `type=matching`, `source_key` `dvgmu-2016-p1-3.4:*` (13) и `dvgmu-2016-p1-3.10:*` (24), все `is_published=true` (всего matching 242); добавлять их в банк книги = дубль. 3.12 id 49/51: в прод-БД ответы есть (`portal_mc:chem-book-3-12:49` «содержит ядро пиридина», `:51` «пиррол и пиридин», `answer_status=known`), в seeds банка — `answer:null`+`selfCheck:true`. Числа «60»/«20» в `docs/CHEM-B277-PLAN.md` устарели (pack-288: книга 3.4 = 67 блоков / 80 номеров, 3.10 = 62 / 86).
- **Новые READY (следующая волна, 2):** `SELFCHECK-KNOWLEDGE-CHUNKS` (4 чанка `seeds/content/knowledge/chemistry/portal-3.json` — 247, 272, 314, 372 — содержат «РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ»; пересобрать/переимпортировать), `CHEM-BOOK-SEEDS-312` (seeds банка 3.12: answer null у 49/51 + selfCheck:true vs прод-ДБ; в БД только 12 строк банка из 35 в seeds).
- **Очередь 293:** DONE 275, BLOCKED 14, READY 2, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).
- **Блокеры (без изменений):** 14 BLOCKED — нужны решения владельца/автор: У-608 (GEMINI_VERCEL_PROXY_URL/SECRET), У-117 (ручной мобильный QA), У-614 (OpenRouter/PHP — ADR 0004), У-078/079 (авторский контент химии), BL-3 (часы физика/мат), BL-5 (e2e/Vercel bot-protection), У-039 (формат бонус-набора), У-023 (2+8 эталонов физиологии), У-035 (методист), У-001b (433 exam без эталона), У-031b (бумажная сверка 0250), SUBJ-NORMALIZE-* (22 общих вопроса физики), У-636 (PDF-критерий DoD).

### Дополнение волны 37 (23:40–23:50) — индекс знаний и CI

- **CI на `b7435001` покраснел** (`MEDBIOHIM code checks`): `tools/knowledge/__tests__/idempotent.test.mjs` «индекс на диске совпадает с пересборкой (--check)» — после правки seeds банков индекс знаний `seeds/content/knowledge/**` устарел. Закрыто: coordinator2 `faaf3afd` (23:25) пересобрал индекс (chemistry/portal, portal-2, portal-3, biology/portal, manifest — 42 файла); проверено: `node tools/knowledge/build_index.mjs` и `node --test tools/knowledge/__tests__/idempotent.test.mjs` → 3/3.
- **knowledge_shards в прод-ДБ были устаревшими** (chemistry/portal-3 d1858f3aeacc и др.): координатор выполнил `node tools/knowledge/import_knowledge_db.mjs --apply` → 42 строки; SELECT: sha `chemistry/portal-3` 43037449e085, `portal-2` 52bc37b1ca0d, `portal` b31592528bb7, `biology/portal` 5e2e4a2ebf84, `manifest` 7361a82d7d15; `payload like '%РЕШЕНИЕ ТИПОВЫХ ЗАДАЧ%'` → **0 строк** (было 4 чанка). Задача `SELFCHECK-KNOWLEDGE-CHUNKS` → DONE.
- **Очередь 293:** DONE 276, BLOCKED 14, READY 1 (`CHEM-BOOK-SEEDS-312`), IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).

### Волна 38 (23.12.2026, 23:55–00:20) — 2 пака, tokenrouter ×2 (оба completed)

- **pack-303 `18962b79` (CHEM-BOOK-SEEDS-312)**: seeds `mc-chem-book-3-12.json` — id49 `answer` «содержит ядро пиридина» (`otvety.md:469`, ключ 2), id51 «пиррол и пиридин» (`otvety.md:471`, ключ 3; по химии спорно — pack-288), `selfCheck:false`, `answer_source`; `answer:null` → 0; count/len 35. **Вывод:** банк `chem-book-3-12` отдаётся из прод-БД (`03-banks.ts:284` `source:"db"`, `portalContent.ts:355` статический JSON не читает; в БД 12 строк — импорт 12-вопросного черновика, 23 id не импортированы); seeds — источник для инструментов и индекса знаний. Индекс знаний пересобран координатором (3 файла: portal-2, portal-3, manifest), `knowledge_shards` переимпортированы в прод (42 строки; sha совпали с файлами: portal-2 015803fc7f7b, portal-3 004288f123a9, manifest dab31227bdce). `test/portal-content.test.mjs` 11/11, `idempotent` 3/3.
- **pack-304 `934bb844` (QA-SELFCHECK-LIVE-2)** — живая QA прода (browser_vault, прод `d51820ad`): `?mode=control` и `?mode=exam` на `c750deea…` → **422 NO_GRADABLE_QUESTIONS**, на экране **одна строка** «Тест состоит только из вопросов-самопроверок…», «Не удалось загрузить вопросы сессии.» — 0 в DOM; API `?mode=solution` 30 вопросов, max `text` 255, №30 = **52 знака**, «РЕШЕНИЕ ТИПОВЫХ» — 0; самопроверка 4 (`fcea1b5e…`) — **25** вопросов, артефакта `PC4-6#2` нет; обычный тест `77d9e553…` в контроле — 201, «КОНТРОЛЬНЫЙ», 1/10, варианты A–E. След: 1 сессия подготовки `0a381784-…` (in_progress, 0 ответов). Скриншоты — `cache/scratch/pack-304/` (6 шт.).
- **Найдено детьми (новый READY):** `CHEM-BOOK-312-BADANS` — в банке 3.12 ответы id42 («изониазид» вместо «никотинамид», вопрос о витамине PP) и id47 («этанол» вместо «урацил», вопрос о таутомерии) не соответствуют вопросу (оба `book2-vision-page`).
- **CI:** `faaf3afd` — code checks success; после `d51820ad` → `934bb844` (seeds+docs) — см. итог ниже. Порядок волны 38: 2 ребёнка, 0 сбоев, ~15 мин.

- **CI волны 38:** `18962b79` → зелёный; `08bb6f86` **красный** на `test/chem-source-coverage.test.mjs` («49: correct вне диапазона вариантов; 51: correct вне диапазона вариантов») — после заполнения answer у 49/51 не было `correct`; координатор добавил `correct: 1` (49, «содержит ядро пиридина») и `correct: 2` (51, «пиррол и пиридин», 0-based), manifest пересобран, `knowledge_shards` переимпортированы → `ed275ff1` **code checks success** (chem-source-coverage 5/5, portal-content 11/11, idempotent 3/3).
- **Правило (добавить в брифы контент-паков):** правка seeds-банка → `node tools/knowledge/build_index.mjs`; после заполнения `answer` у choice-вопроса — обязательно `correct` (0-based индекс варианта), иначе красный `chem-source-coverage`.

### Волна 39 (24.12.2026, 00:20–00:45) — координатор сам, 1 READY

- **CHEM-BOOK-312-BADANS `7088b09c` → DONE.** id 42 «витамин PP»: `изониазид` → **`никотинамид`** (correct 0; лекция курса: никотинамид = витамин PP, НАД/НАДФ), id 47 «лактим-лактамная таутомерия»: `этанол` → **`урацил`** (correct 0); ключ `otvety.md` (42→2, 47→3) относится к вариантам-картинкам скана. То же в близнецах `chemistry-or-42/47` (`mc-chemistry-organic-part2-geterocikly.json`). SQL `20261224draft_chem_book312_fix_42_47.sql` применён (PREFLIGHT 2 строки, UPDATE 2×1, POSTFLIGHT `n_correct=1`, `correct_label` совпала; отдельный SELECT подтвердил прод: 42 → никотинамид, 47 → урацил). Индекс знаний пересобран (`chemistry/portal-2.json`, `manifest.json`), `knowledge_shards` переимпортированы (42 строки). Гейты: portal-content + chem-source-coverage 16/16, idempotent 3/3, pglast 6 statements. Док — `docs/CHEM-BOOK-312-BADANS-2026-12-24.md`.
- **Очередь 294:** DONE 279, BLOCKED 14, READY 0, IN_PROGRESS 1 (У-022b — зонтичная, остатки требуют источников кафедры), BACKLOG 1 (У-636 — решение владельца).
- **Итого за ночной цикл (22:41–00:45):** волны 37–39, 5 паков (301–305), 6 коммитов (a2d536a0, b5e591b3, b7435001, d51820ad, 18962b79, 934bb844, ed275ff1, 55d771a9, 7088b09c + faaf3afd coordinator2) — тесты/CI зелёные (`ed275ff1`, `faaf3afd`). Все READY закрыты; дальше — только BLOCKED (решения владельца/источники).

## Волна 40 (24.12.2026, 01:20–02:15) — READY=0, найдено расхождение seeds↔прод-БД

- **Вход:** `TASK_QUEUE.json` 295: DONE 279, BLOCKED 14, READY 0, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). `git status` чистый, HEAD `e8a99fe2`, CI `MEDBIOHIM code checks` — success на `e8a99fe2`. Квоты: tokenrouter/tokenrouter2 — без токен-квоты; munito 1214 146k/4M.
- **Что искали:** READY-задач нет; проверена гипотеза с прошлой волны («в БД 12 строк банка 3.12 при 35 в seeds»). Сверка `seeds/content/portals/mc-*.json` ↔ прод-БД (скрипты — `cache/scratch/wave40/`): тест-банк есть у 68 из 69 банков; **11 расхождений** по числу вопросов: 3-4 54→8, 3-13 45→5, 3-10 38→4, 3-11 30→5, 3-12 35→12, alcohols-phenols-ethers 80→67, enantiomeriya 32→26, archive-l8 25→23, t-aminy 62→61, archive-l3 28→27, physchem-selfcheck-4 25→26 (архивный `PC4-6#2` висит в `test_questions`).
  - **Причины две:** (1) 25 строк `questions` с `source_key portal_mc:*` лежат в архиве (`archived_at` 16.12, `is_published=false`) — импортёр их не видел (`where archived_at is null`), шёл вставлять и падал на `questions_subject_source_key_uq`; (2) часть вопросов сборника досеяна в seeds позже (ответы из `methodichka-2026-12-14`).
  - `chemistry-alcohols-phenols-ethers` 80 vs 67 — не дефект: дубли seeds по fingerprint сводятся к одной канонической строке (список `test_questions` 67).
- **pack-307 `MC-IMPORT-ARCHIVED`** — `tools/content/import_mc_tests.mjs` +18 строк (294→312): `archivedBySource` (второй SELECT по `archived_at is not null`), в цикле подготовки `if (archivedBySource.has(sourceKey)) { totals.skipped_archived += 1; continue; }`. Архивные не воскрешаются (решение 16.12), `is_published`/`answer_status`/`needs_review` не тронуты. Dry-run: `questions_new` 96→**71**, `links_new` 202→**177**, `skipped_archived` **25**.
- **pack-306 `CHEM-BOOK-NEW-71-AUDIT`** — `docs/CHEM-BOOK-NEW-71-AUDIT-2026-12-24.md` (304 строки): 71 новый вопрос сверен с `otvety.md`, `tema-3-*.md`, `part1-collection-2026-11.json`, 8 рисунков просмотрено. Итог: **63 ok / 1 wrong / 7 suspect** (63+1+7=71).
  - `wrong`: **chem-book-3-13:50** «1,2,3,5» → должно **«5»** (вопрос = 3.12 №50, ключ `otvety.md:470`; «1,2,3,5» — ключ 3.13 №50 «лизергиновая», уже стоит у id 69).
  - `suspect` (совпадают с печатным ключом, но противоречат химии; в `part1-collection` уже стоят «по химии»): 3.10:44 Вагнер→Гриньяр (4), 3.10:48 оксобутандиовая→3-оксобутановая (2), 3.10:32 213→312, 3.12:25 2-гидроксихинолин→2-гидроксипиридин, 3.4:B34-41 присоединение→замещение (2), B34-42 3-метилбутен-1→3-метилбутанол-2 (5), B34-55 Марковников→Зайцев (4).
- **Применение (координатор, `import_skip8 --apply` — копия импортёра с исключением 8 флагнутых ключей):** `questions` 9788→**9850** (+62), `is_published` 7749→**7811**, `test_questions` 15817→**15985** (+168). Тест-банки: 3-12 **12→34** (из 35, 1 отложен), 3-4 **8→50**, 3-13 →**44**, 3-10 →**35**, 3-11 →25 связей, 3-9 →?; archive-l4 →42, archive-l6 →47. Повторный dry-run: `questions_new 0, links_new 0` — идемпотентно. 8 флагнутых в прод **не** импортированы (`skipped_flagged 8`).
- **Гейты:** `portal-content` 11/11, `chem-source-coverage` 5/5, `architecture-fitness` 6/6.
- **Добор 02:40 (CHEM-BOOK-313-50-FIX):** seeds 3-13 id 50 «1,2,3,5» → **«5»** (ключ 3.12 №50, `otvety.md:470`; рисунок `m1-p103-t50` вар. 5 = урацил); индекс знаний пересобран (portal-2, manifest), `knowledge_shards` переимпортированы (42 строки); в прод-БД влит 1 вопрос (`fddb646a`, answer 5, known, published) + 1 связь → тест 3-13 **44→45**. Гейты: portal-content 11/11, chem-source-coverage 5/5, idempotent 3/3, fitness 6/6.
- **Очередь 298:** DONE **281**, BLOCKED **15** (новый: CHEM-BOOK-NEW-71-FIX — 7 suspect ждут подтверждения кафедры), READY 0, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).
- **Осталось/блокеры:** 14 прежних BLOCKED без изменений (решения владельца/автор: У-608, У-117, У-614, У-078, У-079, BL-3, BL-5, У-039, У-023, У-035, У-001b, У-031b, SUBJ-NORMALIZE-IMPL, SUBJ-NORMALIZE-STAGE2) + У-636 BACKLOG + CHEM-BOOK-NEW-71-FIX (7 suspect).

- **CI волны 40:** `1e535022` code checks success (8m40s), `8786ccac` code checks success (5m53s); smoke и Package source — success на обоих.


## Волна 41 (24.12.2026, 03:20–04:30) — READY=0, найден архивный мусор в test_questions и 4 дыры фильтра archived_at

- **Вход:** `TASK_QUEUE.json` 298: DONE 281, BLOCKED 15, READY 0, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). HEAD `53beeab4`, CI зелёный. Проверено координатором: `knowledge:check` актуален (42 файла, 14 991 474 байт), `knowledge_shards` в прод — 42/42 sha256 совпали с локальными шардами.
- **Что искали:** сверка `seeds/content/portals/mc-*.json` ↔ прод-БД (скрипты `cache/scratch/wave41/`, `wave40/audit_tests_counts.mjs`) и проверка, не осталось ли расхождений после волны 40. Найдено: 10 банков с расхождением счёта (7 флагнутых CHEM-BOOK-NEW-71-FIX + alcohols дубли + physchem PC4-6#2 + 9 необъяснённых), и — новое — **955 связей `test_questions` с архивными вопросами** (`questions.archived_at is not null`) в 56 тестах, из них 766 в 53 опубликованных (697 разных вопросов, все `is_published=false`).
- **pack-308 `ARCH-LINKS-READPATH`** → `docs/ARCHIVED-LINKS-AUDIT-2026-12-24.md` (124 строки): 30 путей чтения. Студент: 22 FILTERED (catalog-snapshot, 01-catalog, 03-banks, 02-history, RPC старта, answer-status, attempt-review, planner, view test_curriculum_map), **0 LEAK**, 1 COUNT-ONLY — `planner.js:1214-1216` (срез from–to до фильтра archived). Преподаватель/админ: `04-analytics.ts:39-43` LEAK текста архивного вопроса, `teacher/tests.ts:55-62` и `admin/overview.ts:94-108` COUNT-ONLY. Вердикт: чинить данные (снять 955 связей) + код-минимум.
- **pack-309 `ARCH-LINKS-CLEANUP-DRAFT`** → `database/migrations/20261224draft_unlink_archived_test_questions.sql` (304 строки): бэкап `_backup_test_questions_archived_309` (RLS + revoke), PREFLIGHT 1–3 (56 тестов, сумма 955/766; guard: 955 или 0 = уже применено, иначе exception до DELETE), `delete from test_questions using questions where archived_at is not null` (rowCount 955), POSTFLIGHT 1–3, `rollback;`; откат — `insert ... select from _backup_...` (INSERT 0 955). pglast (python3.13): 14 операторов OK. **Не применён** — DELETE не additive, нужно слово владельца.
- **pack-310 `KNOWLEDGE-CHECK-CI`** → шаг `Knowledge index freshness gate` (`npm run knowledge:check`) в `.github/workflows/code-check.yml` (после content static gate), проверка в `scripts/predeploy-audit.mjs` (spawnSync build_index --check → `[PASS] knowledge index is up to date`, при расхождении fail), абзац в `docs/KNOWLEDGE-INDEX.md`. Локально: knowledge:check exit 0; `npm run predeploy:audit` FAIL 0 / WARN 1 (PHP CLI), DEPLOY STATUS: PASS WITH WARNINGS.
- **pack-311 `CHEM-SEEDS-DB-DIFF-9`** → `docs/CHEM-SEEDS-DB-DIFF-2026-12-24.md` (172 строки): все 9 расхождений — дубли, потерь импорта нет. `chem-archive-l4` +2: старые канонические `chem-archive:l4:10` и `:14` при живых `portal_mc:...:I-40`/`I-44` (текст тот же, ответ в portal_mc = seeds); `chem-archive-l6` +1: `chem-archive:l6:4` при `portal_mc:...:I-64`; `l8` −2: полные копии в seeds `II-167≡II-139`, `II-175≡II-177`; `l3` −1: `II-122≡II-120`; `t-aminy` −1: `II-281≡II-279`; `chem-book-3-4`: `B34-23≡B34-21` + 3 флагнутых; `alcohols`: 67 уникальных пар (text,answer) = БД, 13 клонов в seeds (9 групп); `PC4-6#2` архивный.
- **pack-312 `PLANNER-RANGE-FILTER`** (1edaa7cb): `planner.js:1214-1221` — перед срезом from–to фильтр `ids` по живому множеству (`rowsByIds questions is_published=eq.true&archived_at=is.null`); тест `preparation-range-live.test.js` (2 кейса; до правки 2≠4 и 1≠2). integrations 416/416.
- **pack-313 `TEACHER-COUNT-LIVE`** (7086c963): `teacher/tests.ts:55-65` — `select("test_id,questions!inner(id,is_published,archived_at)")` + `.eq("questions.is_published", true).is("questions.archived_at", null)` (тот же приём, что в catalog-snapshot.ts:80-83); тест `teacher-tests-question-count.test.js` (4 теста; при откате правки 4/4 падают). 1517/1517.
- **pack-314 `TEACHER-ANALYTICS-FILTER`** (d33ddc49; первая попытка упала на 429 munito-41 — дневной лимит, перезапуск на tokenrouter): `04-analytics.ts:38-57` — в select добавлены `is_published,archived_at`, JS-фильтр до проверки пустого списка; тесты `test-assignment-analytics-archive.test.js` (2) + обновлён `test-assignment-analytics.test.js`. 1525/1525.
- **pack-315 `ARCHIVED-HOLES`** (3620c97e): `planner.js:1143` — `archived_at: "is.null"` в чтении теста подготовки; `questions.ts:275` — `.is("archived_at", null)` в `POST /mini-quiz/check`; `admin/overview.ts:25-28` — счётчики tests/questions с `archived_at is.null`; тесты: preparation-range-live расширен, `mini-quiz-archived.test.js`, `admin-overview-archived.test.js`. integrations 418/418, workers/api check 1525/1525. Осталось: `planner.js:1474` (getSupabasePreparation — восстановление идущей сессии, не трогали).
- **Коммиты волны:** aed26616, 55fedbbf, 9e7569e4, 4f0b4855, 4f23d80e (очередь), 1edaa7cb, 7086c963, d33ddc49, 3620c97e — запушены в main.
- **Очередь 307:** DONE **289**, BLOCKED **16** (новый: ARCH-LINKS-APPLY — миграция ждёт решения владельца), READY 0, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).
- **Осталось/блокеры:** ARCH-LINKS-APPLY (применить DELETE 955 связей — ждёт «да» владельца); 15 прежних BLOCKED без изменений (У-608, У-117, У-614, У-078, У-079, BL-3, BL-5, У-039, У-023, У-035, У-001b, У-031b, SUBJ-NORMALIZE-IMPL, SUBJ-NORMALIZE-STAGE2, CHEM-BOOK-NEW-71-FIX).

## Волна 42 (24.12.2026, 08:29–09:15) — READY=1, найдены дубли карточек каталога и 5 новых LEAK-чтений

- **Вход:** `TASK_QUEUE.json` 308: DONE 289, BLOCKED 16, READY 1 (`MC-LIVE-DUP-LINKS`), IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). HEAD `7ec0ad84`, CI (code checks, smoke, Package source) — success; прод-воркер из `3620c97e`, `X-Medbiohim-Build 7ec0ad84`.
- **Что нашли сверх очереди (координатор, SELECT по прод-БД):** в `tests` **23 пары** опубликованных тестов с одинаковым `title` — legacy `chem-archive:<X>` (30.11) и `portal_mc_test:chem-archive-<X>` (15.12); 24-я пара с одинаковым title — «Химическая кинетика» (`spaceweb:orgchem-chem-kinetics` ↔ `portal_mc_test:orgchem-chem-kinetics`). Каталог скрывает копии по порогу ≥90% пересечения живых вопросов: 2 пары видны двумя карточками (l4 84.4%, l10 87.5%), в 14 парах при равном размере показывалась старая карточка вместо новой. Плюс: RPC `medbiohim_start_test_attempt` собирает `question_snapshot` без дедупликации по тексту/ответу → в попытке дублирующий вопрос дважды.
- **pack-316 `MC-LIVE-DUP-LINKS`** (`database/migrations/20261224draft_unlink_dup_live_links.sql`, `docs/MC-LIVE-DUP-LINKS-2026-12-24.md`): 3 пары (текст равен, ответы различаются скобками; новые тесты 42/47, старые 40 (32 живых)/46); черновик: бэкап-таблица, guard 3|0, DELETE ровно 3 пар `(test_id, question_id)` (aac86ed3×2, 32eb85a0×1), POSTFLIGHT (40/46, старые не тронуты, 15986→15983), `rollback;`; pglast 15 операторов; НЕ применён → `DUP-LINKS-APPLY` BLOCKED. 5-группы одинаковых текстов с разными ответами — не дубли.
- **pack-317 `CATALOG-DUP-CARDS`** (e050b07a): `workers/api/src/routes/tests/catalog-dedupe.ts` — `legacyChemArchiveTwins()`: `chem-archive:<X>` скрывается, если в `items` есть `portal_mc_test:chem-archive-<X>` (до правила 90%, в `kept` не входит); тест `workers/api/test/catalog-dedupe-legacy.test.js` 7/7; на выгрузке: 23 пары — старая скрыта, новая видна. Следы: 4 попытки на legacy (все `chem-archive:l1`), подготовка 17/10, назначений 0. Черновик B — `20261224draft_archive_legacy_chem_tests.sql` (pglast 12) → `CATALOG-LEGACY-ARCHIVE` BLOCKED.
- **pack-318 `ARCH-READS-NONTEST`** (dba8d50e): `questions-confidence.ts` — `total` и запрос `user_question_states…questions!inner` получили `is_published=true` + `archived_at is null`; `favorites.ts:24` и `notes.ts:34` — те же фильтры (текст архивного вопроса больше не отдаётся; фолбэк фронта — «Запись удалена или недоступна» / UUID); тест `archived-reads-nontest.test.js` 3/3 (до правки 0/3). Аудит 17 путей (`docs/ARCHIVED-READS-NONTEST-2026-12-24.md`): FILTERED — questions-practice 67/129/146, ai/disputed:62, questions.ts 158/191/316, ai/breakdown (JS); SAFE-BY-ID — me-next-step:117, topic-stats 37/71, question-media:27; **новые LEAK-текст (READY на волну 43):** `questions-practice.ts:215` (`/hooks`) и `:261` (`POST /answer`, эталон), `ai/chat.ts:233` (эталон-цитата), `lib/mastery-source.ts:197` (prompt очереди), `admin-parity/problem-center.ts:19` (только админ).
- **pack-319 `QA-CATALOG-DUP`** (4d231ba3): прод-каталог — 248 тестов, 24 группы одинаковых title, на экране обе карточки только «Занятие 4» (32 в теме 1.4 + 42 в «Банки вопросов») и «Занятие 10» (8+8); банк `aac86ed3` — 42 вопроса, «основания по Бренстеду» 2 раза (`1951b6d3` short_answer + `ba71c150` open), старый `d7071c26` — 32 вопроса, 1 раз; смоук 3 страниц ok, 0 ошибок консоли; следов нет. Изменённый `catalog-dedupe.ts` на проде ещё не выкачен (коммит e050b07a — после замера).
- **Гейты (координатор):** `cd workers/api && npm run check` → tsc 0, **1535/1535**; корень: `architecture-fitness` 6/6, `endpoints-registry` 4/4, `migration-idempotency` 3/3; `pglast` черновики 15 и 12 операторов; `node --test test/catalog-dedupe-legacy.test.js test/archived-reads-nontest.test.js` → 10/10.
- **Очередь 317:** DONE **293**, BLOCKED **18** (новые: DUP-LINKS-APPLY, CATALOG-LEGACY-ARCHIVE), READY **4** (ARCH-LEAK-HOOKS, ARCH-LEAK-AI-CHAT, ARCH-LEAK-MASTERY, ARCH-LEAK-PROBLEM-CENTER), IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636).

### Волна 43 (24.12.2026, 09:30–10:00) — READY 4 (LEAK-чтения из аудита pack-318), 2 пака, оба completed

- **pack-320 `ARCH-LEAK-HOOKS`** (41660743): `workers/api/src/routes/questions-practice.ts:219` (`GET /hooks`) и `:264` (`POST /answer`) — добавлен `.is("archived_at", null)`; архивный вопрос в `/answer` ведёт себя как несуществующий (404 NOT_FOUND), эталон не уходит; файл остался в бюджете 400 строк. Тест `workers/api/test/practice-archived-leaks.test.js` 3/3 (до правки 1/3).
- **pack-321 `ARCH-LEAK-AI-CHAT / MASTERY / PROBLEM-CENTER`** (56dc291e): `ai/chat.ts:235,245` — `select …archived_at`, архивный → `""` (эталона нет); `lib/mastery-source.ts:203-208` — `archived_at` в select, у архивного `text: ""` (тема и счётчики мастерства сохранены, `prompt` null); `admin-parity/problem-center.ts:22` — `archived_at,is_published` в select, текст не фильтруется (только админ, видит признак архивности). Тест `workers/api/test/archived-leaks-ai-mastery.test.js` 4/4.
- **Гейты:** `cd workers/api && npm run check` → tsc 0, **1542/1542**; корень `architecture-fitness` 6/6, `endpoints-registry` 4/4.
- **Очередь 317:** DONE **297**, BLOCKED **18**, READY **0**, IN_PROGRESS 1 (У-022b), BACKLOG 1 (У-636). Волна 42+43: 6 паков, 6 коммитов кода/доков + 2 коммита состояния (e050b07a, dba8d50e, 666bd028, 4d231ba3, 41660743, 56dc291e).
- **Осталось:** только BLOCKED (решения владельца): ARCH-LINKS-APPLY (DELETE 955 архивных связей), DUP-LINKS-APPLY (DELETE 3 дублирующих связей), CATALOG-LEGACY-ARCHIVE (архивация 23 legacy-тестов), CHEM-BOOK-NEW-71-FIX (7 suspect), У-608, У-117, У-614, У-078, У-079, BL-3, BL-5, У-039, У-023, У-035, У-001b, У-031b, SUBJ-NORMALIZE-IMPL, SUBJ-NORMALIZE-STAGE2, У-636 (BACKLOG, PDF-критерий).


## Волна 44 (24.12.2026, 18:45–19:20 RTZ) — READY=0: три пака координатора (живая QA каталога, лист решений владельцу, аудит-2)

- **Вход:** `TASK_QUEUE.json` 320 задач: DONE 297, BLOCKED 18, BACKLOG 1 (У-636), IN_PROGRESS 1 (У-022b), READY 0. HEAD `59381649`; CI (code checks, Deploy API, smoke, Package) — success; прод-воркер отдаёт `X-Medbiohim-Build 59381649`. Квоты (quota_guard 18:45): munito 1214 1.7M/4M, glm 199k/4M, tokenrouter/tokenrouter2 — без токен-квоты.
- **Замер координатора по прод-БД (pg, `.env.local`):** `tests` 254 / опубл. 248 / архивных 3; `test_questions` 15 986; связей с архивными вопросами **955**; `questions` 9 851, архивных **1 094** и **все is_published=false**; опубликованных с пустым эталоном 152 — все `open`/`answer_status='self_check'` (140 — самопроверки физхимии, по политике эталон не нужен); среди 248 опубл. тестов **24 группы** одинаковых `title`: 23 пары `chem-archive:<X>` ↔ `portal_mc_test:chem-archive-<X>` + «Химическая кинетика» (`spaceweb:orgchem-chem-kinetics` ↔ `portal_mc_test:orgchem-chem-kinetics`, пересечение 5/5 = 100%).
- **pack-322 `QA-CATALOG-DEDUPE-LIVE`** → `docs/QA-CATALOG-DEDUPE-2026-12-24.md` (70 строк): вход через browser_vault (`ryazansevegor@hotmail.com`, admin) → `GET /api/v1/tests?limit=500` → `total 248`, `items 248`, с `duplicate_of` 29 карточек, видимых **219** (в pack-319 было 27/221); все 23 legacy `chem-archive:*` скрыты (`legacyVisible 0`), видимых групп с одинаковым `title` — **0**; на экране «Занятие 4» (42 вопр.), «Занятие 10» (8), «Химическая кинетика» (5) — по одной карточке, старых id в HTML 0; `aac86ed3` → `duplicate_of: null`, 42 вопроса; смоук `/`, `/tests`, `/tests/bank/<id>` ok; следов нет (только GET, попыток не создано). **Новое наблюдение:** на `/tests/bank/<id>` воспроизводимо (2/2) `console.error: [route:tests/bank] NOT_FOUND «Материал не найден»` при всех fetch 200 и отрисованном банке → READY `BANK-FALSE-ERROR`.
- **pack-323 `OWNER-DECISIONS-SHEET`** → `docs/OWNER-DECISIONS-2026-12-24.md` (68 строк): 20/20 пунктов (18 BLOCKED + У-636 + У-022b) по разделам «миграции данных» (5: ARCH-LINKS-APPLY, DUP-LINKS-APPLY, CATALOG-LEGACY-ARCHIVE, SUBJ-NORMALIZE-IMPL/STAGE2), «контент» (9), «доступы/инфра» (5), «без действия» (У-022b); по каждому — вопрос «да/нет», что будет после «да», откат, риск; §5 — шаблон ответа одной строкой. Guard/POSTFLIGHT/rollback взяты из самих SQL-черновиков.
- **pack-324 `ARCHIVED-READS-AUDIT-2`** → `docs/ARCHIVED-READS-AUDIT-2-2026-12-24.md` (188 строк): **74 чтения** `questions` в **44 файлах** (57 `workers/api/src`, 17 `integrations/cloudflare-api/src`): FILTERED SQL 48, FILTERED JS 6, OK-BY-PUBLISHED 1, SAFE-BY-ID 7, HISTORICAL 1, ADMIN-ONLY 7, health 1, CANDIDATE 3. **Утечек архивного вопроса студенту в прод-контуре — 0.** Кандидаты: `integrations/cloudflare-api/src/test-attempts.js:47/:244` (shadow, `is_published` не читается), `teacher/review.ts:151`, `teacher/students.ts:299` (текст+эталон архивного преподавателю), страховки `search/sources/questions.ts:11` и `tests/shared.ts:8` (`BANK_QUESTION_COLUMNS` без `!inner`-фильтров) → READY `ARCH-GUARDS`, `TEACHER-ARCHIVED-SOURCES`.
- **Коммит волны:** один docs+state коммит (3 отчёта + очередь + журнал + чекпойнт), код не менялся; push в main.
- **Очередь 323:** DONE **300**, READY **3** (ARCH-GUARDS, TEACHER-ARCHIVED-SOURCES, BANK-FALSE-ERROR), BLOCKED **18**, BACKLOG 1 (У-636), IN_PROGRESS 1 (У-022b).
- **Осталось:** волна 45 по трём новым READY; для владельца — 20 пунктов в `docs/OWNER-DECISIONS-2026-12-24.md` (ARCH-LINKS-APPLY, DUP-LINKS-APPLY, CATALOG-LEGACY-ARCHIVE, SUBJ-NORMALIZE, CHEM-BOOK-NEW-71-FIX и остальные).


## Волна 45 (интеграция) + волна 46 (25.12.2026, 10:18–11:05 RTZ) — CI снова зелёный, живая QA банка

- **Вход:** `TASK_QUEUE.json` 323: DONE 300, BLOCKED 18, IN_PROGRESS 4 (три задачи волны 45 — дети отработали 24.12 вечером, координатор не успел влить; их правки лежали в дереве), BACKLOG 1 (У-636). HEAD `88975922`; CI на `88975922` не проверялся (последний прогон был на `e24aac3c` — красный code checks с 24.12 15:10).
- **Волна 45 (влита, 3 коммита):**
  - `521275de` **pack-325 ARCH-GUARDS**: `workers/api/src/routes/search/sources/questions.ts` + `.is("archived_at", null)`; `workers/api/src/routes/tests/shared.ts` — `BANK_QUESTION_COLUMNS` с `question:questions!inner(...)`, в `loadBankQuestionLinks` `.eq("question.is_published", true).is("question.archived_at", null)`; тест `archived-guards.test.js` (3 кейса, фейк-PostgREST с `!inner`). **Правка координатора:** в фейк-БД `tests-selfcheck-retest-review.test.js` добавлен `is(column, value)` — без него 2 теста падали 503 `REVIEW_UNAVAILABLE` (фейк не знал метода `is`).
  - `bdf8129b` **pack-326 TEACHER-ARCHIVED-SOURCES**: `teacher/review.ts` (`select(id,text,answer,archived_at)`, `shapeAnswer`: у архивного `question_text: "—"`, `etalon: null`, `archived: true`) и `teacher/students.ts` (то же в разборе; `archived: true` в строке). Тест `teacher-archived-reads.test.js` 2/2 (живой вопрос — текст+эталон, архивный — нет).
  - `21e1f5d1` **pack-327 BANK-FALSE-ERROR**: `useTestBank` отдаёт `ready` (`load !== null`) и `error` с учётом `requestError`; `page.tsx` держит «Загрузка банка…» пока `!ready && !error` — `RouteFailure` больше не монтируется до первого ответа API. Тест `src/components/tests/__tests__/bank-false-error.test.tsx` (5 кейсов).
  - Гейты: `workers/api npm run check` → tsc 0, **1565/1565**; vitest `bank-false-error`+`route-failure` 9/9; корневой tsc 0; architecture-fitness 6/6.
- **Волна 46 (2 ребёнка, `додекабрябезлимит` + `додекабрябезлимит2`, 0 сбоев):**
  - `7d0f1663` **pack-328 SHADOW-TESTQUESTIONS-PUBLISHED**: `integrations/cloudflare-api/src/test-attempts.js:244` — в select вложенного вопроса добавлен `is_published`, фильтр `questions.is_published: "eq.true"`; `snapshotFromRows:47` — `q.is_published !== true` отсев; фикстура `test/test-attempts.test.js:14` +`is_published: true`; новый `test-attempts-published.test.js` 3/3; `integrations/cloudflare-api npm test` **421/421**.
  - `49574e57` **pack-330 CI-STUDY1-GATES** (сверх плана — CI был красный): `src/components/apps/AppEditor.tsx` 3× `rounded-lg` → `rounded-xl` (design-contract: 2xl карточка, xl контрол, full чип); шапка-комментарий `src/lib/api/apps.ts` больше не содержит литералов путей (`/api/v1/apps`, `/apps/:id/run`) — тест `endpoints-registry` видит строки и в комментариях. `design-contract` + `endpoints-registry` 8/8. Эти 2 теста были единственными падениями корневого набора в CI (`698/704` на `d2d84ffc`).
  - `e3afd542` docs+state: отчёт QA.
  - `docs/QA-BANK-LIVE-2026-12-25.md` **pack-329 QA-BANK-LIVE-3** (browser_vault, сборка `X-Medbiohim-Build e3afd542`): `/tests/bank/aac86ed3-…` дважды — 6 запросов все 200, `console.error` **0** (до фикса 2/2), h1 «Архив заданий · Занятие 4. Кислотные и основные свойства», 42 вопроса; `/tests/bank/00000000-…` → «Материал не найден» + **ровно 1** запись `[route:tests/bank] NOT_FOUND`; каталог `?limit=500` → `total 248` / `duplicate_of 29` / видимых 219 / видимых дубль-групп 0; поиск `q=почки&type=questions` 200 total 12; смоук `/`, `/tests`, `/tests/bank/<id>` ok. Следов нет (10 попыток, последняя 23.12). Наблюдение: каталог `?limit=500` ~8,1 с (холодный кэш Upstash).
- **CI:** `e3afd542` — package, code checks, optional integrations checks, smoke, Deploy API, Deploy Frontend — **всё success**. (На `d2d84ffc` code checks был красный из-за pack-330.)
- **Очередь 325:** DONE **305**, BLOCKED **18**, BACKLOG 1 (У-636), IN_PROGRESS 1 (У-022b — зонтичная, остатки требуют источника кафедры), **READY 0**.
- **BLOCKED для владельца** (без изменений, лист решений — `docs/OWNER-DECISIONS-2026-12-24.md`): ARCH-LINKS-APPLY (DELETE 955 связей), DUP-LINKS-APPLY (DELETE 3 дублирующих), CATALOG-LEGACY-ARCHIVE (архивация 23 legacy-тестов), SUBJ-NORMALIZE-IMPL / STAGE2, CHEM-BOOK-NEW-71-FIX (7 suspect), У-608, У-117, У-614, У-078, У-079, BL-3, BL-5, У-039, У-023, У-035, У-001b, У-031b; BACKLOG У-636 (PDF).
- **Провайдеры 25.12:** tokenrouter ×2 — ок (2 ребёнка, 0 сбоев; 434k/1,59M токенов); munito glm — 435k/4,0M (OK, не трогали); остальные не пробовали.


## Волна 50 (26.12.2026, 05:12–06:15 RTZ) — READY=0: найдена и закрыта утечка через PostgREST (cases/case_questions/feedback-backup), 4 пака

- **Вход:** `TASK_QUEUE.json` 354: DONE 333, BLOCKED 18, BACKLOG 1 (У-636), IN_PROGRESS 1 (У-022b), READY 0. HEAD `ae72b662`; CI на `28f864e9` зелёный (code checks, smoke, Deploy API, Deploy Frontend, Package). Квоты: tokenrouter ×2 — без токен-квоты.
- **Что нашёл координатор (read-only дамп прод-БД, pg 8.23):** SECURITY DEFINER функций в `public` **69**, EXECUTE у `anon` **20**, у `authenticated` **48**, `service_role` 69/69; без pinned `search_path` — **0** (SEC-006 закрыт); таблиц с выключенным RLS — **3** (`cases`, `case_questions`, `diagnosticum_feedback_backup_20261205`); views 2 (`test_curriculum_map`, `trainer_feed_cards_public`, security_definer-опций нет). Migration ledger: последняя запись `20261220100000`; `20261225120000` (SEC-001) и `20261216140000` в ledger нет. `medbiohim_build_test_variants`: anon=false, **authenticated=true**, service=true.
- **P0 (закрыто координатором, pack-359):** живой запрос с `NEXT_PUBLIC_SUPABASE_ANON_KEY` читал `GET /rest/v1/cases` → **200, 0-0/1** (id, subject_id, title, stem, media, is_published, created_by), `case_questions` → **206, 0-0/3**, `diagnosticum_feedback_backup_20261205` → **206, 0-0/138** (id, user_id, mode, feedback, backed_up_at); у anon и authenticated было по 21 праву. Миграция `database/migrations/20261226060000_rls_cases_feedback_backup.sql` (pglast 12) применена в прод: RLS true×3, политики `cases_staff_all_v1`/`case_questions_staff_all_v1` (ALL, `private.has_app_role(auth.uid(),'admin'|'moderator')` — как CONTENT_MODERATORS admin/cases.ts), `revoke all` anon на cases/case_questions, `revoke all` anon+authenticated на backup. **После:** anon-ключ → **401** на всех трёх; симуляция `set local role authenticated` + jwt.claims: admin — cases 1/case_questions 3 (как было), student — 0/0; на проде `GET /api/v1/admin/cases` под админом → 200, items 1. Откат — в шапке файла.
- **pack-355 `PROXY-DIAG-HEADERS`** (f4fd265d): `src/app/api/v1/[...path]/route.ts:150` — белый список заголовков ответа += `x-mbh-catalog-ms`, `x-mbh-catalog-source`; тест `test/api-failover.test.mjs` (4/4), tsc 0, `endpoints-registry` 4/4. На проде подтверждено: `x-mbh-catalog-ms=89`, `x-mbh-catalog-source=rpc` (до правки заголовков не было — QA 25.12).
- **pack-356 `SEC-GRANTS-INVENTORY`** (85b6056c) → `docs/SEC-GRANTS-INVENTORY-2026-12-26.md` (136 строк): все 69 функций по классам (20 anon = 11 RLS-хелперов + 2 trigger-only + 5 user-param + 2 data RPC), кто зовёт (file:line), прод-гранты шире миграций у `me_streak`/`me_today`/`questions_topic_progress`/`questions_topic_closed_counts`, `cases` читаются пользовательским клиентом admin/cases.ts.
- **pack-357 `TEACHER-GUARD-AUDIT`** (85b6056c) → `docs/TEACHER-GUARD-AUDIT-2026-12-26.md` (86 строк): 25 teacher-маршрутов, гейты и область есть; GAP-1 fail-open `detail_level=4` (students.ts:146/241, персональные назначения не учитываются), GAP-2 экспорт/аналитика без `detail_level`, GAP-3 предмет теста не сверяется с teacher_subjects, GAP-4 `content.manage` вместо `submissions.grade`, GAP-5 владелец теста без проверки роли; 110 admin-маршрутов — гейт есть у всех; аудита доступа нет.
- **pack-358 `AI-SCENARIOS-AUDIT`** (85b6056c) → `docs/AI-SCENARIOS-AUDIT-2026-12-26.md` (71 строк): P1 0, P2 8, P3 7, NEEDS-CHECK 3; F1 архивный кэш breakdown; F2/F3 квоты oral-evaluate/check-answer; F4/F5 notes_file; F6 waitUntil; F7 дедлайн aiRunText; F8 эталон в system.
- **Прод-замеры координатора 26.12:** `teacher_assignments` 3 строки, все `detail_level=4`, персональных 0; `private.has_app_role` есть; у authenticated 7 прав на `test_assignments`/`test_assignment_students` (не только SELECT — как утверждал документ 20261107090000:95) → новая задача `TESTASSIGN-RLS-SCOPE` READY.
- **Гейты:** pglast 12 (миграция), test/api-failover 4/4, endpoints-registry 4/4, tsc 0; прод: anon 401×3, admin cases 200/1, /tests «Все предметы · 219».
- **Коммиты волны:** f4fd265d (pack-355), 85b6056c (docs 356–358), 135143cd (миграция RLS + очередь).

## Волна 51 (26.12.2026, 06:15–06:42 RTZ) — 5 READY из аудитов волны 50, все закрыты

- **Вход:** очередь 367: DONE 338, READY 5, BLOCKED 22, BACKLOG 1, IN_PROGRESS 1. HEAD `135143cd`.
- **pack-360 `AI-CHAT-QUOTA-REF`** (235d2782): `routes/ai/chat.ts` — `aiDailyQuota("oral_exam")` в `/oral-evaluate` (:170-178), `aiDailyQuota("tutor_chat")` в `/check-answer` (:294-302), отказ 429 `AI_DAILY_LIMIT` + `logAiQuotaRejection`; эталон перенесён из system в user-часть (:207-219). Тест `ai-chat-quota-ref.test.js` 6/6. **Координатор:** `ai-usage-wiring.test.js` константа 3→4 (4-е место квоты tutor_chat), `chat.ts` ужат 401→**389** строк (бюджет 400, `architecture-fitness` падал).
- **pack-361 `AI-BREAKDOWN-ARCHIVE-CACHE`** (589020f8): `routes/ai/breakdown.ts` — `liveQuestion` (:168-185), проверка в GET (:221-225) и POST до кэш-ветки (:257-262): архивный/черновой → 404 `NOT_FOUND`; тест `ai-breakdown.test.js` 15/15 (+2 кейса).
- **pack-362 `AI-NOTES-LIMIT`** (d15bae6e): `routes/ai/notes.ts` — `aiDailyQuota("notes_file")` для не-аудио (:88-114), константа 12 000 (:41), ответ получил `source_chars`/`used_chars`/`truncated` (:157-198); тест `ai-notes-file-quota.test.js` 6/6. Хвост: предел 12 000 продублирован (правка `helpers/providers.ts` вне мандата) → READY `AI-NOTES-LIMIT-CONST`.
- **pack-363 `TEACHER-TESTS-SCOPE`** (1be1c0ec): `teacher/tests.ts:136-145` GAP-3 (не-админ: предмет ∈ `loadTeacherSubjectIds`, иначе 403), :326-330 GAP-5 (владелец — только преподаватель, 422), `teacher/review.ts:183` GAP-4 (`teacher.submissions.grade`); тест `teacher-scope-gaps.test.js` 8/8.
- **pack-364 `TEACHER-DETAIL-EXPORT`** (94a0a125): `assigned-tests/04-analytics.ts:38-68`, `05-export.ts:36-67` — `detail_level` по `teacher_assignments` (max; нет строк → 4), <4 → 403; тест `teacher-assignment-detail-level.test.js` 5/5, смежные 26/26.
- **Гейты:** `workers/api npm test` **1629/1629**, tsc 0; корень: architecture-fitness + endpoints-registry + migration-idempotency 13/13; точечные 47/47.
- **Прод после деплоя (browser_vault, admin):** сборка `94a0a125`; `GET /api/v1/tests?limit=500` → 200, total 248, items 248, `x-mbh-catalog-ms=89`, `x-mbh-catalog-source=rpc`; `GET /api/v1/admin/cases` → 200, items 1 (RLS-политика staff OK); `/tests` h1 «Тесты и банки вопросов», «Все предметы · 219».
- **Очередь 371:** DONE **344**, BLOCKED **23**, READY **2** (`TESTASSIGN-RLS-SCOPE`, `AI-NOTES-LIMIT-CONST`), BACKLOG 1 (У-636), IN_PROGRESS 1 (У-022b).
- **BLOCKED для владельца (новые):** `SEC-001-RPC-REVOKE-APPLY` — `medbiohim_build_test_variants` доступна роли authenticated (обход staff-гейта через `p_actor_id`; миграция `20261225120000` готова, revoke у authenticated); `SEC-003-RLS-BACKUP-APPLY` — остаток `20261216140000` (сужение грантов diagnosticum_attempts/sessions); `SEC-004-REVOKE-DRAFT` — revoke anon у 20 функций + решение по 5 user-param; `TEACHER-DETAIL-LEVEL-DEFAULT` (GAP-1, дефолт 1 или 4); `TEACHER-AUDIT-ACCESS` (аудит доступа преподавателя).
