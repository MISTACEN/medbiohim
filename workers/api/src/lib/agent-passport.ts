/**
 * Паспорт ИИ-агента (Том IV): роль, данные, действия, пределы.
 *
 * Паспорт — документ, а не свободный JSON: слова должны быть из словаря, иначе
 * через полгода в базе окажется «какие-то действия» и «сколько-то запросов».
 * Поэтому проверка живёт отдельной чистой функцией: маршрут её вызывает, тест —
 * проверяет, а UI показывает те же слова, что разрешены здесь.
 */

export type AgentRole = "mentor" | "methodist" | "importer" | "verifier";

export const AGENT_ROLES: Record<AgentRole, string> = {
  mentor: "Наставник",
  methodist: "Методист",
  importer: "Импортёр",
  verifier: "Проверяющий",
};

/** Что агент может знать. */
export const AGENT_DATA_SCOPES: Record<string, string> = {
  own_answers: "Мои ответы и ошибки",
  topic_materials: "Материалы темы",
  schedule: "Расписание и дедлайны",
};

/** Что агент может делать. */
export const AGENT_ACTION_SCOPES: Record<string, string> = {
  explain: "Объяснять",
  ask: "Задавать вопросы",
  remind: "Напоминать",
  check: "Проверять ответы",
};

export type AgentLimits = { requests_per_day: number; questions_per_run: number };

export const DEFAULT_AGENT_LIMITS: AgentLimits = { requests_per_day: 50, questions_per_run: 20 };

const LIMITS: Array<{ key: keyof AgentLimits; min: number; max: number }> = [
  { key: "requests_per_day", min: 1, max: 1000 },
  { key: "questions_per_run", min: 1, max: 200 },
];

export type PassportInput = {
  name?: unknown;
  purpose?: unknown;
  model?: unknown;
  role?: unknown;
  allowed_data?: unknown;
  allowed_actions?: unknown;
  limits?: unknown;
};

export type PassportValue = {
  name: string;
  purpose: string;
  model: string | null;
  role: AgentRole;
  allowed_data: string[];
  allowed_actions: string[];
  limits: AgentLimits;
};

export type PassportCheck =
  | { ok: true; value: PassportValue }
  | { ok: false; errors: string[] };

const MAX_ARRAY_ITEMS = 20;

const clamp = (value: unknown, min: number, max: number, fallback: number): number => {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, Math.round(number)));
};

/** Массив из словаря: чужие слова отбрасываем — но сообщаем, если не осталось ничего. */
function pickScopes(value: unknown, allowed: Record<string, string>, field: string, errors: string[]): string[] {
  if (value === undefined || value === null) return [];
  if (!Array.isArray(value)) {
    errors.push(`${field}: нужен массив`);
    return [];
  }
  const known = Object.keys(allowed);
  const picked = [...new Set(value.map((item) => String(item ?? "").trim()).filter(Boolean))];
  const unknown = picked.filter((item) => !known.includes(item));
  if (unknown.length) errors.push(`${field}: неизвестные значения — ${unknown.join(", ")}`);
  const result = picked.filter((item) => known.includes(item)).slice(0, MAX_ARRAY_ITEMS);
  return result;
}

/**
 * Проверка и нормализация паспорта.
 *
 * Правила: имя 3..80, назначение 10..500, модель до 80 знаков, роль из словаря,
 * данные и действия — только из списка, пределы в границах. Ничего не «додумываем»
 * молча: неизвестное значение — ошибка, а не тихое отбрасывание.
 */
export function validatePassport(input: PassportInput): PassportCheck {
  const errors: string[] = [];
  const name = typeof input?.name === "string" ? input.name.trim() : "";
  const purpose = typeof input?.purpose === "string" ? input.purpose.trim() : "";
  if (name.length < 3 || name.length > 80) errors.push("название: 3–80 знаков");
  if (purpose.length < 10 || purpose.length > 500) errors.push("назначение: 10–500 знаков");

  const role = String(input?.role ?? "mentor").trim() as AgentRole;
  if (!(role in AGENT_ROLES)) errors.push(`роль: одна из ${Object.keys(AGENT_ROLES).join(", ")}`);

  let model: string | null = null;
  if (input?.model !== undefined && input?.model !== null && String(input.model).trim() !== "") {
    model = String(input.model).trim();
    if (model.length > 80) errors.push("модель: до 80 знаков");
  }

  const allowedData = pickScopes(input?.allowed_data, AGENT_DATA_SCOPES, "данные", errors);
  const allowedActions = pickScopes(input?.allowed_actions, AGENT_ACTION_SCOPES, "действия", errors);

  const rawLimits = (input?.limits && typeof input.limits === "object" ? input.limits : {}) as Record<string, unknown>;
  const limits: AgentLimits = { ...DEFAULT_AGENT_LIMITS };
  for (const rule of LIMITS) {
    limits[rule.key] = clamp(rawLimits[rule.key] ?? DEFAULT_AGENT_LIMITS[rule.key], rule.min, rule.max, DEFAULT_AGENT_LIMITS[rule.key]);
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { name, purpose, model, role, allowed_data: allowedData, allowed_actions: allowedActions, limits } };
}
