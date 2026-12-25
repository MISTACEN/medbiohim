/**
 * Автоматизации пользователя (OS-AUTOMATION, этап 2 — клиент UI).
 *
 * Клиент API воркера automations: правила (automation_rules) и журнал
 * срабатываний (automation_runs). Пути — только через реестр endpoints.
 * Форма правила проверяется на сервере (validateRule → 422), здесь типы
 * повторяют контракт из docs/OS-AUTOMATION-DESIGN-2026-12-21.md §8.
 */
import { api } from "./client";
import { endpoints } from "../endpoints";
import type { ApiResult } from "./types";

export type AutomationTrigger = { code: string; params: Record<string, unknown> };
export type AutomationCondition = { field: string; op: string; value: unknown };
export type AutomationAction = { type: string; params: Record<string, unknown> };

export type AutomationRuleRow = {
  id: string;
  owner_id: string;
  title: string;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  scope: { kind: string };
  is_active: boolean;
  max_runs_per_day: number;
  disabled_reason: string | null;
  last_run_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
};

export type AutomationRunRow = {
  id: string;
  rule_id: string | null;
  owner_id: string;
  rule_version: number;
  trigger_code: string;
  object_type: string | null;
  object_id: string | null;
  dedupe_key: string;
  status: string;
  result: unknown;
  error: string | null;
  started_at: string | null;
  finished_at: string | null;
  created_at: string;
};

export type AutomationRuleInput = {
  title: string;
  trigger: AutomationTrigger;
  conditions: AutomationCondition[];
  actions: AutomationAction[];
  scope?: { kind: string };
  max_runs_per_day?: number;
  is_active?: boolean;
};

export type AutomationRulePatch = Partial<AutomationRuleInput>;

export type PlannedAction = {
  type: string;
  params: Record<string, unknown>;
  skipped?: string;
};

export type AutomationPreview = {
  rule_id: string;
  preview: PlannedAction[];
  writes: boolean;
};

/** GET automations — свои правила и счётчик активных. */
export function listAutomations(
  options: RequestInit = {},
): Promise<ApiResult<{ items: AutomationRuleRow[]; active: number }>> {
  return api<{ items: AutomationRuleRow[]; active: number }>(endpoints.automations.list(), options);
}

/** POST automations — создать правило (201). */
export function createAutomation(
  input: AutomationRuleInput,
): Promise<ApiResult<{ rule: AutomationRuleRow }>> {
  return api<{ rule: AutomationRuleRow }>(endpoints.automations.list(), {
    method: "POST",
    body: JSON.stringify(input),
  });
}

/** GET automations/:id — одно своё правило. */
export function getAutomation(id: string): Promise<ApiResult<{ rule: AutomationRuleRow }>> {
  return api<{ rule: AutomationRuleRow }>(endpoints.automations.detail(id));
}

/** PATCH automations/:id — правка своего правила (version++). */
export function updateAutomation(
  id: string,
  patch: AutomationRulePatch,
): Promise<ApiResult<{ rule: AutomationRuleRow }>> {
  return api<{ rule: AutomationRuleRow }>(endpoints.automations.detail(id), {
    method: "PATCH",
    body: JSON.stringify(patch),
  });
}

/** DELETE automations/:id — удалить своё правило (журнал остаётся). */
export function deleteAutomation(id: string): Promise<ApiResult<{ deleted: boolean; id: string }>> {
  return api<{ deleted: boolean; id: string }>(endpoints.automations.detail(id), { method: "DELETE" });
}

/** POST automations/:id/preview — «что изменится» без записи. */
export function previewAutomation(id: string): Promise<ApiResult<AutomationPreview>> {
  return api<AutomationPreview>(endpoints.automations.preview(id), { method: "POST", body: "{}" });
}

/** GET automations/runs — свой журнал срабатываний (последние 50). */
export function listAutomationRuns(
  ruleId?: string,
  options: RequestInit = {},
): Promise<ApiResult<{ items: AutomationRunRow[] }>> {
  return api<{ items: AutomationRunRow[] }>(endpoints.automations.runs(ruleId), options);
}

/** GET automations/:id/runs — журнал конкретного своего правила. */
export function listAutomationRuleRuns(
  id: string,
): Promise<ApiResult<{ rule_id: string; items: AutomationRunRow[] }>> {
  return api<{ rule_id: string; items: AutomationRunRow[] }>(endpoints.automations.ruleRuns(id));
}
