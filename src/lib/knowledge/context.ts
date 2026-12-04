/**
 * Как результаты поиска попадают в ответ тьютора:
 * блок «Материалы сайта» в system-prompt и чипы источников под ответом.
 */

import type { KnowledgeCitation, KnowledgeResult, KnowledgeSource } from "./types";

/** Бюджет блока в system-prompt: он не должен перевешивать сам вопрос. */
export const CONTEXT_LIMIT = 3000;
/** Один фрагмент в промпте: полный чанк не нужен, нужен достаточный отрывок. */
export const CONTEXT_ENTRY_LIMIT = 700;
/** Меньше этого обрезок не несёт смысла — лучше не добавлять фрагмент вовсе. */
const MIN_TAIL_CHARS = 160;
/** Длинный заголовок раздела съел бы весь бюджет промпта. */
const TITLE_LIMIT = 110;

const HEADER =
  "Материалы сайта — опирайся на них и ссылайся на источник («Лекция …», «Коллоквиум: …»):";

const KIND_LABELS: Record<string, string> = {
  lecture: "Лекция",
  lectures: "Лекция",
  colloquium: "Коллоквиум",
  "colloquium-answer": "Коллоквиум",
  explanation: "Коллоквиум",
  guide: "Методичка",
  manual: "Методичка",
  portal: "Методичка",
  "portal-question": "Банк вопросов",
  "portal-lecture": "Методичка",
  "portal-ticket": "Билет",
  "portal-cheat": "Шпаргалка",
  material: "Материал",
  docx: "Разбор",
};

export function kindLabel(kind: string | undefined): string {
  if (!kind) return "Материал";
  return KIND_LABELS[kind] ?? "Материал";
}

function sourceTitle(source: KnowledgeSource | undefined): string {
  const title = source?.title?.trim();
  if (title) return title.length > TITLE_LIMIT ? `${title.slice(0, TITLE_LIMIT - 1).trimEnd()}…` : title;
  const file = source?.file?.trim();
  return file || "материал без названия";
}

/** «Лекция: …» / «Коллоквиум: …» — модель должна видеть, как ссылаться. */
function titledSource(source: KnowledgeSource | undefined): string {
  const title = sourceTitle(source);
  const label = kindLabel(source?.kind);
  if (label === "Материал") return title;
  return title.toLowerCase().startsWith(label.toLowerCase()) ? title : `${label}: ${title}`;
}

function sourceLink(source: KnowledgeSource | undefined): string {
  const url = source?.url?.trim();
  if (url) return url;
  return source?.file?.trim() ?? "";
}

/** «[2] ЦНС · лекция 2 — /subjects/...». */
function entryHeader(index: number, source: KnowledgeSource | undefined): string {
  const link = sourceLink(source);
  const title = titledSource(source);
  return link ? `[${index}] ${title} — ${link}` : `[${index}] ${title}`;
}

function clipText(text: string, limit: number): string {
  const flat = text.replace(/\s+/g, " ").trim();
  if (flat.length <= limit) return flat;
  return `${flat.slice(0, limit - 1).trimEnd()}…`;
}

/**
 * Блок для system-prompt: нумерованные фрагменты со ссылками.
 * Гарантированно не длиннее `limit` знаков; если фрагменты не влезают,
 * последний обрезается, а не молча теряется ссылка.
 */
export function buildContextBlock(
  results: KnowledgeResult[],
  limit: number = CONTEXT_LIMIT
): string {
  if (!results.length || limit <= 0) return "";

  const parts: string[] = [HEADER];
  let used = HEADER.length;
  let index = 0;

  for (const result of results) {
    index += 1;
    const header = `\n\n${entryHeader(index, result.source)}`;
    const textLimit = Math.min(CONTEXT_ENTRY_LIMIT, limit - used - header.length - 1);
    if (textLimit < 1) break;

    const body = clipText(result.text ?? "", textLimit);
    const entry = `${header}\n${body}`;

    if (used + entry.length <= limit) {
      parts.push(entry);
      used += entry.length;
      continue;
    }

    // Фрагмент не влезает целиком — берём столько, сколько осталось.
    const remaining = limit - used - header.length - 2; // перевод строки и «…»
    if (remaining >= MIN_TAIL_CHARS) {
      const tail = clipText(result.text ?? "", remaining);
      const clipped = `${header}\n${tail}`;
      parts.push(clipped);
      used += clipped.length;
    }
    break;
  }

  const block = parts.join("");
  if (block.length <= limit) return block;
  return `${block.slice(0, limit - 1).trimEnd()}…`;
}

function citationKey(result: KnowledgeResult): string {
  const file = result.source?.file?.trim();
  if (file) return file;
  const link = sourceLink(result.source);
  return link.split("#")[0] || result.id;
}

/**
 * Чипы источников: один чип на документ, а не на фрагмент — студенту нужен
 * «лекция ЦНС», а не пять ссылок в одну и ту же лекцию.
 */
export function citationsOf(results: KnowledgeResult[]): KnowledgeCitation[] {
  const seen = new Set<string>();
  const citations: KnowledgeCitation[] = [];

  for (const result of results) {
    if (!result?.source) continue;
    // Фрагменты одной лекции отличаются только якорем: чип должен быть один.
    const key = citationKey(result);
    if (seen.has(key)) continue;
    seen.add(key);

    citations.push({
      id: result.id,
      label: kindLabel(result.source?.kind),
      title: sourceTitle(result.source),
      url: sourceLink(result.source),
      kind: result.source?.kind ?? "material",
      section: result.source?.section,
    });
  }

  return citations;
}
