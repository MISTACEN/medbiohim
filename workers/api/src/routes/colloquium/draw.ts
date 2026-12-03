/** Проверка рисунка: промпт, разбор ответа модели, деградация без vision. */
import type { Env } from "../../env";
import { MAX_IMAGE_BYTES, keyPointsOf, normalizeText, type ColloquiumItem, type ColloquiumVerdict } from "./shared.ts";
import { asObject, verdictFor } from "./grading.ts";

/* ------------------------------------------------------------------ */
/* Проверка рисунка                                                   */
/* ------------------------------------------------------------------ */

export type DrawResult = { recognized: string[]; missing: string[]; verdict: ColloquiumVerdict; comment: string };
export const DRAW_UNAVAILABLE_COMMENT = "проверка рисунка недоступна, сверьтесь с эталоном";

export function imagePayloadError(value: unknown): string | null {
  const dataUrl = String(value ?? "").trim();
  if (!dataUrl) return "Нужно изображение рисунка";
  const match = /^data:image\/(png|jpe?g|webp);base64,([a-z0-9+/=\s]+)$/i.exec(dataUrl);
  if (!match) return "Ожидается data:image/png;base64,…";
  const base64 = match[2].replace(/\s+/g, "");
  const padding = base64.endsWith("==") ? 2 : base64.endsWith("=") ? 1 : 0;
  const bytes = Math.floor((base64.length * 3) / 4) - padding;
  if (bytes > MAX_IMAGE_BYTES) return "Рисунок слишком большой: не более 1,5 МБ";
  if (bytes < 64) return "Рисунок пустой или повреждён";
  return null;
}

/** Vision есть только там, где дефолтная модель мультимодальна. */
export function hasVision(env: Env): boolean {
  return Boolean(String(env.OPENAI_API_KEY || "").trim() || String(env.GEMINI_API_KEY || "").trim());
}

export function buildDrawPrompt(item: ColloquiumItem, points: string[]): string {
  return [
    `Тема: ${item.title}`,
    `Эталонный ответ: ${item.answer}`,
    points.length ? `Ожидаемые элементы:\n${points.map((point) => `— ${point}`).join("\n")}` : "",
    "На изображении — рисунок студента. Перечисли только то, что реально видно.",
    "Если структура не читается или её нет — не додумывай её.",
    'Ответь одной строкой JSON: {"recognized":["..."],"missing":["..."],"verdict":"pass|partial|fail","comment":"одна фраза"}',
  ].filter(Boolean).join("\n");
}

function verdictWord(value: unknown): ColloquiumVerdict | null {
  const word = normalizeText(value);
  if (["pass", "partial", "fail"].includes(word)) return word as ColloquiumVerdict;
  if (/частичн|неполн/.test(word)) return "partial";
  if (/засчит|верн|правильн/.test(word)) return "pass";
  if (/неверн|ошибк|провал/.test(word)) return "fail";
  return null;
}

export function parseDrawResult(raw: string): DrawResult | null {
  const obj = asObject(raw);
  if (!obj) return null;
  const strings = (value: unknown): string[] =>
    (Array.isArray(value) ? value : [])
      .map((entry) => String(entry ?? "").replace(/\s+/g, " ").trim())
      .filter(Boolean)
      .slice(0, 12);
  const recognized = strings(obj.recognized ?? obj.распознано);
  const missing = strings(obj.missing ?? obj.недостает ?? obj["чего не хватает"]);
  if (!recognized.length && !missing.length) return null;
  const explicit = verdictWord(obj.verdict ?? obj.вердикт);
  return {
    recognized,
    missing,
    verdict: explicit ?? verdictFor(missing.length ? 0.5 : 1),
    comment: String(obj.comment ?? obj.комментарий ?? "").trim().slice(0, 300),
  };
}
