# PREP-ERROR-LINE — на экране отказа подготовки одна строка вместо двух

Волна 37, 23.12.2026. Ветка `main`, репозиторий `medbiohim-main`. pack-301.

## Причина

`src/app/tests/preparation/[id]/page.tsx:38` (до правки) печатал статический
заголовок «Не удалось загрузить вопросы сессии.» **всегда**, а строкой ниже —
`page.error`, который теперь приходит с сервера по-русски (например «Тест состоит
только из вопросов-самопроверок — откройте его в режиме решения»). На экране
отказа получались две строки: техническая + текст сервера (живая QA, pack-299
`docs/QA-SELF-CHECK-LIVE-2026-12-23.md` п. 4c).

Состояние в `usePreparation.ts` не трогалось: `mode` после ошибки старта
намеренно не сбрасывается (pack-300 `docs/SELF-CHECK-UI-MODE-2026-12-23.md`).

## Было → стало

`src/app/tests/preparation/[id]/page.tsx:37-49`:

- было (:38-43): `<div className="font-semibold">Не удалось загрузить вопросы сессии.</div>` + `<div className="mt-1">{page.error || (…подстановка…)}</div>`;
- стало (:38-49):
  - `page.error` непустой → только `<div className="font-semibold">{page.error}</div>` (:39); заголовок и подстановка не рендерятся;
  - `page.error` пустой → прежнее поведение без изменений: заголовок (:42) + подстановка «Сессия создана, но API не вернул список вопросов.» / «Сохранённая позиция вопроса была вне диапазона.» (:43-47).

Классы/токены вне этого блока не менялись, `role="alert"` не добавлялся,
кнопки и `router.push("/tests")` (:51-64) не тронуты.

## Тест

`src/app/tests/preparation/[id]/__tests__/error-line.test.tsx` — `usePreparation`
замокан (плюс `@/lib/api` → `flushPendingAnswers`, панели `Preparation*` —
пустые заглушки, как в образце `src/app/admin/telegram/__tests__/page.test.tsx`),
три кейса:

1. `error: "Тест состоит только из вопросов-самопроверок — откройте его в режиме решения"`, `q: null`, `mode: "control"` → текст ошибки в документе есть, «Не удалось загрузить вопросы сессии.» и подстановки нет;
2. `error: ""`, `q: null` → есть заголовок и «Сессия создана, но API не вернул список вопросов.»;
3. `error: ""`, `questions: [{ id: "q1" }]` → заголовок + «Сохранённая позиция вопроса была вне диапазона.» + кнопка «Открыть вопросы».

Проверка RED: с исходным `page.tsx` (копия из `git show HEAD`) кейс 1 падает
(`AssertionError: expected <div class="font-semibold"></div> to be null`),
1 failed | 2 passed; с правкой — 3 passed. Файл `page.tsx` после проверки
возвращён к исправленной версии (`git diff --stat`: `page.tsx | 18 ++++++++++++------`).

## Прогоны

`npx vitest run "src/app/tests/preparation/[id]"` из корня **не находит тест**:
в `vitest.config.mts` (его трогать нельзя) `include` проекта `dom` ограничен
`src/lib`, `src/hooks`, `src/components`, `src/modules`, `workers/api/vitest`, а
`src/app` там нет (та же судьба у образцового `src/app/admin/telegram/__tests__/page.test.tsx`).
Вывод: `No test files found, exiting with code 1`, дальше печатается список
`include` обоих проектов.

Тест реально прогнан временной конфигурацией вне репозитория
`C:/Users/MISTACEN/AppData/Local/hermes/profiles/medbiochim/cache/scratch/pack-301/vitest.pack301.mts`
(`root` = репозиторий, alias `@`, `setupFiles` репозитория, `@vitejs/plugin-react`,
`include: ["src/app/tests/preparation/**/*.test.tsx"]`, `environment: "jsdom"`):

```
npx vitest run --config "…/scratch/pack-301/vitest.pack301.mts"
 Test Files  1 passed (1)
      Tests  3 passed (3)
```

`npx tsc --noEmit -p tsconfig.json` → `tsc exit=0` (без вывода).

`node --test test/architecture-fitness.test.mjs`:

```
✔ baseline описывает те же лимиты, что и скрипт аудита
✔ размер файлов не превышает бюджет и общий лимит
✔ в бюджете нет исчезнувших файлов
✔ каждый файл маршрутов достижим из workers/api/src/index.ts
✔ в src/modules, src/lib и src/components нет циклов импортов
✔ модули не импортируют src/app и не ходят в чужие модули напрямую
ℹ tests 6  ℹ pass 6  ℹ fail 0
```

`node --test test/controller-budget.test.mjs`:

```
✔ новые контроллеры укладываются в 300 строк, старые не растут
✔ baseline не содержит мёртвых и уже уложившихся контроллеров
✔ budget в baseline совпадает с бюджетом теста
ℹ tests 3  ℹ pass 3  ℹ fail 0
```

`rg -n "Не удалось загрузить вопросы сессии" src`:

```
src\app\tests\preparation\[id]\__tests__\error-line.test.tsx:4:    * заголовок «Не удалось загрузить вопросы сессии.», и живая QA видела две
src\app\tests\preparation\[id]\__tests__\error-line.test.tsx:32: const STATIC_TITLE = "Не удалось загрузить вопросы сессии.";
src\app\tests\preparation\[id]\page.tsx:42:                <div className="font-semibold">Не удалось загрузить вопросы сессии.</div>
```

То есть строка осталась ровно в одном месте исходника — ветка пустого `page.error`.

## Что осталось

1. `src/app/**/__tests__/**/*.test.tsx` не входит в `include` `vitest.config.mts`
   (проект `dom`), поэтому ни новый `error-line.test.tsx`, ни образцовый
   `src/app/admin/telegram/__tests__/page.test.tsx` не запускаются обычным
   `npm run test:unit`. Конфиг вне allowlist — нужна отдельная задача: добавить
   `src/app/**/__tests__/**/*.test.tsx` в `include` проекта `dom` (после этого
   тест пойдёт и от `npx vitest run "src/app/tests/preparation/[id]"`).
2. Шаблонный glob с `[id]` в пути — класс символов для picomatch; при запуске
   по пути каталога это не мешает (фильтр по подстроке), но в `include` такие
   пути писать нельзя — брать `src/app/**` или `src/app/tests/preparation/**`.
3. Живой ре-скрин экрана отказа (режим самопроверок → «Контрольный»/prepare)
   не делался: правка только в разметке, прод не деплоился.

## Файлы

- изменён: `src/app/tests/preparation/[id]/page.tsx:37-49`;
- новый: `src/app/tests/preparation/[id]/__tests__/error-line.test.tsx`;
- новый: `docs/PREP-ERROR-LINE-2026-12-23.md` (этот файл);
- временно (вне репозитория): `cache/scratch/pack-301/vitest.pack301.mts`, `page.new.tsx`, `page.old.tsx`.

Не трогал: `usePreparation.ts`, `useAttemptRunner.ts`, `PreparationModePicker.tsx`,
`PreparationResults.tsx`, `PreparationRunner.tsx`, `workers/**`, `package.json`,
`tsconfig*`, `vitest.config.*`; чужие файлы других детей (pack-302:
`seeds/content/portals/mc-physchem-selfcheck-*.json`, `database/migrations/20261223draft_selfcheck_text_cleanup.sql`;
pack-303: `seeds/content/portals/mc-chem-book-3-12.json`, `docs/CHEM-B277-PLAN.md`).

---

## Применение (координатор, 23.12.2026)

- Тест страницы не запускался штатным `npm run test:unit`: `vitest.config.mts` (проект `dom`) не включал `src/app/**/__tests__`. Координатор добавил узкий glob `src/app/tests/**/__tests__/**/*.test.tsx` в `dom.include` (`vitest.config.mts:53-55`).
- `npx vitest run src/app/tests` → 1 файл / 3 теста passed; `npx tsc --noEmit -p tsconfig.json` → exit 0; `node --test test/architecture-fitness.test.mjs test/portal-content.test.mjs` → 17/17.
