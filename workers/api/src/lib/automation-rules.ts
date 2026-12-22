/**
 * OS-AUTOMATION — чистые правила автоматизаций (без сети и БД).
 *
 * Словари и проверка «правило → триггер → условие → действие» — единый
 * источник правды для маршрута `routes/automations.ts`, движка
 * `jobs/automation-engine.ts` и тестов. Дизайн:
 * docs/OS-AUTOMATION-DESIGN-2026-12-21.md (§2–§6).
 *
 * Принципы:
 *  - условия — данные, а не код: фиксированный набор операторов и полей из
 *    белого списка триггера; неизвестное поле/оператор отвергается;
 *  - шаблоны title/body/front/back — только подстановка `{переменная}` из
 *    белого списка фактов; неизвестный плейсхолдер → ошибка;
 *  - в этапе 1 активны только 2 триггера (time.daily_at,
 *    event.test_attempt_completed) и 2 действия (notify.inapp,
 *    srs.create_card); остальные коды каталога есть в словаре, но выключены;
 *  - «день» и время — только Asia/Vladivostok (UTC+10, без DST).
 */

export const AUTOMATION_TIMEZONE = "Asia/Vladivostok";

/** Лимиты §6 дизайна (задаются кодом, не пользователем). */
export const RULE_LIMIT_ACTIVE = 20;
export const MAX_ACTIONS_PER_RULE = 5;
export const DEFAULT_MAX_RUNS_PER_DAY = 20;
export const MAX_RUNS_PER_DAY_CEIL = 200;
export const SRS_CARDS_PER_DAY = 3;
export const MAX_TITLE_LENGTH = 120;
export const MAX_BODY_LENGTH = 500;
export const MAX_CARD_TEXT_LENGTH = 1000;

export const HREF_WHITELIST = ["/", "/today", "/srs", "/homework", "/tests", "/automation"] as const;

export const CONDITION_OPERATORS = ["eq", "ne", "gte", "lte", "in", "contains"] as const;
export type ConditionOperator = (typeof CONDITION_OPERATORS)[number];

export type TriggerDef = {
  code: string;
  label: string;
  /** Этап дорожной карты (§10 дизайна). 0 — не планируется. */
  stage: number;
  /** Включён ли код в белый список validateRule. */
  usable: boolean;
  /** Разрешённые ключи params. */
  params: string[];
  /** Поля фактов, доступные условиям и шаблонам. */
  fields: string[];
};

/**
 * Каталог триггеров (§3 дизайна). В этапе 1 usable только два.
 * Новые коды не выдумываются: словарь — ровно таблица дизайна.
 */
export const TRIGGERS: Record<string, TriggerDef> = {
  "time.daily_at": {
    code: "time.daily_at",
    label: "Каждый день в указанное время",
    stage: 1,
    usable: true,
    params: ["at", "days"],
    fields: ["weekday", "date"],
  },
  "event.test_attempt_completed": {
    code: "event.test_attempt_completed",
    label: "Тест завершён",
    stage: 1,
    usable: true,
    params: ["min_questions"],
    fields: ["percent", "score", "max_score"],
  },
  "event.question_checked": {
    code: "event.question_checked",
    label: "Вопрос проверен",
    stage: 2,
    usable: false,
    params: [],
    fields: ["question_id"],
  },
  "event.deadline_in_hours": {
    code: "event.deadline_in_hours",
    label: "До срока задания осталось N часов",
    stage: 2,
    usable: false,
    params: ["hours_before", "kinds"],
    fields: ["homework_id", "hours_left", "subject"],
  },
  "event.srs_due": {
    code: "event.srs_due",
    label: "Есть карточки к повторению",
    stage: 2,
    usable: false,
    params: ["min_overdue_days"],
    fields: ["due_count", "oldest_overdue_days"],
  },
  "event.exam_date_soon": {
    code: "event.exam_date_soon",
    label: "Скоро дата экзамена",
    stage: 2,
    usable: false,
    params: ["days_before"],
    fields: ["exam_date", "days_left"],
  },
  "webhook.inbound": {
    code: "webhook.inbound",
    label: "Входящий webhook",
    stage: 3,
    usable: false,
    params: ["token", "field_map"],
    fields: ["event", "object_id"],
  },
  "event.sync_completed": {
    code: "event.sync_completed",
    label: "Синхронизация завершена",
    stage: 0,
    usable: false,
    params: [],
    fields: [],
  },
};

export type ActionDef = {
  code: string;
  label: string;
  risk: string;
  stage: number;
  usable: boolean;
  params: string[];
};

/** Каталог действий (§4 дизайна). R3–R4 и email.send в каталоге отсутствуют. */
export const ACTIONS: Record<string, ActionDef> = {
  "notify.inapp": {
    code: "notify.inapp",
    label: "Уведомление в приложении",
    risk: "R0",
    stage: 1,
    usable: true,
    params: ["title", "body", "href"],
  },
  "srs.create_card": {
    code: "srs.create_card",
    label: "Создать карточку повторения",
    risk: "R1",
    stage: 1,
    usable: true,
    params: ["front", "back", "tag", "max_cards"],
  },
  "notify.telegram": {
    code: "notify.telegram",
    label: "Сообщение в Telegram",
    risk: "R1",
    stage: 2,
    usable: false,
    params: ["text", "parse_mode"],
  },
  "task.create": {
    code: "task.create",
    label: "Создать задачу",
    risk: "R1",
    stage: 2,
    usable: false,
    params: ["title", "due_in_days", "kind"],
  },
  "mark.label": {
    code: "mark.label",
    label: "Пометить прогон меткой",
    risk: "R0",
    stage: 2,
    usable: false,
    params: ["label"],
  },
};

/** Поля фактов по триггеру (§3, колонка «Факты для условий»). */
export const CONDITION_FIELDS: Record<string, string[]> = Object.fromEntries(
  Object.values(TRIGGERS).map((def) => [def.code, [...def.fields]]),
);

export const USABLE_TRIGGERS = Object.values(TRIGGERS)
  .filter((def) => def.usable)
  .map((def) => def.code);
export const USABLE_ACTIONS = Object.values(ACTIONS)
  .filter((def) => def.usable)
  .map((def) => def.code);

export type RuleTrigger = { code: string; params: Record<string, unknown> };
export type RuleCondition = { field: string; op: string; value: unknown };
export type RuleAction = { type: string; params: Record<string, unknown> };
export type RuleScope = { kind: string };
export type RuleValue = {
  title: string;
  trigger: RuleTrigger;
  conditions: RuleCondition[];
  actions: RuleAction[];
  scope: RuleScope;
  max_runs_per_day: number;
  is_active: boolean;
};
export type RuleCheck = { ok: true; value: RuleValue } | { ok: false; errors: string[] };

export type RuleRecord = {
  id?: string | null;
  owner_id?: string | null;
  title?: string | null;
  trigger?: any;
  conditions?: unknown;
  actions?: unknown;
  scope?: unknown;
  is_active?: boolean | null;
  max_runs_per_day?: number | null;
  version?: number | null;
  [key: string]: unknown;
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const TIME_RE = /^([01]\d|2[0-3]):([0-5]\d)$/;
const LABEL_RE = /^[a-z0-9_-]{1,40}$/;
const PLACEHOLDER_RE = /\{([^{}]*)\}/g;

const isPlainObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);

const isScalar = (value: unknown): boolean =>
  typeof value === "string" || typeof value === "number" || typeof value === "boolean";

function toDate(value: unknown): Date {
  if (value instanceof Date) return value;
  if (typeof value === "number" || typeof value === "string") return new Date(value);
  return new Date();
}

/** Локальная дата Владивостока YYYY-MM-DD (никогда не toISOString().slice). */
export function localDateVladivostok(now: Date | string | number = new Date()): string {
  const date = toDate(now);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: AUTOMATION_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/** Локальное время Владивостока HH:MM. */
export function localTimeVladivostok(now: Date | string | number = new Date()): string {
  const date = toDate(now);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: AUTOMATION_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value || "";
  return `${get("hour")}:${get("minute")}`;
}

/** День недели 1..7 (пн..вс) по Владивостоку. */
export function localWeekdayVladivostok(now: Date | string | number = new Date()): number {
  const [year, month, day] = localDateVladivostok(now).split("-").map(Number);
  const weekday = new Date(Date.UTC(year, month - 1, day)).getUTCDay();
  return weekday === 0 ? 7 : weekday;
}

/**
 * Границы локальных суток Владивостока (UTC+10, без DST):
 * date — YYYY-MM-DD, weekday — 1..7, startIso/endIso — UTC-метки.
 */
export function vladivostokDay(now: Date | string | number = new Date()): {
  date: string;
  weekday: number;
  startIso: string;
  endIso: string;
} {
  const date = localDateVladivostok(now);
  const start = new Date(`${date}T00:00:00+10:00`);
  const end = new Date(start.getTime() + 24 * 3600_000);
  return {
    date,
    weekday: localWeekdayVladivostok(now),
    startIso: start.toISOString(),
    endIso: end.toISOString(),
  };
}

/** Ключ идемпотентности: `rule <id>:<code>:<object_id>:<день по Владивостоку>`. */
export function dedupeKey(
  ruleId: string,
  triggerCode: string,
  objectId: string,
  localDate: string = localDateVladivostok(),
): string {
  return `rule ${String(ruleId)}:${String(triggerCode)}:${String(objectId)}:${String(localDate)}`;
}

/** Ошибка «таблицы нет» (миграция-черновик не применена): 42P01 / PGRST205. */
export function isMissingTableError(error: unknown): boolean {
  if (!error) return false;
  const e = error as { code?: unknown; message?: unknown; details?: unknown };
  const code = String(e.code ?? "");
  if (code === "42P01" || code === "PGRST205") return true;
  const message = `${String(e.message ?? "")} ${String(e.details ?? "")}`;
  return /relation .* does not exist|could not find the table|undefined table/i.test(message);
}

function checkUnknownKeys(
  source: Record<string, unknown>,
  allowed: string[],
  label: string,
  errors: string[],
): void {
  for (const key of Object.keys(source)) {
    if (!allowed.includes(key)) errors.push(`${label}: неизвестный параметр ${key}`);
  }
}

function checkTemplate(template: string, allowedFields: string[], label: string, errors: string[]): void {
  for (const match of template.matchAll(PLACEHOLDER_RE)) {
    const name = match[1];
    if (!allowedFields.includes(name)) {
      errors.push(`${label}: неизвестная переменная {${name}} (разрешены: ${allowedFields.join(", ") || "нет"})`);
    }
  }
}

function validateTrigger(raw: unknown, errors: string[]): RuleTrigger {
  if (!isPlainObject(raw)) {
    errors.push(`trigger: нужен объект {"code","params"}`);
    return { code: "", params: {} };
  }
  const code = String(raw.code ?? "").trim();
  const def = TRIGGERS[code];
  if (!def || !def.usable) {
    errors.push(`trigger.code: неизвестный код «${code}» (разрешены: ${USABLE_TRIGGERS.join(", ")})`);
    return { code, params: {} };
  }
  const rawParams = raw.params === undefined || raw.params === null ? {} : raw.params;
  if (!isPlainObject(rawParams)) {
    errors.push("trigger.params: нужен объект");
    return { code, params: {} };
  }
  checkUnknownKeys(rawParams, def.params, "trigger.params", errors);
  const params: Record<string, unknown> = {};

  if (code === "time.daily_at") {
    const at = String(rawParams.at ?? "").trim();
    if (!TIME_RE.test(at)) errors.push("trigger.params.at: время в формате HH:MM (00:00–23:59)");
    else params.at = at;
    if (rawParams.days === undefined) {
      params.days = [1, 2, 3, 4, 5, 6, 7];
    } else if (!Array.isArray(rawParams.days) || !rawParams.days.length) {
      errors.push("trigger.params.days: массив номеров дней недели 1–7");
    } else {
      const days = [...new Set(rawParams.days.map((d) => Number(d)))].sort((a, b) => a - b);
      if (days.some((d) => !Number.isInteger(d) || d < 1 || d > 7)) {
        errors.push("trigger.params.days: только целые числа 1–7");
      } else {
        params.days = days;
      }
    }
  } else if (code === "event.test_attempt_completed") {
    if (rawParams.min_questions !== undefined && rawParams.min_questions !== null) {
      const min = Number(rawParams.min_questions);
      if (!Number.isInteger(min) || min < 1 || min > 500) {
        errors.push("trigger.params.min_questions: целое число 1–500");
      } else {
        params.min_questions = min;
      }
    }
  }

  return { code, params };
}

function validateConditions(raw: unknown, fields: string[], errors: string[]): RuleCondition[] {
  if (raw === undefined || raw === null) return [];
  if (!Array.isArray(raw)) {
    errors.push("conditions: нужен массив предикатов");
    return [];
  }
  const result: RuleCondition[] = [];
  raw.forEach((item, index) => {
    const label = `conditions[${index}]`;
    if (!isPlainObject(item)) {
      errors.push(`${label}: нужен объект {field,op,value}`);
      return;
    }
    const field = String(item.field ?? "").trim();
    if (!fields.includes(field)) {
      errors.push(`${label}.field: неизвестное поле «${field}» (разрешены: ${fields.join(", ") || "нет"})`);
      return;
    }
    const op = String(item.op ?? "").trim();
    if (!(CONDITION_OPERATORS as readonly string[]).includes(op)) {
      errors.push(`${label}.op: неизвестный оператор «${op}» (разрешены: ${CONDITION_OPERATORS.join(", ")})`);
      return;
    }
    const value = item.value;
    if (op === "in") {
      if (!Array.isArray(value) || value.length < 1 || value.length > 20 || !value.every(isScalar)) {
        errors.push(`${label}.value: для in нужен массив из 1–20 простых значений`);
        return;
      }
      result.push({ field, op, value: [...value] });
      return;
    }
    if (op === "contains") {
      if (!isScalar(value) || String(value).length === 0) {
        errors.push(`${label}.value: для contains нужно простое непустое значение`);
        return;
      }
      result.push({ field, op, value });
      return;
    }
    if (op === "gte" || op === "lte") {
      if (typeof value !== "number" || !Number.isFinite(value)) {
        errors.push(`${label}.value: для ${op} нужно число`);
        return;
      }
      result.push({ field, op, value });
      return;
    }
    if (!isScalar(value)) {
      errors.push(`${label}.value: для ${op} нужно простое значение`);
      return;
    }
    result.push({ field, op, value });
  });
  return result;
}

function validateNotifyInapp(
  params: Record<string, unknown>,
  fields: string[],
  label: string,
  errors: string[],
): Record<string, unknown> {
  checkUnknownKeys(params, ACTIONS["notify.inapp"].params, label, errors);
  const title = typeof params.title === "string" ? params.title.trim() : "";
  if (!title || title.length > MAX_TITLE_LENGTH) {
    errors.push(`${label}.title: строка 1–${MAX_TITLE_LENGTH} знаков`);
  } else {
    checkTemplate(title, fields, `${label}.title`, errors);
  }
  let body = "";
  if (params.body !== undefined && params.body !== null) {
    if (typeof params.body !== "string" || params.body.length > MAX_BODY_LENGTH) {
      errors.push(`${label}.body: строка до ${MAX_BODY_LENGTH} знаков`);
    } else {
      body = params.body;
      checkTemplate(body, fields, `${label}.body`, errors);
    }
  }
  let href = "/";
  if (params.href !== undefined && params.href !== null) {
    const value = String(params.href);
    if (!(HREF_WHITELIST as readonly string[]).includes(value)) {
      errors.push(`${label}.href: только из списка ${HREF_WHITELIST.join(", ")}`);
    } else {
      href = value;
    }
  }
  return { title, body, href };
}

function validateSrsCard(
  params: Record<string, unknown>,
  fields: string[],
  label: string,
  errors: string[],
): Record<string, unknown> {
  checkUnknownKeys(params, ACTIONS["srs.create_card"].params, label, errors);
  for (const key of ["front", "back"] as const) {
    const value = typeof params[key] === "string" ? String(params[key]).trim() : "";
    if (!value || value.length > MAX_CARD_TEXT_LENGTH) {
      errors.push(`${label}.${key}: строка 1–${MAX_CARD_TEXT_LENGTH} знаков`);
    } else {
      checkTemplate(value, fields, `${label}.${key}`, errors);
    }
  }
  let tag: string | null = null;
  if (params.tag !== undefined && params.tag !== null && String(params.tag).trim() !== "") {
    const value = String(params.tag).trim();
    if (!LABEL_RE.test(value)) {
      errors.push(`${label}.tag: слаг предмета [a-z0-9_-], до 40 знаков`);
    } else {
      tag = value;
    }
  }
  let maxCards = 1;
  if (params.max_cards !== undefined && params.max_cards !== null) {
    const value = Number(params.max_cards);
    if (!Number.isInteger(value) || value < 1 || value > 3) {
      errors.push(`${label}.max_cards: целое число 1–3`);
    } else {
      maxCards = value;
    }
  }
  return {
    front: typeof params.front === "string" ? params.front.trim() : "",
    back: typeof params.back === "string" ? params.back.trim() : "",
    ...(tag ? { tag } : {}),
    max_cards: maxCards,
  };
}

function validateActions(raw: unknown, fields: string[], errors: string[]): RuleAction[] {
  if (!Array.isArray(raw)) {
    errors.push(`actions: нужен массив действий (1–${MAX_ACTIONS_PER_RULE})`);
    return [];
  }
  if (raw.length < 1 || raw.length > MAX_ACTIONS_PER_RULE) {
    errors.push(`actions: нужно от 1 до ${MAX_ACTIONS_PER_RULE} действий`);
  }
  const result: RuleAction[] = [];
  raw.slice(0, MAX_ACTIONS_PER_RULE).forEach((item, index) => {
    const label = `actions[${index}]`;
    if (!isPlainObject(item)) {
      errors.push(`${label}: нужен объект {type,params}`);
      return;
    }
    const type = String(item.type ?? "").trim();
    const def = ACTIONS[type];
    if (!def || !def.usable) {
      errors.push(`${label}.type: неизвестное действие «${type}» (разрешены: ${USABLE_ACTIONS.join(", ")})`);
      return;
    }
    const rawParams = item.params === undefined || item.params === null ? {} : item.params;
    if (!isPlainObject(rawParams)) {
      errors.push(`${label}.params: нужен объект`);
      return;
    }
    const params =
      type === "notify.inapp"
        ? validateNotifyInapp(rawParams, fields, `${label}.params`, errors)
        : validateSrsCard(rawParams, fields, `${label}.params`, errors);
    result.push({ type, params });
  });
  return result;
}

function validateScope(raw: unknown, errors: string[]): RuleScope {
  if (raw === undefined || raw === null) return { kind: "self" };
  if (!isPlainObject(raw)) {
    errors.push('scope: нужен объект {"kind":"self"|"group:<id>"|"student:<id>"}');
    return { kind: "self" };
  }
  const kind = String(raw.kind ?? "self").trim();
  if (kind === "self") return { kind: "self" };
  const match = /^(group|student):(.+)$/.exec(kind);
  if (!match || !UUID_RE.test(match[2])) {
    errors.push("scope.kind: self, group:<uuid> или student:<uuid>");
    return { kind: "self" };
  }
  return { kind };
}

/** Проверка и нормализация правила. Ничего не «додумываем» молча. */
export function validateRule(input: unknown): RuleCheck {
  const errors: string[] = [];
  if (!isPlainObject(input)) {
    return { ok: false, errors: ["правило: нужен JSON-объект"] };
  }
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > MAX_TITLE_LENGTH) {
    errors.push(`title: строка 1–${MAX_TITLE_LENGTH} знаков`);
  }

  const trigger = validateTrigger(input.trigger, errors);
  const fields = trigger.code && TRIGGERS[trigger.code] ? TRIGGERS[trigger.code].fields : [];
  const conditions = validateConditions(input.conditions, fields, errors);
  const actions = validateActions(input.actions, fields, errors);
  const scope = validateScope(input.scope, errors);

  let maxRuns = DEFAULT_MAX_RUNS_PER_DAY;
  if (input.max_runs_per_day !== undefined && input.max_runs_per_day !== null) {
    const value = Number(input.max_runs_per_day);
    if (!Number.isInteger(value) || value < 1 || value > MAX_RUNS_PER_DAY_CEIL) {
      errors.push(`max_runs_per_day: целое число 1–${MAX_RUNS_PER_DAY_CEIL}`);
    } else {
      maxRuns = value;
    }
  }

  let isActive = true;
  if (input.is_active !== undefined && input.is_active !== null) {
    if (typeof input.is_active !== "boolean") errors.push("is_active: true или false");
    else isActive = input.is_active;
  }

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    value: { title, trigger, conditions, actions, scope, max_runs_per_day: maxRuns, is_active: isActive },
  };
}

const sameValue = (actual: unknown, expected: unknown): boolean => {
  if (typeof actual === "number" || typeof expected === "number") {
    return Number.isFinite(Number(actual)) && Number.isFinite(Number(expected)) && Number(actual) === Number(expected);
  }
  return String(actual) === String(expected);
};

function compare(op: string, actual: unknown, expected: unknown): boolean {
  switch (op) {
    case "eq":
      return sameValue(actual, expected);
    case "ne":
      return !sameValue(actual, expected);
    case "gte":
    case "lte": {
      const a = Number(actual);
      const b = Number(expected);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      return op === "gte" ? a >= b : a <= b;
    }
    case "in":
      return Array.isArray(expected) && expected.some((item) => sameValue(actual, item));
    case "contains":
      if (Array.isArray(actual)) return actual.some((item) => sameValue(item, expected));
      if (typeof actual === "string") return actual.includes(String(expected ?? ""));
      return false;
    default:
      return false;
  }
}

/**
 * Условия — данные, не код. Пустой список — без условий (true).
 * Неизвестное поле/оператор или отсутствующий факт — false (fail-closed).
 */
export function evaluateConditions(conditions: unknown, facts: unknown): boolean {
  const list = Array.isArray(conditions) ? conditions : [];
  const source = isPlainObject(facts) ? facts : {};
  for (const cond of list) {
    if (!isPlainObject(cond)) return false;
    const field = String(cond.field ?? "");
    const op = String(cond.op ?? "");
    if (!(CONDITION_OPERATORS as readonly string[]).includes(op)) return false;
    const actual = source[field];
    if (actual === undefined || actual === null) return false;
    if (!compare(op, actual, cond.value)) return false;
  }
  return true;
}

/** Факты только из белого списка полей триггера (§3). */
export function buildFacts(triggerCode: string, source: unknown): Record<string, unknown> {
  const fields = CONDITION_FIELDS[triggerCode] ?? [];
  const facts: Record<string, unknown> = {};
  if (triggerCode === "time.daily_at") {
    const raw = isPlainObject(source) && "now" in source ? source.now : source ?? Date.now();
    const day = vladivostokDay(raw as Date | string | number);
    facts.weekday = day.weekday;
    facts.date = day.date;
  } else if (triggerCode === "event.test_attempt_completed") {
    const payload = isPlainObject(source) && isPlainObject(source.payload)
      ? source.payload
      : isPlainObject(source)
        ? source
        : {};
    for (const key of ["percent", "score", "max_score"]) {
      const value = payload[key];
      const num = Number(value);
      if (value !== undefined && value !== null && Number.isFinite(num)) facts[key] = num;
    }
  }
  return Object.fromEntries(Object.entries(facts).filter(([key]) => fields.includes(key)));
}

/** Активные правила под конкретный код триггера (неизвестный/выключенный код → []). */
export function pickRulesForTrigger(rules: unknown, triggerCode: string): RuleRecord[] {
  const def = TRIGGERS[triggerCode];
  if (!def || !def.usable || !Array.isArray(rules)) return [];
  return rules.filter(
    (rule): rule is RuleRecord =>
      isPlainObject(rule) && isPlainObject(rule.trigger) && String(rule.trigger.code ?? "") === triggerCode,
  );
}

/** Подстановка {переменная} из фактов; неизвестная переменная становится пустой. */
export function renderTemplate(template: string, facts: unknown): string {
  const source = isPlainObject(facts) ? facts : {};
  return String(template ?? "").replace(PLACEHOLDER_RE, (_match, name: string) => {
    const value = source[name];
    return value === undefined || value === null ? "" : String(value);
  });
}

export type PlannedAction = {
  type: string;
  params: Record<string, unknown>;
  skipped?: string;
};

/**
 * План действий без записи: шаблоны отрендерены фактами, лимиты учтены.
 * Используется предпросмотром `POST /automations/:id/preview` (§8) и движком.
 */
export function planActions(
  rule: Pick<RuleRecord, "actions">,
  facts: unknown,
  policy: { srsCardsLeft?: number } = {},
): PlannedAction[] {
  const actions = Array.isArray(rule?.actions) ? rule.actions : [];
  return actions.map((raw) => {
    const action = isPlainObject(raw) ? raw : {};
    const type = String(action.type ?? "");
    const params = isPlainObject(action.params) ? action.params : {};
    if (type === "notify.inapp") {
      return {
        type,
        params: {
          title: renderTemplate(String(params.title ?? ""), facts).slice(0, MAX_TITLE_LENGTH),
          body: renderTemplate(String(params.body ?? ""), facts).slice(0, MAX_BODY_LENGTH),
          href: HREF_WHITELIST.includes(String(params.href ?? "/") as any) ? String(params.href ?? "/") : "/",
        },
      };
    }
    if (type === "srs.create_card") {
      if (policy.srsCardsLeft !== undefined && policy.srsCardsLeft <= 0) {
        return { type, params: {}, skipped: "srs_card_limit" };
      }
      const maxCards = Math.min(3, Math.max(1, Number(params.max_cards ?? 1) || 1));
      const count = policy.srsCardsLeft !== undefined ? Math.min(maxCards, policy.srsCardsLeft) : maxCards;
      return {
        type,
        params: {
          front: renderTemplate(String(params.front ?? ""), facts).slice(0, MAX_CARD_TEXT_LENGTH),
          back: renderTemplate(String(params.back ?? ""), facts).slice(0, MAX_CARD_TEXT_LENGTH),
          ...(params.tag ? { tag: String(params.tag) } : {}),
          max_cards: count,
        },
      };
    }
    return { type, params: { ...params } };
  });
}
