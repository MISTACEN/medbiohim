/**
 * Публичная поверхность модуля «админка» (У-454).
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export { ADMIN_MODULE_PARTS, adminModuleCoverage, getAdminModulePart } from "./skeleton";
export type { AdminModulePart, AdminModulePartId } from "./skeleton";
