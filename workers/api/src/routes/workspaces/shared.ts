/**
 * Общие константы и проверки рабочих пространств (workspaces).
 * Вынесено из `routes/workspaces.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { fail } from "../../lib/response";
import { callerRoles, canAdminister } from "../../lib/permissions";

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
export const KINDS = new Set(["personal", "subject", "group"]);
export const ITEM_TYPES = new Set(["note", "card", "file", "link", "question", "lecture"]);
export const WORKSPACE_FIELDS = "id,owner_id,kind,title,subject_id,plan_position_id,group_id,settings,created_at,updated_at";
export const ITEM_FIELDS = "id,workspace_id,item_type,item_id,text,sort_order,created_at,updated_at";
export const TITLE_MAX = 120;
export const TEXT_MAX = 2000;
export const SETTINGS_MAX = 8000;
export const SORT_ORDER_MAX = 100000;
export const URL_RE = /^https?:\/\/\S+$/i;

export function error(c: any, rid: string, status: number, code: string, message: string, details?: unknown) {
  const { body, status: responseStatus } = fail(code, message, status, rid, details as any);
  return c.json(body, responseStatus as any);
}

export function isUniqueViolation(e: unknown): boolean {
  return String((e as { code?: unknown })?.code || "") === "23505";
}

export function readJson(input: unknown): Record<string, unknown> | null {
  return input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
}

/** UUID или null; undefined/пустая строка → null; мусор → ok:false. */
export function readUuid(value: unknown): { ok: boolean; value: string | null } {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  const text = String(value);
  return UUID.test(text) ? { ok: true, value: text } : { ok: false, value: null };
}

export function readSettings(value: unknown): { ok: boolean; value: Record<string, unknown> } {
  if (value === undefined) return { ok: true, value: {} };
  const obj = readJson(value);
  if (!obj) return { ok: false, value: {} };
  try {
    if (JSON.stringify(obj).length > SETTINGS_MAX) return { ok: false, value: {} };
  } catch {
    return { ok: false, value: {} };
  }
  return { ok: true, value: obj };
}

/** Инварианты kind ↔ привязки — те же, что в CHECK workspaces_kind_target_chk. */
export function targetsValid(
  kind: string,
  subjectId: string | null,
  planPositionId: string | null,
  groupId: string | null,
): boolean {
  if (kind === "personal") return !subjectId && !planPositionId && !groupId;
  if (kind === "subject") return Boolean(subjectId || planPositionId) && !groupId;
  if (kind === "group") return Boolean(groupId) && !subjectId && !planPositionId;
  return false;
}

export async function isStaffUser(db: any, userId: string): Promise<boolean> {
  try {
    const roles = await callerRoles(db, userId);
    return canAdminister(roles) || roles.includes("teacher");
  } catch {
    // Fail-closed: сбой чтения ролей не даёт прав staff.
    return false;
  }
}

export async function isGroupMember(db: any, userId: string, groupId: string): Promise<boolean> {
  const { data, error: readError } = await db
    .from("group_memberships")
    .select("group_id")
    .eq("user_id", userId)
    .eq("group_id", groupId)
    .eq("is_active", true)
    .maybeSingle();
  if (readError) throw readError;
  return Boolean(data);
}

export async function canView(db: any, ws: any, userId: string): Promise<boolean> {
  if (ws.owner_id === userId) return true;
  if (await isStaffUser(db, userId)) return true;
  if (ws.kind === "group" && ws.group_id) return isGroupMember(db, userId, String(ws.group_id));
  return false;
}

export async function canEdit(db: any, ws: any, userId: string): Promise<boolean> {
  if (ws.owner_id === userId) return true;
  return isStaffUser(db, userId);
}

export async function loadWorkspace(db: any, id: string): Promise<any | null> {
  const { data, error: readError } = await db
    .from("workspaces")
    .select(WORKSPACE_FIELDS)
    .eq("id", id)
    .maybeSingle();
  if (readError) throw readError;
  return data ?? null;
}

/**
 * Загружает пространство и проверяет доступ.
 * Возвращает { workspace } либо готовый ответ (404 невидимое / 403 нет права записи).
 */
export async function guardWorkspace(
  c: any,
  rid: string,
  id: string,
  mode: "view" | "edit",
): Promise<{ workspace?: any; response?: Response }> {
  if (!UUID.test(id)) {
    return { response: error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор пространства") };
  }
  const db = c.get("supabase") as any;
  const user = c.get("user");
  const workspace = await loadWorkspace(db, id);
  if (!workspace) {
    return { response: error(c, rid, 404, "NOT_FOUND", "Пространство не найдено") };
  }
  if (!(await canView(db, workspace, user.id))) {
    // Не раскрываем существование чужого личного/учебного пространства.
    return { response: error(c, rid, 404, "NOT_FOUND", "Пространство не найдено") };
  }
  if (mode === "edit" && !(await canEdit(db, workspace, user.id))) {
    return { response: error(c, rid, 403, "FORBIDDEN", "Изменять пространство может только владелец или преподаватель") };
  }
  return { workspace };
}
