/**
 * Рабочие пространства: элементы-ссылки (GET/POST /:id/items, PATCH/DELETE /:id/items/:itemId).
 * Вынесено из `routes/workspaces.ts` (REFACTOR-LOC-1), поведение не менялось.
 */
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import {
  ITEM_FIELDS,
  ITEM_TYPES,
  SORT_ORDER_MAX,
  TEXT_MAX,
  UUID,
  URL_RE,
  error,
  guardWorkspace,
  isUniqueViolation,
  readJson,
} from "./shared";
import type { WorkspacesRouter } from "./types";

export function registerItemRoutes(workspaces: WorkspacesRouter) {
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
}
