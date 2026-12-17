/**
 * Публичная поверхность модуля «тесты».
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  TESTS_MODULE_PARTS,
  getTestsModulePart,
  testsModuleCoverage,
} from "./skeleton";
export type { TestsModulePart, TestsModulePartId } from "./skeleton";
