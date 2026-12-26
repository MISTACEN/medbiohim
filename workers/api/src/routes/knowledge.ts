/**
 * MIGRATE-3: индекс знаний из БД (knowledge_shards) вместо статики.
 * Только чтение: таблицу наполняет tools/knowledge/import_knowledge_db.mjs.
 * Статика /content/knowledge/** остаётся fallback-ом клиента (см. client.ts).
 */
import { Hono } from "hono";
import type { Context } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";

const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const SUBJECT = /^[a-z0-9][a-z0-9_-]{0,63}$/i;
const SECTION = /^[a-z0-9][a-z0-9_-]{0,120}$/i;

/**
 * Кириллический slug предмета → латинский ключ `knowledge_shards`.
 * Копия `KNOWLEDGE_SUBJECT_ALIASES` из `src/lib/knowledge/subjects.ts`:
 * worker собирается отдельно и не импортирует frontend.
 */
const SUBJECT_ALIASES: Record<string, string> = {
  "математический_анализ": "matematicheskiy_analiz",
};

function canonicalSubject(raw: string): string {
  const trimmed = raw.trim();
  return SUBJECT_ALIASES[trimmed] ?? trimmed;
}

/** Маршрут за requireAuth, поэтому кэш только приватный и короткий. */
const CACHE_CONTROL = "private, max-age=300";

/** 304 по sha256 из таблицы, если клиент уже держит эту версию. */
function withEtag(
  c: Context<{ Bindings: Env; Variables: AuthVariables }>,
  sha256: string,
  payload: unknown,
  rid: string,
): Response {
  const etag = `"${sha256}"`;
  if (c.req.header("if-none-match") === etag) {
    return new Response(null, {
      status: 304,
      headers: { ETag: etag, "Cache-Control": CACHE_CONTROL },
    });
  }
  const res = c.json(ok(payload, rid), 200);
  res.headers.set("ETag", etag);
  res.headers.set("Cache-Control", CACHE_CONTROL);
  return res;
}

// Манифест хранится строкой subject='_manifest' (см. импортёр).
router.get("/manifest", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  try {
    const { data, error } = await db
      .from("knowledge_shards")
      .select("payload,sha256")
      .eq("subject", "_manifest")
      .eq("section", "_manifest")
      .eq("shard", "manifest.json")
      .maybeSingle();
    if (error) throw new Error(error.message || "knowledge index unavailable");
    if (!data) {
      const { body, status } = fail("NOT_FOUND", "Индекс знаний не загружен", 404, rid);
      return c.json(body, status as 404);
    }
    return withEtag(c, data.sha256 || "no-hash", data.payload, rid);
  } catch (error) {
    console.error("[knowledge:manifest]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Индекс знаний временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

router.get("/:subject/:section", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const subject = canonicalSubject(String(c.req.param("subject") || ""));
  const section = String(c.req.param("section") || "");
  if (!SUBJECT.test(subject) || !SECTION.test(section)) {
    const { body, status } = fail("VALIDATION_ERROR", "Некорректный предмет или раздел", 422, rid);
    return c.json(body, status as 422);
  }
  try {
    const { data, error } = await db
      .from("knowledge_shards")
      .select("payload,sha256")
      .eq("subject", subject)
      .eq("section", section)
      .order("shard", { ascending: true })
      .limit(1);
    if (error) throw new Error(error.message || "knowledge shard unavailable");
    if (!data || data.length === 0) {
      const { body, status } = fail("NOT_FOUND", "Раздел не найден в индексе знаний", 404, rid);
      return c.json(body, status as 404);
    }
    const etag = data.map((row: { sha256: string | null }) => row.sha256 || "").join(",");
    // Клиент ждёт ровно один объект шарда — как из статики.
    return withEtag(c, etag, data[0].payload, rid);
  } catch (error) {
    console.error("[knowledge:shard]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Индекс знаний временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default router;
