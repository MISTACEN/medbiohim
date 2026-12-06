/**
 * Общая лента ближайших учебных событий (/study ↔ /schedule).
 *
 * Чистая сборка buildAgenda — вход: академическое состояние (RPC
 * sync_my_academic_state), планировщик (/planner: ДЗ + посещаемость) и личные
 * отработки. Сеть живёт в `study-data.ts`: один снимок на студента, поэтому
 * «план дня» и расписание не расходятся, а второй монтаж не стреляет заново.
 */
import { useMemo } from "react";
import type { AcademicState, MyAssignment } from "@/lib/api/types";

export type { PlannerHomework } from "./study-data";
import { useStudySources, type PlannerHomework, type StudyPlannerPayload } from "./study-data";

export const EVENT_LABEL: Record<string, string> = {
  retake: "пересдача",
  makeup: "досдача",
  exam: "экзамен",
  credit: "зачёт",
  colloquium: "коллоквиум",
  control_work: "контрольная",
  assessment: "аттестация",
};

/** События, к которым применима ИИ-подготовка (чек-лист по темам предмета). */
const PREP_KINDS = new Set(["exam", "credit", "colloquium", "control_work"]);

export type AgendaKind = "exam" | "credit" | "colloquium" | "control_work" | "lesson" | "homework" | "assignment" | "retake" | "makeup" | "assessment";

export type AgendaItem = {
  id: string;
  kind: AgendaKind;
  /** Человеческая метка вида («контрольная», «ДЗ», «Отработка»). */
  label: string;
  title: string;
  subject: string | null;
  /** ISO-дата (yyyy-mm-dd) или null, если срок неизвестен. */
  date: string | null;
  time: string | null;
  /** Аттестация/экзамен или просроченное несданное — красная зона. */
  urgent: boolean;
  /** ДЗ выполнено/сдано — не тащим в «что делать». */
  done?: boolean;
  href?: string;
  meta?: string | null;
  /** Идентификатор события расписания — для ИИ-подготовки. */
  scheduleEntryId?: string | null;
  subjectSlug?: string | null;
  /** Готовность к событию, % (темы плана предмета × user_topic_progress). */
  masteryPct?: number | null;
  /** Дней до события — для карточки «Готовность 62% · через 9 дней». */
  daysLeft?: number | null;
  /** Темы события из curriculum_items (/academic/state) — контекст чек-листа. */
  prepTopics?: Array<{ topic_id?: string | null; title?: string; mastery_pct?: number | null }>;
};

export type AgendaData = {
  academic: AcademicState | null;
  planner: { homeworks: PlannerHomework[]; recovery?: any[] } | null;
  assignments: MyAssignment[];
  agenda: AgendaItem[];
};

const isoToday = () => new Date().toISOString().slice(0, 10);

function daysBetween(fromIso: string, toIso: string): number {
  const a = Date.parse(fromIso + "T00:00:00Z");
  const b = Date.parse(toIso + "T00:00:00Z");
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86400000);
}

export function buildAgenda(
  input: {
    academic?: AcademicState | null;
    planner?: { homeworks?: PlannerHomework[] } | null;
    assignments?: MyAssignment[] | null;
    today?: string;
  },
): AgendaItem[] {
  const today = input.today || isoToday();
  const items: AgendaItem[] = [];

  for (const event of input.academic?.upcoming ?? []) {
    const kindRaw = String(event.event_kind || "lesson");
    const kind: AgendaKind = (EVENT_LABEL[kindRaw] ? kindRaw : "lesson") as AgendaKind;
    const kindLabel = EVENT_LABEL[kindRaw] || "занятие";
    items.push({
      id: `event-${event.id ?? `${event.date}-${event.start_time ?? ""}`}`,
      kind,
      label: kindLabel,
      title: `${event.subject_name || "Предмет"} — ${kindLabel}`,
      subject: event.subject_name ?? null,
      date: event.date ?? null,
      time: event.start_time ? String(event.start_time).slice(0, 5) : null,
      urgent: ["exam", "credit", "colloquium", "control_work"].includes(kindRaw),
      href: "/schedule",
      scheduleEntryId: event.id ?? null,
      subjectSlug: event.subject_slug ? String(event.subject_slug) : null,
      masteryPct: typeof event.mastery_pct === "number" ? event.mastery_pct : null,
      daysLeft: typeof event.days_left === "number" ? event.days_left : null,
      prepTopics: Array.isArray(event.prep_topics) ? event.prep_topics : undefined,
    });
  }

  for (const hw of input.planner?.homeworks ?? []) {
    const done = hw.my_status !== "pending";
    const due = hw.due_date || null;
    // Просроченное несданное — самое срочное; сдача в ближайшие 3 дня — жёлтая зона.
    const overdue = !done && due !== null && due < today;
    const soon = !done && due !== null && daysBetween(today, due) <= 3;
    items.push({
      id: `hw-${hw.id}`,
      kind: "homework",
      label: "ДЗ",
      title: hw.title || "Домашнее задание",
      subject: hw.subject_name ?? null,
      date: due,
      time: null,
      urgent: overdue,
      done,
      href: "/homework",
      meta: overdue ? "просрочено" : soon ? "срок близко" : null,
      subjectSlug: hw.subject_slug ?? null,
    });
  }

  for (const item of input.assignments ?? []) {
    if (item.status === "passed") continue;
    items.push({
      id: `assignment-${item.id}`,
      kind: "assignment",
      label: "Отработка",
      title: item.topic,
      subject: item.subject,
      date: item.due_date ?? null,
      time: null,
      urgent: item.status === "retake_needed" || item.status === "failed",
      href: "/study",
    });
  }

  return items.sort((a, b) => {
    const aDone = a.done === true ? 1 : 0;
    const bDone = b.done === true ? 1 : 0;
    if (aDone !== bDone) return aDone - bDone;
    if (a.date && b.date) {
      const byDate = a.date.localeCompare(b.date);
      if (byDate !== 0) return byDate;
      return (a.urgent ? 0 : 1) - (b.urgent ? 0 : 1);
    }
    if (a.date) return -1;
    if (b.date) return 1;
    return a.title.localeCompare(b.title);
  });
}

export type UseStudentAgendaResult = {
  loading: boolean;
  error: string | null;
  data: AgendaData;
  agenda: AgendaItem[];
  academic: AcademicState | null;
  planner: AgendaData["planner"];
  assignments: MyAssignment[];
  /** Время сборки снимка (мс) — бейдж «данные изменились». */
  fetchedAt: number;
  refresh: () => void;
};

export function useStudentAgenda(options: { enabled?: boolean } = {}): UseStudentAgendaResult {
  // B-236: до готовности сессии защищённые источники не запрашиваются.
  // По умолчанию поведение прежнее (всегда включено) — /schedule не меняется.
  const enabled = options.enabled ?? true;
  const sources = useStudySources({ enabled });
  const { academic, planner, assignments, loading, error, fetchedAt, refresh } = sources;

  const agenda = useMemo(
    () => buildAgenda({ academic, planner: planner as StudyPlannerPayload | null, assignments }),
    [academic, planner, assignments],
  );

  return { loading, error, data: { academic, planner, assignments, agenda }, agenda, academic, planner, assignments, fetchedAt, refresh };
}

/** Готовиться по ИИ-чеклисту можно к аттестационным событиям. */
export function isPrepTarget(item: AgendaItem): boolean {
  // Готовиться — к аттестациям и пересдачам/досдачам. Рядовая пара с
  // scheduleEntryId — не цель подготовки (иначе каждая пара в «Ближайшем»
  // обрастала кнопками «План/Готовиться» и блок важных распухал до простыни).
  return PREP_KINDS.has(item.kind) || item.kind === "retake" || item.kind === "makeup";
}
