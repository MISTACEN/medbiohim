import { ACTIVITY_RETENTION_DAYS } from "../../jobs/activity-prune";
import { academicYearStart, autoCourse } from "../../lib/groupIdentity";
import { AGENT_PLAN_KIND, agentDay } from "../../lib/exam-agent";
import {
  HOURLY_FRESH_MS,
  NIGHTLY_FRESH_MS,
  iso,
  isFresh,
  num,
  probeFailure,
  type JobProbeResult,
} from "./core";

/** 1. account-deletion: просроченные запросы на удаление аккаунта. */
export async function probeAccountDeletion(service: any, now: Date): Promise<JobProbeResult> {
  const table = "account_deletion_requests";
  const nowIso = now.toISOString();
  const dueRes = await service
    .from(table)
    .select("id", { count: "exact", head: true })
    .is("cancelled_at", null)
    .is("executed_at", null)
    .lte("scheduled_for", nowIso);
  if (dueRes.error) return probeFailure(dueRes.error, table);
  const due = num(dueRes.count);

  const activeRes = await service
    .from(table)
    .select("id", { count: "exact", head: true })
    .is("cancelled_at", null)
    .is("executed_at", null);
  const active = activeRes.error ? null : num(activeRes.count);

  const lastRes = await service
    .from(table)
    .select("executed_at")
    .not("executed_at", "is", null)
    .order("executed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastRes.error) return probeFailure(lastRes.error, table);
  const lastExecuted = iso(lastRes.data?.executed_at);

  let result: JobProbeResult;
  if (due > 0) {
    result = {
      status: "pending",
      evidence: `просрочено запросов на удаление: ${due} — их заберёт ночной cron`,
      last_seen_at: lastExecuted,
    };
  } else if (lastExecuted && isFresh(lastExecuted, NIGHTLY_FRESH_MS, now)) {
    result = {
      status: "ok",
      evidence: `последнее исполнение: ${lastExecuted}`,
      last_seen_at: lastExecuted,
    };
  } else if (lastExecuted) {
    result = {
      status: "stale",
      evidence: `последнее исполнение ${lastExecuted} старше 26 ч — проверьте логи воркера`,
      last_seen_at: lastExecuted,
    };
  } else {
    result = {
      status: "idle",
      evidence: `активных запросов на удаление: ${active ?? "?"}, исполнений в журнале нет`,
      last_seen_at: null,
    };
  }
  result.details = { due, active, last_executed_at: lastExecuted };
  return result;
}

/** 2. course-rollover: сверка course_number групп с календарём (1 сентября). */
export async function probeCourseRollover(service: any, now: Date): Promise<JobProbeResult> {
  const table = "groups";
  const { data, error } = await service
    .from(table)
    .select("id,name,admission_year,course_number,is_active")
    .limit(500);
  if (error) return probeFailure(error, table);

  const rows = Array.isArray(data) ? data : [];
  let checked = 0;
  let mismatched = 0;
  for (const row of rows) {
    if (!row || row.is_active === false) continue;
    const expected = autoCourse(row.admission_year, now);
    if (expected == null) continue;
    checked += 1;
    if (Number(row.course_number) !== expected) mismatched += 1;
  }

  let result: JobProbeResult;
  if (mismatched > 0) {
    result = {
      status: "pending",
      evidence: `групп с устаревшим курсом: ${mismatched} из ${checked} — ночной cron пересчитает`,
      last_seen_at: null,
    };
  } else if (checked === 0) {
    result = {
      status: "idle",
      evidence: "активных групп с годом поступления не найдено",
      last_seen_at: null,
    };
  } else {
    result = {
      status: "ok",
      evidence: `курс совпадает с календарём у всех активных групп (${checked})`,
      last_seen_at: null,
    };
  }
  result.details = {
    checked,
    mismatched,
    academic_year_start: academicYearStart(now),
    note: "последний запуск виден только в логах воркера",
  };
  return result;
}

/** 3. activity-prune: сколько записей ленты старше срока хранения. */
export async function probeActivityPrune(service: any, now: Date): Promise<JobProbeResult> {
  const table = "activity_events";
  const cutoff = new Date(now.getTime() - ACTIVITY_RETENTION_DAYS * 86400000).toISOString();
  const { count, error } = await service
    .from(table)
    .select("id", { count: "exact", head: true })
    .lt("created_at", cutoff);
  if (error) return probeFailure(error, table);

  const old = num(count);
  return {
    status: old > 0 ? "pending" : "ok",
    evidence:
      old > 0
        ? `записей старше ${ACTIVITY_RETENTION_DAYS} дней: ${old} — ночной cron почистит`
        : `записей старше ${ACTIVITY_RETENTION_DAYS} дней нет — чистить нечего`,
    last_seen_at: null,
    details: {
      retention_days: ACTIVITY_RETENTION_DAYS,
      old_rows: old,
      cutoff,
      note: "последний запуск виден только в логах воркера",
    },
  };
}

/** 4. ai-events: очередь событий AI-контура и след последнего разбора. */
export async function probeAiEvents(service: any, now: Date): Promise<JobProbeResult> {
  const table = "ai_events";
  const pendingRes = await service
    .from(table)
    .select("id", { count: "exact", head: true })
    .is("processed_at", null);
  if (pendingRes.error) return probeFailure(pendingRes.error, table);
  const pending = num(pendingRes.count);

  const lastRes = await service
    .from(table)
    .select("processed_at")
    .not("processed_at", "is", null)
    .order("processed_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastRes.error) return probeFailure(lastRes.error, table);
  const lastProcessed = iso(lastRes.data?.processed_at);

  let result: JobProbeResult;
  if (pending > 0) {
    result = {
      status: "pending",
      evidence: `необработанных событий: ${pending} — разберёт ночной cron или кнопка «Запустить сейчас»`,
      last_seen_at: lastProcessed,
    };
  } else if (lastProcessed && isFresh(lastProcessed, NIGHTLY_FRESH_MS, now)) {
    result = {
      status: "ok",
      evidence: `последний разбор: ${lastProcessed}`,
      last_seen_at: lastProcessed,
    };
  } else if (lastProcessed) {
    result = {
      status: "stale",
      evidence: `последний разбор ${lastProcessed} старше 26 ч — проверьте логи воркера`,
      last_seen_at: lastProcessed,
    };
  } else {
    result = {
      status: "idle",
      evidence: "необработанных событий нет, следов разбора в журнале нет",
      last_seen_at: null,
    };
  }
  result.details = { pending, last_processed_at: lastProcessed };
  return result;
}

/** 5. exam-agent: пункты «двойника» на завтра и активные планы. */
export async function probeExamAgent(service: any, now: Date): Promise<JobProbeResult> {
  const day = agentDay(now, 1);
  const plansRes = await service
    .from("study_plans")
    .select("id", { count: "exact", head: true })
    .eq("event_kind", AGENT_PLAN_KIND)
    .eq("status", "active");
  if (plansRes.error) return probeFailure(plansRes.error, "study_plans");
  const plans = num(plansRes.count);

  const itemsRes = await service
    .from("study_agent_items")
    .select("id", { count: "exact", head: true })
    .eq("day", day);
  if (itemsRes.error) return probeFailure(itemsRes.error, "study_agent_items");
  const items = num(itemsRes.count);

  const lastRes = await service
    .from("study_agent_items")
    .select("created_at")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  const lastCreated = lastRes.error ? null : iso(lastRes.data?.created_at);

  let result: JobProbeResult;
  if (items > 0) {
    result = {
      status: "ok",
      evidence: `на ${day} подготовлено пунктов: ${items}`,
      last_seen_at: lastCreated,
    };
  } else if (plans === 0) {
    result = {
      status: "idle",
      evidence: `активных планов «двойника» нет (на ${day} пунктов 0)`,
      last_seen_at: lastCreated,
    };
  } else {
    result = {
      status: "pending",
      evidence: `активных планов: ${plans}, на ${day} пунктов 0 — ночной cron подготовит`,
      last_seen_at: lastCreated,
    };
  }
  result.details = { day, active_plans: plans, items_for_day: items, last_created_at: lastCreated };
  return result;
}

/** 6. homework-reminders: след уведомлений kind=homework и ближайшие сроки. */
export async function probeHomeworkReminders(service: any, now: Date): Promise<JobProbeResult> {
  const table = "notifications";
  const lastRes = await service
    .from(table)
    .select("created_at")
    .eq("kind", "homework")
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (lastRes.error) return probeFailure(lastRes.error, table);
  const lastAt = iso(lastRes.data?.created_at);

  const horizon = new Date(now.getTime() + 24 * 3600_000).toISOString();
  const dueRes = await service
    .from("homeworks")
    .select("id", { count: "exact", head: true })
    .not("group_id", "is", null)
    .neq("status", "archived")
    .gte("due_at", now.toISOString())
    .lte("due_at", horizon);
  const dueSoon = dueRes.error ? null : num(dueRes.count);

  let result: JobProbeResult;
  if (lastAt && isFresh(lastAt, HOURLY_FRESH_MS, now)) {
    result = {
      status: "ok",
      evidence: `последнее уведомление о ДЗ: ${lastAt}`,
      last_seen_at: lastAt,
    };
  } else if (lastAt) {
    result = {
      status: "stale",
      evidence: `последнее уведомление о ДЗ ${lastAt} старше 75 мин — cron почасовой, проверьте логи воркера`,
      last_seen_at: lastAt,
    };
  } else if ((dueSoon ?? 0) > 0) {
    result = {
      status: "pending",
      evidence: `уведомлений kind=homework ещё не было; ДЗ в окне 24 ч: ${dueSoon}`,
      last_seen_at: null,
    };
  } else {
    result = {
      status: "idle",
      evidence: "уведомлений kind=homework ещё не было, ближайших ДЗ в окне 24 ч нет",
      last_seen_at: null,
    };
  }
  result.details = { last_notification_at: lastAt, due_within_24h: dueSoon };
  return result;
}
