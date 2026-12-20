import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAdmin, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { serviceRoleConfigured } from "../jobs/account-deletion";
import { ACTIVITY_RETENTION_DAYS } from "../jobs/activity-prune";
import { academicYearStart, autoCourse } from "../lib/groupIdentity";
import { AGENT_PLAN_KIND, agentDay } from "../lib/exam-agent";
import { MISSING_TABLE } from "../lib/module-access-rules";

/**
 * OS-WORKFLOW-JOBS (инкремент 1): видимость фоновых задач воркера.
 *
 * Что есть на самом деле:
 *  - 6 cron-задач в `workers/api/src/jobs/` и 2 триггера в `wrangler.toml`
 *    (`17 3 * * *` — ночные, `17 * * * *` — почасовые);
 *  - результат каждой задачи пишется только в логи Cloudflare Worker
 *    (`console.log("[имя] результат", ...)`), таблицы прогонов нет;
 *  - ручной запуск есть только у разбора событий AI-контура
 *    (`POST /api/v1/admin/ai-events/run`).
 *
 * Поэтому статус здесь — не выдуманный «успех из ниоткуда», а то, что реально
 * видно в БД: следы последней работы (processed_at, executed_at, created_at) и
 * наличие работы, которую задача должна забрать. Где следа нет — так и сказано
 * (`unknown` / `idle`), а не зелёная галочка.
 */
export const CRON_NIGHTLY = "17 3 * * *";
export const CRON_HOURLY = "17 * * * *";

const NIGHTLY_FRESH_MS = 26 * 3600_000;
const HOURLY_FRESH_MS = 75 * 60_000;

export type JobStatus = "ok" | "pending" | "stale" | "idle" | "unknown" | "skipped" | "error";

export const JOB_STATUS_LABELS: Readonly<Record<JobStatus, string>> = {
  ok: "Есть свежие следы",
  pending: "Ждёт cron",
  stale: "Следы устарели",
  idle: "Работы нет",
  unknown: "Не видно из БД",
  skipped: "Пропускается",
  error: "Ошибка проверки",
};

export type JobManualTrigger = {
  method: "POST";
  path: string;
  label: string;
};

export type JobProbeResult = {
  status: JobStatus;
  /** Что именно проверено в БД — короткая фраза для карточки. */
  evidence: string;
  last_seen_at: string | null;
  details?: Record<string, unknown>;
};

export type JobDefinition = {
  id: string;
  title: string;
  description: string;
  /** Файл задачи — чтобы из UI было понятно, где код. */
  file: string;
  crons: string[];
  schedule_label: string;
  /** Префикс строки результата в логах воркера. */
  log_prefix: string;
  manual_trigger: JobManualTrigger | null;
  probe: (service: any, now: Date) => Promise<JobProbeResult>;
};

export type JobStatusItem = Omit<JobDefinition, "probe"> & {
  status: JobStatus;
  status_label: string;
  evidence: string;
  last_seen_at: string | null;
  details: Record<string, unknown>;
};

export type JobsStatusPayload = {
  generated_at: string;
  service_role: boolean;
  cron_triggers: { nightly: string; hourly: string };
  run_history: { available: boolean; note: string };
  jobs: JobStatusItem[];
};

function errorCode(error: unknown): string {
  const record = (error || {}) as Record<string, unknown>;
  return String(record.code ?? "");
}

function errorMessage(error: unknown): string {
  if (!error) return "неизвестная ошибка";
  if (typeof error === "string") return error;
  const record = error as Record<string, unknown>;
  return String(record.message ?? record.error ?? record.code ?? "неизвестная ошибка");
}

/** Ошибка чтения БД превращается в честный статус, а не в «всё хорошо». */
function probeFailure(error: unknown, table: string): JobProbeResult {
  if (MISSING_TABLE.has(errorCode(error))) {
    return {
      status: "unknown",
      evidence: `таблица ${table} не найдена (миграция не применена) — задача пропускает этот шаг`,
      last_seen_at: null,
      details: { reason: "table_missing", table },
    };
  }
  return {
    status: "error",
    evidence: `проверка БД не удалась: ${errorMessage(error)}`,
    last_seen_at: null,
    details: { table },
  };
}

function iso(value: unknown): string | null {
  if (!value) return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function isFresh(lastSeen: string | null, windowMs: number, now: Date): boolean {
  if (!lastSeen) return false;
  const ms = Date.parse(lastSeen);
  if (!Number.isFinite(ms)) return false;
  return now.getTime() - ms <= windowMs;
}

function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** 1. account-deletion: просроченные запросы на удаление аккаунта. */
async function probeAccountDeletion(service: any, now: Date): Promise<JobProbeResult> {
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
async function probeCourseRollover(service: any, now: Date): Promise<JobProbeResult> {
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
async function probeActivityPrune(service: any, now: Date): Promise<JobProbeResult> {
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
async function probeAiEvents(service: any, now: Date): Promise<JobProbeResult> {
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
async function probeExamAgent(service: any, now: Date): Promise<JobProbeResult> {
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
async function probeHomeworkReminders(service: any, now: Date): Promise<JobProbeResult> {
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

export const JOBS: readonly JobDefinition[] = [
  {
    id: "account-deletion",
    title: "Удаление аккаунтов по запросу",
    description:
      "Исполняет запросы на удаление с истёкшим grace-периодом через Supabase Admin API под service_role.",
    file: "workers/api/src/jobs/account-deletion.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[account-deletion-sweep]",
    manual_trigger: null,
    probe: probeAccountDeletion,
  },
  {
    id: "course-rollover",
    title: "Пересчёт курса групп",
    description:
      "Приводит course_number групп к правилу «1 сентября — новый курс»; id групп и персональные перекрытия не меняет.",
    file: "workers/api/src/jobs/course-rollover.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[course-rollover]",
    manual_trigger: null,
    probe: probeCourseRollover,
  },
  {
    id: "activity-prune",
    title: "Чистка ленты активности",
    description: `Удаляет события ленты активности старше ${ACTIVITY_RETENTION_DAYS} дней.`,
    file: "workers/api/src/jobs/activity-prune.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[activity-prune]",
    manual_trigger: null,
    probe: probeActivityPrune,
  },
  {
    id: "ai-events",
    title: "Разбор событий AI-контура",
    description:
      "Склеивает серии неверных ответов из ai_events и пишет подсказки в user_question_hints; старое разобранное чистит.",
    file: "workers/api/src/jobs/ai-events.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[ai-events-sweep]",
    manual_trigger: {
      method: "POST",
      path: "/api/v1/admin/ai-events/run",
      label: "Запустить сейчас",
    },
    probe: probeAiEvents,
  },
  {
    id: "exam-agent",
    title: "Ночной агент к экзамену",
    description:
      "Для активных планов exam_agent раскладывает разборы вопросов на завтра в study_agent_items и шлёт отчёт в Telegram.",
    file: "workers/api/src/jobs/exam-agent.ts",
    crons: [CRON_NIGHTLY],
    schedule_label: "каждый день, 03:17 UTC",
    log_prefix: "[exam-agent]",
    manual_trigger: null,
    probe: probeExamAgent,
  },
  {
    id: "homework-reminders",
    title: "Напоминания о домашних заданиях",
    description:
      "Создаёт in-app уведомления о новых групповых ДЗ и напоминания 24 ч / 2 ч до срока; привязанным дублирует в Telegram.",
    file: "workers/api/src/jobs/homework-reminders.ts",
    crons: [CRON_HOURLY],
    schedule_label: "каждый час, в :17 UTC",
    log_prefix: "[homework-reminders]",
    manual_trigger: null,
    probe: probeHomeworkReminders,
  },
];

export type CollectJobsStatusOptions = {
  /** Явный клиент (тесты): null — «service_role не настроен», undefined — создать из env. */
  service?: any | null;
  now?: Date;
  log?: (message: string, payload?: unknown) => void;
};

/**
 * Чистая сборка ответа: расписание из реестра + то, что реально видно в БД.
 * Каждая задача проверяется отдельно — сбой одной не обнуляет остальные.
 */
export async function collectJobsStatus(
  env: Env,
  options: CollectJobsStatusOptions = {},
): Promise<JobsStatusPayload> {
  const now =
    options.now instanceof Date && Number.isFinite(options.now.getTime()) ? options.now : new Date();
  const log = options.log ?? ((message: string, payload?: unknown) => console.warn(message, payload ?? ""));
  const injected = "service" in options;
  const service = injected ? options.service ?? null : createServiceClient(env);
  const serviceRole = injected ? Boolean(service) : serviceRoleConfigured(env);

  const jobs: JobStatusItem[] = [];
  for (const def of JOBS) {
    let result: JobProbeResult;
    if (!service) {
      result = {
        status: "skipped",
        evidence: "SUPABASE_SERVICE_ROLE_KEY не настроен — задача честно пропускается",
        last_seen_at: null,
      };
    } else {
      try {
        result = await def.probe(service, now);
      } catch (error) {
        log("[admin:jobs:probe]", { id: def.id, message: errorMessage(error) });
        result = {
          status: "error",
          evidence: `проверка не выполнена: ${errorMessage(error)}`,
          last_seen_at: null,
        };
      }
    }
    jobs.push({
      id: def.id,
      title: def.title,
      description: def.description,
      file: def.file,
      crons: [...def.crons],
      schedule_label: def.schedule_label,
      log_prefix: def.log_prefix,
      manual_trigger: def.manual_trigger,
      status: result.status,
      status_label: JOB_STATUS_LABELS[result.status],
      evidence: result.evidence,
      last_seen_at: result.last_seen_at ?? null,
      details: result.details ?? {},
    });
  }

  return {
    generated_at: now.toISOString(),
    service_role: serviceRole,
    cron_triggers: { nightly: CRON_NIGHTLY, hourly: CRON_HOURLY },
    run_history: {
      available: false,
      note:
        "Таблицы прогонов пока нет: итог задачи пишется в логи Cloudflare Worker по префиксу. Экран показывает расписание и то, что видно в БД.",
    },
    jobs,
  };
}

const jobsStatus = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/**
 * GET /api/v1/jobs — только администратор (requireAdmin).
 * Регистрация в `workers/api/src/index.ts`: `v1.route("/", jobsStatus)`.
 */
jobsStatus.get("/jobs", requireAdmin, async (c) => {
  const rid = requestId();
  try {
    const payload = await collectJobsStatus(c.env, { now: new Date() });
    return c.json(ok(payload, rid));
  } catch (error) {
    console.error("[admin:jobs]", error instanceof Error ? error.message : String(error));
    const { body, status } = fail(
      "JOBS_STATUS_UNAVAILABLE",
      "Не удалось собрать статус фоновых задач",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }
});

export default jobsStatus;
