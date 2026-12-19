/**
 * Серверная модель полномочий MEDBIOHIM (план §10).
 *
 * Три уровня: роль → capability → область действия. Роль `teacher` сама по
 * себе не даёт административных прав: пользователи, роли, группы, членство,
 * глобальный каталог предметов, доступ к модулям и системные настройки —
 * только `admin`. `moderator` не получает Admin автоматически.
 *
 * У-509: единый источник правды — `src/shared/permissions/index.ts`. Роли,
 * capabilities и матрица «роль → capability» здесь не дублируются: модуль
 * импортирует и реэкспортирует клиентский реестр, а сам добавляет только
 * серверные проверки (Hono-контекст, чтение ролей из БД, отказ 403/503).
 * Контракт проверяется тестом test/permissions.test.js.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Context } from "hono";
import type { Env } from "../env";
import type { AuthVariables } from "../middleware/auth";
import { fail, requestId } from "./response";
import { canReceiveSubjects } from "./teacher-target";
import {
  ROLES,
  canUseTeacherWorkspace,
  hasCapability,
  hasRole,
  type Capability,
} from "../../../../src/shared/permissions/index.ts";
export {
  ROLES,
  canManageGroups,
  canManageGlobalCatalog,
  canUseTeacherWorkspace,
  capabilitiesFor,
  hasCapability,
  type Capability,
  type Role,
} from "../../../../src/shared/permissions/index.ts";
export { canReceiveSubjects };

/**
 * Реестр «capability → чем закрыто» (B-266).
 *
 * Здесь собраны capabilities, у которых в маршрутах нет вызова с их именем:
 * ниже отмечено, каким гейтом доступ реально закрыт. Строки-маркеры
 * `// capability: <id> — закрыто <чем>` живут рядом с самим гейтом; этот блок —
 * сводка по всем, включая домены, которые в текущей волне правит другой агент.
 *
 * admin.* — держатель один (admin), поэтому роль admin и есть capability:
 * `requireAdmin` на маршруте эквивалентен проверке admin.users.manage и т.д.
 * Гранулярность «роль × capability» в админке не применяется намеренно.
 */
// capability: admin.users.manage — закрыто requireAdmin (admin — единственный держатель admin.*)
// capability: admin.roles.manage — закрыто requireAdmin
// capability: admin.groups.manage — закрыто requireAdmin
// capability: admin.subjects.manage — закрыто requireAdmin
// capability: admin.modules.manage — закрыто requireAdmin
// capability: admin.settings.manage — закрыто requireAdmin
// capability: admin.audit.view — закрыто requireAdmin
// capability: teacher.tests.publish — закрыто requireTeachingCapability(teacher.tests.publish) в PATCH /teacher/tests/:id при смене is_published (routes/teacher/tests.ts)
// capability: teacher.submissions.grade — закрыто STAFF_ROLES + canReviewSubmission (routes/submissions.ts; маркер в файле не поставлен — файл занят другой задачей)
// capability: workshop.publish — закрыто authorOrStaff/isStaff + гейт модуля (routes/workshop/*; маркер в файле не поставлен — файл занят другой задачей)
// capability: workshop.moderate — закрыто isStaff (routes/workshop/moderation.ts; маркер в файле не поставлен — файл занят другой задачей)
// capability: personal.homework.manage — закрыто членством в группе и created_by (routes/homework/01-create.ts, 04-edit.ts)

type Ctx = Context<{ Bindings: Env; Variables: AuthVariables }>;

/** Разбирает ответ `user_roles(roles(code))` — PostgREST может вернуть объект или массив. */
export function roleCodesFromRows(rows: unknown): string[] {
  const codes = new Set<string>();
  if (!Array.isArray(rows)) return [];
  for (const row of rows) {
    const related = Array.isArray((row as { roles?: unknown })?.roles)
      ? ((row as { roles: unknown[] }).roles)
      : [(row as { roles?: unknown })?.roles];
    for (const role of related) {
      const code = String((role as { code?: unknown })?.code || role || "")
        .trim()
        .toLowerCase();
      if ((ROLES as readonly string[]).includes(code)) codes.add(code);
    }
  }
  return [...codes];
}

export async function callerRoles(db: SupabaseClient, userId: string): Promise<string[]> {
  const { data, error } = await db
    .from("user_roles")
    .select("roles(code)")
    .eq("user_id", userId)
    .limit(25);
  if (error) throw error;
  return roleCodesFromRows(data);
}

/** Администратор платформы: единственная роль с административными capability. */
export function canAdminister(roles: readonly string[]): boolean {
  return hasRole(roles, "admin");
}

/**
 * Проверка области для учебного объекта. Одной роли недостаточно: результат
 * должен принадлежать назначенной области преподавателя.
 */
export function ownsContent(
  roles: readonly string[],
  userId: string,
  createdBy: unknown,
): boolean {
  if (canAdminister(roles)) return true;
  if (!roles.includes("teacher")) return false;
  return Boolean(userId) && String(createdBy || "") === userId;
}

function deny(c: Ctx, status: 403 | 503, code: string, message: string): false {
  const { body } = fail(code, message, status, requestId());
  c.res = c.json(body, status);
  return false;
}

async function resolveRoles(c: Ctx): Promise<string[] | null> {
  try {
    return await callerRoles(c.get("supabase"), c.get("user").id);
  } catch {
    return null;
  }
}

/** Контекстная проверка администратора. Fail-closed: при сбое БД — false. */
export async function isAdmin(c: Ctx): Promise<boolean> {
  const roles = await resolveRoles(c);
  return roles !== null && canAdminister(roles);
}

/** Только администратор. При отказе ответ уже записан в `c.res`. */
export async function requireAdmin(c: Ctx): Promise<boolean> {
  const roles = await resolveRoles(c);
  if (roles === null) {
    return deny(c, 503, "ROLE_CHECK_UNAVAILABLE", "Не удалось проверить права доступа");
  }
  if (canAdminister(roles)) return true;
  return deny(c, 403, "FORBIDDEN", "Требуются права администратора");
}

/** Конкретная capability. При отказе ответ уже записан в `c.res`. */
export async function requireCapability(c: Ctx, capability: Capability): Promise<boolean> {
  const roles = await resolveRoles(c);
  if (roles === null) {
    return deny(c, 503, "ROLE_CHECK_UNAVAILABLE", "Не удалось проверить права доступа");
  }
  if (hasCapability(roles, capability)) return true;
  return deny(c, 403, "FORBIDDEN", "Недостаточно прав для этого действия");
}

/** Администратор или преподаватель с выданной capability. */
export async function requireTeachingCapability(c: Ctx, capability: Capability): Promise<boolean> {
  const roles = await resolveRoles(c);
  if (roles === null) {
    return deny(c, 503, "ROLE_CHECK_UNAVAILABLE", "Не удалось проверить права доступа");
  }
  if (canAdminister(roles)) return true;
  if (canUseTeacherWorkspace(roles) && hasCapability(roles, capability)) return true;
  return deny(c, 403, "FORBIDDEN", "Действие доступно только назначенному преподавателю");
}
