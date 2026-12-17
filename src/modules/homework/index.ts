/**
 * Публичная поверхность модуля «домашние задания».
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  HOMEWORK_MODULE_PARTS,
  getHomeworkModulePart,
  homeworkModuleCoverage,
} from "./skeleton";
export type { HomeworkModulePart, HomeworkModulePartId } from "./skeleton";
