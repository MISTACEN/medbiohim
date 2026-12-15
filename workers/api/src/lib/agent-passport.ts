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
  import: "Импортировать материалы",
};

/**
 * Шаблон роли: готовый паспорт, из которого создаётся новый агент.
 *
 * Смысл — чтобы человек не собирал словарь руками: выбрал роль «Проверяющий» и
 * получил назначение, данные, действия и пределы, которые этой роли соответствуют.
 * Шаблон проходит ту же проверку, что и ручной паспорт (это покрыто тестом), иначе
 * шаблон и проверка разъедутся при первой правке словаря.
 */
export type AgentRolePreset = {
  key: AgentRole;
  label: string;
  purpose: string;
  allowed_data: string[];
  allowed_actions: string[];
  limits: AgentLimits;
};

export const AGENT_ROLE_PRESETS: AgentRolePreset[] = [
  {
    key: "mentor",
    label: "Наставник",
    purpose: "Разбирает мои ошибки по теме и задаёт вопросы, пока не станет понятно",
    allowed_data: ["own_answers", "topic_materials", "schedule"],
    allowed_actions: ["explain", "ask", "remind"],
    limits: { requests_per_day: 50, questions_per_run: 20 },
  },
  {
    key: "methodist",
    label: "Методист",
    purpose: "Собирает план подготовки по темам с учётом дедлайнов и моих ошибок",
    allowed_data: ["own_answers", "topic_materials", "schedule"],
    allowed_actions: ["explain", "remind"],
    limits: { requests_per_day: 20, questions_per_run: 10 },
  },
  {
    key: "importer",
    label: "Импортёр",
    purpose: "Переносит материалы курса в банки, отмечает, что не удалось разобрать",
    allowed_data: ["topic_materials"],
    allowed_actions: ["import"],
    limits: { requests_per_day: 10, questions_per_run: 5 },
  },
  {
    key: "verifier",
    label: "Проверяющий",
    purpose: "Проверяет мои ответы и ссылается на эталон при разборе",
    allowed_data: ["own_answers"],
    allowed_actions: ["check", "explain"],
    limits: { requests_per_day: 30, questions_per_run: 10 },
  },
];

/**
 * Права на включение роли (Том IV).
 *
 * Три роли человек включает себе сам — они работают с его собственными данными:
 * наставник, методист, проверяющий. «Импортёр» трогает материалы курса, поэтому
 * его включает только администратор. Пока правило одно и явное; когда ролей
 * станет больше, словарь останется здесь.
 */
export const ADMIN_ONLY_ROLES: AgentRole[] = ["importer"];

export function canEnableRole(role: AgentRole, roleCodes: string[]): boolean {
  if (!ADMIN_ONLY_ROLES.includes(role)) return true;
  return (roleCodes || []).some((code) => String(code || "").toLowerCase() === "admin");
}

export const roleDeniedMessage = (role: AgentRole): string =>
  `Роль «${AGENT_ROLES[role] ?? role}» включает только администратор`;

/** Коды ролей пользователя из user_roles → roles.code; сбой чтения — пустой список. */
export async function loadRoleCodes(db: any, userId: string): Promise<string[]> {
  if (!db || !userId) return [];
  try {
    const { data, error } = await db.from("user_roles").select("roles(code)").eq("user_id", userId).limit(20);
    if (error) return [];
    // PostgREST отдаёт связь и объектом, и массивом — читаем оба вида.
    const codeOf = (row: any): string => {
      const roles = row?.roles;
      if (Array.isArray(roles)) return String(roles[0]?.code ?? roles[0] ?? "");
      return String(roles?.code ?? roles ?? "");
    };
    return (data || []).map(codeOf).filter(Boolean);
  } catch {
    return [];
  }
}

export type PassportSuggestion = {
  role: AgentRole;
  purpose: string;
  allowed_data: string[];
  allowed_actions: string[];
  limits: AgentLimits;
  evidence: Array<{ title: string; wrong: number; total: number }>;
};

/**
 * Режим создания «из моих ответов»: паспорт предлагается не пустой, а по слабым темам.
 *
 * Назначение дописывается моими же ошибками («Слабые темы: Кровь (неверно 7 из 10)») —
 * человек видит, за что агент возьмётся, и правит текст, если хочет. Права и пределы
 * остаются ролевыми: одно описание не должно расширять доступ.
 */
export function suggestPassport(
  role: unknown,
  topics: Array<{ title: string; wrong: number; total: number }>,
): PassportSuggestion | null {
  const preset = rolePreset(role);
  if (!preset) return null;
  const weak = (topics || [])
    .filter((topic) => topic && Number(topic.wrong) > 0 && topic.title)
    .map((topic) => ({ title: String(topic.title), wrong: Number(topic.wrong), total: Number(topic.total) }))
    .sort((a, b) => (b.wrong / Math.max(b.total, 1)) - (a.wrong / Math.max(a.total, 1)) || b.wrong - a.wrong)
    .slice(0, 3);
  const suffix = weak.length
    ? ` Слабые темы: ${weak.map((t) => `${t.title} (неверно ${t.wrong} из ${t.total})`).join("; ")}.`
    : "";
  const purpose = (preset.purpose + suffix).slice(0, 500);
  return {
    role: preset.key,
    purpose,
    allowed_data: [...preset.allowed_data],
    allowed_actions: [...preset.allowed_actions],
    limits: { ...preset.limits },
    evidence: weak,
  };
}

export const rolePreset = (role: unknown): AgentRolePreset | null =>
  AGENT_ROLE_PRESETS.find((preset) => preset.key === String(role ?? "")) ?? null;

export type AgentLimits = { requests_per_day: number; questions_per_run: number };

export const DEFAULT_AGENT_LIMITS: AgentLimits = { requests_per_day: 50, questions_per_run: 20 };

const LIMITS: Array<{ key: keyof AgentLimits; min: number; max: number }> = [
  { key: "requests_per_day", min: 1, max: 1000 },
  { key: "questions_per_run", min: 1, max: 200 },
];

/** Паспорт в том виде, в каком его читает исполнитель (проверяющий). */
export type PassportRow = {
  id?: string | null;
  role?: string | null;
  is_active?: boolean | null;
  allowed_actions?: unknown;
  allowed_data?: unknown;
  limits?: unknown;
};

export type CheckDecision =
  | { allowed: true; passportId: string; limits: AgentLimits }
  | { allowed: false; reason: "no_passport" | "denied" | "limit" | "no_data"; message: string };

/**
 * Можно ли этому пользователю проверять ответы — по его паспортам.
 *
 * Правило: если у владельца есть активный паспорт «проверяющий», он и решает —
 * без действия `check` или без доступа к своим ответам проверка запрещена.
 * Нет такого паспорта — проверка работает как раньше (обратная совместимость:
 * паспорт не должен внезапно отключить функцию у всех).
 */
/** Что именно просим у паспорта: роль, действия, данные и как это называть человеку. */
export type ActionQuery = {
  role: AgentRole;
  actions: string[];
  data: string[];
  roleLabel?: string;
  actionPhrase?: string;
  dataPhrase?: string;
};

export function passportAllowsAction(passports: PassportRow[], query: ActionQuery, runsToday = 0): CheckDecision {
  const roleLabel = query.roleLabel ?? AGENT_ROLES[query.role];
  const actionPhrase = query.actionPhrase ?? query.actions.join(" / ");
  const dataPhrase = query.dataPhrase ?? query.data.join(" / ");
  const active = (passports || []).filter((row) => row && row.is_active !== false);
  const candidates = active.filter((row) => String(row.role ?? "") === query.role);
  if (!candidates.length) return { allowed: false, reason: "no_passport", message: `Паспорта «${roleLabel}» нет` };
  const passport = candidates[0];
  const actions = Array.isArray(passport.allowed_actions) ? passport.allowed_actions.map((a) => String(a)) : [];
  const data = Array.isArray(passport.allowed_data) ? passport.allowed_data.map((d) => String(d)) : [];
  if (!query.actions.every((needed) => actions.includes(needed))) {
    return { allowed: false, reason: "denied", message: `Паспорт «${roleLabel}» не разрешает действие «${actionPhrase}»` };
  }
  if (!query.data.every((needed) => data.includes(needed))) {
    return { allowed: false, reason: "no_data", message: `Паспорт «${roleLabel}» не даёт доступа к ${dataPhrase}` };
  }
  const rawLimits = (passport.limits && typeof passport.limits === "object" ? passport.limits : {}) as Record<string, unknown>;
  const daily = clamp(rawLimits.requests_per_day ?? DEFAULT_AGENT_LIMITS.requests_per_day, 1, 1000, DEFAULT_AGENT_LIMITS.requests_per_day);
  const limits: AgentLimits = { requests_per_day: daily, questions_per_run: clamp(rawLimits.questions_per_run ?? DEFAULT_AGENT_LIMITS.questions_per_run, 1, 200, DEFAULT_AGENT_LIMITS.questions_per_run) };
  if (runsToday >= limits.requests_per_day) {
    return { allowed: false, reason: "limit", message: `Дневной предел паспорта исчерпан: ${runsToday} из ${limits.requests_per_day}` };
  }
  return { allowed: true, passportId: String(passport.id ?? ""), limits };
}

export function passportAllowsCheck(passports: PassportRow[], runsToday = 0): CheckDecision {
  return passportAllowsAction(
    passports,
    { role: "verifier", actions: ["check"], data: ["own_answers"], roleLabel: "проверяющего", actionPhrase: "проверять ответы", dataPhrase: "вашим ответам" },
    runsToday,
  );
}

/**
 * Решение исполнителя по данным базы: паспорта владельца + прогоны за сутки.
 *
 * Вынесено из маршрута, чтобы маршрут оставался тонким, а правило — покрытым
 * тестом: сбой чтения паспортов не должен блокировать проверку (паспорт — новая
 * функция, и её поломка не имеет права отключить старую).
 */
/**
 * Полное решение исполнителя: паспорта владельца + прогоны за сутки + правило.
 *
 * Дневной предел обязан считаться здесь, а не в маршруте: пропущенный счётчик —
 * тихая дыра (на проде план отдавался сверх «1 в сутки», потому что маршрут считал
 * сам и забыл). Один вход — одно правило, и оно покрыто тестом.
 */
export async function resolveActionDecision(db: any, userId: string, query: ActionQuery): Promise<CheckDecision> {
  if (!db || !userId) return { allowed: false, reason: "no_passport", message: "Нет данных о паспортах" };
  try {
    const { data: passports, error } = await db
      .from("agent_passports")
      .select("id,role,is_active,allowed_actions,allowed_data,limits")
      .eq("owner_id", userId)
      .eq("role", query.role);
    if (error) {
      console.warn("[agent-passport:read]", error.message || error);
      return { allowed: false, reason: "no_passport", message: "Паспорта недоступны" };
    }
    const rows = (passports || []) as PassportRow[];
    if (!rows.length) return passportAllowsAction(rows, query, 0);
    const since = new Date(Date.now() - 24 * 3600000).toISOString();
    const { count } = await db
      .from("agent_runs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", since);
    return passportAllowsAction(rows, query, Number(count ?? 0));
  } catch (error) {
    console.warn("[agent-passport:read]", error instanceof Error ? error.message : "unavailable");
    return { allowed: false, reason: "no_passport", message: "Паспорта недоступны" };
  }
}

export async function loadCheckDecision(db: any, userId: string): Promise<CheckDecision> {
  if (!db || !userId) return { allowed: false, reason: "no_passport", message: "Нет данных о паспортах" };
  try {
    const { data: passports, error } = await db
      .from("agent_passports")
      .select("id,role,is_active,allowed_actions,allowed_data,limits")
      .eq("owner_id", userId)
      .eq("role", "verifier");
    if (error) {
      console.warn("[agent-passport:read]", error.message || error);
      return { allowed: false, reason: "no_passport", message: "Паспорта недоступны" };
    }
    const rows = (passports || []) as PassportRow[];
    if (!rows.length) return { allowed: false, reason: "no_passport", message: "Паспорта проверяющего нет" };
    const since = new Date(Date.now() - 24 * 3600000).toISOString();
    const { count } = await db
      .from("agent_runs")
      .select("id", { count: "exact", head: true })
      .eq("user_id", userId)
      .gte("created_at", since);
    return passportAllowsCheck(rows, Number(count ?? 0));
  } catch (error) {
    console.warn("[agent-passport:read]", error instanceof Error ? error.message : "unavailable");
    return { allowed: false, reason: "no_passport", message: "Паспорта недоступны" };
  }
}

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
  if (name.length < 3 || name.length > 80) errors.push("название: 3–80 знаков");
  const role = String(input?.role ?? "mentor").trim() as AgentRole;
  if (!(role in AGENT_ROLES)) errors.push(`роль: одна из ${Object.keys(AGENT_ROLES).join(", ")}`);

  // Создание из шаблона: чего не передали — берём из шаблона роли. Явно переданное
  // (в том числе пустой массив «никуда не даёт доступа») шаблон не перебивает.
  const preset = rolePreset(role);
  const purpose = typeof input?.purpose === "string" ? input.purpose.trim() : (preset?.purpose ?? "");
  if (purpose.length < 10 || purpose.length > 500) errors.push("назначение: 10–500 знаков");

  let model: string | null = null;
  if (input?.model !== undefined && input?.model !== null && String(input.model).trim() !== "") {
    model = String(input.model).trim();
    if (model.length > 80) errors.push("модель: до 80 знаков");
  }

  const allowedData = pickScopes(input?.allowed_data ?? preset?.allowed_data, AGENT_DATA_SCOPES, "данные", errors);
  const allowedActions = pickScopes(input?.allowed_actions ?? preset?.allowed_actions, AGENT_ACTION_SCOPES, "действия", errors);

  const limitsSource = input?.limits !== undefined ? input.limits : preset?.limits;
  const rawLimits = (limitsSource && typeof limitsSource === "object" ? limitsSource : {}) as Record<string, unknown>;
  const limits: AgentLimits = { ...DEFAULT_AGENT_LIMITS };
  for (const rule of LIMITS) {
    limits[rule.key] = clamp(rawLimits[rule.key] ?? DEFAULT_AGENT_LIMITS[rule.key], rule.min, rule.max, DEFAULT_AGENT_LIMITS[rule.key]);
  }

  if (errors.length) return { ok: false, errors };
  return { ok: true, value: { name, purpose, model, role, allowed_data: allowedData, allowed_actions: allowedActions, limits } };
}
