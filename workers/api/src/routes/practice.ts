/**
 * Проверка свободного ответа в практикуме (физиология и другие предметы).
 *
 * Та же двухступенчатая схема, что в тестах и диагностикуме: клиент сначала
 * пробует правила, а этот маршрут нужен для второй ступени — оценки смысла.
 * Попытки в базе не пишутся: позиции практикума живут в статическом контенте,
 * поэтому ответ не сохраняется, а возвращается вердикт с разбором.
 */
import { Hono } from "hono";
import type { Env } from "../env";
import { ok, fail, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { aiDailyQuota, logAiQuotaRejection, withAiCall } from "../lib/ai-usage";
import { aiGradeOpenAnswer, PARTIAL_MIN_SCORE } from "./tests/open-answer-ai";

const practice = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

practice.post("/grade-open", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");
  let body: Record<string, unknown> = {};
  try {
    body = (await c.req.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const question = text(body.question, 2000);
  const reference = text(body.reference, 3000);
  const explanation = text(body.explanation, 3000);
  const answer = text(body.answer, 4000);
  if (!question || !reference) {
    const { body: payload, status } = fail("VALIDATION", "Нужны текст задания и эталон", 422, rid);
    return c.json(payload, status as 422);
  }
  if (!answer) {
    const { body: payload, status } = fail("VALIDATION", "Пустой ответ", 422, rid);
    return c.json(payload, status as 422);
  }

  const usage = {
    route: "POST /practice/grade-open",
    feature: "practice_open" as const,
    userId: user?.id ?? null,
    requestId: rid,
    subjectSlug: text(body.subject_slug, 80) || null,
  };
  const quota = user?.id ? await aiDailyQuota(c.env, "practice_open", user.id) : { allowed: true };
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, usage);
    return c.json(ok({ unavailable: true, verdict: null, reason: "Лимит ИИ-проверок на сегодня исчерпан." }, rid));
  }

  const ai = await withAiCall(
    c.env,
    usage,
    () => aiGradeOpenAnswer({ question, reference, explanation, answer, env: c.env }),
    {
      describe: (result) => ({
        provider: result.debug.provider,
        model: null,
        metadata: {
          raw: String(result.debug.raw || "").slice(0, 300),
          parsed: Boolean(result.grade),
        },
      }),
    },
  );

  const grade = ai.grade;
  if (!grade) {
    return c.json(
      ok({ unavailable: true, verdict: null, reason: "Проверка смысла временно недоступна." }, rid),
    );
  }

  const accepted =
    grade.verdict === "correct" ||
    (grade.verdict === "partial" && grade.score >= PARTIAL_MIN_SCORE && grade.confidence >= 0.6);

  return c.json(
    ok(
      {
        unavailable: false,
        verdict: grade.verdict,
        accepted,
        score: grade.score,
        confidence: grade.confidence,
        missing: grade.missing,
        reason: grade.reason,
      },
      rid,
    ),
  );
});

export default practice;
