/** «Объясни иначе»: промпт и текстовый ответ без модели. */
import { keyPointsOf, type ColloquiumItem } from "./shared.ts";

/* ------------------------------------------------------------------ */
/* «Объясни иначе»                                                    */
/* ------------------------------------------------------------------ */

export type ExplainLevel = "simple" | "deeper" | "example";

export function buildExplainPrompt(
  item: ColloquiumItem,
  level: ExplainLevel,
  misunderstanding?: string,
): string {
  const points = keyPointsOf(item).map((point) => `— ${point}`).join("\n");
  const goal = level === "simple"
    ? "Объясни проще, чем в эталоне, короткими фразами, без новых терминов."
    : level === "deeper"
      ? "Объясни подробнее: раскрой причинно-следственные связи внутри эталона."
      : "Приведи конкретный пример, который опирается только на этот эталон.";
  const lines = [
    `Тема: ${item.title}`,
    `Эталонный ответ: ${item.answer}`,
    item.simple ? `Простое объяснение из эталона: ${item.simple}` : "",
    points ? `Ключевые тезисы:\n${points}` : "",
    goal,
    "Опирайся ТОЛЬКО на текст выше. Не добавляй фактов, цифр и терминов, которых там нет.",
    misunderstanding ? `Студент не понял: ${misunderstanding.slice(0, 400)}. Ответь именно на это.` : "",
    "Объём — до 900 знаков, без списков и markdown.",
  ];
  return lines.filter(Boolean).join("\n");
}

/** Без ИИ: пересказ из данных, без единого нового факта. */
export function explainByRules(item: ColloquiumItem, level: ExplainLevel): string {
  const simple = item.simple || item.answer;
  if (level === "simple") return simple;
  if (level === "deeper") {
    const points = keyPointsOf(item);
    return points.length ? `${item.answer}\n\nКлючевое: ${points.join("; ")}.` : item.answer;
  }
  const example = String(item.answer || "")
    .split(/(?<=[.!?])\s+/)
    .find((sentence) => /например|пример|это как/i.test(sentence));
  return example ? `${simple}\n\n${example.trim()}` : simple;
}
