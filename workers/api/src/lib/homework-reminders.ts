/**
 * Напоминания о сроках домашних заданий (пак 17, стр. 102).
 *
 * Сейчас о новом задании узнаёт только чат группы (Telegram, `notifyGroupNewHomework`),
 * а о приближении срока не напоминает никто. Здесь чистая часть: когда именно
 * напомнить и кому пора отправить — без БД, Redis и Telegram, чтобы правила
 * проверялись тестом.
 *
 * Правила:
 *  - напоминаем за 24 часа и за 2 часа до срока (`REMINDER_OFFSETS_HOURS`);
 *  - отдаём напоминание в окне `[remind_at, remind_at + grace)` — cron ходит
 *    раз в час, поэтому окно должно быть не меньше часа, иначе напоминание
 *    «пересрочится» и потеряется;
 *  - ключ `${homework_id}:${offset}` — по нему отправленное отмечается в
 *    Redis/таблице, повторно одно и то же напоминание не уходит;
 *  - закрытое задание (сдано/оценено) и задание без срока не напоминаются;
 *  - если до срока меньше суток, суточное напоминание не шлём: «через сутки»
 *    про задание, которое уже через 3 часа, — вранье.
 */
import { homeworkDeadline, isHomeworkDone, type HomeworkSyncRow } from "./homework-sync.ts";

export const REMINDER_OFFSETS_HOURS = [24, 2] as const;
/** Сколько живёт готовое к отправке напоминание (окно доставки). */
export const REMINDER_GRACE_MINUTES = 60;
/** Владивосток без перевода часов — срок без зоны считаем местным. */
export const COURSE_TZ_OFFSET = "+10:00";

export type HomeworkReminder = {
  homework_id: string;
  title: string;
  subject: string | null;
  /** Срок сдачи (ISO UTC). */
  due_at: string;
  /** Когда напоминать (ISO UTC). */
  remind_at: string;
  /** За сколько часов до срока. */
  offset_hours: number;
  /** Ключ отправки: им же отмечается «уже напомнили». */
  key: string;
};

export type ReminderHomeworkRow = HomeworkSyncRow & { subject_name?: string | null };

/** Когда истекает срок задания: `due_at` как есть, иначе дата + 23:59 по курсу. */
export function homeworkDueAt(homework: Pick<HomeworkSyncRow, "due_at" | "due_date">): number | null {
  const dueAt = String(homework?.due_at || "").trim();
  if (dueAt) {
    const normalized = /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(dueAt) && !/(Z|[+-]\d{2}:?\d{2})$/.test(dueAt)
      ? dueAt.replace(" ", "T") + COURSE_TZ_OFFSET
      : dueAt;
    const parsed = Date.parse(normalized);
    if (Number.isFinite(parsed)) return parsed;
  }
  const deadline = homeworkDeadline(homework);
  if (!deadline) return null;
  const parsed = Date.parse(`${deadline.date}T${deadline.time}:00${COURSE_TZ_OFFSET}`);
  return Number.isFinite(parsed) ? parsed : null;
}

export function reminderKey(homeworkId: string, offsetHours: number): string {
  return `${homeworkId}:${offsetHours}`;
}

/**
 * Ключ «этому студенту это напоминание уже отправлено» (У-650).
 *
 * Само напоминание общее для группы (`reminderKey`), но доставка личная:
 * один и тот же `homework_id:offset` уходит каждому несдавшему свой раз, и
 * отметка об отправке хранится в `notifications.payload.key` адресата.
 */
export function userReminderKey(userId: string, reminder: Pick<HomeworkReminder, "key"> | string): string {
  const key = typeof reminder === "string" ? reminder : reminder.key;
  return `homework-reminder:${userId}:${key}`;
}

/** Все напоминания по заданиям, включая уже прошедшие по времени. */
function buildReminders(
  homeworks: ReminderHomeworkRow[] | null | undefined,
  offsetsHours?: readonly number[]
): HomeworkReminder[] {
  const offsets = (offsetsHours?.length ? offsetsHours : REMINDER_OFFSETS_HOURS)
    .filter((hours) => Number.isFinite(hours) && hours > 0);
  const reminders: HomeworkReminder[] = [];

  for (const homework of homeworks || []) {
    if (!homework?.id || isHomeworkDone(homework)) continue;
    const dueAt = homeworkDueAt(homework);
    if (dueAt == null) continue;
    for (const offset of offsets) {
      const remindAt = dueAt - offset * 3600_000;
      reminders.push({
        homework_id: String(homework.id),
        title: String(homework.title || "").trim() || "Задание",
        subject: homework.subject_name ? String(homework.subject_name) : null,
        due_at: new Date(dueAt).toISOString(),
        remind_at: new Date(remindAt).toISOString(),
        offset_hours: offset,
        key: reminderKey(String(homework.id), offset),
      });
    }
  }
  return reminders.sort((a, b) => a.remind_at.localeCompare(b.remind_at) || a.key.localeCompare(b.key));
}

/**
 * Расписание напоминаний по заданиям.
 *
 * Возвращает только те напоминания, чей момент ещё не прошёл (`remind_at > now`),
 * в порядке времени. Уже отправленные не фильтруются — это дело `dueHomeworkReminders`.
 */
export function planHomeworkReminders(
  homeworks: ReminderHomeworkRow[] | null | undefined,
  options: { now?: Date | string | number; offsetsHours?: readonly number[] } = {}
): HomeworkReminder[] {
  const now = new Date(options.now ?? Date.now()).getTime();
  if (!Number.isFinite(now)) return [];
  return buildReminders(homeworks, options.offsetsHours).filter((reminder) => Date.parse(reminder.remind_at) > now);
}

/**
 * Что отправить прямо сейчас: момент напоминания наступил, окно доставки не
 * закрылось и этот ключ ещё не отмечен отправленным.
 */
export function dueHomeworkReminders(
  homeworks: ReminderHomeworkRow[] | null | undefined,
  options: {
    now?: Date | string | number;
    offsetsHours?: readonly number[];
    graceMinutes?: number;
    sent?: Iterable<string> | null;
  } = {}
): HomeworkReminder[] {
  const now = new Date(options.now ?? Date.now()).getTime();
  if (!Number.isFinite(now)) return [];
  const graceMs = (Number.isFinite(options.graceMinutes) ? Number(options.graceMinutes) : REMINDER_GRACE_MINUTES) * 60_000;
  const sent = new Set<string>(options.sent || []);
  return buildReminders(homeworks, options.offsetsHours).filter((reminder) => {
    const at = Date.parse(reminder.remind_at);
    return at <= now && now < at + graceMs && !sent.has(reminder.key);
  });
}

/** За сколько часов до срока человек это прочитает — для текста напоминания. */
export function offsetLabel(hours: number): string {
  if (hours === 24) return "Через сутки";
  if (hours === 1) return "Через час";
  if (hours % 10 === 1 && hours % 100 !== 11) return `Через ${hours} час`;
  if ([2, 3, 4].includes(hours % 10) && ![12, 13, 14].includes(hours % 100)) return `Через ${hours} часа`;
  return `Через ${hours} часов`;
}

function fmtDue(dueAt: string): string {
  const date = new Date(dueAt);
  if (!Number.isFinite(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("ru-RU", {
    timeZone: "Asia/Vladivostok",
    day: "2-digit",
    month: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("day")}.${get("month")} в ${get("hour")}:${get("minute")}`;
}

/** Текст напоминания для чата/пуша. */
export function reminderText(reminder: Pick<HomeworkReminder, "title" | "subject" | "offset_hours" | "due_at">): string {
  const due = fmtDue(reminder.due_at);
  const subject = reminder.subject ? ` — ${reminder.subject}` : "";
  return `⏰ ${offsetLabel(reminder.offset_hours)} сдать: «${reminder.title}»${subject}${due ? `, срок ${due}` : ""}`;
}
