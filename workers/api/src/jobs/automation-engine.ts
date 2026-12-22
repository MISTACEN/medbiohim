/**
 * OS-AUTOMATION (этап 1) — движок автоматизаций: один проход по активным
 * правилам в рамках почасового тика cron (дизайн §4, §6, §7).
 *
 * Что делает за тик:
 *  1. читает активные правила (`automation_rules`, лимит 200);
 *  2. для каждого правила проверяет код триггера по белому списку, собирает
 *     факты из источника (time.daily_at — текущее время Владивостока,
 *     event.test_attempt_completed — `activity_events` kind='test_finished'
 *     за последние 2 часа), проверяет условия `evaluateConditions`;
 *  3. на совпавший объект пишет строку в `automation_runs` с ключом
 *     идемпотентности `dedupe_key`; повтор отсекает уникальный индекс
 *     (rule_id, dedupe_key) → `skipped: duplicate`;
 *  4. исполняет действия из белого списка: `notify.inapp` (insert в
 *     `notifications`, kind='automation', payload.key) и `srs.create_card`
 *     (insert в `srs_cards`, source_type='personal', source_id=null);
 *  5. соблюдает лимиты: `max_runs_per_day` (≤ skipped: limit_exceeded),
 *     карточек `srs.create_card` ≤ 3 в сутки на владельца
 *     (≤ skipped: srs_card_limit), 200 правил и 1000 действий за тик.
 *
 * Без service-role, без таблиц (42P01/PGRST205) или при выключенном
 * глобальном флаге `AUTOMATIONS_ENABLED` («1») джоба честно возвращает
 * `{ skipped: true, reason }` и не роняет cron. Ошибка одного правила не
 * валит остальные. Прод-БД здесь не пишется: только через переданный клиент.
 */
import type { Env } from "../env";
import { createServiceClient } from "../lib/supabase";
import {
  ACTIONS,
  SRS_CARDS_PER_DAY,
  TRIGGERS,
  buildFacts,
  dedupeKey,
  evaluateConditions,
  isMissingTableError,
  localTimeVladivostok,
  planActions,
  vladivostokDay,
} from "../lib/automation-rules";

/** Бюджет тика (§6): правил и действий. */
export const AUTOMATION_RULES_PER_TICK = 200;
export const AUTOMATION_ACTIONS_PER_TICK = 1000;
/** Окно чтения activity_events и его лимит (§3). */
export const ACTIVITY_LOOKBACK_HOURS = 2;
export const ACTIVITY_SWEEP_LIMIT = 5000;
/** Карточек srs.create_card в сутки на владельца (§6). */
export const AUTOMATION_SRS_CARDS_PER_DAY = SRS_CARDS_PER_DAY;

export type AutomationSweepResult = {
  /** Активных правил, дошедших до обработки. */
  rules: number;
  /** Правил, по которым условия сработали (до дедупликации). */
  matched: number;
  /** Вставлено строк журнала (выигравшие тик срабатывания). */
  runs: number;
  /** Отсечено как повтор (уникальный ключ). */
  duplicates: number;
  /** Служебных skipped-строк (unknown_trigger / limit_exceeded и т.п.). */
  skippedRuns: number;
  /** Вставлено уведомлений в notifications. */
  notifications: number;
  /** Вставлено карточек в srs_cards. */
  srsCards: number;
  /** Ошибок по отдельным правилам. */
  failed: number;
  /** Правил, отложенных из-за бюджета действий тика. */
  deferred: number;
  skipped: boolean;
  reason?: "service_role_missing" | "table_missing" | "disabled" | "bad_clock" | "db_unavailable";
};

export type AutomationSweepDeps = {
  createClient?: (env: Env) => any | null;
  now?: Date | string | number;
  rulesLimit?: number;
  actionsLimit?: number;
  log?: (message: string, payload?: unknown) => void;
};

const emptyResult = (): AutomationSweepResult => ({
  rules: 0,
  matched: 0,
  runs: 0,
  duplicates: 0,
  skippedRuns: 0,
  notifications: 0,
  srsCards: 0,
  failed: 0,
  deferred: 0,
  skipped: false,
});

const skippedResult = (reason: AutomationSweepResult["reason"]): AutomationSweepResult => ({
  ...emptyResult(),
  skipped: true,
  reason,
});

const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;

function countSrsCardsInRuns(rows: unknown): number {
  let total = 0;
  for (const row of Array.isArray(rows) ? rows : []) {
    const result = Array.isArray((row as any)?.result) ? (row as any).result : [];
    for (const entry of result) {
      if (entry?.type !== "srs.create_card" || entry?.ok !== true) continue;
      const count = Number(entry?.count);
      total += Number.isFinite(count) && count > 0 ? count : 1;
    }
  }
  return total;
}

async function resolveRecipients(db: any, scope: any, ownerId: string): Promise<string[]> {
  const kind = String(scope && typeof scope === "object" ? scope.kind ?? "self" : "self");
  if (kind === "self") return ownerId ? [ownerId] : [];
  if (kind.startsWith("student:")) {
    const id = kind.slice("student:".length).trim();
    return id ? [id] : [];
  }
  if (kind.startsWith("group:")) {
    const groupId = kind.slice("group:".length).trim();
    if (!groupId) return [];
    const { data, error } = await db
      .from("group_memberships")
      .select("user_id")
      .eq("group_id", groupId)
      .eq("is_active", true)
      .limit(500);
    if (error) throw error;
    return [
      ...new Set(
        ((data || []) as any[]).map((row) => String(row?.user_id || "")).filter(Boolean),
      ),
    ];
  }
  return [];
}

export async function runAutomationSweep(
  env: Env,
  deps: AutomationSweepDeps = {},
): Promise<AutomationSweepResult> {
  const log = deps.log ?? ((message: string, payload?: unknown) => console.log(message, payload ?? ""));
  const nowMs = new Date(deps.now ?? Date.now()).getTime();
  if (!Number.isFinite(nowMs)) return skippedResult("bad_clock");
  const nowIso = new Date(nowMs).toISOString();

  // Глобальный выключатель §6: "1" — включено, иначе fail-closed.
  if (String((env as any)?.AUTOMATIONS_ENABLED ?? "") !== "1") {
    log("[automation-engine] выключен: AUTOMATIONS_ENABLED не равен \"1\"");
    return skippedResult("disabled");
  }

  const factory = deps.createClient ?? ((e: Env) => createServiceClient(e));
  let db: any;
  try {
    db = factory(env);
  } catch (error) {
    log("[automation-engine] служебный клиент недоступен", error instanceof Error ? error.message : "error");
    return skippedResult("service_role_missing");
  }
  if (!db) {
    log("[automation-engine] service_role не настроен — автоматизации не исполняются");
    return skippedResult("service_role_missing");
  }

  const rulesLimit = Math.max(1, Math.min(deps.rulesLimit ?? AUTOMATION_RULES_PER_TICK, AUTOMATION_RULES_PER_TICK));
  const actionsLimit = Math.max(1, Math.min(deps.actionsLimit ?? AUTOMATION_ACTIONS_PER_TICK, AUTOMATION_ACTIONS_PER_TICK));
  const day = vladivostokDay(nowMs);
  const localTime = localTimeVladivostok(nowMs);
  const result = emptyResult();
  let actionsUsed = 0;

  // 1. Активные правила.
  let rules: any[] = [];
  try {
    const { data, error } = await db
      .from("automation_rules")
      .select("id,owner_id,title,trigger,conditions,actions,scope,is_active,max_runs_per_day,version")
      .eq("is_active", true)
      .order("created_at", { ascending: true })
      .limit(rulesLimit);
    if (error) throw error;
    rules = Array.isArray(data) ? data : [];
  } catch (error) {
    if (isMissingTableError(error)) {
      log("[automation-engine] таблицы автоматизаций не созданы — пропуск");
      return skippedResult("table_missing");
    }
    log("[automation-engine] правила не прочитаны", error instanceof Error ? error.message : String(error));
    return skippedResult("db_unavailable");
  }

  // activity_events читаем один раз на тик (только если есть event-правило).
  let eventsCache: any[] | null = null;
  const loadEvents = async (): Promise<any[]> => {
    if (eventsCache) return eventsCache;
    try {
      const { data, error } = await db
        .from("activity_events")
        .select("id,user_id,kind,ref_id,payload,created_at")
        .eq("kind", "test_finished")
        .gte("created_at", new Date(nowMs - ACTIVITY_LOOKBACK_HOURS * 3600_000).toISOString())
        .order("created_at", { ascending: false })
        .limit(ACTIVITY_SWEEP_LIMIT);
      if (error) throw error;
      eventsCache = Array.isArray(data) ? data : [];
    } catch (error) {
      log("[automation-engine] activity_events не прочитаны", error instanceof Error ? error.message : String(error));
      eventsCache = [];
    }
    return eventsCache;
  };

  /** Служебная skipped-строка журнала (идемпотентна по уникальному ключу). */
  const insertSkippedRun = async (
    rule: any,
    code: string,
    objectType: string,
    objectId: string,
    errorCode: string,
  ): Promise<void> => {
    try {
      const { error } = await db.from("automation_runs").insert({
        rule_id: rule.id,
        owner_id: rule.owner_id,
        rule_version: Number(rule.version ?? 1) || 1,
        trigger_code: code,
        object_type: objectType,
        object_id: objectId,
        dedupe_key: dedupeKey(String(rule.id), code, objectId, day.date),
        status: "skipped",
        result: [],
        error: errorCode,
        started_at: nowIso,
        finished_at: nowIso,
        created_at: nowIso,
      });
      if (error && error.code !== "23505") {
        log("[automation-engine] skipped-строка не записана", error.code || error.message);
      } else if (!error) {
        result.skippedRuns += 1;
      }
    } catch (error) {
      log("[automation-engine] skipped-строка не записана", error instanceof Error ? error.message : String(error));
    }
  };

  for (const rule of rules) {
    if (actionsUsed >= actionsLimit) {
      result.deferred += 1;
      continue;
    }
    result.rules += 1;
    let currentRunId: string | null = null;
    try {
      const trigger = rule?.trigger && typeof rule.trigger === "object" ? rule.trigger : {};
      const code = String(trigger.code ?? "");
      const def = TRIGGERS[code];

      // Неизвестный/выключенный код триггера — fail-closed, тихий skipped.
      if (!def || !def.usable) {
        await insertSkippedRun(rule, code || "unknown", "day", `rule:${rule.id}`, "unknown_trigger");
        continue;
      }

      const rawActions: any[] = Array.isArray(rule.actions) ? rule.actions : [];
      const badAction = !rawActions.length || rawActions.some((action) => {
        const actionDef = ACTIONS[String(action?.type ?? "")];
        return !actionDef || !actionDef.usable;
      });
      if (badAction) {
        await insertSkippedRun(rule, code, "day", `rule:${rule.id}`, "unknown_action");
        continue;
      }

      type Candidate = { objectType: string; objectId: string; facts: Record<string, unknown> };
      const candidates: Candidate[] = [];

      if (code === "time.daily_at") {
        const params = trigger.params && typeof trigger.params === "object" ? trigger.params : {};
        const at = String(params.at ?? "");
        const days = Array.isArray(params.days)
          ? params.days.map((d: unknown) => Number(d))
          : [1, 2, 3, 4, 5, 6, 7];
        if (TIME_RE.test(at) && days.includes(day.weekday) && localTime >= at) {
          const facts = buildFacts(code, { now: nowMs });
          if (evaluateConditions(rule.conditions, facts)) {
            candidates.push({ objectType: "day", objectId: day.date, facts });
          }
        }
      } else if (code === "event.test_attempt_completed") {
        const events = await loadEvents();
        const minQuestions = Number(trigger?.params?.min_questions ?? 0) || 0;
        for (const event of events) {
          if (String(event?.user_id ?? "") !== String(rule.owner_id ?? "")) continue;
          if (minQuestions > 0) {
            const payload = event?.payload && typeof event.payload === "object" ? event.payload : {};
            const count = Number(payload.questions ?? payload.questions_count ?? payload.total_questions);
            if (!Number.isFinite(count) || count < minQuestions) continue;
          }
          const facts = buildFacts(code, event);
          if (!evaluateConditions(rule.conditions, facts)) continue;
          const objectId = `attempt:${String(event?.ref_id || event?.id || "")}`;
          if (objectId === "attempt:") continue;
          candidates.push({ objectType: "test_attempt", objectId, facts });
        }
      }

      if (!candidates.length) continue;

      // Уже сделанное сегодня по правилу: счётчик срабатываний и карточек.
      const { data: todayRuns, error: todayError } = await db
        .from("automation_runs")
        .select("id,result")
        .eq("rule_id", rule.id)
        .gte("created_at", day.startIso)
        .limit(500);
      if (todayError) throw todayError;
      let runsToday = (todayRuns || []).length;
      let srsUsedToday = countSrsCardsInRuns(todayRuns);
      const maxRunsPerDay = Math.max(
        1,
        Math.min(Number(rule.max_runs_per_day ?? 20) || 20, 200),
      );

      for (const candidate of candidates) {
        if (actionsUsed >= actionsLimit) {
          result.deferred += 1;
          break;
        }
        result.matched += 1;
        const key = dedupeKey(String(rule.id), code, candidate.objectId, day.date);

        if (runsToday >= maxRunsPerDay) {
          await insertSkippedRun(rule, code, candidate.objectType, candidate.objectId, "limit_exceeded");
          continue;
        }

        // Захват объекта: уникальный (rule_id, dedupe_key) отсекает повтор.
        const { data: inserted, error: insertError } = await db
          .from("automation_runs")
          .insert({
            rule_id: rule.id,
            owner_id: rule.owner_id,
            rule_version: Number(rule.version ?? 1) || 1,
            trigger_code: code,
            object_type: candidate.objectType,
            object_id: candidate.objectId,
            dedupe_key: key,
            status: "done",
            result: [],
            started_at: nowIso,
            created_at: nowIso,
          })
          .select("id")
          .single();
        if (insertError) {
          if (insertError.code === "23505") {
            result.duplicates += 1;
            continue;
          }
          throw insertError;
        }
        currentRunId = String(inserted?.id || "");
        runsToday += 1;
        result.runs += 1;

        // Перечитываем is_active/scope перед действием (§6).
        let scope = rule.scope;
        try {
          const { data: fresh } = await db
            .from("automation_rules")
            .select("is_active,scope")
            .eq("id", rule.id)
            .maybeSingle();
          if (fresh && fresh.is_active === false) {
            await db
              .from("automation_runs")
              .update({ status: "skipped", error: "disabled", finished_at: nowIso })
              .eq("id", currentRunId);
            currentRunId = null;
            continue;
          }
          if (fresh && fresh.scope) scope = fresh.scope;
        } catch {
          /* перечитка — страховка; сбой не отменяет уже выигранный захват */
        }

        let recipients: string[];
        try {
          recipients = await resolveRecipients(db, scope, String(rule.owner_id ?? ""));
        } catch (recipientError) {
          log("[automation-engine] адресаты не прочитаны", recipientError instanceof Error ? recipientError.message : "error");
          recipients = [];
        }
        if (!recipients.length) {
          await db
            .from("automation_runs")
            .update({ status: "skipped", error: "no_recipients", finished_at: nowIso })
            .eq("id", currentRunId);
          currentRunId = null;
          continue;
        }

        const actionResults: any[] = [];
        for (const rawAction of rawActions) {
          const actionType = String(rawAction?.type ?? "");
          if (actionsUsed >= actionsLimit) {
            actionResults.push({ type: actionType, ok: false, skipped: "tick_limit" });
            continue;
          }
          const planned = planActions({ actions: [rawAction] }, candidate.facts, {
            srsCardsLeft: Math.max(0, AUTOMATION_SRS_CARDS_PER_DAY - srsUsedToday),
          })[0];
          if (!planned) continue;

          if (planned.type === "notify.inapp") {
            const title = String(planned.params.title ?? "");
            const body = String(planned.params.body ?? "");
            const href = String(planned.params.href ?? "/");
            const label = rawAction?.params?.label ? String(rawAction.params.label) : null;
            let okAny = false;
            let lastError = "";
            let ref = "";
            for (const userId of recipients) {
              actionsUsed += 1;
              const { data: saved, error } = await db
                .from("notifications")
                .insert({
                  user_id: userId,
                  kind: "automation",
                  title,
                  body,
                  href,
                  payload: {
                    rule_id: rule.id,
                    run_id: currentRunId,
                    key,
                    ...(label ? { label } : {}),
                  },
                  created_at: nowIso,
                })
                .select("id")
                .single();
              if (error) {
                lastError = String(error.code || "notify_failed");
                continue;
              }
              okAny = true;
              result.notifications += 1;
              ref = String(saved?.id || "");
            }
            actionResults.push(
              okAny
                ? { type: planned.type, ok: true, ref }
                : { type: planned.type, ok: false, error: lastError || "notify_failed" },
            );
            continue;
          }

          if (planned.type === "srs.create_card") {
            const scopeKind = String(scope && typeof scope === "object" ? scope.kind ?? "self" : "self");
            if (scopeKind !== "self") {
              actionResults.push({ type: planned.type, ok: false, skipped: "scope_unsupported" });
              continue;
            }
            if (planned.skipped) {
              actionResults.push({ type: planned.type, ok: false, skipped: planned.skipped });
              continue;
            }
            const want = Math.min(
              Math.max(1, Number(planned.params.max_cards ?? 1) || 1),
              Math.max(0, AUTOMATION_SRS_CARDS_PER_DAY - srsUsedToday),
            );
            if (want <= 0) {
              actionResults.push({ type: planned.type, ok: false, skipped: "srs_card_limit" });
              continue;
            }
            const front = String(planned.params.front ?? "");
            const back = String(planned.params.back ?? "");
            const tag = planned.params.tag ? String(planned.params.tag) : null;
            const rows = Array.from({ length: want }, () => ({
              user_id: rule.owner_id,
              source_type: "personal",
              source_id: null,
              front,
              back,
              subject_slug: tag,
              due_at: nowIso,
              created_at: nowIso,
              updated_at: nowIso,
            }));
            actionsUsed += 1;
            const { data: saved, error } = await db.from("srs_cards").insert(rows).select("id");
            if (error) {
              actionResults.push({ type: planned.type, ok: false, error: String(error.code || "srs_insert_failed") });
            } else {
              srsUsedToday += rows.length;
              result.srsCards += rows.length;
              const ref = ((saved || []) as any[]).map((row) => String(row?.id || "")).filter(Boolean).join(",");
              actionResults.push({ type: planned.type, ok: true, ref, count: rows.length });
            }
            continue;
          }

          // Действие вне этапа 1 (fail-closed: уже отсечено выше, страховка).
          actionResults.push({ type: planned.type, ok: false, skipped: "unknown_action" });
        }

        const okCount = actionResults.filter((entry) => entry.ok === true).length;
        const allSkipped = actionResults.length > 0 && actionResults.every((entry) => entry.skipped);
        const status =
          actionResults.length > 0 && okCount === actionResults.length
            ? "done"
            : okCount > 0
              ? "partial"
              : allSkipped
                ? "skipped"
                : "failed";
        const errorEntry = actionResults.find((entry) => entry.ok !== true && (entry.skipped || entry.error));
        const errorCode =
          status === "done" ? null : String(errorEntry?.skipped || errorEntry?.error || "action_failed");

        await db
          .from("automation_runs")
          .update({ status, result: actionResults, error: errorCode, finished_at: nowIso })
          .eq("id", currentRunId);
        await db.from("automation_rules").update({ last_run_at: nowIso }).eq("id", rule.id);
        currentRunId = null;
      }
    } catch (ruleError) {
      result.failed += 1;
      const message = ruleError instanceof Error ? ruleError.message : String(ruleError);
      log("[automation-engine] правило не обработано", { rule_id: rule?.id ?? null, error: message.slice(0, 200) });
      if (isMissingTableError(ruleError)) {
        log("[automation-engine] таблицы автоматизаций не созданы — пропуск");
        return { ...result, skipped: true, reason: "table_missing" };
      }
      if (currentRunId) {
        try {
          await db
            .from("automation_runs")
            .update({ status: "failed", error: "rule_failed", finished_at: nowIso })
            .eq("id", currentRunId);
        } catch {
          /* журнал недоступен — уже залогировано */
        }
      }
    }
  }

  log("[automation-engine] итог", {
    rules: result.rules,
    matched: result.matched,
    runs: result.runs,
    duplicates: result.duplicates,
    skippedRuns: result.skippedRuns,
    notifications: result.notifications,
    srsCards: result.srsCards,
    failed: result.failed,
    deferred: result.deferred,
  });
  return result;
}
