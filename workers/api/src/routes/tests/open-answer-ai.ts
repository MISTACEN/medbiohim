/**
 * ИИ-проверка открытого ответа в тестах — по образцу диагностикума.
 *
 * Правила (`gradeOpenAnswer`) остаются первой ступенью: они дешёвые и
 * предсказуемые. Если они не совпали, дальше спрашиваем модель: насколько
 * ответ верен по смыслу и чего в нём не хватает до эталона. Орфография,
 * порядок слов и краткость не должны снижать результат.
 *
 * Провайдеры: Workers AI внутри Cloudflare, затем Gemini и только вне RU
 * (см. `diagnosticum/ai-grade.ts`). Модель возвращает JSON, разбор терпимый:
 * не разобрали — остаётся `null`, и ответ помечается как «требует проверки»,
 * а не как ошибка.
 */
import { aiRunText, type AiDebug, type AiEnv } from "../diagnosticum/ai-grade.ts";

export type OpenGradeVerdict = "correct" | "partial" | "incorrect";

export type OpenGrade = {
  verdict: OpenGradeVerdict;
  /** 0...100: сколько процентов эталона отражено в ответе. */
  score: number;
  confidence: number;
  /** Чего не хватает до идеального ответа — показываем студенту. */
  missing: string;
  reason: string;
};

const SYSTEM = [
  "Ты экзаменатор по органической химии.",
  "Тебе дают задание, эталонный ответ кафедры, пояснение к нему (может отсутствовать) и ответ студента.",
  "Оцени, насколько ответ студента верен ПО СМЫСЛУ:",
  "не снижай за орфографию, порядок слов, слитное написание и за то, что ответ короче эталона;",
  "считай верным, если названы те же соединения, реакции и признаки, что в эталоне,",
  "даже если формулировка другая и часть пояснений опущена.",
  "Верни ОДНУ строку JSON, без markdown и без текста вокруг:",
  '{"verdict":"correct|partial|incorrect","score":0-100,"confidence":0-1,"missing":"чего не хватает до идеального ответа, одной фразой","reason":"краткое обоснование"}',
  "correct — смысл совпадает; partial — главное есть, но пропущены важные элементы;",
  "incorrect — другой ответ или пусто.",
  "Поле missing заполняй всегда: для correct — что можно добавить для полноты, для partial — какие элементы пропущены.",
].join(" ");

export function parseGrade(raw: string): OpenGrade | null {
  const text = String(raw || "").trim();
  if (!text) return null;

  const fromJson = parseGradeJson(text);
  if (fromJson) return fromJson;

  // Небольшие модели добавляют текст вокруг JSON или обрезают строку:
  // вытаскиваем поля регулярками, а вердикт — ещё и по русским словам.
  const verdictHit = text.match(/verdict\s*[:=]\s*"?\s*(correct|partial|incorrect)/i);
  const scoreHit = text.match(/score\s*[:=]\s*(\d{1,3})/i);
  const confidenceHit = text.match(/confidence\s*[:=]\s*(0?\.\d+|1|0)/i);
  const missingHit = text.match(/missing\s*[:=]\s*"([^"]*)"/i);
  const reasonHit = text.match(/reason\s*[:=]\s*"([^"]*)"/i);

  let verdict = verdictHit ? (verdictHit[1].toLowerCase() as OpenGradeVerdict) : null;
  if (!verdict) {
    const lower = text.toLowerCase();
    if (/частично|неполн/.test(lower)) verdict = "partial";
    else if (/неверн|ошибк|другой ответ/.test(lower)) verdict = "incorrect";
    else if (/верн|правильн|засчит/.test(lower)) verdict = "correct";
  }
  if (!verdict) return null;

  const score = scoreHit
    ? Math.max(0, Math.min(100, Number(scoreHit[1])))
    : verdict === "correct"
      ? 100
      : verdict === "partial"
        ? 70
        : 0;
  const confidence = confidenceHit ? Math.max(0, Math.min(1, Number(confidenceHit[1]))) : 0.6;
  return {
    verdict,
    score,
    confidence: Number.isFinite(confidence) ? confidence : 0.6,
    missing: (missingHit ? missingHit[1] : "").slice(0, 300),
    reason: (reasonHit ? reasonHit[1] : "").slice(0, 300),
  };
}

function parseGradeJson(text: string): OpenGrade | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const verdict = String(value.verdict || "").toLowerCase();
    if (!["correct", "partial", "incorrect"].includes(verdict)) return null;
    const scoreRaw = Number(value.score);
    const confidenceRaw = Number(value.confidence);
    const score = Number.isFinite(scoreRaw)
      ? Math.max(0, Math.min(100, Math.round(scoreRaw)))
      : verdict === "correct"
        ? 100
        : verdict === "partial"
          ? 70
          : 0;
    return {
      verdict: verdict as OpenGradeVerdict,
      score,
      confidence: Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0.6,
      missing: String(value.missing || "").slice(0, 300),
      reason: String(value.reason || "").slice(0, 300),
    };
  } catch {
    return null;
  }
}

/** Собирает запрос к модели: задание, эталон, пояснение кафедры, ответ студента. */
export function buildPrompt(input: {
  question: string;
  reference: string;
  explanation?: string | null;
  answer: string;
}): string {
  const lines = [
    `Задание: ${input.question}`,
    `Эталонный ответ: ${input.reference}`,
  ];
  const explanation = String(input.explanation || "").trim();
  if (explanation) lines.push(`Пояснение кафедры: ${explanation.slice(0, 1200)}`);
  lines.push(`Ответ студента: ${input.answer}`);
  return lines.join("\n");
}

export async function aiGradeOpenAnswer(input: {
  question: string;
  reference: string;
  explanation?: string | null;
  answer: string;
  env: AiEnv;
}): Promise<{ grade: OpenGrade | null; debug: AiDebug }> {
  const answer = String(input.answer || "").trim();
  if (!answer) {
    return { grade: null, debug: { provider: "none", ok: false, error: "empty answer" } };
  }
  const result = await aiRunText({
    system: SYSTEM,
    user: buildPrompt(input),
    env: input.env,
    maxTokens: 600,
    timeoutMs: 15000,
  });
  if (!result.text) return { grade: null, debug: result.debug };
  const grade = parseGrade(result.text);
  return {
    grade,
    debug: grade ? result.debug : { ...result.debug, ok: false, error: "unparsed grade" },
  };
}

/**
 * Порог зачёта: «частично» считаем засчитанным, если модель уверена и ответ
 * покрывает большую часть эталона. Иначе — «требует проверки», а не ошибка.
 */
export const PARTIAL_MIN_SCORE = 60;
