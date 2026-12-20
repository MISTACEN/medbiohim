import type { Env } from "../../env";
import { createServiceClient } from "../../lib/supabase";
import { serviceRoleConfigured } from "../../jobs/account-deletion";
import {
  CRON_HOURLY,
  CRON_NIGHTLY,
  JOB_STATUS_LABELS,
  errorMessage,
  type JobProbeResult,
  type JobStatusItem,
  type JobsStatusPayload,
} from "./core";
import { JOBS } from "./registry";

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
