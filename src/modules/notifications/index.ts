/**
 * Публичная поверхность модуля «уведомления».
 *
 * Снаружи (`src/app`, `src/components`) импортируется только этот баррель —
 * правило проверяет `test/module-boundaries.test.mjs`.
 */
export {
  NOTIFICATIONS_MODULE_PARTS,
  getNotificationsModulePart,
  notificationsModuleCoverage,
} from "./skeleton";
export type { NotificationsModulePart, NotificationsModulePartId } from "./skeleton";
