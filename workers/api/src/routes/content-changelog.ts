import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { createServiceClient } from "../lib/supabase";
import { getRedis, rateLimit } from "../lib/redis";
import { clientIp } from "./auth/shared";

/**
 * Публичный changelog контента (У-792): что добавили в банк за последние недели.
 *
 * Считается по факту из базы: опубликованные и неархивированные вопросы, тесты
 * и материалы с датой создания в окне недели. Заголовок вопроса — начало его
 * текста, чтобы не тянуть весь текст. Гостю отдаём только опубликованное;
 * черновики и архив в список не попадают.
 *
 * Недели скользящие: 0 — последние 7 дней, 1 — от 7 до 14 дней назад и т. д.
 *
 * Сводка тяжёлая (до 24 запросов в Supabase за раз) — кэшируется в Upstash на
 * час. Старше 5 минут — отдаём прошлую версию сразу (200 за миллисекунды), а
 * пересчёт уходит в `waitUntil`; иначе холодный публичный маршрут ловил
 * таймаут smoke (8 с) и ронял деплой (QA-watch 26.12).
 */
const changelog = new Hono<{ Bindings: Env }>();

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_WEEKS = 8;
const TITLES_LIMIT = 12;
// REVIEW54: TTL ≫ freshness. Ключ живёт сутки, поэтому даже после долгой
// паузы в трафике отдаётся устаревшая сводка сразу (200 за миллисекунды) и
// обновляется фоном — синхронный расчёт до 24 запросов остаётся только на
// самый первый запрос (или если Redis всё же потерял ключ).
const CACHE_TTL_SECONDS = 24 * 60 * 60;
const CACHE_FRESH_MS = 5 * 60 * 1000;
// Lock на фоновый пересчёт (SET NX EX): лавина запросов не плодит N×24 запросов.
const REFRESH_LOCK_TTL_SECONDS = 60;

function stripHtml(value: string): string {
  return String(value || "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

function questionLabel(text: string): string {
  const clean = stripHtml(text);
  return clean.length > 110 ? clean.slice(0, 107).trimEnd() + "…" : clean;
}

async function computeChangelog(
  db: NonNullable<ReturnType<typeof createServiceClient>>,
  weeks: number,
  now: number,
): Promise<Array<Record<string, unknown>>> {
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
  return out;
}

changelog.get("/", async (c) => {
  const rid = requestId();
  const requested = Number(c.req.query("weeks") || 4);
  const weeks = Math.min(MAX_WEEKS, Math.max(1, Number.isFinite(requested) ? Math.floor(requested) : 4));
  const now = Date.now();
  const reply = (list: Array<Record<string, unknown>>, generatedAtMs: number = now) => {
    // Публичная сводка: браузеру 60 с, CDN/прокси 300 с. Устаревшее уже отдаёт
    // Redis (SWR), поэтому заголовок не мешает мгновенным ответам.
    c.header("Cache-Control", "public, max-age=60, s-maxage=300");
    return c.json(ok({ weeks: list, generated_at: new Date(generatedAtMs).toISOString() }, rid));
  };

  // Сначала смотрим Redis-кэш: свежая сводка отдаётся без rateLimit (лишний
  // Upstash-roundtrip на каждый публичный запрос) и без клиента БД.
  const redis = getRedis(c.env);
  const cacheKey = `content-changelog:v1:${weeks}`;
  let stale: { weeks: Array<Record<string, unknown>>; cachedAt: number } | null = null;
  if (redis) {
    try {
      const raw = await redis.get(cacheKey);
      const cached = (raw
        ? (typeof raw === "string" ? JSON.parse(raw) : raw)
        : null) as { at?: number; weeks?: Array<Record<string, unknown>> } | null;
      if (cached && Array.isArray(cached.weeks) && cached.weeks.length === weeks) {
        const cachedAt = Number(cached.at) || now;
        if (now - cachedAt < CACHE_FRESH_MS) return reply(cached.weeks, cachedAt);
        stale = { weeks: cached.weeks, cachedAt };
      }
    } catch (error) {
      // Кэш — не критичный путь: битый ответ просто пересчитываем.
      console.error("[content-changelog:cache]", error instanceof Error ? error.message : String(error));
    }
  }

  // Публичный маршрут без авторизации: защита — лимит частоты по IP, иначе
  // один клиент мог бы бесконечно гонять агрегатные запросы по банку. Лимит
  // нужен только для промаха или устаревшего кэша (свежий вышел раньше).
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

  if (stale && redis) {
    // Не ждём пересчёт: отдаём прошлую сводку (generated_at — её время),
    // а обновление уходит в waitUntil; lock не даёт лавине запросов
    // запустить несколько пересчётов одновременно.
    const lockKey = `${cacheKey}:lock`;
    let locked = false;
    try {
      const lock = await redis.set(lockKey, "1", { nx: true, ex: REFRESH_LOCK_TTL_SECONDS });
      locked = lock === "OK";
    } catch (lockError) {
      console.error("[content-changelog:lock]", lockError instanceof Error ? lockError.message : String(lockError));
    }
    if (locked) {
      const refresh = (async () => {
        try {
          const fresh = await computeChangelog(db, weeks, Date.now());
          await redis.set(cacheKey, JSON.stringify({ at: Date.now(), weeks: fresh }), { ex: CACHE_TTL_SECONDS });
        } catch (error) {
          console.error("[content-changelog:refresh]", error instanceof Error ? error.message : String(error));
        } finally {
          try { await redis.del(lockKey); } catch { /* лок истечёт сам через минуту */ }
        }
      })();
      try { c.executionCtx.waitUntil(refresh); } catch { void refresh; }
    }
    return reply(stale.weeks, stale.cachedAt);
  }

  try {
    const out = await computeChangelog(db, weeks, now);
    if (redis) {
      try {
        await redis.set(cacheKey, JSON.stringify({ at: now, weeks: out }), { ex: CACHE_TTL_SECONDS });
      } catch { /* кэш не критичен */ }
    }
    return reply(out);
  } catch (error) {
    console.error("[content-changelog] error", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Changelog контента временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default changelog;
