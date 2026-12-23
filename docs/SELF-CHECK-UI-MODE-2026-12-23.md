# SELF-CHECK-UI-MODE-2026-12-23 (pack-300, волна 36)

Причина: живая QA `docs/QA-SELF-CHECK-LIVE-2026-12-23.md` (pack-299) — воркер отдаёт
422 `NO_GRADABLE_QUESTIONS` на `POST /tests/:id/attempts?mode=control|exam`, но через
интерфейс студент этого не получал. Коммитов/деплоя не было, прод-БД не трогал.

## Было → стало

| # | Было | Стало | Файл:строка |
|---|---|---|---|
| 1 | `startExperience` делал `setExperience(next)` и в том же такте звал `begin(...)`, а `begin` читал `experience` из замыкания → в `preparation/start` уходил старый опыт (`"prepare"` на свежей странице), шапка рисовала «КОНТРОЛЬНЫЙ»/«ЭКЗАМЕН» | `begin(..., only?, experienceOverride?)` — опыт старта `startExperienceValue = experienceOverride ?? experience`; им уходят оба `startPreparation` (первый и resume при `SESSION_MODE_CONFLICT`) и сверяется `resumedExperience` | `src/components/test-prep/usePreparation.ts:108-117`, `:129`, `:137`, `:161` |
| 1a | `startExperience(nextExperience, …)` не передавал опыт в `begin` | `begin(startMode, …, only, nextExperience)` | `src/components/test-prep/usePreparation.ts:461-468` |
| 1b | Авто-старт по глубокой ссылке (`?mode=control|exam|solve`) делал `setExperience(next)` и `begin(...)` без явного опыта (работало только потому, что начальное состояние уже совпадало с URL) | Эффект считает `nextExperience`, делает `setExperience(nextExperience)` и передаёт его в `begin(..., undefined, nextExperience)` | `src/components/test-prep/usePreparation.ts:202-241` |
| 2 | `useAttemptRunner` постил `endpoints.tests.attemptStart(testId)` без `mode` → `isStrictMode("")` = false, тест из одних самопроверок создавал попытку и отдавал все вопросы | `POST /tests/<id>/attempts?mode=<control|exam>`; режим — `attemptModeFromSearch(window.location.search)`: `?mode=exam` → `exam`, иначе `control` (страница «Попытка · Контролируемое тестирование» — контроль, признака экзамена в данных назначения нет) | `src/components/test-prep/useAttemptRunner.ts:50-53`, `:88-89` |
| 2a | `GET /tests/<id>` в раннере читался без `mode` → расходился с политикой попытки (в контроле пришли бы вопросы без эталона) | `endpoints.tests.detail(testId, "mode=" + mode)` — тот же `mode` | `src/components/test-prep/useAttemptRunner.ts:109-111` |
| 3 | `planner.js` при пустом `usable` в `control`/`exam` отвечал `422 NO_QUESTIONS` «В тесте нет вопросов с эталоном» | При `strictMode && selected.length > 0` — `422 NO_GRADABLE_QUESTIONS` с текстом воркера «Тест состоит только из вопросов-самопроверок — откройте его в режиме решения» (константы `NO_GRADABLE_QUESTIONS`, `SELF_CHECK_ONLY_MESSAGE`); пустая выборка (`selected.length === 0`) и `prepare`/`solve` — как раньше | `integrations/cloudflare-api/src/planner.js:785-790`, `:1272-1282` |
| 3a | `workers/api/src/routes/preparation.ts` | Не менялся: `respond()` пропускает код `NO_GRADABLE_QUESTIONS` (`^[A-Z0-9_]{1,60}$`) и статус 422 | `workers/api/src/routes/preparation.ts:32-36` |
| 4 | Ссылки на `/tests/attempt/<id>` без параметров: `SubjectAssignments.tsx:76`, `tests/AssignedTests.tsx:160` (файл лежит в `src/components/tests/`, не в `subjects`), `hub/ContinueCard.tsx:69`, `lesson/TopicTestsSection.tsx:30`, `lesson/TopicHeader.tsx:56`, `RetestScreen.tsx:83,173` | Не менялись: `mode` теперь шлёт сам хук `useAttemptRunner`, поэтому guard работает со всех входов; `?mode=exam` можно добавить в ссылку позже, если появится экзаменационное назначение | — (allowlist: только `useAttemptRunner.ts`) |
| 5 | Тест `preparation-self-check.test.js` ждал `NO_QUESTIONS` | Ждёт `NO_GRADABLE_QUESTIONS` + `/самопровер/` для `control` и `exam` (и что сессия не создана); добавлен кейс `prepare`/`solve` — стартуют как раньше | `workers/api/test/preparation-self-check.test.js:259-283` |
| 6 | Не было тестов хуков на режим | Новый файл: `startExperience("control"|"exam")` → 5-й аргумент `startPreparation` = `control`/`exam`; кнопка «Весь банк подряд» не подменяет опыт; глубокая ссылка `?mode=control`; `useAttemptRunner` постит `?mode=control`, `?mode=exam` в ссылке → `exam`, `GET` теста с тем же `mode`, при 422 `NO_GRADABLE_QUESTIONS` — `errorCode` и текст про самопроверку | `src/components/test-prep/__tests__/self-check-ui-mode.test.tsx` |

## Вывод команд (23.12.2026, вечер)

| Команда | Результат |
|---|---|
| `npx vitest run src/components/test-prep/__tests__/self-check-ui-mode.test.tsx …full-pass… …deep-link-picker… …mistakes-only-launch…` | `Test Files 4 passed (4)`, `Tests 18 passed (18)` |
| `npx vitest run src/components/test-prep src/components/subjects` | `Test Files 66 passed (66)`, `Tests 335 passed (335)` |
| `cd workers/api && npm run check` | typecheck ок; `tests 1513`, `pass 1513`, `fail 0` |
| `cd integrations/cloudflare-api && node --test test/*.test.js` | `tests 412`, `pass 412`, `fail 0` |
| `node --test test/architecture-fitness.test.mjs` (из корня) | `tests 6`, `pass 6`, `fail 0` (бюджеты размеров и циклы импортов — ок) |
| `npx tsc --noEmit -p tsconfig.json` | exit 0, без вывода |

## Что осталось

1. **Две строки на экране отказа** (`docs/QA-SELF-CHECK-LIVE-2026-12-23.md`, п. 4c):
   заголовок «Не удалось загрузить вопросы сессии.» — статический текст страницы
   `src/app/tests/preparation/[id]/page.tsx:38`, рядом `page.error` (теперь текст про
   самопроверку). Файл страницы **не в allowlist** этого пака — не трогал; правка на
   одну строку в `page.tsx` (показывать заголовок только когда `page.error` пуст).
   В `usePreparation.ts` убрать его нельзя: состояние `mode` после ошибки старта
   намеренно не сбрасывается (иначе авто-старт из эффекта зациклится).
2. `?mode=exam` в ссылках на `/tests/attempt/<id>` — только если появится признак
   экзаменационного назначения; сейчас все такие ссылки идут как `control`
   (хук читает `?mode=` из URL, так что добавить параметр в ссылку — безопасно).
3. Прод: нужен деплой фронта (`ab80838b`+ этот пак) и воркера (`planner.js` + тест;
   `answer-status.ts` уже на проде с `d78c2b27`).
4. Вне пакета: `GET /tests/:id?mode=control|exam` для теста из одних самопроверок —
   по-прежнему 422 `NO_GRADABLE_QUESTIONS` (закрыто в `e2d5b3cc`, pack-298).

## Чужие файлы

Не изменялись. `src/app/tests/preparation/[id]/page.tsx` (нужен для п. 1 «осталось»)
— вне allowlist. `workers/api/src/index.ts`, `04-attempts.ts`, `03-banks.ts`,
`answer-status.ts`, `06-retest.ts`, `07-review.ts`, `package.json`, `tsconfig*` — не трогал.
