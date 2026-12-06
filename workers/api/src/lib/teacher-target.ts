/**
 * Кому можно выдать набор предметов кабинета преподавателя (B-265).
 *
 * Модуль намеренно без зависимостей: правило «teacher или admin» используется и
 * серверной моделью прав (`canUseTeacherWorkspace` в lib/permissions.ts), и
 * проверкой цели в PUT /teacher/subjects. Один список ролей на оба места, чтобы
 * они не разъехались.
 */
export const SUBJECT_TARGET_ROLES = ["teacher", "admin"] as const;

export function canReceiveSubjects(roles: readonly unknown[]): boolean {
  if (!Array.isArray(roles)) return false;
  return roles.some((role) =>
    (SUBJECT_TARGET_ROLES as readonly string[]).includes(String(role || "").trim().toLowerCase()),
  );
}
