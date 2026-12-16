import { ok, fail, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { createServiceClient } from "../../lib/supabase";

import { UUID, subjectNames, loadCards, summarize, countNewQuestions } from "./shared";

import type { SrsRouter } from "./types";

/**
 * Ф3-03: адрес изображения микропрепарата из медиа вопроса-источника.
 *
 * `questions.media` — jsonb-массив вида [{ "url": "...", ... }]; берём первый
 * элемент с непустым url. Если медиа нет (или это не изображение) — null:
 * карточка без картинки остаётся валидной, формат ответа не меняется.
 */
export function questionImageUrl(media: unknown): string | null {
  if (!Array.isArray(media)) return null;
  const first = media.find(
    (item: any) => item && typeof item === "object" && typeof item.url === "string" && item.url.trim(),
  );
  return first ? String((first as any).url).trim() : null;
}

export function registerSummaryRoutes(srs: SrsRouter) {
srs.get("/summary", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  try {
    const [cards, names] = await Promise.all([loadCards(supabase, user.id, 2000), subjectNames(supabase)]);
    const newAvailable = await countNewQuestions(supabase, cards);
    return c.json(ok(summarize(cards, names, newAvailable), rid));
  } catch (error) {
    console.error("[srs:summary]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Повторение временно недоступно", 503, rid);
    return c.json(body, status as 503);
  }
});

srs.post("/ensure", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  let payload: any = {};
  try {
    payload = await c.req.json();
  } catch {}
  const count = Math.max(1, Math.min(50, Number(payload?.count ?? 20) || 20));
  const subjectId = String(payload?.subject_id || "").trim();
  const subjectSlug = String(payload?.subject_slug || "").trim();
  try {
    const cards = await loadCards(supabase, user.id, 5000);
    const covered = new Set(
      cards.filter((row) => row.source_type === "question" && row.source_id).map((row) => String(row.source_id)),
    );

    // Карточки ровно по присланным вопросам (промахи тренировки): без этого
    // «сделать карточки из ошибок» умел только тест — у практики нет попытки,
    // к которой привязан пакет.
    const requestedIds = Array.isArray(payload?.question_ids)
      ? [...new Set((payload.question_ids as unknown[]).map((id) => String(id)).filter((id) => UUID.test(id)))].slice(0, 30)
      : [];
    if (requestedIds.length) {
      const questionsDb = createServiceClient(c.env) ?? supabase;
      const { data: rows, error: rowsError } = await questionsDb
        .from("questions")
        .select("id,text,answer,subject_id,media")
        .in("id", requestedIds)
        .eq("is_published", true)
        .is("archived_at", null);
      if (rowsError) throw rowsError;
      const fresh = (rows || []).filter((row: any) => !covered.has(String(row.id)));
      if (!fresh.length) return c.json(ok({ added: 0, total: cards.length }, rid));
      const subjectSlugsById = new Map<string, string>();
      const { data: subjectRows } = await supabase.from("subjects").select("id,slug").limit(500);
      for (const row of subjectRows || []) subjectSlugsById.set(String((row as any).id || ""), String((row as any).slug || ""));
      const { error: insertError } = await supabase.from("srs_cards").insert(
        fresh.map((question: any) => ({
          user_id: user.id,
          source_type: "question",
          source_id: String(question.id),
          source_href: `/tests?view=questions&id=${encodeURIComponent(String(question.id))}`,
          front: String(question.text || ""),
          back: String(question.answer || ""),
          subject_id: question.subject_id || null,
          subject_slug: subjectSlugsById.get(String(question.subject_id || "")) || subjectSlug || null,
          topic: null,
          image_url: questionImageUrl(question.media),
          ease: 2.5,
          interval: 0,
          reps: 0,
          due_at: new Date().toISOString(),
        })),
      );
      if (insertError) throw insertError;
      return c.json(ok({ added: fresh.length, total: cards.length + fresh.length }, rid));
    }

    let scopedSubjectId = UUID.test(subjectId) ? subjectId : "";
    if (!scopedSubjectId && subjectSlug) {
      // У-270: у слага может быть несколько строк `subjects` (дубли) —
      // берём только активную, иначе SRS-карточки цепляются к пустой строке.
      const { data: subjects, error: subjectError } = await supabase
        .from("subjects")
        .select("id")
        .eq("slug", subjectSlug)
        .eq("is_active", true)
        .limit(1);
      if (subjectError) throw subjectError;
      scopedSubjectId = String(subjects?.[0]?.id || "");
      if (!scopedSubjectId) return c.json(ok({ added: 0, total: cards.length }, rid));
    }

    const subjectSlugs = new Map<string, string>();
    const { data: subjectRows } = await supabase.from("subjects").select("id,slug").limit(500);
    for (const row of subjectRows || []) {
      subjectSlugs.set(String((row as any).id || ""), String((row as any).slug || ""));
    }

    // Постранично, пока не наберём нужное: `limit(2000)` отдавал 1000 строк,
    // и после покрытия первых 1000 вопросов «Добавить ещё» упиралось в стену
    // (P-184). Каждая страница берётся с `range()`, порядок стабильный.
    // QA-15: карточке нужен `back` = эталон вопроса, а роль `authenticated`
    // после колоночных грантов (20261209120000) его не читает — берём сервисный
    // клиент. Безопасно: фильтры is_published/archived_at явные, а `back`
    // уходит только в собственную SRS-карточку пользователя (сторона для
    // самопроверки), не в общий банк вопросов.
    const questionsDb = createServiceClient(c.env) ?? supabase;
    const PAGE = 1000;
    const rows: Record<string, unknown>[] = [];
    for (let from = 0; rows.length < count; from += PAGE) {
      let query = questionsDb
        .from("questions")
        .select("id,text,answer,subject_id,media")
        .eq("is_published", true)
        .is("archived_at", null)
        .order("created_at", { ascending: true })
        .order("id", { ascending: true })
        .range(from, from + PAGE - 1);
      if (scopedSubjectId) query = query.eq("subject_id", scopedSubjectId);
      const { data: questions, error: questionError } = await query;
      if (questionError) throw questionError;
      const page = questions || [];
      for (const question of page) {
      if (rows.length >= count) break;
      const id = String((question as any).id || "");
      if (!id || covered.has(id)) continue;
      covered.add(id);
      rows.push({
        user_id: user.id,
        source_type: "question",
        source_id: id,
        source_href: `/tests?view=questions&id=${encodeURIComponent(id)}`,
        front: String((question as any).text || ""),
        back: String((question as any).answer || ""),
        subject_id: (question as any).subject_id || null,
        subject_slug: subjectSlugs.get(String((question as any).subject_id || "")) || subjectSlug || null,
        topic: null,
        // Ф3-03: картинка переносится из медиа вопроса-источника; пусто — null.
        image_url: questionImageUrl((question as any).media),
        ease: 2.5,
        interval: 0,
        reps: 0,
        due_at: new Date().toISOString(),
      });
      }
      if (page.length < PAGE) break;
    }

    if (!rows.length) return c.json(ok({ added: 0, total: cards.length }, rid));
    const { error: insertError } = await supabase.from("srs_cards").insert(rows);
    if (insertError) throw insertError;
    return c.json(ok({ added: rows.length, total: cards.length + rows.length }, rid));
  } catch (error) {
    console.error("[srs:ensure]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось подготовить колоду", 503, rid);
    return c.json(body, status as 503);
  }
});
}
