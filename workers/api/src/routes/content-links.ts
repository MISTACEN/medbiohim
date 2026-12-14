import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, requireAdmin, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";

/**
 * Названия и адреса для связей: граф хранит только id, но интерфейсу нужен
 * человеческий заголовок. Три запроса максимум — по типам, которые встретились.
 */
async function hydrateLinks(db: any, items: any[]) {
  const ids = new Map<string, Set<string>>();
  const collect = (type: string, id: string) => {
    if (!id) return;
    if (!ids.has(type)) ids.set(type, new Set());
    ids.get(type)!.add(id);
  };
  for (const item of items) {
    collect(item.from_type, item.from_id);
    collect(item.to_type, item.to_id);
  }
  const titles = new Map<string, string>();
  const table: Record<string, string> = { test: "tests", material: "materials", case: "cases", topic: "topics" };
  for (const [type, set] of ids) {
    const name = table[type];
    if (!name) continue;
    const { data } = await db.from(name).select("id,title").in("id", [...set]);
    for (const row of data || []) titles.set(`${type}:${row.id}`, row.title || "");
  }
  const href = (type: string, id: string) => {
    switch (type) {
      case "test": return `/tests/preparation/${id}`;
      case "material": return `/materials?open=${id}`;
      case "topic": return `/tests?view=questions&topic=${id}`;
      case "case": return `/tests?view=questions&case=${id}`;
      case "question": return `/tests?view=questions&id=${id}`;
      default: return "";
    }
  };
  return items.map((item) => ({
    ...item,
    from_title: titles.get(`${item.from_type}:${item.from_id}`) || "",
    to_title: titles.get(`${item.to_type}:${item.to_id}`) || "",
    to_href: href(item.to_type, item.to_id),
    from_href: href(item.from_type, item.from_id),
  }));
}

const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const VALID_TYPES = ["question","test","lecture","material","topic","case"] as const;
type ContentType = typeof VALID_TYPES[number];

/** GET /content-links?type=topic&id=<uuid>&limit=50 */
router.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const type = String(c.req.query("type") || "");
  const id = String(c.req.query("id") || "");
  let limit = Number(c.req.query("limit") || 50);
  if (!VALID_TYPES.includes(type as any) || !UUID.test(id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный type или id", 422, rid);
    return c.json(body, status as 422);
  }
  if (!Number.isInteger(limit) || limit < 1) limit = 50;
  if (limit > 100) limit = 100;

  const { data, error } = await db
    .from("content_links")
    .select("*", { count: "exact" })
    // Один .or: второй вызов молча перетирает первый, и «в обе стороны» не работает.
    .or(`and(from_type.eq.${type},from_id.eq.${id}),and(to_type.eq.${type},to_id.eq.${id})`)
    .limit(limit);
  if (error) {
    console.error("[content-links] fetch error", error);
    const { body, status } = fail("DB_ERROR", "Не удалось загрузить связи", 503, rid);
    return c.json(body, status as 503);
  }
  return c.json(ok({ items: await hydrateLinks(db, data || []) }, rid));
});

/** POST /content-links – admin only */
router.post("/", requireAdmin, async (c) => {
  const rid = requestId();
  const service = createServiceClient(c.env);
  if (!service) {
    const { body, status } = fail("SERVICE_UNAVAILABLE", "Сервис недоступен", 503, rid);
    return c.json(body, status as 503);
  }
  let payload: any = {};
  try { payload = await c.req.json(); } catch {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }
  const { from_type, from_id, to_type, to_id, kind = "related", weight = 1 } = payload;
  if (!VALID_TYPES.includes(from_type) || !VALID_TYPES.includes(to_type) ||
      !UUID.test(from_id) || !UUID.test(to_id)) {
    const { body, status } = fail("VALIDATION_ERROR", "Неправильные типы или идентификаторы", 422, rid);
    return c.json(body, status as 422);
  }
  const allowedKinds = ["related","explains","tests","uses"] as const;
  if (!allowedKinds.includes(kind)) {
    const { body, status } = fail("VALIDATION_ERROR", "Недопустимый kind", 422, rid);
    return c.json(body, status as 422);
  }
  const w = Number(weight);
  if (isNaN(w) || w <= 0 || w > 5) {
    const { body, status } = fail("VALIDATION_ERROR", "weight должен быть от 0.1 до 5", 422, rid);
    return c.json(body, status as 422);
  }
  const { data, error } = await service.from("content_links").insert({
    from_type,
    from_id,
    to_type,
    to_id,
    kind,
    weight: w,
  }).select().single();
  if (error) {
    console.error("[content-links] insert error", error);
    const { body, status } = fail("DB_ERROR", "Не удалось создать связь", 503, rid);
    return c.json(body, status as 503);
  }
  return c.json(ok({ item: data }, rid));
});

export default router;
