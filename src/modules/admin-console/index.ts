/**
 * Публичная поверхность модуля «admin-console» (У-457 / У-458 / У-459).
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  ADMIN_CONSOLE_MODULE_PARTS,
  adminConsoleCoverage,
  getAdminConsolePart,
} from "./skeleton";
export type { AdminConsolePart, AdminConsolePartId } from "./skeleton";
export {
  ADMIN_NAV_MANIFEST,
  adminNavHrefs,
  adminNavItem,
  duplicateAdminNavHrefs,
} from "./nav-manifest";
export type { AdminNavManifestItem, AdminNavManifestSection } from "./nav-manifest";
export { ADMIN_CONSOLE_WAVE4, adminConsoleWave4Summary } from "./wave4";
export type { Wave4Status, Wave4Step } from "./wave4";
