/**
 * Синхронизация домашних заданий с календарём и главной (пак 17, стр. 101).
 *
 * Задание живёт в `homeworks` и само по себе никуда не «доезжает»: подписной
 * .ics и экспорт календаря отдают только занятия, а главная показывает ДЗ
 * отдельным списком без привязки ко времени. Здесь чистая часть синхронизации:
 *
 *  - `homeworkCalendarEvents` превращает строку задания в событие календаря
 *    (30-минутный блок, который заканчивается в срок сдачи) — его можно отдать
 *    в `buildCalendar` как есть;
 *  - `buildMainFeed` кладёт занятия и ДЗ в одну ленту «ближайшее»: сначала то,
 *    что раньше по времени, без отменённых пар и уже сданных заданий.
 *
 * Сеть и БД остаются в маршрутах (`schedule-feed.ts`, `dashboard.ts`), поэтому
 * правила проверяются тестом без Hono и без Supabase.
 */
import type { FeedEntry } from "./calendar-feed";

export type HomeworkSyncRow = {
  id: string;
  title?: string | null;
  description?: string | null;
  due_at?: string | null;
  due_date?: string | null;
  subject_name?: string | null;
  /** Личный статус студента: done/submitted/graded — задание закрыто. */
  my_status?: string | null;
  group_id?: string | null;
};

export type LessonSyncRow = {
  id?: string | null;
  date?: string | null;
  start_time?: string | null;
  subject_name?: string | null;
  event_kind?: string | null;
  is_cancelled?: boolean | null;
};

export type MainFeedItem = {
  id: string;
  kind: "lesson" | "homework";
  title: string;
  /** yyyy-mm-dd */
  date: string;
  /** HH:MM или null, если у пункта нет времени. */
  time: string | null;
  subject: string | null;
  /** Срок уже прошёл (для ДЗ) — пункт всё ещё в ленте, но помечен. */
  overdue: boolean;
};

/** Сколько минут занимает блок «сдать задание» в календаре. */
export const HOMEWORK_BLOCK_MINUTES = 30;
/** Предел описания задания в DESCRIPTION события — календарь не резиновый. */
export const HOMEWORK_CALENDAR_NOTE_LIMIT = 240;

const DONE_STATUSES = new Set(["done", "completed", "submitted", "graded"]);

/** Задание закрыто лично этим студентом (сдано/проверено/отмечено). */
export function isHomeworkDone(homework: Pick<HomeworkSyncRow, "my_status"> | null | undefined): boolean {
  return DONE_STATUSES.has(String(homework?.my_status || "").toLowerCase());
}

/**
 * Срок задания в виде локальных даты и времени.
 *
 * `due_at` важнее `due_date`: в нём есть время. Дата без времени означает
 * «до конца дня» — 23:59, как и в клиентской модели (`src/components/homework/model.ts`).
 */
export function homeworkDeadline(
  homework: Pick<HomeworkSyncRow, "due_at" | "due_date">
): { date: string; time: string } | null {
  const dueAt = String(homework?.due_at || "").trim();
  const match = /^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})/.exec(dueAt);
  if (match) {
    // 00:00 — это «полночь следующего дня», а не начало суток сдачи: блок
    // переносим на 23:59 того же дня, иначе задание уезжает в календаре на сутки.
    const time = match[2] === "00" && match[3] === "00" ? "23:59" : `${match[2]}:${match[3]}`;
    return { date: match[1], time };
  }
  const dueDate = String(homework?.due_date || dueAt || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null;
  return { date: dueDate, time: "23:59" };
}

function minutesToTime(total: number): string {
  const bounded = Math.max(0, Math.min(23 * 60 + 59, total));
  return `${String(Math.floor(bounded / 60)).padStart(2, "0")}:${String(bounded % 60).padStart(2, "0")}`;
}

function shorten(value: string, limit: number): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  return text.slice(0, Math.max(0, limit - 1)).trimEnd() + "…";
}

/**
 * Задания → события календаря.
 *
 * Формат — `FeedEntry`, поэтому события без переделок уходят в `buildCalendar`
 * (и в подписной .ics). UID события — `homework-<id>@medbiohim`: он не
 * пересекается с UUID занятий, так что одно задание и одна пара не склеятся.
 * Тип `homework` не даёт будильнику занятия (`alarmTriggerFs`) сработать.
 */
export function homeworkCalendarEvents(homeworks: HomeworkSyncRow[] | null | undefined): FeedEntry[] {
  const events: FeedEntry[] = [];
  for (const homework of homeworks || []) {
    if (!homework?.id || isHomeworkDone(homework)) continue;
    const deadline = homeworkDeadline(homework);
    if (!deadline) continue;
    const [hours, minutes] = deadline.time.split(":").map(Number);
    const endMinutes = hours * 60 + minutes;
    const startMinutes = Math.max(0, endMinutes - HOMEWORK_BLOCK_MINUTES);
    const title = shorten(String(homework.title || ""), 120) || "Задание";
    const notes = [
      homework.subject_name ? String(homework.subject_name) : "",
      homework.description ? shorten(String(homework.description), HOMEWORK_CALENDAR_NOTE_LIMIT) : "",
    ].filter(Boolean).join(" · ");
    events.push({
      id: `homework-${homework.id}`,
      date: deadline.date,
      start_time: minutesToTime(startMinutes),
      end_time: minutesToTime(endMinutes),
      subject_name: `ДЗ: ${title}`,
      type: "homework",
      notes: notes || null,
    });
  }
  return events.sort((a, b) =>
    a.date === b.date ? a.start_time.localeCompare(b.start_time) : a.date.localeCompare(b.date)
  );
}

/**
 * Одна лента «ближайшее» для главной: занятия и несданные задания вместе.
 *
 * `today` — дата пользователя (yyyy-mm-dd): прошедшие занятия отбрасываются,
 * просроченные ДЗ остаются (о них нельзя молчать) и помечаются `overdue`.
 * У ДЗ нет времени начала, поэтому в ленте оно равно сроку — вечером оно идёт
 * после пар того же дня. Отменённые пары и закрытые задания не попадают.
 */
export function buildMainFeed(input: {
  lessons?: LessonSyncRow[] | null;
  homeworks?: HomeworkSyncRow[] | null;
  today: string;
  limit?: number;
}): MainFeedItem[] {
  const today = String(input.today || "").slice(0, 10);
  const items: MainFeedItem[] = [];

  for (const lesson of input.lessons || []) {
    const date = String(lesson?.date || "").slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date < today || lesson.is_cancelled === true) continue;
    items.push({
      id: `lesson-${lesson.id || `${date}-${lesson.start_time || ""}`}`,
      kind: "lesson",
      title: String(lesson.subject_name || "Занятие").trim() || "Занятие",
      date,
      time: lesson.start_time ? String(lesson.start_time).slice(0, 5) : null,
      subject: lesson.subject_name ? String(lesson.subject_name) : null,
      overdue: false,
    });
  }

  for (const homework of input.homeworks || []) {
    if (!homework?.id || isHomeworkDone(homework)) continue;
    const deadline = homeworkDeadline(homework);
    if (!deadline) continue;
    const title = String(homework.title || "").trim() || "Задание";
    items.push({
      id: `homework-${homework.id}`,
      kind: "homework",
      title,
      date: deadline.date,
      time: deadline.time,
      subject: homework.subject_name ? String(homework.subject_name) : null,
      overdue: deadline.date < today,
    });
  }

  items.sort((a, b) => {
    if (a.date !== b.date) return a.date.localeCompare(b.date);
    // Пункты без времени — в конец дня; ДЗ с 23:59 и так уходит после пар.
    const left = a.time || "99:99";
    const right = b.time || "99:99";
    if (left !== right) return left.localeCompare(right);
    return a.kind === b.kind ? a.id.localeCompare(b.id) : (a.kind === "lesson" ? -1 : 1);
  });

  const limit = Number.isFinite(input.limit) && Number(input.limit) > 0 ? Number(input.limit) : items.length;
  return items.slice(0, limit);
}
