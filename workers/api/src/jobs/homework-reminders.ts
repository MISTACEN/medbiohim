/**
 * У-650: cron-джоба уведомлений и напоминаний о домашних заданиях.
 *
 * До неё `lib/homework-reminders.ts` (24 ч / 2 ч до срока, окно доставки час,
 * ключ `id:offset`) был чистым модулем, который никто не вызывал, а in-app
 * `notifications` о новых ДЗ не создавались вовсе. Джоба делает две вещи за
 * один запуск (cron ходит каждый час):
 *
 *  1. `assigned` — свежие групповые ДЗ получают in-app `kind=homework` всем
 *     активным участникам группы (кроме автора). Тот же хелпер вызывается из
 *     маршрута создания ДЗ, поэтому здесь повтор лишь проверит ключ и ничего
 *     не вставит — `notifyHomeworkAssigned` идемпотентен по `payload.key`.
 *  2. `reminders` — по заданиям, срок которых попадает в окно напоминаний,
 *     для каждого несдавшего студента срабатывает `dueHomeworkReminders`.
 *     Каждое напоминание пишется в `notifications` (kind=homework) ровно один
 *     раз: отметка — `payload.key = userReminderKey(userId, reminder)`.
 *     Привязанному Telegram-аккаунту (`telegram_accounts`) то же напоминание
 *     дублируется в личку через бота (`TELEGRAM_NOTIFY_URL` / binding
 *     `TELEGRAM_BOT`), как это уже делает `notifyGroupNewHomework`.
 *
 * Без service-role джоба честно сообщает `skipped: true, reason` — не выдаёт
 * нули за успех. Ошибка по одному студенту не останавливает остальных.
 */
import type { Env } from "../env";
import { createServiceClient } from "../lib/supabase";
import {
  HOMEWORK_KIND,
  homeworkAssignedKey,
  homeworkReminderNotification,
  homeworkSubjectName,
  notifyHomeworkAssigned,
  type HomeworkNotifyInput,
} from "../lib/notifications";
import {
  REMINDER_GRACE_MINUTES,
  REMINDER_OFFSETS_HOURS,
  dueHomeworkReminders,
  reminderText,
  userReminderKey,
  type ReminderHomeworkRow,
} from "../lib/homework-reminders";

/** Сколько заданий разбираем за один запуск: cron не должен работать минутами. */
export const REMINDER_SWEEP_LIMIT = 200;
/** Сколько участников группы читаем на одно задание. */
export const REMINDER_MEMBERS_LIMIT = 500;
/** Сколько часов назад созданные ДЗ ещё догоняем уведомлением `assigned`. */
export const ASSIGNED_LOOKBACK_HOURS = 48;

export type HomeworkReminderSweepResult = {
  /** Групповых заданий, срок которых попал в окно напоминаний. */
  found: number;
  /** Сработавших напоминаний до дедупликации (студент × смещение). */
  reminders: number;
  /** Вставлено in-app уведомлений о новых ДЗ. */
  assigned: number;
  /** Вставлено in-app напоминаний `kind=homework`. */
  notified: number;
  /** Напоминаний, уже отмеченных отправленными (пропущены). */
  duplicates: number;
  /** Доставлено личных сообщений в Telegram. */
  telegram: number;
  /** Ошибки вставки/доставки по отдельным адресатам. */
  failed: number;
  skipped: boolean;
  reason?: "service_role_missing" | "bad_clock" | "db_unavailable";
};

export type ReminderSweepDeps = {
  createClient?: (env: Env) => any | null;
  now?: Date | string | number;
  offsetsHours?: readonly number[];
  graceMinutes?: number;
  limit?: number;
  log?: (message: string, payload?: unknown) => void;
  fetchImpl?: (url: string, init?: RequestInit) => Promise<Response>;
};

function escapeHtml(value: string): string {
  return String(value || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/**
 * Личное напоминание в Telegram через бота: `{ chat_id, html }` на
 * `TELEGRAM_NOTIFY_URL` с общим секретом. Возвращает:
 *  - `skipped` — канал не настроен (нет URL/секрета/чата);
 *  - `sent` — бот ответил 2xx;
 *  - `failed` — бот/сеть не доставили.
 */
async function sendTelegramReminder(
  env: Env,
  fetchImpl: (url: string, init?: RequestInit) => Promise<Response>,
  telegramUserId: number | string,
  html: string
): Promise<"sent" | "skipped" | "failed"> {
  const url = String(env?.TELEGRAM_NOTIFY_URL || "").trim();
  const secret = String(env?.TELEGRAM_INTERNAL_SECRET || env?.TELEGRAM_WEBHOOK_SECRET || "").trim();
  const chatId = Number(telegramUserId);
  if (!url || !secret || !Number.isFinite(chatId)) return "skipped";
  const botBinding = (env as any).TELEGRAM_BOT;
  const doFetch: (u: string, i?: RequestInit) => Promise<Response> =
    botBinding && typeof botBinding.fetch === "function"
      ? (u, i) => botBinding.fetch(u, i)
      : fetchImpl;
  try {
    const response = await doFetch(url, {
      method: "POST",
      headers: { "content-type": "application/json", "x-medbiohim-internal": secret },
      body: JSON.stringify({ chat_id: chatId, html }),
    });
    return response?.ok ? "sent" : "failed";
  } catch {
    return "failed";
  }
}

function doneUserIds(progress: any[] | null, submissions: any[] | null): Set<string> {
  const done = new Set<string>();
  for (const row of progress || []) {
    if (row?.completed === true) done.add(String(row?.user_id || ""));
  }
  for (const row of submissions || []) {
    const status = String(row?.status || "").toLowerCase();
    if (["submitted", "graded", "accepted", "done"].includes(status)) {
      done.add(String(row?.user_id || ""));
    }
  }
  done.delete("");
  return done;
}

export async function runHomeworkReminderSweep(
  env: Env,
  deps: ReminderSweepDeps = {}
): Promise<HomeworkReminderSweepResult> {
  const log = deps.log ?? ((message: string, payload?: unknown) => console.log(message, payload ?? ""));
  const skipped = (
    reason: HomeworkReminderSweepResult["reason"]
  ): HomeworkReminderSweepResult => ({
    found: 0,
    reminders: 0,
    assigned: 0,
    notified: 0,
    duplicates: 0,
    telegram: 0,
    failed: 0,
    skipped: true,
    reason,
  });

  const nowMs = new Date(deps.now ?? Date.now()).getTime();
  if (!Number.isFinite(nowMs)) return skipped("bad_clock");

  const factory = deps.createClient ?? ((e: Env) => createServiceClient(e));
  const db = factory(env);
  if (!db) {
    log("[homework-reminders] service_role не настроен — напоминания не отправляются");
    return skipped("service_role_missing");
  }

  const offsets = (deps.offsetsHours?.length ? deps.offsetsHours : REMINDER_OFFSETS_HOURS).filter(
    (hours) => Number.isFinite(hours) && hours > 0
  );
  const graceMinutes = Number.isFinite(deps.graceMinutes)
    ? Number(deps.graceMinutes)
    : REMINDER_GRACE_MINUTES;
  const maxOffsetMs = Math.max(...offsets) * 3600_000;
  const horizon = new Date(nowMs + maxOffsetMs + graceMinutes * 60_000);
  const limit = deps.limit ?? REMINDER_SWEEP_LIMIT;
  const fetchImpl = deps.fetchImpl ?? ((url: string, init?: RequestInit) => fetch(url, init));
  const result: HomeworkReminderSweepResult = {
    found: 0,
    reminders: 0,
    assigned: 0,
    notified: 0,
    duplicates: 0,
    telegram: 0,
    failed: 0,
    skipped: false,
  };

  // 1. Свежие ДЗ: in-app уведомление о назначении (идемпотентно по ключу).
  try {
    const { data: fresh, error: freshError } = await db
      .from("homeworks")
      .select("id,title,due_at,due_date,group_id,created_by,subjects(name)")
      .not("group_id", "is", null)
      .neq("status", "archived")
      .gte("created_at", new Date(nowMs - ASSIGNED_LOOKBACK_HOURS * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(limit);
    if (freshError) throw freshError;
    for (const homework of (fresh || []) as HomeworkNotifyInput[]) {
      const outcome = await notifyHomeworkAssigned(db, homework, {
        key: homeworkAssignedKey(String(homework.id)),
        actorId: homework.created_by || null,
      });
      result.assigned += outcome.inserted;
    }
  } catch (assignedError) {
    result.failed += 1;
    log("[homework-reminders] уведомления о новых ДЗ не созданы", assignedError);
  }

  // 2. Напоминания о скором сроке.
  try {
    const { data: homeworks, error: homeworksError } = await db
      .from("homeworks")
      .select("id,title,due_at,due_date,group_id,status,created_by,subjects(name)")
      .not("group_id", "is", null)
      .neq("status", "archived")
      .gte("due_at", new Date(nowMs).toISOString())
      .lte("due_at", horizon.toISOString())
      .order("due_at", { ascending: true })
      .limit(limit);
    if (homeworksError) throw homeworksError;

    for (const homework of (homeworks || []) as any[]) {
      const homeworkId = String(homework?.id || "");
      const groupId = String(homework?.group_id || "");
      if (!homeworkId || !groupId) continue;
      result.found += 1;

      const [{ data: members }, { data: progress }, { data: submissions }] = await Promise.all([
        db
          .from("group_memberships")
          .select("user_id")
          .eq("group_id", groupId)
          .eq("is_active", true)
          .limit(REMINDER_MEMBERS_LIMIT),
        db.from("homework_progress").select("user_id,completed").eq("homework_id", homeworkId).limit(1000),
        db.from("homework_submissions").select("user_id,status").eq("homework_id", homeworkId).limit(1000),
      ]);
      const done = doneUserIds(progress, submissions);
      const subjectName = homeworkSubjectName(homework);
      const userIds: string[] = [
        ...new Set(
          ((members || []) as any[]).map((row) => String(row?.user_id || "")).filter(Boolean)
        ),
      ];

      for (const userId of userIds) {
        if (done.has(userId)) continue;
        const rows: ReminderHomeworkRow[] = [
          {
            id: homeworkId,
            title: homework.title,
            due_at: homework.due_at,
            due_date: homework.due_date,
            subject_name: subjectName,
            my_status: "pending",
          },
        ];
        const reminders = dueHomeworkReminders(rows, {
          now: nowMs,
          offsetsHours: offsets,
          graceMinutes,
        });
        for (const reminder of reminders) {
          result.reminders += 1;
          const key = userReminderKey(userId, reminder);
          try {
            const { data: existing } = await db
              .from("notifications")
              .select("id")
              .eq("user_id", userId)
              .eq("kind", HOMEWORK_KIND)
              .contains("payload", { key })
              .limit(1);
            if (((existing || []) as any[]).length) {
              result.duplicates += 1;
              continue;
            }
            const text = reminderText(reminder);
            const notification = homeworkReminderNotification(userId, reminder, key, text);
            const { error: insertError } = await db.from("notifications").insert(notification);
            if (insertError) {
              result.failed += 1;
              log("[homework-reminders] напоминание не записано", insertError);
              continue;
            }
            result.notified += 1;

            // Личка в Telegram — только привязанному аккаунту.
            try {
              const { data: telegram } = await db
                .from("telegram_accounts")
                .select("telegram_user_id")
                .eq("user_id", userId)
                .maybeSingle();
              const telegramId = (telegram as any)?.telegram_user_id;
              if (telegramId) {
                const delivery = await sendTelegramReminder(env, fetchImpl, telegramId, escapeHtml(text));
                if (delivery === "sent") result.telegram += 1;
                else if (delivery === "failed") result.failed += 1;
              }
            } catch (telegramError) {
              result.failed += 1;
              log("[homework-reminders] Telegram не доставлен", telegramError);
            }
          } catch (notifyError) {
            result.failed += 1;
            log("[homework-reminders] напоминание не обработано", notifyError);
          }
        }
      }
    }
  } catch (remindersError) {
    log("[homework-reminders] задания не прочитаны", remindersError);
    return { ...result, skipped: true, reason: "db_unavailable" };
  }

  log("[homework-reminders] итог", {
    found: result.found,
    reminders: result.reminders,
    assigned: result.assigned,
    notified: result.notified,
    duplicates: result.duplicates,
    telegram: result.telegram,
    failed: result.failed,
  });
  return result;
}
