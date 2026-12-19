/**
 * Чек-лист «перед зачётом» (У-755): что подтянуть перед ближайшей аттестацией.
 *
 * GET /study-prep/checklist собирает список по правилам, без ИИ:
 *   слабые темы     — user_topic_progress.percent < 70 (как /academic/state);
 *   ближайшая аттестация — первое событие PREP_KINDS из расписания своей группы;
 *   темы события    — prepReadinessForEvents (curriculum_items × освоенность).
 *
 * Пункты детерминированы и воспроизводимы в тестах: темы аттестации ниже 70 %
 * (сначала самые слабые), пробный тест по предмету события, затем слабые темы
 * вне события. Отметки «сделано» не хранятся — чек-лист разовый, как модалка
 * подготовки (PrepChecklist.tsx).
 */
import { Hono } from "hono";
import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import {
  PREP_KINDS,
  WEAK_PERCENT,
  diffDays,
  fmtDay,
  prepReadinessForEvents,
  studyHref,
} from "./planning";

const checklist = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** Сколько слабых тем и тем события максимум попадает в чек-лист. */
export const CHECKLIST_WEAK_LIMIT = 6;
export const CHECKLIST_EVENT_TOPIC_LIMIT = 6;

/** Человеческие метки видов событий — те же слова, что в EVENT_LABEL на клиенте. */
export const CHECKLIST_KIND_LABEL: Record<string, string> = {
  exam: "экзамен",
  credit: "зачёт",
  colloquium: "коллоквиум",
  control_work: "контрольная",
  assessment: "аттестация",
};

export type ChecklistWeakTopic = {
  topic_id: string;
  topic_name: string;
  subject_id: string | null;
  subject_name: string;
  subject_slug: string | null;
  percent: number;
};

export type ChecklistEventTopic = {
  topic_id: string | null;
  title: string;
  mastery_pct: number;
};

export type ChecklistEvent = {
  id: string;
  date: string;
  start_time: string | null;
  event_kind: string;
  kind_label: string;
  subject_id: string | null;
  subject_name: string;
  subject_slug: string | null;
  days_left: number;
  /** Готовность к событию, %; null — ни по одной теме нет прогресса. */
  mastery_pct: number | null;
  topics: ChecklistEventTopic[];
};

export type ChecklistItem = {
  id: string;
  kind: "event_topic" | "event_test" | "weak_topic";
  text: string;
  priority: "high" | "normal";
  topic_id: string | null;
  subject_id: string | null;
  subject_name: string | null;
  /** Куда вести за деталями; null — ссылки нет. */
  href: string | null;
};

export type ChecklistPayload = {
  date: string;
  generated_by: "rules";
  weak_topics: ChecklistWeakTopic[];
  nearest_event: ChecklistEvent | null;
  items: ChecklistItem[];
  total: number;
};

function clampPercent(value: unknown): number {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return 0;
  return Math.max(0, Math.min(100, Math.round(numeric)));
}

function byTitle(a: { title?: string; topic_name?: string }, b: { title?: string; topic_name?: string }): number {
  return String(a.title ?? a.topic_name ?? "").localeCompare(String(b.title ?? b.topic_name ?? ""), "ru");
}

/** Чистая сборка ответа: вход — уже отфильтрованные слабые темы и событие. */
export function buildChecklist(input: {
  today: string;
  weakTopics: ChecklistWeakTopic[];
  event: ChecklistEvent | null;
}): ChecklistPayload {
  const { today, event } = input;
  const weakTopics = [...input.weakTopics]
    .filter((topic) => Number(topic.percent) < WEAK_PERCENT)
    .sort((a, b) => a.percent - b.percent || byTitle(a, b))
    .slice(0, CHECKLIST_WEAK_LIMIT);

  const items: ChecklistItem[] = [];
  const covered = new Set<string>();
  const eventHref = event?.subject_slug ? studyHref(event.subject_slug, "plan") : null;

  if (event) {
    const eventTopics = [...event.topics]
      .filter((topic) => topic.mastery_pct < WEAK_PERCENT)
      .sort((a, b) => a.mastery_pct - b.mastery_pct || byTitle(a, b))
      .slice(0, CHECKLIST_EVENT_TOPIC_LIMIT);
    for (const topic of eventTopics) {
      if (topic.topic_id) covered.add(topic.topic_id);
      items.push({
        id: `event-topic:${topic.topic_id || topic.title}`,
        kind: "event_topic",
        text: `Разобрать тему «${topic.title}» — готовность ${topic.mastery_pct}%`,
        priority: topic.mastery_pct < 40 ? "high" : "normal",
        topic_id: topic.topic_id,
        subject_id: event.subject_id,
        subject_name: event.subject_name || null,
        href: eventHref,
      });
    }
    // Пробный тест — одно действие на событие: проверяет формат, а не память.
    items.push({
      id: `event-test:${event.id}`,
      kind: "event_test",
      text: event.subject_name
        ? `Прогнать пробный тест по предмету «${event.subject_name}» перед аттестацией ${fmtDay(event.date)}`
        : `Прогнать пробный тест перед аттестацией ${fmtDay(event.date)}`,
      priority: event.days_left <= 7 ? "high" : "normal",
      topic_id: null,
      subject_id: event.subject_id,
      subject_name: event.subject_name || null,
      href: "/tests",
    });
  }

  for (const topic of weakTopics) {
    // Тема уже в списке события — не дублируем строку чек-листа.
    if (covered.has(topic.topic_id)) continue;
    items.push({
      id: `weak-topic:${topic.topic_id}`,
      kind: "weak_topic",
      text: `Подтянуть тему «${topic.topic_name}»${topic.subject_name ? ` (${topic.subject_name})` : ""} — прогресс ${topic.percent}%`,
      priority: topic.percent < 40 ? "high" : "normal",
      topic_id: topic.topic_id,
      subject_id: topic.subject_id,
      subject_name: topic.subject_name || null,
      href: topic.subject_slug ? studyHref(topic.subject_slug, "plan") : null,
    });
  }

  return {
    date: today,
    generated_by: "rules",
    weak_topics: weakTopics,
    nearest_event: event ? { ...event } : null,
    items,
    total: items.length,
  };
}

/** Строка user_topic_progress с вложенными topics → modules → subjects. */
export function mapProgressRow(row: any): ChecklistWeakTopic {
  const topic = Array.isArray(row?.topics) ? row.topics[0] : row?.topics;
  const topicModule = Array.isArray(topic?.modules) ? topic.modules[0] : topic?.modules;
  const subject = Array.isArray(topicModule?.subjects) ? topicModule.subjects[0] : topicModule?.subjects;
  return {
    topic_id: String(row?.topic_id || ""),
    topic_name: String(topic?.title || "Тема"),
    subject_id: topicModule?.subject_id ?? null,
    subject_name: String(subject?.name || ""),
    subject_slug: subject?.slug ? String(subject.slug) : null,
    percent: clampPercent(row?.percent),
  };
}

checklist.get("/checklist", requireAuth, async (c) => {
  const rid = requestId();
  const db = c.get("supabase");
  const user = c.get("user");
  const today = new Date().toISOString().slice(0, 10);
  try {
    const [progressResult, eventsResult] = await Promise.all([
      db
        .from("user_topic_progress")
        .select("topic_id,percent,topics(title,module_id,modules(subject_id,subjects(name,slug)))")
        .eq("user_id", user.id)
        .order("last_activity_at", { ascending: false })
        .limit(500),
      // Расписание своей группы: строки чужих групп отсекает RLS (как /academic/state).
      db
        .from("schedule_entries")
        .select("id,date,start_time,event_kind,subject_id,subject_name,schedule_id,schedules!inner(group_id,is_active)")
        .gte("date", today)
        .in("event_kind", [...PREP_KINDS])
        .order("date", { ascending: true })
        .limit(20),
    ]);
    const failure = progressResult.error || eventsResult.error;
    if (failure) throw failure;

    const progress: ChecklistWeakTopic[] = (progressResult.data || [])
      .map(mapProgressRow)
      .filter((topic: ChecklistWeakTopic) => Boolean(topic.topic_id));

    const upcoming = (eventsResult.data || [])
      .map((row: any) => {
        const schedule = Array.isArray(row?.schedules) ? row.schedules[0] : row?.schedules;
        return { row, schedule };
      })
      .filter(({ row, schedule }: any) => row?.id && row?.date && schedule?.is_active !== false)
      .map(({ row }: any) => row)
      .sort((a: any, b: any) => String(a.date).localeCompare(String(b.date)));

    const nearest = upcoming[0] || null;
    let event: ChecklistEvent | null = null;
    if (nearest) {
      const subjectId = nearest.subject_id ? String(nearest.subject_id) : null;
      let readiness: any = null;
      try {
        const map = await prepReadinessForEvents(db, [nearest], progress, { includeAllKinds: true });
        readiness = map.get(String(nearest.id)) || null;
      } catch (prepError) {
        // Нет curriculum/тем — событие всё равно остаётся в чек-листе, без тем.
        console.warn("[study-prep:checklist:prep]", prepError instanceof Error ? prepError.message : "unavailable");
      }
      const eventKind = String(nearest.event_kind || "");
      event = {
        id: String(nearest.id),
        date: String(nearest.date),
        start_time: nearest.start_time ? String(nearest.start_time) : null,
        event_kind: eventKind,
        kind_label: CHECKLIST_KIND_LABEL[eventKind] || "аттестация",
        subject_id: subjectId,
        subject_name: String(nearest.subject_name || readiness?.subject_name || ""),
        subject_slug: readiness?.subject_slug ?? null,
        days_left: Math.max(0, diffDays(today, String(nearest.date))),
        mastery_pct: typeof readiness?.mastery_pct === "number" ? readiness.mastery_pct : null,
        topics: Array.isArray(readiness?.topics) ? readiness.topics : [],
      };
    }

    return c.json(ok(buildChecklist({ today, weakTopics: progress, event }), rid));
  } catch (error) {
    console.error("[study-prep:checklist]", error);
    const { body, status } = fail(
      "CHECKLIST_ERROR",
      "Не удалось собрать чек-лист перед зачётом",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
});

export default checklist;
