/**
 * Клиент проверки рисунка: POST /api/v1/colloquium/draw-check.
 *
 * Канон ответа (workers/api/src/routes/colloquium.ts):
 *   { ok: true, data: { recognized, missing, verdict: "pass"|"partial"|"fail", comment, provider } }
 * Нормализация терпимая: старые/альтернативные формы (items/elements) тоже читаются.
 * 404/501 — «проверка пока недоступна»; provider "none" (нет vision-модели) — то же.
 */

export type DrawCheckItem = { label: string; found: boolean; comment?: string };

export type DrawCheckResult = {
  verdict: string;
  items: DrawCheckItem[];
  comment?: string;
};

export type DrawCheckOutcome =
  | { status: "ok"; result: DrawCheckResult }
  | { status: "unavailable" }
  | { status: "error"; message: string };

export const UNAVAILABLE_MESSAGE = "Проверка рисунка пока недоступна — попробуйте позже.";
export const ERROR_MESSAGE = "Не удалось проверить рисунок. Попробуйте ещё раз.";

const VERDICT_LABELS: Record<string, string> = {
  pass: "Схема распознана полностью",
  partial: "Схема распознана частично",
  fail: "Схема не распознана: ключевые элементы не найдены",
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function pickString(record: UnknownRecord, fields: string[]): string {
  for (const field of fields) {
    const value = record[field];
    if (typeof value === "string" && value.trim()) return value.trim();
  }
  return "";
}

function readLabel(value: unknown): string {
  if (typeof value === "string") return value.trim();
  const record = asRecord(value);
  if (!record) return "";
  return pickString(record, ["label", "name", "element", "text", "title"]);
}

function readItems(payload: UnknownRecord): DrawCheckItem[] {
  const recognized = asArray(payload.recognized);
  const missing = asArray(payload.missing);
  if (recognized.length > 0 || missing.length > 0) {
    const items: DrawCheckItem[] = [];
    for (const value of recognized) {
      const label = readLabel(value);
      const record = asRecord(value);
      const comment = record ? pickString(record, ["comment", "note", "hint"]) : "";
      if (label) items.push({ label, found: true, comment: comment || undefined });
    }
    for (const value of missing) {
      const label = readLabel(value);
      const record = asRecord(value);
      const comment = record ? pickString(record, ["comment", "note", "hint"]) : "";
      if (label) items.push({ label, found: false, comment: comment || undefined });
    }
    if (items.length > 0) return items;
  }

  const raw = asArray(payload.items ?? payload.elements ?? payload.results ?? payload.checks);
  const generic: DrawCheckItem[] = [];
  for (const value of raw) {
    const record = asRecord(value);
    if (!record) continue;
    const comment = pickString(record, ["comment", "note", "hint", "reason"]);
    generic.push({
      label: readLabel(record) || "Элемент схемы",
      found: Boolean(
        record.found ?? record.recognized ?? record.detected ?? record.matched ?? record.ok ?? false,
      ),
      comment: comment || undefined,
    });
  }
  return generic;
}

function asArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

function readResult(payload: UnknownRecord): DrawCheckResult {
  const items = readItems(payload);
  const rawVerdict = pickString(payload, ["verdict", "summary", "status"]);
  const found = items.filter((item) => item.found).length;
  const derived = items.length
    ? `Распознано ${found} из ${items.length} элементов схемы.`
    : "Рисунок получен, но разбор элементов не пришёл.";
  const verdict =
    VERDICT_LABELS[rawVerdict.toLowerCase()] ??
    (rawVerdict || derived);
  return {
    verdict,
    items,
    comment: pickString(payload, ["comment", "feedback", "explanation"]) || undefined,
  };
}

function errorMessage(payload: UnknownRecord | null): string {
  if (!payload) return ERROR_MESSAGE;
  const direct = pickString(payload, ["error", "message"]);
  if (direct) return direct;
  const error = asRecord(payload.error);
  return error ? pickString(error, ["message", "detail"]) || ERROR_MESSAGE : ERROR_MESSAGE;
}

export async function checkDrawing(input: {
  questionId?: number;
  image: string;
}): Promise<DrawCheckOutcome> {
  if (typeof fetch !== "function") return { status: "error", message: ERROR_MESSAGE };
  try {
    const response = await fetch("/api/v1/colloquium/draw-check", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ questionId: input.questionId ?? null, image: input.image }),
    });
    if (response.status === 404 || response.status === 501) return { status: "unavailable" };
    if (!response.ok) {
      const payload = asRecord(await response.json().catch(() => null));
      return { status: "error", message: errorMessage(payload) };
    }
    const envelope = asRecord(await response.json().catch(() => null));
    if (!envelope) return { status: "error", message: ERROR_MESSAGE };
    const payload = asRecord(envelope.data) ?? envelope;
    const provider = pickString(payload, ["provider"]).toLowerCase();
    if (provider === "none" || provider === "unavailable") return { status: "unavailable" };
    return { status: "ok", result: readResult(payload) };
  } catch {
    return { status: "error", message: ERROR_MESSAGE };
  }
}
