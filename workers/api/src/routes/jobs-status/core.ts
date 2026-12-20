import { MISSING_TABLE } from "../../lib/module-access-rules";

export const CRON_NIGHTLY = "17 3 * * *";
export const CRON_HOURLY = "17 * * * *";

export const NIGHTLY_FRESH_MS = 26 * 3600_000;
export const HOURLY_FRESH_MS = 75 * 60_000;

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

export function errorCode(error: unknown): string {
  const record = (error || {}) as Record<string, unknown>;
  return String(record.code ?? "");
}

export function errorMessage(error: unknown): string {
  if (!error) return "неизвестная ошибка";
  if (typeof error === "string") return error;
  const record = error as Record<string, unknown>;
  return String(record.message ?? record.error ?? record.code ?? "неизвестная ошибка");
}

/** Ошибка чтения БД превращается в честный статус, а не в «всё хорошо». */
export function probeFailure(error: unknown, table: string): JobProbeResult {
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

export function iso(value: unknown): string | null {
  if (!value) return null;
  const ms = Date.parse(String(value));
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

export function isFresh(lastSeen: string | null, windowMs: number, now: Date): boolean {
  if (!lastSeen) return false;
  const ms = Date.parse(lastSeen);
  if (!Number.isFinite(ms)) return false;
  return now.getTime() - ms <= windowMs;
}

export function num(value: unknown): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
}
