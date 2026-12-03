import type { ExplainLevel, ExplainResult, GradeResult, Question } from "./types";
import { localGrade, normalizeGrade, unwrapPayload } from "./grading";

/**
 * Клиент проверки коллоквиума. Живёт рядом с компонентами намеренно: общий
 * src/lib/api не трогаем, а путь /api/v1/colloquium/* — тот же same-origin
 * прокси, что и остальной фронт.
 */

const BASE = "/api/v1/colloquium";
const GRADE_TIMEOUT_MS = 45000;
const EXPLAIN_TIMEOUT_MS = 60000;

async function postJson(path: string, body: unknown, timeoutMs: number): Promise<unknown> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(BASE + path, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(body),
      credentials: "same-origin",
      signal: controller.signal,
    });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return (await res.json()) as unknown;
  } finally {
    clearTimeout(timer);
  }
}

export type GradeResponse = { result: GradeResult; offline: boolean };

export async function gradeColloquium(input: { question: Question; transcript: string }): Promise<GradeResponse> {
  const fallback = localGrade(input.question, input.transcript);
  try {
    const payload = await postJson(
      "/grade",
      { questionId: input.question.id, transcript: input.transcript, kind: input.question.kind },
      GRADE_TIMEOUT_MS,
    );
    return { result: normalizeGrade(payload, fallback), offline: false };
  } catch {
    return { result: fallback, offline: true };
  }
}

function localExplain(question: Question, level: ExplainLevel): ExplainResult {
  const base = question.simple || question.answer;
  const traps = question.traps.length > 0 ? " Ловушки: " + question.traps.join("; ") + "." : "";
  const text = level === "deeper"
    ? question.answer + traps
    : level === "example"
      ? "Представьте конкретный пример по теме «" + question.title + "». " + base
      : base + traps;
  return { text, level, source: "local" };
}

export async function explainColloquium(input: { question: Question; level: ExplainLevel }): Promise<ExplainResult> {
  const fallback = localExplain(input.question, input.level);
  try {
    const payload = unwrapPayload(await postJson(
      "/explain",
      { questionId: input.question.id, level: input.level },
      EXPLAIN_TIMEOUT_MS,
    ));
    const text = String(payload?.explanation ?? payload?.text ?? payload?.markdown ?? "").trim();
    if (!text) throw new Error("empty explanation");
    return { text, level: input.level, source: "server" };
  } catch {
    return fallback;
  }
}
