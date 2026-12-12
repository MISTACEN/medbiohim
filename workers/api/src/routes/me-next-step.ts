import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";

/**
 * «Что дальше» — одна кнопка на главной студента.
 *
 * Зачем отдельный маршрут: на главной сейчас нет ответа на вопрос «что мне
 * сделать сейчас». Профиль ответов (`user_question_states`) появился вместе с
 * тренировкой по теме, поэтому решение считается по нему, а не по догадкам:
 *
 *   start     — ответов нет: самая крупная тема предмета своего курса;
 *   marathon  — есть провалы (>= 5): 20 вопросов из 2–3 худших тем;
 *   practice  — провалов мало: следующая нетронутая тема;
 *   done      — все темы предмета закрыты.
 *
 * Клиент не решает ничего сам: он получает готовый `action_url`.
 */
const nextStep = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const MARATHON_TRIGGER = 5;
const MARATHON_SIZE = 20;
const PRACTICE_SIZE = 10;

type TopicRow = { id: string; title: string; subject_id: string | null };

async function loadTopicTitles(db: any, ids: string[]): Promise<Map<string, TopicRow>> {
  const map = new Map<string, TopicRow>();
  const unique = [...new Set(ids.filter(Boolean))].slice(0, 500);
  for (let i = 0; i < unique.length; i += 100) {
    const chunk = unique.slice(i, i + 100);
    const { data } = await db.from("topics").select("id,title,subject_id").in("id", chunk);
    for (const row of (data || []) as any[]) {
      map.set(String(row.id), { id: String(row.id), title: String(row.title || "Тема"), subject_id: row.subject_id ?? null });
    }
  }
  return map;
}

nextStep.get("/next-step", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  const supabase = c.get("supabase");
  const db = createServiceClient(c.env) ?? supabase;

  try {
    const { data: profile } = await supabase
      .from("users")
      .select("course_number,semester")
      .eq("id", user.id)
      .maybeSingle();
    const course = Number(profile?.course_number) || null;
    const semester = Number(profile?.semester) || null;

    // Предмет своего курса и семестра; если профиль пуст — самый наполненный.
    let subjectQuery = db
      .from("subjects")
      .select("id,slug,name,course_number,semester")
      .eq("is_active", true)
      .not("slug", "is", null);
    if (course) subjectQuery = subjectQuery.eq("course_number", course);
    if (semester) subjectQuery = subjectQuery.eq("semester", semester);
    let { data: subjects } = await subjectQuery.limit(20);
    if (!subjects?.length) {
      ({ data: subjects } = await db
        .from("subjects")
        .select("id,slug,name,course_number,semester")
        .eq("is_active", true)
        .not("slug", "is", null)
        .limit(20));
    }
    const subjectRows = (subjects || []) as any[];
    if (!subjectRows.length) {
      return c.json(ok({ kind: "done", subject: null, topic: null, topics: [], question_count: 0, action_url: null }, rid));
    }

    // Профиль ответов: 2000 последних — на практике это больше, чем студент
    // успевает закрыть за семестр, и запрос остаётся одним.
    const { data: states } = await db
      .from("user_question_states")
      .select("question_id,status")
      .eq("user_id", user.id)
      .limit(2000);
    const stateRows = (states || []) as Array<{ question_id: string; status: string }>;
    const wrongIds = stateRows.filter((row) => row.status !== "completed").map((row) => String(row.question_id));
    const solvedIds = stateRows.filter((row) => row.status === "completed").map((row) => String(row.question_id));
    const touchedIds = [...new Set([...wrongIds, ...solvedIds])];

    // Предмет выбираем по тому, где студент уже что-то делал; иначе — первый.
    const questionMeta = new Map<string, { topic_id: string | null; subject_id: string | null }>();
    for (let i = 0; i < touchedIds.length; i += 200) {
      const chunk = touchedIds.slice(i, i + 200);
      const { data } = await db.from("questions").select("id,topic_id,subject_id").in("id", chunk);
      for (const row of (data || []) as any[]) {
        questionMeta.set(String(row.id), { topic_id: row.topic_id ?? null, subject_id: row.subject_id ?? null });
      }
    }
    const goneIds = [...questionMeta.keys()];
    const subjectCounts = new Map<string, number>();
    for (const id of goneIds) {
      const meta = questionMeta.get(id)!;
      if (!meta.subject_id) continue;
      subjectCounts.set(meta.subject_id, (subjectCounts.get(meta.subject_id) || 0) + 1);
    }
    const subject = [...subjectRows].sort(
      (a, b) => (subjectCounts.get(String(b.id)) || 0) - (subjectCounts.get(String(a.id)) || 0),
    )[0];
    const subjectId = String(subject.id);

    // Провалы по темам — основа марафона.
    const wrongByTopic = new Map<string, number>();
    for (const id of wrongIds) {
      const meta = questionMeta.get(id);
      if (!meta?.topic_id || meta.subject_id !== subjectId) continue;
      wrongByTopic.set(meta.topic_id, (wrongByTopic.get(meta.topic_id) || 0) + 1);
    }
    const solvedByTopic = new Map<string, number>();
    for (const id of solvedIds) {
      const meta = questionMeta.get(id);
      if (!meta?.topic_id) continue;
      solvedByTopic.set(meta.topic_id, (solvedByTopic.get(meta.topic_id) || 0) + 1);
    }

    // Темы предмета с числом опубликованных вопросов.
    const { data: topicRows } = await db
      .from("topics")
      .select("id,title")
      .eq("subject_id", subjectId)
      .limit(500);
    const topicIds = ((topicRows || []) as any[]).map((row) => String(row.id));
    const counts = new Map<string, number>();
    for (let i = 0; i < topicIds.length; i += 1000) {
      const chunk = topicIds.slice(i, i + 1000);
      const { data } = await db
        .from("questions")
        .select("topic_id")
        .eq("subject_id", subjectId)
        .eq("is_published", true)
        .is("archived_at", null)
        .in("topic_id", chunk)
        .limit(5000);
      for (const row of (data || []) as any[]) {
        const key = String(row.topic_id || "");
        if (key) counts.set(key, (counts.get(key) || 0) + 1);
      }
    }
    const topicList = ((topicRows || []) as any[])
      .map((row) => ({
        id: String(row.id),
        title: String(row.title || "Тема"),
        count: counts.get(String(row.id)) || 0,
        solved: solvedByTopic.get(String(row.id)) || 0,
        wrong: wrongByTopic.get(String(row.id)) || 0,
      }))
      .filter((topic) => topic.count > 0);

    const titles = await loadTopicTitles(db, [...wrongByTopic.keys()]);
    const base = `/subjects/${String(subject.slug)}?tab=practice`;

    if (wrongIds.length >= MARATHON_TRIGGER) {
      const weak = [...wrongByTopic.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, wrong]) => ({ id, title: titles.get(id)?.title || "Тема", wrong }));
      return c.json(ok({
        kind: "marathon",
        subject: { id: subjectId, slug: subject.slug, name: subject.name },
        topic: null,
        topics: weak,
        question_count: Math.min(MARATHON_SIZE, wrongIds.length),
        action_url: `${base}&mode=weak`,
      }, rid));
    }

    // Следующая тема: где меньше всего решено и больше всего вопросов.
    const nextTopic = [...topicList].sort(
      (a, b) => a.solved - b.solved || b.count - a.count,
    )[0] || null;
    if (!nextTopic) {
      return c.json(ok({ kind: "done", subject: { id: subjectId, slug: subject.slug, name: subject.name }, topic: null, topics: [], question_count: 0, action_url: base }, rid));
    }
    return c.json(ok({
      kind: stateRows.length ? "practice" : "start",
      subject: { id: subjectId, slug: subject.slug, name: subject.name },
      topic: nextTopic,
      topics: [nextTopic],
      question_count: PRACTICE_SIZE,
      action_url: `${base}&topic=${nextTopic.id}`,
    }, rid));
  } catch (error) {
    console.error("[me:next-step]", error);
    const { body, status } = fail("DB_UNAVAILABLE", "Не удалось собрать следующий шаг", 503, rid);
    return c.json(body, status as 503);
  }
});

export default nextStep;
