import { api } from "@/lib/api";
import { endpoints } from "../endpoints";

export type AgentRole = "mentor" | "methodist" | "importer" | "verifier";

export type AgentPassport = {
  id: string;
  name: string;
  purpose: string;
  model: string | null;
  /** Роль из плана Тома IV: наставник / методист / импортёр / проверяющий. */
  role: AgentRole;
  /** Пределы действий: сколько запросов в день и вопросов за прогон. */
  limits?: { requests_per_day: number; questions_per_run: number };
  allowed_data: string[];
  allowed_actions: string[];
  is_active: boolean;
  created_at: string;
};

export type AgentLimits = { requests_per_day: number; questions_per_run: number };

/** Шаблон роли с сервера: готовый паспорт, из которого создаётся агент. */
export type AgentRolePreset = {
  key: AgentRole;
  label: string;
  purpose: string;
  allowed_data: string[];
  allowed_actions: string[];
  limits: AgentLimits;
};

export type AgentDraft = {
  name: string;
  purpose: string;
  role: AgentRole;
  allowed_data: string[];
  allowed_actions: string[];
  limits?: AgentLimits;
  model?: string | null;
};

export const AGENT_ROLE_CHOICES: Array<{ key: AgentRole; label: string; hint: string }> = [
  { key: "mentor", label: "Наставник", hint: "объясняет и задаёт вопросы по моим ошибкам" },
  { key: "methodist", label: "Методист", hint: "собирает план подготовки по темам" },
  { key: "importer", label: "Импортёр", hint: "переносит материалы курса" },
  { key: "verifier", label: "Проверяющий", hint: "разбирает ответы со ссылкой на эталон" },
];

export const AGENT_DATA_CHOICES = [
  { key: "own_answers", label: "Мои ответы и ошибки" },
  { key: "topic_materials", label: "Материалы темы" },
  { key: "schedule", label: "Расписание и дедлайны" },
] as const;

export const AGENT_ACTION_CHOICES = [
  { key: "explain", label: "Объяснять" },
  { key: "ask", label: "Задавать вопросы" },
  { key: "remind", label: "Напоминать" },
  { key: "check", label: "Проверять ответы" },
  { key: "import", label: "Импортировать материалы" },
] as const;

export type WeekPlanTask = { title: string; why: string; topicId: string | null };

export type WeekPlanDay = {
  date: string;
  weekday: string;
  kind: "study" | "repeat" | "deadline" | "rest";
  headline: string;
  tasks: WeekPlanTask[];
};

export type WeekPlan = {
  days: WeekPlanDay[];
  note: string;
  covered: number;
  deferred: number;
};

/**
 * План недели от паспорта «Методист».
 *
 * Отказ — не ошибка экрана: без паспорта план просто не показываем и объясняем,
 * что его включает. Поэтому возвращаем состояние, а не бросаем исключение.
 */
export async function fetchWeekPlan(): Promise<{ plan: WeekPlan | null; denied: boolean }> {
  try {
    const result: any = await api<any>(endpoints.agents.weekPlan());
    if (result?.ok && result.data?.days) return { plan: result.data as WeekPlan, denied: false };
    const code = result?.error?.code;
    return { plan: null, denied: code === "PASSPORT_DENIED" };
  } catch {
    return { plan: null, denied: false };
  }
}

/**
 * Черновик паспорта «из моих ответов»: назначение с моими слабыми темами, права и
 * пределы — из шаблона роли. Без данных черновик равен шаблону.
 */
export async function fetchAgentSuggestion(role: AgentRole): Promise<{
  purpose: string; allowed_data: string[]; allowed_actions: string[]; limits: AgentLimits;
} | null> {
  try {
    const result: any = await api<any>(endpoints.agents.suggestion(role));
    const data = result?.ok ? result.data : null;
    return data && data.purpose ? data : null;
  } catch {
    return null;
  }
}

/**
 * Шаблоны ролей — с сервера, а не копией в интерфейсе: словарь живёт рядом с
 * проверкой паспорта, и шаблон не должен разъезжаться с ней.
 */
export async function fetchAgentPresets(): Promise<AgentRolePreset[]> {
  const result: any = await api<any>(endpoints.agents.presets());
  const items = result?.ok ? result.data?.items ?? [] : [];
  return Array.isArray(items) ? items : [];
}

/** Список паспортов агента — только свои (RLS на сервере). */
export async function listAgents(): Promise<AgentPassport[]> {
  const result: any = await api<any>(endpoints.agents.list());
  const items = result?.ok ? result.data?.items ?? [] : [];
  return Array.isArray(items) ? items : [];
}

export async function createAgent(draft: AgentDraft) {
  return api<any>(endpoints.agents.list(), { method: "POST", body: JSON.stringify(draft) });
}

export async function updateAgent(id: string, patch: Partial<AgentDraft> & { is_active?: boolean }) {
  return api<any>(endpoints.agents.item(id), { method: "PATCH", body: JSON.stringify(patch) });
}

export async function deleteAgent(id: string) {
  return api<any>(endpoints.agents.item(id), { method: "DELETE" });
}
