import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { normalizeQuestion, publicOptions } from "../../../../integrations/cloudflare-api/src/question-format.js";

/**
 * «Вопрос дня» (У-793, Том VII): один вопрос банка на главной за 30 секунд.
 *
 * Детерминированный выбор: индекс считается из даты (UTC+10, Владивосток) и
 * id пользователя, поэтому в течение дня при обновлении страницы показывается
 * один и тот же вопрос, а у разных людей — разные. Другие пользователи видят
 * те же вопросы, что и раньше: сервер не хранит состояние выбора.
 *
 * Читаем сервисным клиентом: после колоночных грантов роль `authenticated` не
 * видит answer/options, а фильтры is_published/archived_at задаём явно — как в
 * /questions. Эталон уходит из этого маршрута намеренно: кнопка «Показать
 * ответ» — само-проверка, а не оценённая попытка.
 */
const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

/** Дата по Владивостоку (UTC+10) — полночь по местному времени меняет вопрос. */
export function dayStamp(now: Date = new Date()): string {
  return new Date(now.getTime() + 10 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

/** FNV-1a 32 бит: стабильная строка → число, без библиотек. */
export function stableHash(value: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    hash ^= value.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

router.get("/question-of-day", requireAuth, async (c) => {
  const rid = requestId();
  const supabase = c.get("supabase");
  const readDb = createServiceClient(c.env) ?? supabase;
  const userId = String(c.get("user").id || "");
  const day = dayStamp();
  try {
    // Кандидаты: опубликованные, не в архиве, с непустым эталоном. Счётчик
    // даёт размер корпуса, дальше берём ровно одну строку по смещению.
    const countQuery = readDb
      .from("questions")
      .select("id", { count: "exact", head: true })
      .eq("is_published", true)
      .is("archived_at", null)
      .not("answer", "is", null)
      .neq("answer", "");
    const { count, error: countError } = await countQuery;
    if (countError) throw countError;
    const total = count || 0;
    if (!total) {
      return c.json(ok({ item: null, day, reason: "EMPTY" }, rid));
    }
    // Сортировка по id стабильна между запросами, иначе смещение уедет.
    const offset = stableHash(`${day}:${userId}`) % total;
    const { data, error } = await readDb
      .from("questions")
      .select("id,text,type,options,answer,subject_id,topic_id")
      .eq("is_published", true)
      .is("archived_at", null)
      .not("answer", "is", null)
      .neq("answer", "")
      .order("id", { ascending: true })
      .range(offset, offset);
    if (error) throw error;
    const row = (data || [])[0] as any;
    if (!row) {
      return c.json(ok({ item: null, day, reason: "EMPTY" }, rid));
    }
    const normalized = normalizeQuestion(
      { type: row.type, text: row.text, answer: row.answer, options: row.options },
      { extractTextOptions: true },
    ) as any;
    const options = publicOptions(normalized, true).map((option: any, index: number) => ({ ...option, index }));
    // Названия предмета и темы — два точечных запроса по uuid.
    let subject = "";
    if (row.subject_id && UUID.test(String(row.subject_id))) {
      const { data: subjectRow } = await supabase.from("subjects").select("name").eq("id", row.subject_id).maybeSingle();
      subject = String((subjectRow as any)?.name || "");
    }
    let topic = "";
    if (row.topic_id && UUID.test(String(row.topic_id))) {
      const { data: topicRow } = await supabase.from("topics").select("title").eq("id", row.topic_id).maybeSingle();
      topic = String((topicRow as any)?.title || "");
    }
    return c.json(ok({
      item: {
        id: row.id,
        text: normalized.text,
        type: normalized.type,
        options,
        answer: String(row.answer || ""),
        subject,
        topic,
        href: `/tests?view=questions&id=${encodeURIComponent(String(row.id))}`,
      },
      day,
      total,
    }, rid));
  } catch (error) {
    console.error("[question-of-day] fetch error", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Вопрос дня временно недоступен", 503, rid);
    return c.json(body, status as 503);
  }
});

export default router;
