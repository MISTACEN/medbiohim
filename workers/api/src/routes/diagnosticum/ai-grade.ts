/**
 * ИИ-проверка свободного ответа.
 *
 * Правило из концепции (§12) и реестра требований (CHEM-10): ИИ помогает разобрать
 * формулировку, но не заменяет точную проверку и не выдаёт ложную точность.
 *
 * Провайдеры: сначала Workers AI (внутри Cloudflare, без egress и ключей), затем
 * Gemini — и только если регион не RU, иначе запрос к Google блокируется.
 *
 * Ответ модели разбирается терпимо: маленькие модели добавляют «Ответ:» и точки,
 * поэтому ищем слово ДА/НЕТ/НЕЗНАЮ в любом месте, а JSON поддерживаем отдельно.
 */
import { geminiGenerate, geminiModels, geminiProxyBase, geminiProxyReady } from "../../lib/gemini.ts";

export type AiEnv = {
  AI?: unknown;
  CLOUDFLARE_AI_MODEL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  GEMINI_VERCEL_PROXY_URL?: string;
  GEMINI_VERCEL_PROXY_SECRET?: string;
  AI_BACKEND_REGION?: string;
  AI_TEXT_GRADING?: string;
};

export type AiTextGrade = {
  verdict: "correct" | "partial" | "incorrect" | "unsure";
  confidence: number;
  reason: string;
};

/** Диагностика одного вызова: нужна, чтобы отличить «нет ИИ» от «не разобрали ответ». */
export type AiDebug = {
  provider: "workers-ai" | "gemini" | "none" | "rules";
  ok: boolean;
  /** Сырой ответ модели (обрезан): только про ответ студента, без секретов. */
  raw?: string;
  error?: string;
};

export type AiResult = { grade: AiTextGrade | null; debug: AiDebug };

/** Флаг окружения: `off` отключает ИИ, не трогая остальную проверку. */
export function aiGradingEnabled(env: AiEnv): boolean {
  const flag = String(env.AI_TEXT_GRADING ?? "on").trim().toLowerCase();
  if (["off", "0", "false", "no"].includes(flag)) return false;
  const workersAi = Boolean(env.AI && typeof (env.AI as { run?: unknown }).run === "function");
  return workersAi || Boolean(String(env.GEMINI_API_KEY || "").trim()) || geminiProxyReady(env);
}

const SYSTEM = [
  "Ты проверяешь ответ студента по гистологии.",
  "Тебе дают эталонное название препарата (или структуры) и ответ студента.",
  "Реши, называют ли они ОДИН И ТОТ ЖЕ объект.",
  "Ответь одним словом, без пояснений и без кавычек:",
  "ДА — тот же объект, пусть другими словами, с опечаткой или иным порядком слов;",
  "НЕТ — другой препарат, другая ткань или пустой ответ;",
  "НЕЗНАЮ — если сомневаешься.",
].join(" ");

function parseJson(raw: string): AiTextGrade | null {
  const cleaned = String(raw || "").replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1)) as Record<string, unknown>;
    const verdict = String(value.verdict || "").toLowerCase();
    if (!["correct", "partial", "incorrect", "unsure"].includes(verdict)) return null;
    const confidence = Number(value.confidence);
    return {
      verdict: verdict as AiTextGrade["verdict"],
      confidence: Number.isFinite(confidence) ? Math.min(1, Math.max(0, confidence)) : 0.5,
      reason: String(value.reason || "").slice(0, 240),
    };
  } catch {
    return null;
  }
}

/**
 * Разбор ответа модели. Порядок важен: «НЕ ЗНАЮ» содержит «ЗНАЮ», а «НЕТ» —
 * короткое слово, которое легко встретить в пояснении, поэтому смотрим на первое
 * смысловое слово, а при прозе вокруг — на маркер в начале строки.
 */
export function parseVerdict(raw: string): AiTextGrade | null {
  const asJson = parseJson(raw);
  if (asJson) return asJson;

  const word = String(raw || "")
    .toUpperCase()
    .replace(/[^А-ЯЁA-Z\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!word) return null;

  // Берём первые три слова: «ОТВЕТ ДА», «ДА ЭТО МИТОЗ» тоже должны сработать.
  const head = word.split(" ").slice(0, 3).join(" ");
  if (/^НЕ\s*ЗНА|^UNSURE|НЕ\s*ЗНА/.test(head)) {
    return { verdict: "unsure", confidence: 0.5, reason: "ИИ: нужна ручная проверка" };
  }
  if (/(^|\s)ДА(\s|$)|(^|\s)YES(\s|$)/.test(head)) {
    return { verdict: "correct", confidence: 0.8, reason: "ИИ: тот же объект другими словами" };
  }
  if (/(^|\s)НЕТ(\s|$)|(^|\s)NO(\s|$)/.test(head)) {
    return { verdict: "incorrect", confidence: 0.8, reason: "ИИ: назван другой объект" };
  }
  return null;
}

/**
 * Порог зачёта ИИ-вердикта: `correct` с меньшей уверенностью — это «нужна ручная
 * проверка», а не балл. Раньше порог жил только в промпте.
 */
export const AI_CORRECT_MIN_CONFIDENCE = 0.6;

/**
 * В промпт уходят все допустимые формулировки: раньше ИИ видел только первую
 * (`targets[0]`) и мог назвать верный ответ неверным из-за другой записи эталона.
 */
function userPrompt(input: { answer: string; targets: string[]; prompt: string }): string {
  const targets = input.targets.filter(Boolean);
  const targetLine = targets.length > 1
    ? `Эталон: ${targets[0]} (допустимо также: ${targets.slice(1).join("; ")})`
    : `Эталон: ${targets[0] || ""}`;
  return [`Задание: ${input.prompt}`, targetLine, `Ответ студента: ${input.answer}`].join("\n");
}

/**
 * Кандидаты моделей: Cloudflare выводит старые из эксплуатации (например,
 * `llama-3.1-8b-instruct-fp8` отключён 2026-11-20), а `CLOUDFLARE_AI_MODEL`
 * в проде может остаться прежним. Пробуем по порядку и берём первый живой.
 */
const WORKERS_AI_MODELS = [
  "@cf/meta/llama-3.1-8b-instruct",
  "@cf/meta/llama-3.3-70b-instruct-fp8-fast",
  "@cf/meta/llama-4-scout-17b-16e-instruct",
  "@cf/meta/llama-3.2-3b-instruct",
];

async function viaWorkersAi(input: {
  answer: string;
  targets: string[];
  prompt: string;
  env: AiEnv;
}): Promise<AiResult> {
  const ai = input.env.AI as
    | { run?: (model: string, payload: unknown) => Promise<unknown> }
    | undefined;
  if (!ai || typeof ai.run !== "function") {
    return { grade: null, debug: { provider: "none", ok: false, error: "AI binding missing" } };
  }
  const configured = String(input.env.CLOUDFLARE_AI_MODEL || "").trim();
  const models = [configured, ...WORKERS_AI_MODELS].filter(
    (model, index, all) => Boolean(model) && all.indexOf(model) === index,
  );
  let lastError = "run failed";
  for (const model of models) {
    try {
      const request = ai.run(model, {
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: userPrompt(input) },
        ],
        temperature: 0,
        max_tokens: 32,
        stream: false,
      });
      const timeout = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error("timeout")), 8000),
      );
      const response = await Promise.race([request, timeout]);
      const content = textOfAiResponse(response);
      const grade = parseVerdict(content);
      if (grade) {
        return {
          grade,
          debug: { provider: "workers-ai", ok: true, raw: `${model}: ${content.slice(0, 120)}` },
        };
      }
      lastError = `unparsed (${model})`;
    } catch (error) {
      lastError = `${model}: ${error instanceof Error ? error.message.slice(0, 100) : "run failed"}`;
    }
  }
  return { grade: null, debug: { provider: "workers-ai", ok: false, error: lastError.slice(0, 180) } };
}

async function viaGemini(input: {
  answer: string;
  targets: string[];
  prompt: string;
  env: AiEnv;
}): Promise<AiResult> {
  // Снятая провайдером модель (`gemini-2.0-flash`/`2.5-flash` → 404 «no longer
  // available to new users») не должна превращаться в молчаливое «ИИ не
  // ответил»: geminiGenerate перебирает живые модели и называет причину.
  const call = await geminiGenerate({
    key: input.env.GEMINI_API_KEY,
    env: input.env,
    models: geminiModels(input.env.GEMINI_MODEL),
    system: SYSTEM,
    parts: [{ text: userPrompt(input) }],
    maxTokens: 32,
    timeoutMs: 8000,
  });
  if (!call.text) {
    return { grade: null, debug: { provider: "gemini", ok: false, error: call.error.slice(0, 200) } };
  }
  const grade = parseVerdict(call.text);
  return {
    grade,
    debug: {
      provider: "gemini",
      ok: Boolean(grade),
      raw: call.text.slice(0, 160),
      ...(grade ? {} : { error: "unparsed" }),
    },
  };
}

/** `grade: null` — ИИ недоступен или не разобрали ответ; правила остаются в силе. */
export async function aiCompareAnswer(input: {
  answer: string;
  /** Все допустимые формулировки эталона, а не только первая. */
  targets: string[];
  prompt: string;
  env: AiEnv;
}): Promise<AiResult> {
  if (!aiGradingEnabled(input.env)) {
    return { grade: null, debug: { provider: "none", ok: false, error: "disabled" } };
  }

  const workers = await viaWorkersAi(input);
  if (workers.grade) return workers;

  const region = String(input.env.AI_BACKEND_REGION || "ru").trim().toLowerCase();
  if (region === "ru" && !geminiProxyBase(input.env)) {
    return workers.debug.provider === "none" ? workers : { grade: null, debug: workers.debug };
  }
  return viaGemini(input);
}


/**
 * Workers AI возвращает текст только для части моделей: нередко приходит объект
 * (`{response: {...}}`, `{result: "..."}`), и `String(response.response)` даёт
 * «[object Object]» — разбор уходил в null. Разворачиваем вложенные формы и
 * структурированный JSON тоже принимаем.
 */
export function textOfAiResponse(response: unknown): string {
  if (typeof response === "string") return response;
  if (response == null || typeof response !== "object") return "";
  const obj = response as Record<string, unknown>;
  for (const key of ["response", "result", "text", "output", "content", "message"]) {
    const value = obj[key];
    if (typeof value === "string" && value.trim()) return value;
    if (value && typeof value === "object") {
      const nested = value as Record<string, unknown>;
      if (typeof nested.response === "string" && nested.response.trim()) return nested.response;
      if (typeof nested.text === "string" && nested.text.trim()) return nested.text;
      try {
        return JSON.stringify(value);
      } catch {
        return "";
      }
    }
  }
  try {
    return JSON.stringify(obj);
  } catch {
    return "";
  }
}

/**
 * Универсальный провайдер: тот же порядок (Workers AI внутри Cloudflare, затем
 * Gemini и только вне RU), но с произвольными system/user и свободным текстом
 * ответа. Нужен проверке открытых ответов в тестах: там модель возвращает JSON
 * с оценкой и разбором, а не одно слово ДА/НЕТ.
 */
export async function aiRunText(input: {
  system: string;
  user: string;
  env: AiEnv;
  maxTokens?: number;
  timeoutMs?: number;
  /** Абсолютный дедлайн (epoch ms): общий бюджет на все модели Workers AI + Gemini (F7). */
  deadlineAt?: number;
}): Promise<{ text: string | null; debug: AiDebug }> {
  if (!aiGradingEnabled(input.env)) {
    return { text: null, debug: { provider: "none", ok: false, error: "disabled" } };
  }
  const maxTokens = input.maxTokens ?? 260;
  const timeoutMs = input.timeoutMs ?? 12000;
  const deadlineAt = Number.isFinite(input.deadlineAt) ? Number(input.deadlineAt) : Date.now() + timeoutMs;

  const ai = input.env.AI as
    | { run?: (model: string, payload: unknown) => Promise<unknown> }
    | undefined;
  let workersError = "AI binding missing";
  if (ai && typeof ai.run === "function") {
    const configured = String(input.env.CLOUDFLARE_AI_MODEL || "").trim();
    const models = [configured, ...WORKERS_AI_MODELS].filter(
      (model, index, all) => Boolean(model) && all.indexOf(model) === index,
    );
    for (const model of models) {
      // F7: единый бюджет на все модели — не 15 с на каждую.
      const left = deadlineAt - Date.now();
      if (left <= 250) {
        workersError = `deadline: не осталось времени на ${model}`;
        break;
      }
      const perModelTimeout = Math.max(1, Math.min(timeoutMs, left));
      try {
        const request = ai.run(model, {
          messages: [
            { role: "system", content: input.system },
            { role: "user", content: input.user },
          ],
          temperature: 0,
          max_tokens: maxTokens,
          stream: false,
        });
        const timeout = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("timeout")), perModelTimeout),
        );
        const response = await Promise.race([request, timeout]);
        const content = textOfAiResponse(response);
        if (content.trim()) {
          return {
            text: content,
            debug: { provider: "workers-ai", ok: true, raw: `${model}: ${content.slice(0, 200)}` },
          };
        }
        workersError = `empty (${model})`;
      } catch (error) {
        workersError = `${model}: ${error instanceof Error ? error.message.slice(0, 100) : "run failed"}`;
      }
    }
  }

  // Регион больше не блокирует Gemini: прямой вызов с ключом работает и из RU
  // (проверено живым generateContent), прокси нужен только когда Google
  // действительно недоступен — это ловит сама ошибка вызова, а не флаг.
  // Через прокси ключ воркеру не нужен: его держит Vercel.
  const key = String(input.env.GEMINI_API_KEY || "").trim();
  if (!key && !geminiProxyBase(input.env)) {
    return { text: null, debug: { provider: "workers-ai", ok: false, error: workersError.slice(0, 180) } };
  }

  // F7: Gemini тоже в общем бюджете — если время вышло, не начинаем перебор.
  const geminiLeft = deadlineAt - Date.now();
  if (geminiLeft <= 250) {
    return { text: null, debug: { provider: "workers-ai", ok: false, error: workersError.slice(0, 180) } };
  }
  const call = await geminiGenerate({
    key,
    env: input.env,
    models: geminiModels(input.env.GEMINI_MODEL),
    system: input.system,
    parts: [{ text: input.user }],
    maxTokens,
    timeoutMs: Math.min(timeoutMs, geminiLeft),
    deadlineMs: deadlineAt,
  });
  if (!call.text) {
    return { text: null, debug: { provider: "gemini", ok: false, error: call.error.slice(0, 200) } };
  }
  return { text: call.text, debug: { provider: "gemini", ok: true, raw: call.text.slice(0, 200) } };
}
