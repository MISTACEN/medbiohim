import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { cached } from "../../lib/cache";
import { getRedis } from "../../lib/redis";

import type { LecturesRouter } from "./types";

/**
 * У-377: тело лекции больше не едет в списке.
 *
 * `GET /lectures` отдавал `body_markdown` каждой лекции (1,43 МБ на физиологии),
 * хотя список показывает только название, неделю, число знаков и счётчик
 * мини-тестов. Тело публикуется ровно в одном месте — `GET /lectures/:id`
 * (05-detail.ts), и это же ожидают клиенты: catalogue → detail.
 *
 * Вместо тела список получает три дешёвых поля, которые раньше считались
 * на клиенте из полного текста:
 * - `excerpt` — первые 240 символов без разметки (превью/подсказка поиска);
 * - `body_chars` — длина текста («N тыс. знаков» рядом с лекцией);
 * - `task_total` — число задач из блоков ```quiz (счётчик «решено X из N»).
 *
 * Вычисление идёт на воркере до кэша: в Redis и в ответе лежит уже сжатая
 * запись, поэтому выигрыш получают и трафик клиента, и объём кэша.
 */
const QUIZ_FENCE = /```quiz\b\s*\r?\n([\s\S]*?)\r?\n?```/gi;

function quizTaskTotal(body: string): number {
  let total = 0;
  for (const match of body.matchAll(QUIZ_FENCE)) {
    try {
      const spec = JSON.parse(match[1].trim()) as { questionIds?: unknown };
      if (Array.isArray(spec.questionIds)) total += spec.questionIds.length;
    } catch {
      /* битый блок задачей не считаем — как в src/lib/lectureProgress.ts */
    }
  }
  return total;
}

function excerptOf(body: string): string {
  const plain = body
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/[*_>`~|]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  return plain.slice(0, 240);
}

type CatalogRow = Record<string, unknown> & { body_markdown?: string | null };

function compactLecture(row: CatalogRow) {
  const body = String(row.body_markdown ?? "");
  const { body_markdown: _body, ...rest } = row;
  return {
    ...rest,
    body_chars: body.length,
    task_total: quizTaskTotal(body),
    excerpt: excerptOf(body),
    has_body: body.trim().length > 0,
  };
}

export function registerCatalogRoutes(lectures: LecturesRouter) {
lectures.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const subject = c.req.query("subject_id") || c.req.query("subject_slug") || c.req.query("subject");
  const waitUntil = (() => {
    try { return (task: Promise<unknown>) => c.executionCtx.waitUntil(task); } catch { return undefined; }
  })();
  try {
    const data = await cached("lectures:catalog", { subject }, async () => {
      let q = supabase
        .from("histology_lectures")
        // Тело читается только чтобы посчитать excerpt/body_chars/task_total:
        // из ответа и из Redis оно вырезается (compactLecture) — в списке его нет.
        .select("id,subject_slug,specialty_scope,title,kind,prep_names,linked_prep_ids,body_markdown,description_algorithm_ref,is_published,created_at,updated_at")
        .eq("is_published", true)
        .order("created_at", { ascending: true })
        .limit(300);
      if (subject) {
        if (/^[0-9a-f-]{36}$/i.test(subject)) {
          const { data: subjectRow } = await supabase.from("subjects").select("slug").eq("id", subject).maybeSingle();
          if (!subjectRow?.slug) return [];
          q = q.eq("subject_slug", subjectRow.slug);
        } else {
          q = q.eq("subject_slug", subject);
        }
      }
      const { data, error } = await q;
      if (error) throw new Error(error.message || "lectures unavailable");
      return (data || []).map((row: CatalogRow) => compactLecture(row));
    }, { store: getRedis(c.env), waitUntil });
    return c.json(ok({ items: data }, rid));
  } catch (error) {
    console.error("[lectures:list]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Лекции недоступны", 503, rid);
    return c.json(body, status as 503);
  }
});
}
