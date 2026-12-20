"use client";

/**
 * OS-WORKFLOW-JOBS (инкремент 1): экран «Фоновые задачи».
 *
 * Показывает 6 cron-задач воркера: расписание из `wrangler.toml`, префикс в
 * логах и честный наблюдаемый статус из БД (`GET /api/v1/jobs`). Кнопка
 * «Запустить сейчас» есть только у задачи, у которой действительно есть
 * ручной триггер (`ai-events` → `POST /api/v1/admin/ai-events/run`),
 * у остальных — «только просмотр».
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Loader2, Play, RefreshCw } from "lucide-react";
import { hasToken } from "@/lib/api";
import { adminAiEventsRun, adminJobs } from "@/lib/api/admin";
import { describeApiError } from "@/lib/errors";

type JobStatus = "ok" | "pending" | "stale" | "idle" | "unknown" | "skipped" | "error";

type JobItem = {
  id: string;
  title: string;
  description: string;
  file: string;
  crons: string[];
  schedule_label: string;
  log_prefix: string;
  manual_trigger: { method: string; path: string; label: string } | null;
  status: JobStatus;
  status_label: string;
  evidence: string;
  last_seen_at: string | null;
  details?: Record<string, unknown>;
};

type JobsPayload = {
  generated_at: string;
  service_role: boolean;
  cron_triggers?: { nightly: string; hourly: string };
  run_history: { available: boolean; note: string };
  jobs: JobItem[];
};

type RunMessage = { jobId: string; ok: boolean; text: string };

const STATUS_STYLE: Record<JobStatus, { background: string; color: string; borderColor: string }> = {
  ok: { background: "var(--status-ok-bg)", color: "var(--status-ok-fg)", borderColor: "var(--status-ok-border)" },
  pending: {
    background: "var(--status-pending-bg)",
    color: "var(--status-pending-fg)",
    borderColor: "var(--status-pending-border)",
  },
  stale: { background: "var(--status-warn-bg)", color: "var(--status-warn-fg)", borderColor: "var(--status-warn-border)" },
  idle: {
    background: "var(--status-neutral-bg)",
    color: "var(--status-neutral-fg)",
    borderColor: "var(--status-neutral-border)",
  },
  unknown: {
    background: "var(--status-neutral-bg)",
    color: "var(--status-neutral-fg)",
    borderColor: "var(--status-neutral-border)",
  },
  skipped: {
    background: "var(--status-neutral-bg)",
    color: "var(--status-neutral-fg)",
    borderColor: "var(--status-neutral-border)",
  },
  error: {
    background: "var(--status-critical-bg)",
    color: "var(--status-critical-fg)",
    borderColor: "var(--status-critical-border)",
  },
};

function formatMoment(value: string | null): string {
  if (!value) return "нет наблюдаемого следа";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("ru-RU", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function JobsPanel() {
  const [payload, setPayload] = useState<JobsPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [running, setRunning] = useState("");
  const [runMessage, setRunMessage] = useState<RunMessage | null>(null);

  const load = useCallback(async () => {
    if (!hasToken()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    const response = await adminJobs();
    setLoading(false);
    if (!response.ok) {
      setError(describeApiError(response.error));
      return;
    }
    setPayload(response.data as JobsPayload);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const runNow = useCallback(
    async (job: JobItem) => {
      setRunning(job.id);
      setRunMessage(null);
      const response = await adminAiEventsRun();
      setRunning("");
      if (!response.ok) {
        setRunMessage({ jobId: job.id, ok: false, text: describeApiError(response.error) });
        return;
      }
      const data = (response.data || {}) as Record<string, unknown>;
      const processed = Number(data.processed ?? 0);
      const pending = Number(data.pending ?? 0);
      setRunMessage({
        jobId: job.id,
        ok: true,
        text: `Запущено: просмотрено ${pending}, обработано ${processed}.`,
      });
      await load();
    },
    [load],
  );

  if (!hasToken()) {
    return (
      <div className="card p-6 text-sm text-[var(--muted)]">
        <p className="section-title">Нужен вход</p>
        <Link href="/login" className="btn-primary mt-4 inline-flex">
          Войти
        </Link>
      </div>
    );
  }

  return (
    <section className="space-y-4" aria-label="Фоновые задачи">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-[var(--muted)]">
          {payload
            ? `Проверено: ${formatMoment(payload.generated_at)}`
            : "Расписание cron и следы задач в базе данных."}
        </p>
        <button
          type="button"
          className="btn-secondary inline-flex items-center gap-2"
          disabled={loading}
          onClick={() => void load()}
        >
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Обновить
        </button>
      </div>

      {error ? (
        <div role="alert" className="card p-4 text-sm text-[var(--status-critical-fg)]">
          <b className="block font-semibold">Статус задач недоступен</b>
          <span>{error}</span>
        </div>
      ) : null}

      {loading && !payload ? (
        <p role="status" aria-live="polite" className="inline-flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Читаем задачи…
        </p>
      ) : null}

      {payload && !payload.service_role ? (
        <div
          role="status"
          className="card p-4 text-sm"
          style={{
            background: "var(--status-warn-bg)",
            color: "var(--status-warn-fg)",
            borderColor: "var(--status-warn-border)",
          }}
        >
          SUPABASE_SERVICE_ROLE_KEY не настроен — задачи честно пропускаются, поэтому статусы ниже «Пропускается».
        </div>
      ) : null}

      {payload ? (
        <>
          <div className="grid gap-3 md:grid-cols-2">
            {payload.jobs.map((job) => {
              const style = STATUS_STYLE[job.status] || STATUS_STYLE.unknown;
              const isRunning = running === job.id;
              return (
                <article key={job.id} className="card" aria-label={job.title} data-job={job.id}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h2 className="text-base font-bold text-[var(--text)]">{job.title}</h2>
                    <span
                      className="inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold"
                      style={style}
                      data-status={job.status}
                    >
                      {job.status_label}
                    </span>
                  </div>

                  <p className="mt-1 text-sm text-[var(--muted)]">{job.description}</p>

                  <dl className="mt-3 space-y-1.5 text-sm">
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-[var(--muted)]">Расписание:</dt>
                      <dd className="font-semibold text-[var(--text)]">
                        {job.schedule_label}{" "}
                        <code className="rounded-xl bg-[var(--surface-muted)] px-2 py-0.5 text-xs">
                          {job.crons.join(" · ")}
                        </code>
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-[var(--muted)]">След в логах:</dt>
                      <dd>
                        <code className="rounded-xl bg-[var(--surface-muted)] px-2 py-0.5 text-xs">
                          {job.log_prefix}
                        </code>
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-[var(--muted)]">Последний след в БД:</dt>
                      <dd className="text-[var(--text)]">
                        {formatMoment(job.last_seen_at)}
                      </dd>
                    </div>
                    <div className="flex flex-wrap gap-x-2">
                      <dt className="text-[var(--muted)]">Проверка:</dt>
                      <dd className="text-[var(--text)]">{job.evidence}</dd>
                    </div>
                  </dl>

                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    {job.manual_trigger ? (
                      <button
                        type="button"
                        className="btn-secondary inline-flex min-h-[44px] items-center gap-2"
                        disabled={isRunning}
                        onClick={() => void runNow(job)}
                      >
                        {isRunning ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
                        {isRunning ? "Запускаем…" : job.manual_trigger.label || "Запустить сейчас"}
                      </button>
                    ) : (
                      <span className="text-xs text-[var(--muted)]">Только просмотр — ручного запуска нет.</span>
                    )}
                  </div>

                  {runMessage && runMessage.jobId === job.id ? (
                    <p
                      role="status"
                      className="mt-2 text-xs font-semibold"
                      style={{ color: runMessage.ok ? "var(--status-ok-fg)" : "var(--status-critical-fg)" }}
                    >
                      {runMessage.text}
                    </p>
                  ) : null}
                </article>
              );
            })}
          </div>

          <p className="text-xs text-[var(--muted)]">{payload.run_history.note}</p>
        </>
      ) : !error && !loading ? (
        <div className="card p-6 text-sm text-[var(--muted)]">Список задач пуст.</div>
      ) : null}
    </section>
  );
}

export default JobsPanel;
