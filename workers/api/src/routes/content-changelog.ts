import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { createServiceClient } from "../lib/supabase";
import { clientIp } from "./auth/shared";
import { rateLimit } from "../lib/redis";

/**
 * Публичный changelog контента (У-792): что добавили в банк за последние недели.
 *
 * Считается по факту из базы: опубликованные и неархивированные вопросы, тесты
 * и материалы с датой создания в окне недели. Заголовок вопроса — начало его
 * текста, чтобы не тянуть весь текст. Гостю отдаём только опубликованное;
 * черновики и архив в список не попадают.
 *
 * Недели скользящие: 0 — последние 7 дней, 1 — от 7 до 14 дней назад и т. д.
 */
const changelog = new Hono<{ Bindings: Env }>();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_WEEKS = 8;
const TITLES_LIMIT = 12;

function stripHtml(value: string): string {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function questionLabel(text: string): string {
  const clean = stripHtml(text);
  return clean.length > 110 ? clean.slice(0, 107).trimEnd() + "…" : clean;
}

changelog.get("/", async (c) => {
  const rid = requestId();
  // Публичный маршрут без авторизации: защита — лимит частоты по IP, иначе
  // один клиент мог бы бесконечно гонять агрегатные запросы по банку.
  const ip = clientIp(c);
  const rl = await rateLimit(c.env, `changelog:${ip}`, 60, 60);
  if (!rl.allowed) {
    const { body, status } = fail("RATE_LIMITED", "Слишком много запросов", 429, rid);
    return c.json(body, status as 429);
  }
  const db = createServiceClient(c.env);
  if (!db) {
    const { body, status } = fail("DB_UNAVAILABLE", "Changelog недоступен", 503, rid);
    return c.json(body, status as 503);
  }
  const requested = Number(c.req.query("weeks") || 4);
  const weeks = Math.min(MAX_WEEKS, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 4));
  const now = Date.now();
  try {
    const out: Array<Record<string, unknown>> = [];
    for (let index = 0; index < weeks; index += 1) {
      const to = new Date(now - index * WEEK_MS).toISOString();
      const from = new Date(now - (index + 1) * WEEK_MS).toISOString();
      const [questionsCount, testsCount, materialsCount] = await Promise.all([
        db.from("questions").select("id", { count: "exact", head: true }).eq("is_published", true).is("archived_at", null).gte("created_at", from).lt("created_at", to),
        db.from("tests").select("id", { count: "exact", head: true }).eq("is_published", true).is("archived_at", null).gte("created_at", from).lt("created_at", to),
        db.from("materials").select("id", { count: "exact", head: true }).eq("is_published", true).gte("created_at", from).lt("created_at", to),
      ]);
      const counts = {
        questions: questionsCount.count || 0,
        tests: testsCount.count || 0,
        materials: materialsCount.count || 0,
      };
      if (!counts.questions && !counts.tests && !counts.materials) {
        out.push({ from, to, counts, items: { questions: [], tests: [], materials: [] } });
        continue;
      }
      const [qRows, tRows, mRows] = await Promise.all([
        db.from("questions").select("id,text,created_at").eq("is_published", true).is("archived_at", null).gte("created_at", from).lt("created_at", to).order("created_at", { ascending: false }).limit(TITLES_LIMIT),
        db.from("tests").select("id,title,created_at").eq("is_published", true).is("archived_at", null).gte("created_at", from).lt("created_at", to).order("created_at", { ascending: false }).limit(TITLES_LIMIT),
        db.from("materials").select("id,title,created_at").eq("is_published", true).gte("created_at", from).lt("created_at", to).order("created_at", { ascending: false }).limit(TITLES_LIMIT),
      ]);
      out.push({
        from,
        to,
        counts,
        items: {
          questions: (qRows.data || []).map((row: any) => ({
            id: String(row.id),
            label: questionLabel(row.text),
            href: `/tests?view=questions&id=${encodeURIComponent(String(row.id))}`,
          })),
          tests: (tRows.data || []).map((row: any) => ({
            id: String(row.id),
            label: String(row.title || "Тест без названия"),
            href: `/tests/preparation/${encodeURIComponent(String(row.id))}`,
          })),
          materials: (mRows.data || []).map((row: any) => ({
            id: String(row.id),
            label: String(row.title || "Материал без названия"),
            href: `/materials?open=${encodeURIComponent(String(row.id))}`,
          })),
        },
      });
    }
    return c.json(ok({ weeks: out, generated_at: new Date(now).toISOString() }, rid));
  } catch (error) {
    console.error("[content-changelog] error", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Changelog контента временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default changelog;
