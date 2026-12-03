/**
 * Свободный ответ: что считать верным и что показать в разборе.
 *
 * Части «назови объект» можно отвечать словами. Сначала сравниваем правила
 * (`grading-text.ts`), и только если они не совпали — один запрос к ИИ. ИИ
 * никогда не вызывается для вариантов ответа и не перебивает точное совпадение,
 * поэтому проверка остаётся дешёвой и предсказуемой.
 */
import { AI_CORRECT_MIN_CONFIDENCE, aiCompareAnswer, type AiDebug, type AiEnv } from "./ai-grade";
import { compareAnswer } from "./grading-text";
import type { AnswerKey, Question } from "./types";
import type { Env } from "../../env";
import { aiDailyQuota, logAiQuotaRejection, withAiCall } from "../../lib/ai-usage";

export type TextOutcome = {
  /** Что ввёл студент (обрезано до 300 символов). */
  input: string;
  /** Эталон, с которым сравнивали. */
  target: string;
  verdict: "correct" | "incorrect" | "unsure";
  confidence: number;
  source: "exact" | "contains" | "fuzzy" | "ai" | "none";
  reason?: string;
};

export type TextEnv = AiEnv;

export async function judgeTextAnswers(input: {
  question: Question;
  answers: AnswerKey;
  submittedText: Record<string, string>;
  env: TextEnv;
  /** Кто и в каком запросе тратит ИИ: нужно для журнала и суточной квоты. */
  usage?: { userId?: string | null; requestId?: string | null };
}): Promise<{
  verdicts: Record<string, boolean>;
  outcomes: Record<string, TextOutcome>;
  debug: Record<string, AiDebug>;
}> {
  const verdicts: Record<string, boolean> = {};
  const outcomes: Record<string, TextOutcome> = {};
  const debug: Record<string, AiDebug> = {};

  for (const [partId, raw] of Object.entries(input.submittedText)) {
    const part = input.question.parts.find((entry) => entry.id === partId);
    const key = input.answers.parts[partId];
    // Свободный ввод имеет смысл только там, где ответ — название объекта.
    // У multi-частей ответ остаётся набором вариантов.
    if (!part || !key || part.kind !== "single") continue;

    const targetLabels = key.correct
      .map((id) => part.options.find((option) => option.id === id)?.label || "")
      .filter(Boolean);
    if (!targetLabels.length) continue;

    // Проверка терпима к синонимам: к эталону добавляется словарь карточки
    // (название препарата, алиасы, близкие структуры/подписи). Без него
    // «Жировая ткань» считалась другим объектом, чем «Жировые включения» (B-128).
    const accept = (key.accept ?? []).map(String).filter(Boolean);
    const targets = Array.from(new Set([...targetLabels, ...accept]));
    // Подписи неправильных вариантов: если студент назвал именно другой объект,
    // разбор должен сказать это прямо, а не «формулировка не совпадает».
    const rejected = part.options
      .filter((option) => !key.correct.includes(option.id))
      .map((option) => option.label)
      .filter(Boolean);

    const answer = String(raw ?? "").slice(0, 300).trim();
    let grade = compareAnswer(answer, targets, rejected);
    let source: TextOutcome["source"] = grade.source;
    let reason = grade.reason;

    if (grade.verdict !== "correct" && answer) {
      // Проверяем каждую часть, где правила не совпали: раньше флаг `aiUsed`
      // разрешал один ИИ-вызов на всю попытку, и остальные части молча
      // оставались незачтёнными, а порядок обхода зависел от ключей JSON.
      const env = input.env as unknown as Env;
      const userId = input.usage?.userId ?? null;
      const usage = {
        route: "POST /diagnosticum/answer",
        feature: "diagnosticum_text" as const,
        userId,
        requestId: input.usage?.requestId ?? null,
      };
      // Квота проверяется только для известного пользователя: без него (тесты,
      // внутренние вызовы) поведение остаётся прежним.
      const quota = userId
        ? await aiDailyQuota(env, "diagnosticum_text", userId)
        : { allowed: true, limit: null, used: 0, remaining: null };
      if (!quota.allowed) {
        // Лимит исчерпан — остаёмся на правилах, но отказ виден в журнале.
        await logAiQuotaRejection(env, usage);
      } else {
        const ai = await withAiCall(
          env,
          usage,
          () =>
            aiCompareAnswer({
              answer,
              // В промпт уходят и синонимы: модель видит, что «Жировая ткань» —
              // допустимое название для «Жировые включения».
              targets,
              prompt: part.title,
              env: input.env,
            }),
          { describe: (result) => ({ provider: result.debug.provider, model: null }) },
        );
        debug[partId] = ai.debug;
        if (ai.grade) {
          const g = ai.grade;
          source = "ai";
          reason = g.reason;
          // «Частично верно» не зачитываем (название препарата либо то, либо нет),
          // а «верно» с уверенностью ниже порога — это сомнение, а не балл:
          // раньше код зачитывал `correct` с любой confidence.
          const hesitant = g.verdict === "correct" && g.confidence < AI_CORRECT_MIN_CONFIDENCE;
          const verdictFromAi = g.verdict === "partial" || hesitant ? "unsure" : g.verdict;
          grade = { verdict: verdictFromAi, confidence: g.confidence, source: "none" };
        }
      }
    }

    const verdict: TextOutcome["verdict"] =
      grade.verdict === "correct" ? "correct" : grade.verdict === "unsure" ? "unsure" : "incorrect";
    verdicts[partId] = verdict === "correct";
    outcomes[partId] = {
      input: answer,
      target: targetLabels[0],
      verdict,
      confidence: grade.confidence,
      source,
      ...(reason ? { reason } : {}),
    };
  }

  return { verdicts, outcomes, debug };
}
