/**
 * In-app уведомления (таблица `notifications`) — У-650.
 *
 * У `notifications` нет insert-политики для клиента (см.
 * `routes/community/shared.ts`), поэтому строки пишет только service-role.
 * Здесь собраны правила, которые раньше были размазаны по маршрутам:
 *
 *  - `homework` — новое задание группе и напоминание о сроке студенту;
 *  - `group_join` — заявка в группу: старосте(ам) о новой заявке, студенту —
 *    решение по его заявке.
 *
 * Повтор не плодит дублей: ключ события лежит в `payload.key`, и перед
 * вставкой проверяется, нет ли уже строки с этим ключом у адресата. Для
 * новых ДЗ и напоминаний это обязательно (cron ходит каждый час), для заявок —
 * страховка от повторного вызова. Ошибка уведомления никогда не ломает
 * основной ответ/джобу: хелперы ловят исключения и возвращают счётчики.
 */
import { homeworkDueAt, type HomeworkReminder } from "./homework-reminders.ts";

export const HOMEWORK_KIND = "homework";
export const GROUP_JOIN_KIND = "group_join";

export type NotificationRow = {
  user_id: string;
  kind: string;
  title: string;
  body: string | null;
  href: string | null;
  payload: Record<string, unknown>;
};

export type NotifyResult = {
  /** Сколько адресатов нашлось. */
  recipients: number;
  /** Сколько строк реально вставлено. */
  inserted: number;
  /** Сколько пропущено как уже уведомлённые. */
  skipped: number;
};

const EMPTY: NotifyResult = { recipients: 0, inserted: 0, skipped: 0 };

export type HomeworkNotifyInput = {
  id: string;
  title?: string | null;
  due_at?: string | null;
  due_date?: string | null;
  group_id?: string | null;
  created_by?: string | null;
  subject_name?: string | null;
  subjects?: { name?: string | null } | Array<{ name?: string | null }> | null;
};

/** Ключ «уведомление о новом ДЗ уже создано» (один на адресата). */
export function homeworkAssignedKey(homeworkId: string): string {
  return `homework-assigned:${homeworkId}`;
}

/** Ключ «старосте уже сказали про эту заявку». */
export function joinRequestKey(requestId: string | null | undefined): string | null {
  const id = String(requestId || "").trim();
  return id ? `join-request:${id}` : null;
}

/** Название предмета: PostgREST отдаёт связь объектом или массивом. */
export function homeworkSubjectName(homework: HomeworkNotifyInput | null | undefined): string | null {
  const linked = Array.isArray(homework?.subjects) ? homework?.subjects[0] : homework?.subjects;
  const name = linked?.name ?? homework?.subject_name ?? null;
  return name ? String(name) : null;
}

/** Срок задания по-русски, во Владивостоке: «20.12 в 23:59». */
export function homeworkDueLabel(homework: Pick<HomeworkNotifyInput, "due_at" | "due_date">): string {
  const dueAt = homeworkDueAt(homework);
  if (dueAt == null) return "";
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

/** Строка уведомления о новом задании для одного студента. */
export function homeworkAssignedNotification(
  userId: string,
  homework: HomeworkNotifyInput,
  key: string
): NotificationRow | null {
  const homeworkId = String(homework?.id || "").trim();
  if (!userId || !homeworkId) return null;
  const title = String(homework.title || "").trim() || "Задание";
  const subject = homeworkSubjectName(homework);
  const due = homeworkDueLabel(homework);
  const body = [subject, due ? `Срок: ${due}` : ""].filter(Boolean).join(" · ") || "Новое домашнее задание";
  return {
    user_id: userId,
    kind: HOMEWORK_KIND,
    title: `Новое задание: «${title}»`,
    body: body.slice(0, 1000),
    href: "/homework",
    payload: { event: "assigned", homework_id: homeworkId, key },
  };
}

/** Строка уведомления о приближении срока для одного студента. */
export function homeworkReminderNotification(
  userId: string,
  reminder: Pick<HomeworkReminder, "homework_id" | "title" | "offset_hours" | "due_at">,
  key: string,
  body: string
): NotificationRow {
  return {
    user_id: userId,
    kind: HOMEWORK_KIND,
    title: `Скоро срок: «${String(reminder.title || "").trim() || "Задание"}»`,
    body: String(body || "").slice(0, 1000),
    href: "/homework",
    payload: {
      event: "reminder",
      homework_id: String(reminder.homework_id),
      offset_hours: reminder.offset_hours,
      due_at: reminder.due_at,
      key,
    },
  };
}

/**
 * Новое групповое ДЗ → in-app `kind=homework` активным участникам группы,
 * кроме автора задания. Личное задание (без группы) никого не уведомляет.
 * Повторный вызов (cron + мгновенная вставка из маршрута) не дублирует.
 */
export async function notifyHomeworkAssigned(
  db: any,
  homework: HomeworkNotifyInput,
  options: { actorId?: string | null; key?: string } = {}
): Promise<NotifyResult> {
  try {
    const homeworkId = String(homework?.id || "").trim();
    const groupId = String(homework?.group_id || "").trim();
    if (!db || !homeworkId || !groupId) return { ...EMPTY };
    const key = options.key || homeworkAssignedKey(homeworkId);
    const { data: members, error: membersError } = await db
      .from("group_memberships")
      .select("user_id")
      .eq("group_id", groupId)
      .eq("is_active", true)
      .limit(500);
    if (membersError) {
      console.error("[notifications:homework-assigned] участники не прочитаны", membersError);
      return { ...EMPTY };
    }
    const exclude = new Set(
      [homework.created_by, options.actorId].filter(Boolean).map((value) => String(value))
    );
    const userIds: string[] = [
      ...new Set(
        ((members || []) as any[])
          .map((row) => String(row?.user_id || ""))
          .filter((id) => id && !exclude.has(id))
      ),
    ];
    if (!userIds.length) return { ...EMPTY };

    const { data: existing } = await db
      .from("notifications")
      .select("user_id")
      .eq("kind", HOMEWORK_KIND)
      .contains("payload", { key })
      .in("user_id", userIds)
      .limit(1000);
    const already = new Set(((existing || []) as any[]).map((row) => String(row?.user_id || "")));
    const rows = userIds
      .filter((userId) => !already.has(userId))
      .map((userId) => homeworkAssignedNotification(userId, homework, key))
      .filter(Boolean) as NotificationRow[];
    if (!rows.length) {
      return { recipients: userIds.length, inserted: 0, skipped: already.size };
    }
    const { error: insertError } = await db.from("notifications").insert(rows);
    if (insertError) {
      console.error("[notifications:homework-assigned] вставка не удалась", insertError);
      return { recipients: userIds.length, inserted: 0, skipped: already.size };
    }
    return { recipients: userIds.length, inserted: rows.length, skipped: already.size };
  } catch (error) {
    console.error("[notifications:homework-assigned]", String(error));
    return { ...EMPTY };
  }
}

export type JoinRequestNotifyInput = {
  groupId: string;
  groupName?: string | null;
  requestId?: string | null;
  applicantId?: string | null;
  applicantName?: string | null;
  message?: string | null;
};

/** Как подписать заявителя: имя из профиля, иначе email, иначе «Студент». */
async function resolveApplicantName(db: any, input: JoinRequestNotifyInput): Promise<string> {
  const given = String(input.applicantName || "").trim();
  if (given) return given;
  const applicantId = String(input.applicantId || "").trim();
  if (!applicantId) return "Студент";
  try {
    const { data } = await db
      .from("users")
      .select("display_name,full_name,email")
      .eq("id", applicantId)
      .maybeSingle();
    const name = data?.display_name || data?.full_name || data?.email || "";
    return String(name || "").trim() || "Студент";
  } catch {
    return "Студент";
  }
}

/**
 * Новая заявка в группу → in-app `kind=group_join` старосте(ам) этой группы
 * (активные участники с `role_in_group = "starosta"`).
 */
export async function notifyJoinRequestStarostas(
  db: any,
  input: JoinRequestNotifyInput
): Promise<NotifyResult> {
  try {
    const groupId = String(input?.groupId || "").trim();
    if (!db || !groupId) return { ...EMPTY };
    const { data: starostas, error: starostasError } = await db
      .from("group_memberships")
      .select("user_id")
      .eq("group_id", groupId)
      .eq("role_in_group", "starosta")
      .eq("is_active", true)
      .limit(20);
    if (starostasError) {
      console.error("[notifications:join-request] старосты не прочитаны", starostasError);
      return { ...EMPTY };
    }
    const userIds: string[] = [
      ...new Set(
        ((starostas || []) as any[]).map((row) => String(row?.user_id || "")).filter(Boolean)
      ),
    ];
    if (!userIds.length) return { ...EMPTY };

    const key = joinRequestKey(input.requestId);
    let already = new Set<string>();
    if (key) {
      const { data: existing } = await db
        .from("notifications")
        .select("user_id")
        .eq("kind", GROUP_JOIN_KIND)
        .contains("payload", { key })
        .in("user_id", userIds)
        .limit(200);
      already = new Set(((existing || []) as any[]).map((row) => String(row?.user_id || "")));
    }

    const applicant = await resolveApplicantName(db, input);
    const groupName = String(input.groupName || "").trim();
    const message = String(input.message || "").trim().slice(0, 500);
    const body = [
      `${applicant} просит принять в группу${groupName ? ` «${groupName}»` : ""}.`,
      message ? `Сообщение: ${message}` : "",
    ]
      .filter(Boolean)
      .join(" ")
      .slice(0, 1000);

    const rows: NotificationRow[] = userIds
      .filter((userId) => !already.has(userId))
      .map((userId) => ({
        user_id: userId,
        kind: GROUP_JOIN_KIND,
        title: "Новая заявка в группу",
        body,
        href: "/group",
        payload: {
          event: "join_request",
          group_id: groupId,
          request_id: input.requestId ? String(input.requestId) : null,
          ...(key ? { key } : {}),
        },
      }));
    if (!rows.length) return { recipients: userIds.length, inserted: 0, skipped: already.size };

    const { error: insertError } = await db.from("notifications").insert(rows);
    if (insertError) {
      console.error("[notifications:join-request] вставка не удалась", insertError);
      return { recipients: userIds.length, inserted: 0, skipped: already.size };
    }
    return { recipients: userIds.length, inserted: rows.length, skipped: already.size };
  } catch (error) {
    console.error("[notifications:join-request]", String(error));
    return { ...EMPTY };
  }
}

/**
 * Решение по заявке в группу → in-app `kind=group_join` заявителю.
 * Нужна маршруту block8 (`/groups/join-requests/:id/decide`), который раньше
 * не уведомлял студента вовсе.
 */
export async function notifyJoinDecision(
  db: any,
  input: { userId: string; approved: boolean; note?: string | null }
): Promise<boolean> {
  try {
    const userId = String(input?.userId || "").trim();
    if (!db || !userId) return false;
    const title = input.approved ? "Заявка в группу одобрена" : "Заявка в группу отклонена";
    const note = String(input.note || "").trim().slice(0, 500);
    const { error: insertError } = await db.from("notifications").insert({
      user_id: userId,
      kind: GROUP_JOIN_KIND,
      title,
      body: note || "Решение старосты группы",
      href: "/",
      payload: { event: "join_decision", approved: Boolean(input.approved) },
    });
    if (insertError) {
      console.error("[notifications:join-decision] вставка не удалась", insertError);
      return false;
    }
    return true;
  } catch (error) {
    console.error("[notifications:join-decision]", String(error));
    return false;
  }
}
