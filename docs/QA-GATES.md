# Гейты качества: что запускать и что считается «зелёным»

Живой чек-лист. Числа ниже — снимок 07.12.2026 (`main` @ `1b54ba7e`); при изменении
кода обновляй только числа, набор команд меняется осознанно.

## Один прогон перед коммитом

```bash
# корень репозитория
npm test                       # node --test: контракты, архитектура, контент
npx vitest run                 # компоненты и хуки (jsdom)
npm run typecheck              # tsc --noEmit
npm run lint                   # eslint
npm run build                  # next build

# воркер
cd workers/api
npm run check                  # node --test + tsc (маршруты, RLS, права)
```

## Ожидаемые числа (снимок 07.12.2026)

| Проверка | Ожидается |
|---|---|
| `npm test` | **509 / 509**, fail 0 |
| `npx vitest run` | **261 файл / 2 095 тестов**, fail 0 |
| `workers/api npm run check` | **980 / 980**, fail 0 |
| `npm run typecheck` | 0 ошибок |
| `npm run lint` | 0 ошибок (предупреждения допускаются, их 87) |
| `npm run build` | успешно, `.next/BUILD_ID` на месте |
| архитектура | `node --test test/architecture-fitness.test.mjs` → **6/6** |

## Что проверяет каждый гейт

| Гейт | Смысл |
|---|---|
| `test/architecture-fitness.test.mjs` | бюджеты строк (страница ≤ 200, маршрут ≤ 400, компонент ≤ 600, lib ≤ 600), достижимость маршрутов воркера из `index.ts`, отсутствие циклов импортов, изоляция модулей |
| `workers/api/test/route-guards.test.js` | каждый файл маршрутов упоминает guard (`requireAuth` / capability / rate limit) или в allowlist |
| `test/physiology-*.test.mjs` | банки физиологии: суммы разделов, эталоны, отсутствие дыр и перекрытий |
| `workers/api/test/question-answer-gate.test.js` | эталон не уходит клиенту в открытой попытке |
| `src/**/__tests__` (vitest) | поведение компонентов: гейты доступа, вёрстка, тёмная тема, восстановление состояния |

## Известные флейки (не считать падением)

- `src/components/subjects/__tests__/subject-page-tabs.test.tsx` — под параллельной
  нагрузкой jsdom иногда не находит `region «Аттестации»`; в изоляции всегда зелёный.
  Перед выводами: `npx vitest run src/components/subjects/__tests__/subject-page-tabs.test.tsx`.

## Правило доказательства

- `done` без прогона запрещён: пустая проверка = `blocked`.
- Прод-деплой и миграции — только с отдельным подтверждением; SQL-файл в репозитории
  не доказывает, что миграция применена к БД (см. `docs/PHYSIOLOGY-BANKS-2026-12-06.md`,
  где отдельно указано, что применено, а что нет).
