/**
 * Рабочие пространства: сами пространства (GET/POST /, GET/PATCH/DELETE /:id).
 * Вынесено из `routes/workspaces.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import {
  ITEM_FIELDS,
  KINDS,
  TITLE_MAX,
  WORKSPACE_FIELDS,
  error,
  guardWorkspace,
  isGroupMember,
  isStaffUser,
  isUniqueViolation,
  readJson,
  readSettings,
  readUuid,
  targetsValid,
} from "./shared";
import type { WorkspacesRouter } from "./types";

export function registerSpaceRoutes(workspaces: WorkspacesRouter) {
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
}
