# GPT-VERIFY волны 21 — перепроверка утверждений ChatGPT-аудита (20.12) по фактам main/прод

Пак: **pack-207** (волна 21, 21.12.2026). Read-only: код не менялся, прод-БД только SELECT.
Проверка 21.12.2026 23:04–23:11 RTZ; `main` в ходе проверки двигался: `c34f3754` → `c4f72070` → `4eb7f6a7` → `3293d4d4` (итог ниже — на `3293d4d4`, рабочее дерево чистое, кроме чужого `?? docs/ADMIN-DESTRUCTIVE-GUARD-REVISION-2026-12-21.md`).

> Примечание о файле. В брифе назван `docs/GPT-AUDIT-VERIFY-2026-12-21.md` — он уже существует (pack-194, волна 20, `c4f72070`) и не перезаписывался. Эта верификация волны 21 — в `docs/GPT-VERIFY-2026-12-21.md`; выводы pack-194 по п. 1–5, 7 совпадают, по п. 6 и по текущему состоянию CI/У-032-BLOCKER факты новее (см. таблицу).

## Сводка вердиктов

| # | Утверждение аудита | Факт (21.12.2026) | Вердикт |
|---|---|---|---|
| 1 | «Deploy Frontend FAILURE на bd626b14 — упал шаг Route smoke» | Run `50596722462` (bd626b14): `failure`, упал шаг «Route smoke (all mounted API prefixes)»: `✗ 404 500ms /api/v1/profile defect:not-found`, «Итог: 85 проверено, дефектов: 1, гейтов авторизации: 62, только подпути: 19». Тот же шаг падал и на `31a043ff` (run `50618786761`), аудит назвал только bd626b14. Починка `c7e3c967` (pack-185): `tools/ops/route-smoke.mjs:68-71` — `INTENTIONAL_404 = new Set(["/profile"])` в `extractRoutePrefixes`. После починки: `c7e3c967`, `81fa0923`, `0489008b`, `d70a2bc0`, `c34f3754` — code checks/smoke `success`; первый Deploy Frontend после фикса — run `50627448329` на `c4f72070`: `success`, «Route smoke» — `success`. Живой прогон: `node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app` → «84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути (501/405 на корне): 19», exit 0. | **подтверждено** (шаг зелёный; факт устарел после `c7e3c967`) |
| 2 | «В TASK_QUEUE остались BL-3, У-022, У-032 со старыми упоминаниями physics/math» | Записи на месте: **BL-3** `BLOCKED` (pack-123) — «ждёт утверждения владельца (108 ч/3 з.е. зачёт, 180 ч/5 з.е. экзамен)»; но в черновике `database/migrations/20261220draft_curriculum_physics_math.sql` и `docs/BL-3-PHYSICS-MATH-HOURS-2026-12-20.md` цифры **перевёрнуты** относительно `public.subjects`: там «Физика 180/5 экзамен, Математика 108/3 зачёт», в БД — `physics` 108 ч/3 з.е./Зачет, `math` 180 ч/5 з.е./Экзамен. **У-022** `DONE` (pack-109): фразы «учебная классификация» в notes нет вообще (в `git log -S "учебн"` по TASK_QUEUE — только «учебному плану» у другой задачи); notes: «math/матанализ already 0 пустых; physics 7 тем без источника» — это факт о контенте, не устарело (смежно с `У-022b` BACKLOG). **У-032** `DONE` (pack-107): статус верный, но notes описывает блокер RPC как активный — он уже снят: `У-032-BLOCKER` `DONE` (pack-192), миграция `20261220draft_fix_start_test_attempt.sql` накатана координатором (`4eb7f6a7`), в `pg_proc` теперь `v_subject.course_number > v_group.course_number` (403 только для дисциплины будущего курса). | **требует дела** (правка текста заметок: BL-3 notes/черновик — цифры; У-032 notes — «блокер снят, У-032-BLOCKER DONE»; У-022 — менять нечего) |
| 3 | «5 банков курса 1 не стартуют из-за medbiohim_start_test_attempt» | На момент проверки (первый SELECT, ~22:47 RTZ) `pg_proc.prosrc` (`medbiohim_start_test_attempt(uuid,uuid)`, SECURITY DEFINER): `IF v_subject.course_number IS NOT NULL AND v_group.course_number IS NOT NULL AND v_subject.course_number <> v_group.course_number AND NOT EXISTS(active schedules/schedule_entries) THEN RETURN 403 INVALID_SUBJECT_CONTEXT «Предмет не относится к курсу выбранной группы»`. Банки курса 1 (ровно 5 из 7 `full:*`): `full:legacy_qbs:biology` (180), `full:legacy_ticks` (246), `full:legacy_qbs:history` (85), `full:legacy_qbs:inorganic_chemistry` (161), `full:legacy_qbs:математический_анализ` (31). Группы: 4 строки, активны только `МБХ-201` (курс 2, 10 активных участников) и `МБ-301` (курс 4, 0); группы курса 1 нет. Расписания: 5 строк, активна 1; живых `schedule_entries` 346 (345 у предметов курса 2, 12 предметов) — среди них нет ни одного предмета курса 1. Банки курса 2 — `full:legacy_qbs:physics` (119) и `full:legacy_qbs:math` (40, 27 опубликовано). **На момент записи отчёта** блокер уже исправлен координатором (`4eb7f6a7`, 22:58 RTZ): повторный SELECT `pg_proc` → `AND v_subject.course_number > v_group.course_number`, комментарий «403 только для дисциплины будущего курса». | **подтверждено** (и тут же — **устарело**: снято `4eb7f6a7`, `У-032-BLOCKER` DONE) |
| 4 | «MIGRATE-15 W8: portalContent.ts:354 IN_PROGRESS» | `TASK_QUEUE`: `MIGRATE-15` `DONE` («Закрыто 31a043ff: гейт exit 0»), `MIGRATE-15-W8` `DONE` (pack-181). `31a043ff`: `src/lib/portalContent.ts` (420 строк) больше не читает статику — строка ~354 теперь комментарий + `throw new Error(\`Тест «${id}» не найден.\`)`. `npm run gate:content-static` → exit 0, 22 строки `allowed:`, блокирующих строк 0; `node scripts/content-static-gate.mjs --self-test` → «self-test OK», exit 0. | **устарело** |
| 5 | «3 теста физиологии в работе / subject-page-tabs флейк» | Закрыты: `917f5956` (физиология: мок отдаёт content-collections), `93fde4b1` (subject-page-tabs: `waitFor disabled`). Точечный прогон на `3293d4d4`: `Test Files 2 failed | 1 passed (3)`, `Tests 3 failed | 8 passed (11)`; `subject-page-tabs` — passed (7/7); два физиологических файла падают с `ENOENT … public/content/physiology/krov-endokrin.json`. Причина — не старый дефект и не код тестов: `c4f72070` (pack-194) включил чужой staged-перенос `public/content/** → seeds/content/**` (615 переименований, `public/content` в HEAD больше нет), а `src/components/physiology/__tests__/lesson-tests-resolve.test.tsx:15` и `practice-flow.test.tsx:15` по-прежнему читают `path.resolve(process.cwd(), "public", "content", "physiology")`. На `c34f3754` (до переноса) CI code checks — `success` (run `50624372840`). | **устарело** (старые тесты закрыты; сейчас на main новый регресс от переноса `c4f72070` — см. «Осталось») |
| 6 | «У-034d READY, KEY-SHIFT-MCQ READY» | `TASK_QUEUE` на `3293d4d4`: **У-034d** `DONE`, owner pack-182, notes «30 разборов (3.8, 3.12); SQL batch4 (54 ключа) применён… JSON 110 expl»; коммит `8f8fe887` (22:08 RTZ); в `data/chemistry/part1-collection-2026-11.json` — 110 объектов с непустым `explanation`. **KEY-SHIFT-MCQ** `READY` (owner null) — подтверждено. (В брифе п. 6 сказано «У-034d уже IN_PROGRESS» — и это тоже устарело: задача уже DONE.) | **устарело** (У-034d DONE; KEY-SHIFT-MCQ READY — ок) |
| 7 | «Физика/Математика — обобщённые категории» | `public.subjects`: `physics` «Физика» (курс 2, сем 3, Зачет, 108 ч, 3.00 з.е., active), `math` «Математика» (курс 2, сем 3, Экзамен, 180 ч, 5.00 з.е., active), `математический_анализ` «Математический анализ» (курс 1, сем 1, Зачет, 108 ч, 3.00, active), `probability` «Теория вероятности и математическая статистика» (курс 2, сем 3, Экзамен, 180 ч, 5.00, active), `chemistry_organic_physical` «Органическая и физическая химия» (курс 2, сем 3, Зачет, 108 ч, 3.00, active). Неактивные дисциплины без slug: «Механика, электричество» (к1 с1 108/3 Зачет; к1 с2 144/4 Экзамен), «Оптика, атомная физика» (к2 с3 и с4, 108/3 Зачет), «Математический анализ» (к1 с2, 144/4 Экзамен), «Общая и медицинская биофизика» (к3/к4). Банки: на `physics` — `full:legacy_qbs:physics` 119, `portal_mc_test:physics-phys-mech` 5, `…-optics` 4; на `math` — `full:legacy_qbs:math` 40, `…:math-math-derivatives-basic` 4, `…-vectors-basic` 5; на `probability` — `mbh-probability-elements-theory-20261105` 27. `backend/data/curriculum_master.json`: 0 вхождений «Физика» и «Математика»; есть «Механика, электричество» ×2, «Оптика, атомная физика» ×2, «Математический анализ» ×2, «Теория вероятности» ×1. `subject_gradebook_entries` (77 строк): для physics/math строк нет, для математического_анализа (108/3 Зачет) и probability (180/5 Экзамен) есть. | **подтверждено** (BL-3 реален: в плане — дисциплины, активные physics/math — «контейнеры»; в черновике BL-3 цифры перевёрнуты — см. п. 2) |
| 8 | Прочее по пунктам 1–10 | (а) Аудит назвал только `bd626b14`, но тем же `/profile 404` падал и `31a043ff` (run `50618786761`). Прежние падения Deploy Frontend (`2059d18a`, `26376220`, `222c227a`) — на другом шаге: «Verify production serves this commit», не Route smoke. (б) П. 4, 5, 6 устарели (выше). (в) У-032 notes: блокер уже снят (`У-032-BLOCKER` DONE, `4eb7f6a7`). (г) BL-3: цифры черновика/доки перевёрнуты относительно `subjects` — править при решении владельца. (д) В ходе проверки `c4f72070` внёс перенос `public/content → seeds/content` без правки путей в тестах/тулах: CI на main красный (root test suite и workers/api). Это не относится к утверждениям аудита, но это текущее состояние main. | **report** |

## Вывод команд (сокращённо)

```
$ git rev-parse --short HEAD
3293d4d4   (в ходе проверки: c34f3754 → c4f72070 → 4eb7f6a7 → 3293d4d4)

$ gh run list (фильтр failure, Deploy MEDBIOHIM Frontend)
50618786761 2026-12-20T11:24:00Z failure 31a043ff
50596722462 2026-12-20T07:30:29Z failure bd626b14

$ gh run view 50596722462 --log | grep -E "route-smoke|Итог"
✗ 404   500ms  /api/v1/profile             defect:not-found
Итог: 85 проверено, дефектов: 1, гейтов авторизации: 62, только подпути (501/405 на корне): 19

$ gh run view 50587516966/50583773404/50579585110 --json jobs  (2059d18a / 26376220 / 222c227a)
failed_steps = Verify production serves this commit  (не Route smoke)

$ gh run view <Deploy Frontend на c4f72070> (run 50627448329) --json jobs
conclusion=success: Typecheck, Build Next.js application, Verify production serves this commit, Route smoke (all mounted API prefixes) — success

$ node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app
Итог: 84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути (501/405 на корне): 19   (exit 0)

$ npm run gate:content-static   → exit 0, allowed_lines=22, blocking_lines=0
$ node scripts/content-static-gate.mjs --self-test → «self-test OK: allowlist пропускает только разрешённые пути/строки, новые находки блокируются» (exit 0)

$ npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx \
    src/components/physiology/__tests__/practice-flow.test.tsx \
    src/components/subjects/__tests__/subject-page-tabs.test.tsx
Test Files  2 failed | 1 passed (3)
     Tests  3 failed | 8 passed (11)
Error: ENOENT: no such file or directory, open '…\medbiohim-main\public\content\physiology\krov-endokrin.json'
  (файлы в HEAD — seeds/content/physiology/krov-endokrin.json; перенос c4f72070: 615 R, public/content удалён;
   тест-файлы c4f72070 не менял: git show --name-only c4f72070 | grep physiology/__tests__ → пусто)

$ gh run list (последние)
2026-12-20T12:59:24Z 3293d4d4 MEDBIOHIM code checks failure
2026-12-20T12:59:24Z 3293d4d4 MEDBIOHIM smoke success
2026-12-20T12:58:00Z 4eb7f6a7 Deploy MEDBIOHIM API to Cloudflare failure (шаг «Run tests»)
2026-12-20T12:50:50Z c4f72070 Deploy MEDBIOHIM Frontend success
2026-12-20T12:20:45Z c34f3754 MEDBIOHIM code checks success

$ gh run view 50628280206 --log-failed (code checks на 3293d4d4)
not ok 21 - workers-api test/ai-rag-live-corpus.test.js — ENOENT …/public/content/lectures/physiology/
not ok 79/81/82/83/84 — ENOENT …/public/content/portals/… (mc-chem-book-3-10.json, mc-index.json)
not ok 32 - test/histology-content.test.mjs — ENOENT …/public/content/histology/index.json
not ok 214/215 — ENOENT …/public/content/lectures

$ pg_proc medbiohim_start_test_attempt: первый SELECT (22:47) — условие
  «IF v_subject.course_number <> v_group.course_number AND NOT EXISTS(active schedules/schedule_entries) THEN 403 INVALID_SUBJECT_CONTEXT»
  повторный SELECT (23:04) — «AND v_subject.course_number > v_group.course_number» (4eb7f6a7, У-032-BLOCKER DONE)

$ SELECT tests source_key/subject course:
full:legacy_qbs:biology biology c1 180 | full:legacy_ticks biology c1 246 | full:legacy_qbs:history history c1 85 |
full:legacy_qbs:inorganic_chemistry inorganic_chemistry c1 161 | full:legacy_qbs:математический_анализ c1 31 |
full:legacy_qbs:math math c2 40 | full:legacy_qbs:physics physics c2 119
SELECT groups: МБХ-201 c2 (10 активных участников), МБ-301 c4 (0), 67 (inactive), ре (inactive)
SELECT schedules/schedule_entries: schedules 5 (active 1), entries 349, живых 346 — все у предметов курса 2 (12 предметов, 345)

$ python3 backend/data/curriculum_master.json: «Физика» 0, «Математика» 0, «Механика, электричество» 2,
  «Оптика, атомная физика» 2, «Математический анализ» 2, «Теория вероятности» 1
```

## Осталось

1. **Красный CI на main из-за переноса `c4f72070`** (не мой пак): `public/content/**` удалён → `seeds/content/**`, а читатели путей не обновлены. Падают: root `npm test` (портальные банки `public/content/portals/*`, `histology/index.json`, `lectures`), `workers/api` `test/ai-rag-live-corpus.test.js`, `Deploy MEDBIOHIM API to Cloudflare` (шаг «Run tests»), плюс `src/components/physiology/__tests__/{lesson-tests-resolve,practice-flow}.test.tsx` (`CONTENT = public/content/physiology`). Нужен пак: заменить пути `public/content` → `seeds/content` в тестах/тулах/генераторах (или `git mv`-совместимый слой), затем перезапуск CI. До этого утверждение «шаги зелёные» верно для Deploy Frontend, но не для code checks.
2. **TASK_QUEUE (тексты, без кода):** BL-3 notes/черновик/дока — привести цифры к `subjects` (Физика 108 ч/3 з.е./Зачет, Математика 180 ч/5 з.е./Экзамен) и сослаться на `docs/SUBJECT-NORMALIZATION-PLAN-2026-12-21.md` (`SUBJ-NORMALIZE-IMPL` READY, `CURR-01` READY); У-032 notes — добавить «блокер снят: У-032-BLOCKER DONE, 4eb7f6a7»; У-022 — менять нечего.
3. **BL-3** — решение владельца (часы/з.е., нормализация) — вне этого пака; черновик `docs/BL-3-…` и `database/migrations/20261220draft_curriculum_physics_math.sql` ждут правки перед применением.

## Чужой файл

- `workers/api/src/index.ts` — не менялся (новых маршрутов нет).
- `package.json` — не менялся.
- Вне моего пака (не трогал): `docs/ADMIN-DESTRUCTIVE-GUARD-REVISION-2026-12-21.md` (untracked, чужой); перенос `public/content → seeds/content` (pack-194/`c4f72070`, `MIGRATE-15-FINAL-MOVE`, wave21/pack-202) — источник красного CI; RPC `medbiohim_start_test_attempt` (`4eb7f6a7`, координатор).
