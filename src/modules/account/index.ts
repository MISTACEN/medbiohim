/**
 * Публичная поверхность модуля «account» (У-510).
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export { ACCOUNT_MODULE_PARTS, accountModuleCoverage, getAccountModulePart } from "./skeleton";
export type { AccountModulePart, AccountModulePartId } from "./skeleton";
