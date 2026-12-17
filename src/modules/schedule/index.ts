/**
 * Публичная поверхность модуля «расписание».
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  SCHEDULE_MODULE_PARTS,
  getScheduleModulePart,
  scheduleModuleCoverage,
} from "./skeleton";
export type { ScheduleModulePart, ScheduleModulePartId } from "./skeleton";
