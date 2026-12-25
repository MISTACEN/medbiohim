/**
 * Автоматизации пользователя (OS-AUTOMATION, этап 2 — UI): подписи, словари и
 * чистые преобразования формы в тело правила.
 *
 * Словари повторяют белый список workers/api/src/lib/automation-rules.ts
 * (этап 1): форма отправляет только разрешённые коды, а финальную проверку
 * делает сервер (validateRule → 422 с перечнем ошибок).
 */
import type {
  AutomationAction,
  AutomationRuleInput,
  AutomationRuleRow,
  PlannedAction,
} from "@/lib/api/automations";

export const TRIGGER_OPTIONS = [
  {
    code: "time.daily_at",
    label: "Каждый день в указанное время",
    hint: "Время по Владивостоку (UTC+10), все дни недели.",
  },
  {
    code: "event.test_attempt_completed",
    label: "Тест завершён",
    hint: "Срабатывает после завершения попытки теста.",
  },
] as const;

export const TRIGGER_LABELS: Record<string, string> = Object.fromEntries(
  TRIGGER_OPTIONS.map((item) => [item.code, item.label]),
);

export const TRIGGER_FIELDS: Record<string, Array<{ code: string; label: string }>> = {
  "time.daily_at": [
    { code: "weekday", label: "День недели (1–7)" },
    { code: "date", label: "Дата (ГГГГ-ММ-ДД)" },
  ],
  "event.test_attempt_completed": [
    { code: "percent", label: "Процент" },
    { code: "score", label: "Баллы" },
    { code: "max_score", label: "Максимум баллов" },
  ],
};

export const OP_OPTIONS = [
  { code: "gte", label: "больше или равно" },
  { code: "lte", label: "меньше или равно" },
  { code: "eq", label: "равно" },
  { code: "ne", label: "не равно" },
  { code: "contains", label: "содержит" },
  { code: "in", label: "в списке (через запятую)" },
] as const;

export const ACTION_OPTIONS = [
  { code: "notify.inapp", label: "Уведомление в приложении" },
  { code: "srs.create_card", label: "Создать карточку повторения" },
] as const;

export const ACTION_LABELS: Record<string, string> = Object.fromEntries(
  ACTION_OPTIONS.map((item) => [item.code, item.label]),
);

export const HREF_OPTIONS = [
  { value: "/", label: "Главная" },
  { value: "/today", label: "Сегодня" },
  { value: "/srs", label: "Карточки" },
  { value: "/homework", label: "Домашние задания" },
  { value: "/tests", label: "Тесты" },
  { value: "/automation", label: "Автоматизации" },
] as const;

export const FIELD_LABELS: Record<string, string> = Object.fromEntries(
  Object.values(TRIGGER_FIELDS)
    .flat()
    .map((item) => [item.code, item.label]),
);

export type RuleFormState = {
  title: string;
  triggerCode: string;
  at: string;
  minQuestions: string;
  conditionField: string;
  conditionOp: string;
  conditionValue: string;
  actionType: string;
  notifyTitle: string;
  notifyBody: string;
  notifyHref: string;
  cardFront: string;
  cardBack: string;
  cardTag: string;
  maxRuns: string;
  isActive: boolean;
};

export const EMPTY_FORM: RuleFormState = {
  title: "",
  triggerCode: "time.daily_at",
  at: "09:00",
  minQuestions: "",
  conditionField: "",
  conditionOp: "lte",
  conditionValue: "",
  actionType: "notify.inapp",
  notifyTitle: "Пора повторить материал",
  notifyBody: "",
  notifyHref: "/today",
  cardFront: "",
  cardBack: "",
  cardTag: "",
  maxRuns: "20",
  isActive: true,
};

/** Правило API → состояние формы (для кнопки «Изменить»). */
export function formFromRule(rule: AutomationRuleRow): RuleFormState {
  const params = (rule.trigger?.params || {}) as Record<string, unknown>;
  const condition = Array.isArray(rule.conditions) ? rule.conditions[0] : undefined;
  const action = Array.isArray(rule.actions) ? rule.actions[0] : undefined;
  const actionParams = (action?.params || {}) as Record<string, unknown>;
  const conditionValue = Array.isArray(condition?.value)
    ? condition.value.join(", ")
    : condition?.value === undefined || condition?.value === null
      ? ""
      : String(condition.value);
  return {
    ...EMPTY_FORM,
    title: rule.title || "",
    triggerCode: rule.trigger?.code || "time.daily_at",
    at: typeof params.at === "string" ? params.at : "09:00",
    minQuestions:
      params.min_questions === undefined || params.min_questions === null
        ? ""
        : String(params.min_questions),
    conditionField: condition?.field || "",
    conditionOp: condition?.op || "lte",
    conditionValue,
    actionType: action?.type || "notify.inapp",
    notifyTitle: String(actionParams.title ?? ""),
    notifyBody: String(actionParams.body ?? ""),
    notifyHref: String(actionParams.href ?? "/today"),
    cardFront: String(actionParams.front ?? ""),
    cardBack: String(actionParams.back ?? ""),
    cardTag: String(actionParams.tag ?? ""),
    maxRuns: String(rule.max_runs_per_day ?? 20),
    isActive: rule.is_active !== false,
  };
}

/** Значение условия из строки формы: число — для gte/lte, массив — для in. */
function conditionValue(form: RuleFormState): unknown {
  const raw = form.conditionValue.trim();
  if (form.conditionOp === "in") {
    return raw
      .split(",")
      .map((part) => part.trim())
      .filter(Boolean)
      .map((part) => {
        const num = Number(part);
        return Number.isFinite(num) ? num : part;
      });
  }
  if (form.conditionOp === "gte" || form.conditionOp === "lte") {
    const num = Number(raw);
    return Number.isFinite(num) && raw !== "" ? num : raw;
  }
  const num = Number(raw);
  return raw !== "" && Number.isFinite(num) ? num : raw;
}

/** Форма → тело правила (POST/PATCH). Ничего не додумываем молча. */
export function buildRulePayload(form: RuleFormState): AutomationRuleInput {
  const triggerParams: Record<string, unknown> = {};
  if (form.triggerCode === "time.daily_at") {
    triggerParams.at = form.at.trim();
  } else if (form.triggerCode === "event.test_attempt_completed") {
    const raw = form.minQuestions.trim();
    if (raw !== "") {
      const num = Number(raw);
      triggerParams.min_questions = Number.isFinite(num) ? num : raw;
    }
  }

  const conditions =
    form.conditionField && form.conditionValue.trim()
      ? [
          {
            field: form.conditionField,
            op: form.conditionOp,
            value: conditionValue(form),
          },
        ]
      : [];

  const actionParams: Record<string, unknown> =
    form.actionType === "srs.create_card"
      ? {
          front: form.cardFront.trim(),
          back: form.cardBack.trim(),
          ...(form.cardTag.trim() ? { tag: form.cardTag.trim() } : {}),
        }
      : {
          title: form.notifyTitle.trim(),
          ...(form.notifyBody.trim() ? { body: form.notifyBody.trim() } : {}),
          href: form.notifyHref,
        };

  const actions: AutomationAction[] = [{ type: form.actionType, params: actionParams }];

  const maxRaw = form.maxRuns.trim();
  const maxNum = Number(maxRaw);
  return {
    title: form.title.trim(),
    trigger: { code: form.triggerCode, params: triggerParams },
    conditions,
    actions,
    scope: { kind: "self" },
    max_runs_per_day: Number.isFinite(maxNum) && maxRaw !== "" ? maxNum : (maxRaw as unknown as number),
    is_active: form.isActive,
  };
}

/** Ошибки API: сообщение и, если есть, список ошибок валидации 422. */
export function apiErrorLines(
  result: { ok: boolean; error?: { message?: string; details?: unknown } } | null | undefined,
  fallback: string,
): string[] {
  const lines = [result?.error?.message || fallback];
  const details = result?.error?.details as { errors?: unknown } | undefined;
  if (details && Array.isArray(details.errors)) {
    for (const item of details.errors) lines.push(String(item));
  }
  return lines;
}

/** «Каждый день в 09:00» / «Тест завершён (от 10 вопросов)». */
export function describeTrigger(rule: AutomationRuleRow): string {
  const code = rule.trigger?.code || "";
  const params = (rule.trigger?.params || {}) as Record<string, unknown>;
  if (code === "time.daily_at") return `Каждый день в ${String(params.at || "??:??")}`;
  if (code === "event.test_attempt_completed") {
    return params.min_questions ? `Тест завершён (от ${params.min_questions} вопр.)` : "Тест завершён";
  }
  return TRIGGER_LABELS[code] || code || "Триггер не задан";
}

/** Краткая строка условия для карточки правила. */
export function describeConditions(rule: AutomationRuleRow): string | null {
  const list = Array.isArray(rule.conditions) ? rule.conditions : [];
  if (!list.length) return null;
  const parts = list.map((cond) => {
    const opLabel = OP_OPTIONS.find((item) => item.code === cond.op)?.label || cond.op;
    const value = Array.isArray(cond.value) ? cond.value.join(", ") : String(cond.value ?? "");
    return `${FIELD_LABELS[cond.field] || cond.field} ${opLabel} ${value}`;
  });
  return parts.join(" и ");
}

/** Краткая строка действия для карточки правила. */
export function describeActions(rule: AutomationRuleRow): string[] {
  const list = Array.isArray(rule.actions) ? rule.actions : [];
  return list.map((action) => {
    const params = (action.params || {}) as Record<string, unknown>;
    if (action.type === "notify.inapp") {
      return `Уведомление: «${String(params.title ?? "")}»`;
    }
    if (action.type === "srs.create_card") {
      return `Карточка: ${String(params.front ?? "")} → ${String(params.back ?? "")}`;
    }
    return ACTION_LABELS[action.type] || action.type;
  });
}

/** Итог предпросмотра «что изменится» (план действий без записи). */
export function formatPreview(preview: unknown): string[] {
  if (!Array.isArray(preview)) return preview ? [JSON.stringify(preview)] : [];
  return preview.map((raw) => {
    const action = raw as PlannedAction;
    if (action.skipped) return `${ACTION_LABELS[action.type] || action.type}: пропущено (${action.skipped})`;
    if (action.type === "notify.inapp") {
      const params = action.params || {};
      return `Уведомление: «${String(params.title ?? "")}» → ${String(params.href ?? "/")}`;
    }
    if (action.type === "srs.create_card") {
      const params = action.params || {};
      return `Карточка: ${String(params.front ?? "")} → ${String(params.back ?? "")}`;
    }
    return `${ACTION_LABELS[action.type] || action.type}: ${JSON.stringify(action.params || {})}`;
  });
}

/** Дата-время по Владивостоку для журнала и «последнего срабатывания». */
export function formatStamp(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  return date.toLocaleString("ru-RU", { timeZone: "Asia/Vladivostok" });
}
