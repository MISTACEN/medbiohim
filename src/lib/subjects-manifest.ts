/**
 * Совместимый путь `@/lib/subjects-manifest` (У-275).
 *
 * Манифест предмета переехал в модуль `subjects`:
 * `src/modules/subjects/manifest.ts` (вкладки, тип практики, смысл «Практики»,
 * экзамен) и `src/modules/subjects/state.ts` (состояние секций, У-279/У-280/У-281).
 * Файл оставлен тонким ре-экспортом, чтобы старые импорты не ломались; новый
 * код импортирует из `@/modules/subjects`.
 *
 * Импорты относительные и с расширением `.ts`: этот путь читает и vitest, и
 * `node --test` (test/models-unit.test.mjs), где alias `@/` не работает.
 */
export * from "../modules/subjects/manifest.ts";
export * from "../modules/subjects/resolve.ts";
export * from "../modules/subjects/state.ts";
