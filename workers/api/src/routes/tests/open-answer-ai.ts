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
import { answersEquivalent, equivalenceReason } from "./answer-equivalence.ts";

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

const BASE_RULES = [
  "Тебе дают задание, эталонный ответ кафедры, пояснение к нему (может отсутствовать) и ответ студента.",
  "Оцени, насколько ответ студента верен ПО СМЫСЛУ:",
  "не снижай за орфографию, порядок слов, слитное написание и за то, что ответ короче эталона;",
  "символ и название эффекта равнозначны: «-I» — отрицательный индуктивный эффект, «+I» — положительный, «-M» и «+M» — мезомерный; «E»/«Z», «R»/«S», «D»/«L» и их словесные формы — тоже;",
  "считай верным, если названы те же соединения, реакции и признаки, что в эталоне, даже если формулировка другая и часть пояснений опущена.",
].join(" ");

const VERDICT_RULES = [
  "Верни ОДНУ строку JSON, без markdown и без текста вокруг:",
  '{"verdict":"correct|partial|incorrect","score":0-100,"confidence":0-1,"missing":"чего не хватает до идеального ответа, одной фразой","reason":"краткое обоснование"}',
  "correct — смысл совпадает; partial — главное есть, но пропущены важные элементы;",
  "incorrect — другой ответ или пусто.",
  "Поле missing заполняй всегда: для correct — что можно добавить для полноты, для partial — какие элементы пропущены.",
].join(" ");

/**
 * Ответ ВСЛУХ короткий: студент говорит 1–3 фразы, а эталон — страница текста.
 * Поэтому на зачёте оцениваем по ключевым пунктам, а не по полноте абзаца:
 * иначе любой устный ответ получал бы «частично» и отбивал желание говорить.
 */
const ORAL_RULES = [
  "Это УСТНЫЙ ответ: студент говорит коротко, без цифр и деталей эталона.",
  "correct — названы все ключевые пункты своими словами, даже если ответ в 5–10 раз короче эталона;",
  "partial — половина ключевых пунктов или одна грубая неточность;",
  "incorrect — ключевые пункты отсутствуют или смысл перевран.",
].join(" ");

function systemPrompt(subjectName?: string, mode?: "oral" | "written"): string {
  const who = subjectName ? `Ты экзаменатор по предмету «${subjectName}».` : "Ты экзаменатор по медицинской биологии и химии.";
  return [who, BASE_RULES, mode === "oral" ? ORAL_RULES : "", VERDICT_RULES].filter(Boolean).join(" ");
}

function asObject(text: string): Record<string, unknown> | null {
  const cleaned = text.replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Модели пишут ключи и по-русски: берём первое найденное имя поля. */
function pick(obj: Record<string, unknown> | null, keys: string[]): unknown {
  if (!obj) return undefined;
  for (const key of keys) {
    if (valuePresent(obj[key])) return obj[key];
  }
  const lower = new Map(Object.keys(obj).map((k) => [k.toLowerCase(), obj[k]]));
  for (const key of keys) {
    const hit = lower.get(key.toLowerCase());
    if (valuePresent(hit)) return hit;
  }
  return undefined;
}

function valuePresent(value: unknown): boolean {
  return value !== undefined && value !== null && String(value).trim() !== "";
}

function verdictFromWord(word: string): OpenGradeVerdict | null {
  const lower = word.toLowerCase();
  // «incorrect» содержит «correct», поэтому порядок важен.
  if (/incorrect|неверн|неправильн|ошибк|другой ответ/.test(lower)) return "incorrect";
  if (/partial|частичн|неполн/.test(lower)) return "partial";
  if (/correct|верн|правильн|засчит/.test(lower)) return "correct";
  return null;
}

export function parseGrade(raw: string): OpenGrade | null {
  const text = String(raw || "").trim();
  if (!text) return null;
  const obj = asObject(text);

  let verdict: OpenGradeVerdict | null = null;
  const verdictField = pick(obj, ["verdict", "вердикт", "оценка", "result"]);
  if (verdictField != null) verdict = verdictFromWord(String(verdictField));
  if (!verdict) {
    // Латинские вердикты в любом месте ответа — от «incorrect» к «correct».
    const latin = text.match(/\b(incorrect|partial|correct)\b/i);
    if (latin) verdict = verdictFromWord(latin[1]);
  }
  if (!verdict) {
    const line = text.match(/(verdict|вердикт|оценка)\s*[:=]\s*"?([^"\n,}]+)/i);
    if (line) verdict = verdictFromWord(line[2]);
  }
  if (!verdict) verdict = verdictFromWord(text);
  if (!verdict) return null;

  const scoreField = pick(obj, ["score", "балл", "оценка", "percent"]);
  const scoreMatch = text.match(/(score|балл)\s*[:=]\s*(\d{1,3})/i);
  const scoreRaw = Number(scoreField ?? (scoreMatch ? scoreMatch[2] : NaN));
  const score = Number.isFinite(scoreRaw)
    ? Math.max(0, Math.min(100, Math.round(scoreRaw)))
    : verdict === "correct"
      ? 100
      : verdict === "partial"
        ? 70
        : 0;

  const confidenceField = pick(obj, ["confidence", "уверенность"]);
  const confidenceMatch = text.match(/(confidence|уверенность)\s*[:=]\s*(0?\.\d+|1|0)/i);
  const confidenceRaw = Number(confidenceField ?? (confidenceMatch ? confidenceMatch[2] : NaN));
  const confidence = Number.isFinite(confidenceRaw) ? Math.max(0, Math.min(1, confidenceRaw)) : 0.6;

  const missingField = pick(obj, ["missing", "не_хватает", "чего_не_хватает", "недостает", "чего не хватает"]);
  const missingMatch = text.match(/(missing|не\s*хватает|недоста\w*)\s*[:=]\s*"?([^"\n}]{0,300})/i);
  const missing = String(missingField ?? (missingMatch ? missingMatch[2] : "")).trim().slice(0, 300);

  const reasonField = pick(obj, ["reason", "обоснование", "пояснение", "комментарий"]);
  const reason = String(reasonField || "").trim().slice(0, 300);

  return { verdict, score, confidence, missing, reason };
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
  /** «oral» включает мягкие правила устного ответа (короткий, без цифр). */
  mode?: "oral" | "written";
  /** Название предмета для роли экзаменатора. */
  subjectName?: string;
  /** Общий бюджет проверки (мс); по умолчанию 15 000 — как раньше. */
  timeoutMs?: number;
}): Promise<{ grade: OpenGrade | null; debug: AiDebug }> {
  const answer = String(input.answer || "").trim();
  if (!answer) {
    return { grade: null, debug: { provider: "none", ok: false, error: "empty answer" } };
  }
  // «Индуктивный» вместо «-I» — верный ответ, и решать это моделью не нужно.
  const reference = String(input.reference || "").trim();
  if (reference && answersEquivalent(answer, reference)) {
    return {
      grade: {
        verdict: "correct",
        score: 100,
        confidence: 1,
        missing: "",
        reason: equivalenceReason(answer, reference),
      },
      debug: { provider: "rules", ok: true, raw: "" },
    };
  }
  // F7: один абсолютный дедлайн на весь вызов — все модели Workers AI и Gemini
  // делят 15 с (раньше 15 с давались каждой из до 8 моделей → ~120 с).
  const timeoutMs = Number.isFinite(input.timeoutMs) && Number(input.timeoutMs) > 0
    ? Number(input.timeoutMs)
    : 15000;
  const deadlineAt = Date.now() + timeoutMs;
  const result = await aiRunText({
    system: systemPrompt(input.subjectName, input.mode),
    user: buildPrompt(input),
    env: input.env,
    maxTokens: 600,
    timeoutMs,
    deadlineAt,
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
