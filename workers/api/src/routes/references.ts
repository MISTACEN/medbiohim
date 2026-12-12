import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";

/**
 * Справочник терминов предмета (Ф9-17).
 *
 * Определения лежат в `reference_entries` и берутся дословно из лекций
 * кафедры (`source_title`, `source_file`), поэтому справочник не спорит с
 * материалом. Чтение открыто всем вошедшим; запись — политика таблицы.
 */
const references = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

references.use("*", requireAuth);

references.get("/", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const subjectId = c.req.query("subject_id");
  const query = String(c.req.query("q") || "").toLowerCase().replace(/ё/g, "е").trim();
  const limit = Math.min(200, Math.max(1, Number(c.req.query("limit") || 200)));

  let builder = db
    .from("reference_entries")
    .select("id,subject_id,term,definition,section,source_title,source_file")
    .order("term", { ascending: true })
    .limit(limit);
  if (subjectId) builder = builder.eq("subject_id", subjectId);
  if (query) builder = builder.or(`term_norm.ilike.%${query}%,definition.ilike.%${query}%`);

  const { data, error } = await builder;
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось прочитать справочник", 500, rid);
    return c.json(body, status as 500);
  }
  return c.json(ok({ items: data || [], count: (data || []).length }, rid));
});

references.get("/:id", async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const { data, error } = await db
    .from("reference_entries")
    .select("id,subject_id,term,definition,section,source_title,source_file")
    .eq("id", c.req.param("id"))
    .maybeSingle();
  if (error) {
    const { body, status } = fail("INTERNAL", "Не удалось прочитать термин", 500, rid);
    return c.json(body, status as 500);
  }
  if (!data) {
    const { body, status } = fail("NOT_FOUND", "Термин не найден", 404, rid);
    return c.json(body, status as 404);
  }
  return c.json(ok(data, rid));
});

export default references;
