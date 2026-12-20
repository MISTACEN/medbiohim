/**
 * OS-CAT-07 / OS-PERSONAL-SPACE — рабочие пространства (workspaces).
 *
 * Каркас маршрута (черновик): CRUD пространств + элементы-ссылки.
 * Схема и RLS — database/migrations/20261221draft_workspaces.sql (черновик,
 * НЕ применён к прод-БД). Проект — docs/WORKSPACES-DESIGN-2026-12-21.md.
 * Маршрут НЕ зарегистрирован в src/index.ts: строку регистрации добавляет
 * координатор (см. отчёт пака).
 *
 * Права (зеркалят RLS, SQL §4):
 *  - чтение: владелец, staff (роли admin/teacher), активный участник группы
 *    для kind='group';
 *  - запись (правка/удаление/состав): владелец или staff;
 *  - чужие/невидимые пространства отдаём 404 (не раскрываем существование),
 *    видимые, но не свои (участник группы) при попытке записи — 403.
 *
 * Объекты не копируются (§9.2 Тома V): workspace_items хранит только
 * (item_type, item_id) или URL; заметки, карточки, файлы, вопросы и лекции
 * остаются в своих таблицах (notes, srs_cards, files, questions, site_content).
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { callerRoles, canAdminister } from "../lib/permissions";

const workspaces = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const KINDS = new Set(["personal", "subject", "group"]);
const ITEM_TYPES = new Set(["note", "card", "file", "link", "question", "lecture"]);
const WORKSPACE_FIELDS = "id,owner_id,kind,title,subject_id,plan_position_id,group_id,settings,created_at,updated_at";
const ITEM_FIELDS = "id,workspace_id,item_type,item_id,text,sort_order,created_at,updated_at";
const TITLE_MAX = 120;
const TEXT_MAX = 2000;
const SETTINGS_MAX = 8000;
const SORT_ORDER_MAX = 100000;
const URL_RE = /^https?:\/\/\S+$/i;

function error(c: any, rid: string, status: number, code: string, message: string, details?: unknown) {
  const { body, status: responseStatus } = fail(code, message, status, rid, details as any);
  return c.json(body, responseStatus as any);
}

function isUniqueViolation(e: unknown): boolean {
  return String((e as { code?: unknown })?.code || "") === "23505";
}

function readJson(input: unknown): Record<string, unknown> | null {
  return input && typeof input === "object" && !Array.isArray(input) ? (input as Record<string, unknown>) : null;
}

/** UUID или null; undefined/пустая строка → null; мусор → ok:false. */
function readUuid(value: unknown): { ok: boolean; value: string | null } {
  if (value === undefined || value === null || value === "") return { ok: true, value: null };
  const text = String(value);
  return UUID.test(text) ? { ok: true, value: text } : { ok: false, value: null };
}

function readSettings(value: unknown): { ok: boolean; value: Record<string, unknown> } {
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
function targetsValid(kind: string, subjectId: string | null, planPositionId: string | null, groupId: string | null): boolean {
  if (kind === "personal") return !subjectId && !planPositionId && !groupId;
  if (kind === "subject") return Boolean(subjectId || planPositionId) && !groupId;
  if (kind === "group") return Boolean(groupId) && !subjectId && !planPositionId;
  return false;
}

async function isStaffUser(db: any, userId: string): Promise<boolean> {
  try {
    const roles = await callerRoles(db, userId);
    return canAdminister(roles) || roles.includes("teacher");
  } catch {
    // Fail-closed: сбой чтения ролей не даёт прав staff.
    return false;
  }
}

async function isGroupMember(db: any, userId: string, groupId: string): Promise<boolean> {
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

async function canView(db: any, ws: any, userId: string): Promise<boolean> {
  if (ws.owner_id === userId) return true;
  if (await isStaffUser(db, userId)) return true;
  if (ws.kind === "group" && ws.group_id) return isGroupMember(db, userId, String(ws.group_id));
  return false;
}

async function canEdit(db: any, ws: any, userId: string): Promise<boolean> {
  if (ws.owner_id === userId) return true;
  return isStaffUser(db, userId);
}

async function loadWorkspace(db: any, id: string): Promise<any | null> {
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
async function guardWorkspace(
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

/** Пространства пользователя: свои + групповые своих активных групп. */
workspaces.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  try {
    const { data: memberships, error: membershipError } = await db
      .from("group_memberships")
      .select("group_id")
      .eq("user_id", user.id)
      .eq("is_active", true)
      .limit(200);
    if (membershipError) throw membershipError;
    const groupIds = Array.from(
      new Set((memberships || []).map((row: any) => String(row.group_id || "")).filter(Boolean)),
    );

    const { data: ownRows, error: ownError } = await db
      .from("workspaces")
      .select(WORKSPACE_FIELDS)
      .eq("owner_id", user.id)
      .order("created_at", { ascending: false })
      .limit(200);
    if (ownError) throw ownError;

    let groupRows: any[] = [];
    if (groupIds.length) {
      const { data, error: groupError } = await db
        .from("workspaces")
        .select(WORKSPACE_FIELDS)
        .eq("kind", "group")
        .in("group_id", groupIds)
        .order("created_at", { ascending: false })
        .limit(200);
      if (groupError) throw groupError;
      groupRows = data || [];
    }

    const byId = new Map<string, any>();
    for (const row of [...(ownRows || []), ...groupRows]) {
      if (row?.id && !byId.has(String(row.id))) byId.set(String(row.id), row);
    }
    return c.json(ok({ items: Array.from(byId.values()) }, rid));
  } catch (dbError) {
    console.error("[workspaces:list]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Пространства временно недоступны");
  }
});

workspaces.post("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase") as any;
  const user = c.get("user");
  let payload: any = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const input = readJson(payload);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");

  const kind = String(input.kind ?? "").trim();
  if (!KINDS.has(kind)) {
    return error(c, rid, 422, "VALIDATION_ERROR", "kind должен быть personal, subject или group");
  }
  const title = String(input.title ?? "").trim();
  if (!title || title.length > TITLE_MAX) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Название обязательно и не длиннее 120 символов");
  }
  const subject = readUuid(input.subject_id);
  const position = readUuid(input.plan_position_id);
  const group = readUuid(input.group_id);
  if (!subject.ok || !position.ok || !group.ok) {
    return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор привязки");
  }
  if (!targetsValid(kind, subject.value, position.value, group.value)) {
    return error(
      c,
      rid,
      422,
      "VALIDATION_ERROR",
      "personal — без привязок; subject — нужен subject_id или plan_position_id; group — нужен group_id",
    );
  }
  const settings = readSettings(input.settings);
  if (!settings.ok) return error(c, rid, 422, "VALIDATION_ERROR", "settings должен быть jsonb-объектом до 8000 символов");

  try {
    if (kind === "group") {
      const member = await isGroupMember(db, user.id, group.value!);
      const staff = member ? false : await isStaffUser(db, user.id);
      if (!member && !staff) {
        return error(c, rid, 403, "FORBIDDEN", "Создать пространство группы может её участник или преподаватель");
      }
    }
    const { data, error: insertError } = await db
      .from("workspaces")
      .insert({
        owner_id: user.id,
        kind,
        title,
        subject_id: subject.value,
        plan_position_id: position.value,
        group_id: group.value,
        settings: settings.value,
      })
      .select(WORKSPACE_FIELDS)
      .single();
    if (isUniqueViolation(insertError)) {
      return error(c, rid, 409, "CONFLICT", "Такое пространство уже существует");
    }
    if (insertError) throw insertError;
    return c.json(ok({ workspace: data }, rid), 201);
  } catch (dbError) {
    console.error("[workspaces:create]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось создать пространство");
  }
});

workspaces.get("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  try {
    const guard = await guardWorkspace(c, rid, id, "view");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;
    const { data, error: itemsError } = await db
      .from("workspace_items")
      .select(ITEM_FIELDS)
      .eq("workspace_id", id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(500);
    if (itemsError) throw itemsError;
    return c.json(ok({ workspace: guard.workspace, items: data || [] }, rid));
  } catch (dbError) {
    console.error("[workspaces:get]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить пространство");
  }
});

workspaces.patch("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  let payload: any = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const input = readJson(payload);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");
  try {
    const guard = await guardWorkspace(c, rid, id, "edit");
    if (guard.response) return guard.response;
    const ws = guard.workspace;

    const patch: Record<string, unknown> = {};
    if (input.title !== undefined) {
      const title = String(input.title ?? "").trim();
      if (!title || title.length > TITLE_MAX) {
        return error(c, rid, 422, "VALIDATION_ERROR", "Название обязательно и не длиннее 120 символов");
      }
      patch.title = title;
    }
    if (input.settings !== undefined) {
      const settings = readSettings(input.settings);
      if (!settings.ok) return error(c, rid, 422, "VALIDATION_ERROR", "settings должен быть jsonb-объектом до 8000 символов");
      patch.settings = settings.value;
    }
    if (input.subject_id !== undefined) {
      const subject = readUuid(input.subject_id);
      if (!subject.ok) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
      patch.subject_id = subject.value;
    }
    if (input.plan_position_id !== undefined) {
      const position = readUuid(input.plan_position_id);
      if (!position.ok) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный plan_position_id");
      patch.plan_position_id = position.value;
    }
    if (!Object.keys(patch).length) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Нечего обновлять");
    }
    const nextSubject = patch.subject_id !== undefined ? (patch.subject_id as string | null) : ws.subject_id;
    const nextPosition = patch.plan_position_id !== undefined ? (patch.plan_position_id as string | null) : ws.plan_position_id;
    if (!targetsValid(String(ws.kind), nextSubject, nextPosition, ws.group_id ?? null)) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Привязка не соответствует типу пространства");
    }

    const db = c.get("supabase") as any;
    patch.updated_at = new Date().toISOString();
    const { data, error: updateError } = await db
      .from("workspaces")
      .update(patch)
      .eq("id", id)
      .select(WORKSPACE_FIELDS)
      .maybeSingle();
    if (isUniqueViolation(updateError)) {
      return error(c, rid, 409, "CONFLICT", "Такое пространство уже существует");
    }
    if (updateError) throw updateError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Пространство не найдено");
    return c.json(ok({ workspace: data }, rid));
  } catch (dbError) {
    console.error("[workspaces:update]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить пространство");
  }
});

workspaces.delete("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  try {
    const guard = await guardWorkspace(c, rid, id, "edit");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;
    const { data, error: deleteError } = await db
      .from("workspaces")
      .delete()
      .eq("id", id)
      .select("id")
      .maybeSingle();
    if (deleteError) throw deleteError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Пространство не найдено");
    return c.json(ok({ deleted: true, id }, rid));
  } catch (dbError) {
    console.error("[workspaces:delete]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить пространство");
  }
});

workspaces.get("/:id/items", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  try {
    const guard = await guardWorkspace(c, rid, id, "view");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;
    const { data, error: itemsError } = await db
      .from("workspace_items")
      .select(ITEM_FIELDS)
      .eq("workspace_id", id)
      .order("sort_order", { ascending: true })
      .order("created_at", { ascending: true })
      .limit(500);
    if (itemsError) throw itemsError;
    return c.json(ok({ items: data || [] }, rid));
  } catch (dbError) {
    console.error("[workspaces:items]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить элементы пространства");
  }
});

workspaces.post("/:id/items", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  let payload: any = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const input = readJson(payload);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");

  const itemType = String(input.item_type ?? "").trim();
  if (!ITEM_TYPES.has(itemType)) {
    return error(c, rid, 422, "VALIDATION_ERROR", "item_type: note, card, file, link, question или lecture");
  }
  let textValue: string | null = null;
  if (input.text !== undefined && input.text !== null) {
    if (typeof input.text !== "string") return error(c, rid, 422, "VALIDATION_ERROR", "text должен быть строкой");
    const trimmed = input.text.trim();
    if (trimmed) textValue = trimmed;
  }
  let itemId: string | null = null;
  if (itemType === "link") {
    if (input.item_id !== undefined && input.item_id !== null && input.item_id !== "") {
      return error(c, rid, 422, "VALIDATION_ERROR", "У ссылки не бывает item_id");
    }
    if (!textValue || textValue.length > TEXT_MAX || !URL_RE.test(textValue)) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Для ссылки нужен http(s) URL до 2000 символов");
    }
  } else {
    const rawId = String(input.item_id ?? "").trim();
    if (!rawId || rawId.length > 200) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Нужен item_id существующего объекта (до 200 символов)");
    }
    if (textValue && textValue.length > TEXT_MAX) {
      return error(c, rid, 422, "VALIDATION_ERROR", "Подпись не длиннее 2000 символов");
    }
    itemId = rawId;
  }
  const sortOrder = input.sort_order === undefined || input.sort_order === null ? 0 : Number(input.sort_order);
  if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > SORT_ORDER_MAX) {
    return error(c, rid, 422, "VALIDATION_ERROR", "sort_order — целое от 0 до 100000");
  }

  try {
    const guard = await guardWorkspace(c, rid, id, "edit");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;
    const { data, error: insertError } = await db
      .from("workspace_items")
      .insert({
        workspace_id: id,
        item_type: itemType,
        item_id: itemId,
        text: textValue,
        sort_order: sortOrder,
      })
      .select(ITEM_FIELDS)
      .single();
    if (isUniqueViolation(insertError)) {
      return error(c, rid, 409, "CONFLICT", "Этот элемент уже есть в пространстве");
    }
    if (insertError) throw insertError;
    return c.json(ok({ item: data }, rid), 201);
  } catch (dbError) {
    console.error("[workspaces:add-item]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось добавить элемент");
  }
});

workspaces.patch("/:id/items/:itemId", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  const itemId = String(c.req.param("itemId") ?? "");
  let payload: any = null;
  try {
    payload = await c.req.json();
  } catch {
    payload = null;
  }
  const input = readJson(payload);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Ожидается JSON-объект");
  if (!UUID.test(itemId)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор элемента");

  try {
    const guard = await guardWorkspace(c, rid, id, "edit");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;

    const patch: Record<string, unknown> = {};
    if (input.sort_order !== undefined) {
      const sortOrder = Number(input.sort_order);
      if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > SORT_ORDER_MAX) {
        return error(c, rid, 422, "VALIDATION_ERROR", "sort_order — целое от 0 до 100000");
      }
      patch.sort_order = sortOrder;
    }
    if (input.text !== undefined) {
      if (input.text !== null && typeof input.text !== "string") {
        return error(c, rid, 422, "VALIDATION_ERROR", "text должен быть строкой");
      }
      const trimmed = typeof input.text === "string" ? input.text.trim() : "";
      if (trimmed.length > TEXT_MAX) return error(c, rid, 422, "VALIDATION_ERROR", "Текст не длиннее 2000 символов");
      patch.text = trimmed ? trimmed : null;
    }
    if (!Object.keys(patch).length) return error(c, rid, 422, "VALIDATION_ERROR", "Нечего обновлять");

    const { data: existing, error: readError } = await db
      .from("workspace_items")
      .select("item_type")
      .eq("id", itemId)
      .eq("workspace_id", id)
      .maybeSingle();
    if (readError) throw readError;
    if (!existing) return error(c, rid, 404, "NOT_FOUND", "Элемент не найден");
    // Ссылка обязана остаться валидным http(s) URL; у объектных элементов подпись можно убрать.
    if (patch.text !== undefined && existing.item_type === "link") {
      if (!patch.text || !URL_RE.test(String(patch.text))) {
        return error(c, rid, 422, "VALIDATION_ERROR", "Для ссылки нужен http(s) URL");
      }
    }
    patch.updated_at = new Date().toISOString();
    const { data, error: updateError } = await db
      .from("workspace_items")
      .update(patch)
      .eq("id", itemId)
      .eq("workspace_id", id)
      .select(ITEM_FIELDS)
      .maybeSingle();
    if (updateError) throw updateError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Элемент не найден");
    return c.json(ok({ item: data }, rid));
  } catch (dbError) {
    console.error("[workspaces:update-item]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить элемент");
  }
});

workspaces.delete("/:id/items/:itemId", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") ?? "");
  const itemId = String(c.req.param("itemId") ?? "");
  if (!UUID.test(itemId)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный идентификатор элемента");
  try {
    const guard = await guardWorkspace(c, rid, id, "edit");
    if (guard.response) return guard.response;
    const db = c.get("supabase") as any;
    const { data, error: deleteError } = await db
      .from("workspace_items")
      .delete()
      .eq("id", itemId)
      .eq("workspace_id", id)
      .select("id")
      .maybeSingle();
    if (deleteError) throw deleteError;
    if (!data) return error(c, rid, 404, "NOT_FOUND", "Элемент не найден");
    return c.json(ok({ deleted: true, id: itemId, workspace_id: id }, rid));
  } catch (dbError) {
    console.error("[workspaces:delete-item]", dbError);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить элемент");
  }
});

export default workspaces;
