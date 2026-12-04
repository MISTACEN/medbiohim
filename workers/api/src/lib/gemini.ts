import { fetchWithTimeout } from "./fetch-with-timeout.ts";

/**
 * Gemini: живые модели и один вызов с перебором фолбэков.
 *
 * Живой замер (декабрь 2026): `gemini-2.0-flash`, `gemini-2.5-flash` и
 * `gemini-2.5-flash-lite` отдают 404 «no longer available to new users»;
 * работают `gemini-3.5-flash-lite` (рекомендованная замена 2.5-flash, видит
 * картинки) и `gemini-3.6-flash`, а `gemini-flash-latest` под нагрузкой отдаёт
 * 503 «high demand» — как фолбэк это допустимо. Поэтому имя модели не
 * хардкодится на месте вызова: берётся цепочка «настроенная в env → дефолт →
 * живые фолбэки», и снятая модель не роняет ответ.
 */
export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** Живые модели Gemini — от дешёвой к дорогой. */
const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-flash-latest"];

/** Порядок моделей: сначала настроенная, затем дефолт и фолбэки, без дублей. */
export function geminiModels(configured?: string): string[] {
  const value = String(configured || "").trim();
  return [value, ...GEMINI_FALLBACK_MODELS]
    .filter((model, index, all) => Boolean(model) && all.indexOf(model) === index);
}

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

export type GeminiResult = { text: string; error: string };

/**
 * Один вызов Gemini с перебором моделей.
 *
 * 404/400/503 = модель снята или перегружена, пробуем следующую; 401/403 =
 * ключ отклонён, перебор бессмыслен. Ошибка возвращается по-русски, с именем
 * модели и HTTP-кодом: раньше отказ провайдера тонул в «fetch failed» и
 * выглядел как таймаут.
 */
export async function geminiGenerate(input: {
  key?: string;
  models: string[];
  parts: GeminiPart[];
  system?: string;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
  /** Абсолютный дедлайн (мс): не начинать новую модель, если время вышло. */
  deadlineMs?: number;
}): Promise<GeminiResult> {
  const key = String(input.key || "").trim();
  if (!key) return { text: "", error: "Gemini не настроен: нет GEMINI_API_KEY" };
  const notes: string[] = [];
  for (const model of input.models) {
    const perModel = input.timeoutMs ?? 10_000;
    const left = input.deadlineMs ? input.deadlineMs - Date.now() : perModel;
    if (left < 1_000) {
      notes.push(`на модель «${model}» не осталось времени`);
      break;
    }
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
    try {
      const response = await fetchWithTimeout(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
          contents: [{ role: "user", parts: input.parts }],
          generationConfig: { temperature: input.temperature ?? 0, maxOutputTokens: input.maxTokens },
        }),
        timeoutMs: Math.min(perModel, left),
      });
      if (!response.ok) {
        console.error("[ai:gemini]", model, response.status);
        notes.push(`модель Gemini «${model}» недоступна (HTTP ${response.status})`);
        if (response.status === 401 || response.status === 403) break;
        continue;
      }
      const payload = (await response.json().catch(() => null)) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      } | null;
      const text = (payload?.candidates?.[0]?.content?.parts || [])
        .map((part) => String(part?.text || ""))
        .join("")
        .trim();
      if (text) return { text, error: "" };
      notes.push(`модель Gemini «${model}» вернула пустой ответ`);
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 80) : "fetch failed";
      notes.push(`модель Gemini «${model}» не ответила: ${detail}`);
    }
  }
  // Совет — в начале строки: debug обрезается, а именно он называет env.
  const advice = notes.some((note) => /HTTP 404/.test(note))
    ? `модель снята провайдером — проверьте GEMINI_MODEL/GEMINI_VISION_MODEL (живая модель — ${GEMINI_DEFAULT_MODEL}): `
    : "";
  return { text: "", error: advice + notes.join("; ") };
}
