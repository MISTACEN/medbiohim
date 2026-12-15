import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";

/**
 * Вспомогательные учебные наборы из Supabase (content_collections).
 * Только чтение: запись выполняет импортёр сервисной ролью.
 * Ответы и эталоны отдаются только вошедшим пользователям, как и раньше
 * при чтении закрытого портала.
 */
const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const KEY = /^[a-z0-9][a-z0-9:_-]{0,120}$/i;
const SUBJECT = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const ITEM_LIMIT = 2000;

router.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const subject = String(c.req.query("subject_slug") || "").trim();
  const kind = String(c.req.query("kind") || "").trim();
  if (subject && !SUBJECT.test(subject)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный предмет", 422, rid);
    return c.json(body, status as 422);
  }
  if (kind && !/^[a-z][a-z0-9_-]{0,31}$/i.test(kind)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный тип набора", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    let query = db
      .from("content_collections")
      .select("key,subject_slug,kind,title,description,version,metadata,updated_at")
      .eq("is_published", true)
      .order("subject_slug", { ascending: true })
      .order("title", { ascending: true })
      .limit(300);
    if (subject) query = query.eq("subject_slug", subject);
    if (kind) query = query.eq("kind", kind);
    const { data, error } = await query;
    if (error) throw new Error(error.message || "content collections unavailable");
    return c.json(ok({ items: data || [] }, rid));
  } catch (error) {
    console.error("[content-collections:list]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Учебные наборы временно недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});

router.get("/:key", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const key = String(c.req.param("key") || "");
  if (!KEY.test(key)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный ключ набора", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data: collection, error: collectionError } = await db
      .from("content_collections")
      .select("key,subject_slug,kind,title,description,source_path,version,metadata,updated_at")
      .eq("key", key)
      .eq("is_published", true)
      .maybeSingle();
    if (collectionError) throw new Error(collectionError.message || "collection unavailable");
    if (!collection) {
      const { body, status } = fail("NOT_FOUND", "Набор не найден", 404, rid);
      return c.json(body, status as 404);
    }
    const { data: items, error: itemsError } = await db
      .from("content_collection_items")
      .select("item_key,order_index,data,updated_at")
      .eq("collection_key", key)
      .order("order_index", { ascending: true })
      .order("item_key", { ascending: true })
      .limit(ITEM_LIMIT);
    if (itemsError) throw new Error(itemsError.message || "collection items unavailable");
    const rows = items || [];
    return c.json(ok({
      collection,
      items: rows.map((row: any) => ({
        key: row.item_key,
        order_index: row.order_index,
        data: row.data,
        updated_at: row.updated_at,
      })),
      total: rows.length,
      truncated: rows.length >= ITEM_LIMIT,
    }, rid));
  } catch (error) {
    console.error("[content-collections:detail]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Учебный набор временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default router;
