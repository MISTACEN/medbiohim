import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAdmin, type AuthVariables } from "../middleware/auth";
import { collectJobsStatus } from "./jobs-status/collect";

/**
 * OS-WORKFLOW-JOBS: видимость фоновых задач воркера.
 *
 * Сбор данных вынесен в `./jobs-status/` (core, probes, registry, collect);
 * здесь — только Hono-роутер и публичные реэкспорты для совместимости.
 */
export { collectJobsStatus, type CollectJobsStatusOptions } from "./jobs-status/collect";
export {
  CRON_HOURLY,
  CRON_NIGHTLY,
  JOB_STATUS_LABELS,
  type JobDefinition,
  type JobManualTrigger,
  type JobProbeResult,
  type JobStatus,
  type JobStatusItem,
  type JobsStatusPayload,
} from "./jobs-status/core";
export { JOBS } from "./jobs-status/registry";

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
