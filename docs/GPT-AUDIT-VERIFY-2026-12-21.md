# GPT-AUDIT-VERIFY — проверка утверждений ChatGPT-аудита (20.12) по фактам main/прод, 2026-12-21

Пак: pack-194 (волна 20). Read-only. `HEAD = 81fa0923`, репозиторий `medbiohim-main`.
Прод-БД: только SELECT (node + pg). Код не менялся.

## Сводка вердиктов

| # | Утверждение аудита | Факт | Вердикт |
|---|---|---|---|
| 1 | «Deploy Frontend FAILURE на bd626b14 — упал шаг Route smoke» | Run `50596722462` (bd626b14) и `50618786761` (31a043ff) — `failure`, шаг «Route smoke (all mounted API prefixes)»: `/api/v1/profile ✗ 404 defect:not-found`, итог «85 проверено, дефектов: 1». Это тот же дефект, что и на 31a043ff (аудит назвал только bd626b14). c7e3c967 (pack-185) исключил намеренный `/profile` из `extractRoutePrefixes` (`tools/ops/route-smoke.mjs:68-70`). После c7e3c967 новых запусков Deploy Frontend не было (paths-фильтр: `src/**`, `public/**`, `package.json`, workflow — ни один из 4 коммитов после c7e3c967 их не трогал). Локальный прогон фикса против прода: `node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app` → «Итог: 84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути: 19», exit 0. | подтверждено (факт устарел после c7e3c967; ждём первый Deploy Frontend с фиксом) |
| 2 | «В TASK_QUEUE остались BL-3, У-022, У-032 со старыми упоминаниями physics/math» | Все три записи на месте: BL-3 `BLOCKED` (ждёт решения владельца, notes про 108/3 и 180/5), У-022 `DONE` (историческая заметка pack-109: «math/матанализ already 0 пустых; physics 7 тем без источника»), У-032 `DONE` (заметка про блокер RPC и 5 банков курса 1 — блокер реален и уже ведётся как `У-032-BLOCKER` IN_PROGRESS, pack-192). Статусы DONE/актуальны; старых статусов нет. Проблема реальна только в тексте: BL-3 notes не ссылается на SUBJ-NORMALIZE (pack-195) и содержит перевёрнутые относительно `subjects` цифры (draft: Физика 180/5 экзамен, Математика 108/3 зачёт; факт в `public.subjects`: physics 108/3 зачёт, math 180/5 экзамен), У-032 notes не указывает на `У-032-BLOCKER`. | требует дела (правка notes, без кода) |
| 3 | «5 банков курса 1 не стартуют из-за medbiohim_start_test_attempt» | Подтверждено БД: в `pg_proc` `medbiohim_start_test_attempt(uuid,uuid)` есть ветка `subject.course_number <> group.course_number AND NOT EXISTS(active schedule_entry) → 403 INVALID_SUBJECT_CONTEXT`. Банки курса 1: `full:legacy_ticks` (biology c1 s1), `full:legacy_qbs:biology` (c1 s1), `full:legacy_qbs:history` (c1 s2), `full:legacy_qbs:inorganic_chemistry` (c1 s1), `full:legacy_qbs:математический_анализ` (c1 s1) — ровно 5. Активные группы: только курс 2 (МБХ-201, 10 участников) и курс 4 (МБ-301, 0); группы курса 1 нет; активное расписание есть только у МБХ-201 (346 записей, 12 предметов), physics/math в нём отсутствуют. physics/math — курс 2, поэтому стартуют у МБХ-201 по совпадению курса. | подтверждено |
| 4 | «MIGRATE-15 W8: portalContent.ts:354 IN_PROGRESS» | `TASK_QUEUE`: MIGRATE-15-W8 `DONE` (pack-181), MIGRATE-15-GATE `DONE` (pack-180). 31a043ff: `portalContent.ts` больше не читает статику (строка ~354 — комментарий/throw «Тест не найден»), `getJson/fetchContentJson` удалены. `npm run gate:content-static` → exit 0, 22 allowed, `portalContent.ts` среди них нет. | устарело |
| 5 | «3 теста физиологии в работе / subject-page-tabs флейк» | Закрыты: 917f5956 (мок content-collections в двух physiology-тестах), 93fde4b1 (subject-page-tabs waitFor). Прогон: `subject-page-tabs.test.tsx` → 7/7 passed. Два physiology-теста сейчас падают НЕ из-за регресса: `ENOENT … public/content/physiology/krov-endokrin.json` — в рабочем дереве другой процесс (MIGRATE-15-FINAL-MOVE, READY) сделал staged-перенос `public/content/** → seeds/content/**` (в HEAD файл есть: `git show HEAD:public/content/physiology/krov-endokrin.json` отдаёт JSON; в `seeds/content/physiology/` файл лежит). На чистом HEAD тесты зелёные. | устарело (регресса нет; провал — от чужого незакоммиченного переноса) |
| 6 | «У-034d READY, KEY-SHIFT-MCQ READY» | `TASK_QUEUE`: У-034d `IN_PROGRESS` (owner pack-182), KEY-SHIFT-MCQ `READY`. | частично устарело (У-034d уже IN_PROGRESS) |
| 7 | «Физика/Математика — обобщённые категории» | В БД активны `physics` «Физика» (курс 2, сем 3, 108 ч, 3 з.е., зачёт) и `math` «Математика» (курс 2, сем 3, 180 ч, 5 з.е., экзамен) — это реальные строки `subjects`, не только категории; под ними банки `full:legacy_qbs:physics` (119/119), `full:legacy_qbs:math` (27/40), `portal_mc_test:physics-phys-mech` (5), `…-optics` (4), `…:math-math-derivatives-basic` (4), `…-vectors-basic` (5). В `curriculum_master.json` нет строк «Физика»/«Математика» вообще (0 вхождений), зато есть дисциплины: «Механика, электричество» (c1 s1/s2), «Математический анализ» (c1 s1/s2), «Оптика, атомная физика» (c2 s3/s4), «Теория вероятности и математическая статистика» (c2 s3). В `subjects` есть и неактивные дисциплины без slug (Оптика×2, Матан c1 s2, Биофизика×3). Итог: «обобщённые категории» — верно для активных physics/math; в учебном плане — дисциплины; расхождение = BL-3. | подтверждено (BL-3 остаётся) |
| 8 | Прочее по пунктам 1–10 | (а) Аудит назвал только bd626b14, но Deploy Frontend падал с тем же `/profile 404` и на 31a043ff (и ранее: 2059d18a, 26376220, 222c227a). (б) Пункты 4, 5, 6 устарели (см. выше). (в) У-032 notes: блокер уже вынесен в У-032-BLOCKER (pack-192). (г) BL-3: цифры в draft/доке перевёрнуты относительно `subjects` (Физика 108/3 зачёт, Математика 180/5 экзамен; черновик предлагает наоборот) — правку заметок/черновика стоит сделать при решении владельца. (д) На момент проверки в дереве идёт чужой staged-перенос public/content → seeds/content (MIGRATE-15-FINAL-MOVE), из-за него локальные тесты, читающие `public/content/**`, падают — не путать с регрессом. | report |

## Вывод команд

```
$ git rev-parse HEAD
81fa092315e55163463449ea37968c1b9f88295f

$ gh run list --workflow deploy-vercel-frontend.yml --limit 15 --json databaseId,headSha,conclusion,displayTitle
50618786761 31a043ff failure (MIGRATE-15 W8b+GATE)
50596722462 bd626b14 failure (MIGRATE-15 W8)
... после c7e3c967 запусков Deploy Frontend нет (paths: src/**, public/**, package.json, workflow)

$ gh run view 50618786761 --json jobs  (шаги)
Typecheck/Lint/Build/Verify prod/Verify API — success
Route smoke (all mounted API prefixes) — failure
$ gh run view 50618786761 --log-failed | tail
✗ 404 /api/v1/profile defect:not-found
Итог: 85 проверено, дефектов: 1, гейтов авторизации: 62, только подпути: 19

$ node tools/ops/route-smoke.mjs --base=https://medbiohim.vercel.app
Итог: 84 проверено, дефектов: 0, гейтов авторизации: 62, только подпути (501/405 на корне): 19
exit=0

$ git show c7e3c967 -- tools/ops/route-smoke.mjs
+ const INTENTIONAL_404 = new Set(["/profile"]);
+ for (const match of source.matchAll(getRe)) if (match[1] !== "*" && !INTENTIONAL_404.has(match[1])) prefixes.add(match[1]);

$ npm run gate:content-static
gate_exit=0; allowed: 22 (portalContent.ts отсутствует)

$ npx vitest run src/components/subjects/__tests__/subject-page-tabs.test.tsx
Test Files 1 passed (1) | Tests 7 passed (7)

$ npx vitest run src/components/physiology/__tests__/lesson-tests-resolve.test.tsx src/components/physiology/__tests__/practice-flow.test.tsx src/components/subjects/__tests__/subject-page-tabs.test.tsx
Test Files  2 failed | 1 passed (3)
Tests  3 failed | 8 passed (11)
причина: Error: ENOENT … \public\content\physiology\krov-endokrin.json
(файл перенесён в seeds/content чужой staged-правкой; в HEAD public/content/physiology/krov-endokrin.json существует)

БД (SELECT):
subjects: physics — Физика, course 2, sem 3, 108 ч, 3.00, Зачет; math — Математика, course 2, sem 3, 180 ч, 5.00, Экзамен
seed-банки: biology c1, history c1, inorganic_chemistry c1, математический_анализ c1, legacy_ticks (biology) c1, math c2, physics c2
groups active: МБХ-201 (c2, 10), МБ-301 (c4, 0); групп курса 1 нет
schedule active: только МБХ-201 (346 записей, 12 предметов; physics/math отсутствуют)
medbiohim_start_test_attempt: есть гейт course_number<>group.course_number AND NOT EXISTS(schedule_entry) → 403 INVALID_SUBJECT_CONTEXT
subject_gradebook_entries: для physics/math записей нет (BL-3 актуален)
```

## Осталось / рекомендации

- BL-3: владельцу утвердить цифры; в заметках/черновике сверить с `subjects` (physics 108/3 зачёт, math 180/5 экзамен — в draft наоборот) и связать с SUBJ-NORMALIZE (pack-195).
- У-032 notes: добавить ссылку на `У-032-BLOCKER` (pack-192); У-022 — историческая заметка, можно оставить.
- После следующего Deploy Frontend (первого с `src/**`-изменением) убедиться, что шаг Route smoke зелёный (локальный прогон фикса уже 84/0).
- Чужой staged-перенос `public/content → seeds/content` (MIGRATE-15-FINAL-MOVE) ломает локальные тесты, читающие `public/content/**` (physiology); после его завершения тесты нужно перевести на `seeds/content` (или мок) — это зона FINAL-MOVE, не этой проверки.

чужой файл: нет (код не менялся; отчёт — docs/GPT-AUDIT-VERIFY-2026-12-21.md)
