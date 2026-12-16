/**
 * Ссылки на источники в ответах ИИ (задача 109).
 *
 * У каждого источника есть тип: лекция, методичка, библиотека, интернет или
 * материалы курса. Типизированная ссылка нужна, чтобы:
 *  - модель и интерфейс одинаково понимали, откуда утверждение;
 *  - валидатор поймал выдуманные номера сносок (`[7]`, которого нет в списке)
 *    и мусорные скобки-слова (`[Soi]`, `[Skel]`);
 *  - в конце ответа список источников печатался с типом, а не просто названием.
 *
 * Модуль чистый и живёт в `src/shared`, чтобы его могли использовать и
 * воркер, и фронт.
 */

import type { SourceAuthority } from "./source-conflicts";

/** Тип ссылки в ответе: шире, чем authority (у курса есть лекции и методички). */
export type SourceRefKind =
  | "lecture"
  | "methodical"
  | "library"
  | "web"
  | "course"
  | "colloquium"
  | "other";

export const SOURCE_REF_LABELS: Record<SourceRefKind, string> = {
  lecture: "Лекция",
  methodical: "Методичка",
  library: "Библиотека",
  web: "Интернет",
  course: "Материалы курса",
  colloquium: "Коллоквиум",
  other: "Источник",
};

export type AiSourceRef = {
  /** Номер сноски `[N]`: целое ≥ 1. */
  n: number;
  kind: SourceRefKind;
  title: string;
  /** Ссылка на страницу/файл; для интернета — URL. */
  url?: string | null;
  /** Идентификатор записи в системе (id лекции, key методички и т.п.). */
  id?: string | null;
};

export type CitationValidation = {
  ok: boolean;
  /** Номера, которые реально стоят в тексте ответа. */
  cited: number[];
  /** Номера в тексте, которых нет в списке источников (выдумка/опечатка). */
  missing: number[];
  /** Источники из списка, на которые ответ не сослался. */
  unused: number[];
  /** Скобки-слова вида `[Soi]`: эхо формата сносок, не ссылка. */
  pseudoTags: string[];
  /** Человеческие описания проблем (пусто — всё хорошо). */
  problems: string[];
};

const PSEUDO_TAG_RE = /\[\s*[A-Za-zА-Яа-яЁё]{1,20}\s*\]/g;
const CITATION_RE = /\[(\d{1,3})\]/g;

export function sourceKindLabel(kind: string | null | undefined): string {
  return SOURCE_REF_LABELS[(kind as SourceRefKind) ?? "other"] ?? SOURCE_REF_LABELS.other;
}

/** Приводит тип из индекса/базы к канону ссылки. */
export function toSourceRefKind(value: unknown): SourceRefKind {
  const kind = String(value ?? "").trim().toLowerCase();
  if (kind === "lecture" || kind === "lectures" || kind === "portal-lecture") return "lecture";
  if (kind === "methodical" || kind === "methodica" || kind === "guide" || kind === "manual" || kind === "portal") return "methodical";
  if (kind === "library" || kind === "textbook" || kind === "book" || kind === "pdf" || kind === "docx") return "library";
  if (kind === "web" || kind === "internet" || kind === "url" || kind === "external") return "web";
  if (kind === "course" || kind === "material" || kind === "portal-question") return "course";
  if (kind === "colloquium" || kind === "colloquium-answer" || kind === "explanation" || kind === "ticket" || kind === "portal-ticket") return "colloquium";
  return "other";
}

/** Тип ссылки → authority для системы приоритетов источников. */
export function authorityOfRefKind(kind: SourceRefKind): SourceAuthority {
  if (kind === "lecture" || kind === "methodical" || kind === "course" || kind === "colloquium") return "course";
  if (kind === "library") return "library";
  if (kind === "web") return "web";
  return "library";
}

/** Одна строка списка источников: `[1] (Лекция) Название — ссылка`. */
export function formatSourceRef(ref: AiSourceRef): string {
  const title = String(ref.title ?? "").trim() || "источник без названия";
  const url = String(ref.url ?? "").trim();
  const label = sourceKindLabel(ref.kind);
  return `[${Number(ref.n)}] (${label}) ${title}${url ? ` — ${url}` : ""}`;
}

/** Единый список источников под ответом. Номера сохраняются как есть. */
export function buildSourceList(refs: readonly AiSourceRef[] | null | undefined): string {
  const list = (refs ?? [])
    .filter((ref) => Number.isFinite(Number(ref?.n)) && Number(ref.n) >= 1 && String(ref?.title ?? "").trim())
    .map(formatSourceRef);
  if (!list.length) return "";
  return `Источники:\n${list.join("\n")}`;
}

/** Все номера сносок `[N]` в тексте, по порядку появления, без повторов. */
export function extractCitationNumbers(text: string): number[] {
  const out: number[] = [];
  const body = String(text ?? "");
  CITATION_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = CITATION_RE.exec(body)) !== null) {
    const n = Number(match[1]);
    if (Number.isFinite(n) && n >= 1 && !out.includes(n)) out.push(n);
  }
  return out;
}

/** Скобки-слова, которые модель ставит, копируя формат сносок. */
export function findPseudoTags(text: string): string[] {
  const out: string[] = [];
  const body = String(text ?? "");
  PSEUDO_TAG_RE.lastIndex = 0;
  let match: RegExpExecArray | null;
  while ((match = PSEUDO_TAG_RE.exec(body)) !== null) {
    if (!out.includes(match[0])) out.push(match[0]);
  }
  return out;
}

/**
 * Проверяет соответствие текста ответа списку источников.
 * `ok` — нет выдуманных номеров и скобок-слов; неиспользованные источники —
 * предупреждение, а не ошибка (их могли дать модели, а она не сослалась).
 */
export function validateAnswerSources(
  text: string,
  refs: readonly AiSourceRef[] | null | undefined,
): CitationValidation {
  const allowed = new Set(
    (refs ?? [])
      .map((ref) => Number(ref?.n))
      .filter((n) => Number.isFinite(n) && n >= 1),
  );
  const cited = extractCitationNumbers(text);
  const missing = cited.filter((n) => !allowed.has(n));
  const unused = [...allowed].filter((n) => !cited.includes(n)).sort((a, b) => a - b);
  const pseudoTags = findPseudoTags(text);

  const problems: string[] = [];
  if (missing.length) problems.push(`Сноски без источника: ${missing.map((n) => `[${n}]`).join(", ")}.`);
  if (pseudoTags.length) problems.push(`Скобки-слова вместо сносок: ${pseudoTags.join(", ")}.`);
  if (refs?.length && !cited.length) problems.push("В ответе нет ни одной сноски на источники.");

  return {
    ok: missing.length === 0 && pseudoTags.length === 0,
    cited,
    missing,
    unused,
    pseudoTags,
    problems,
  };
}

/**
 * Убирает скобки-слова и (если включено) номера без источника, чтобы студент
 * не увидел ссылку в никуда. Обычный текст в скобках и валидные `[N]` целы.
 */
export function sanitizeAnswerCitations(
  text: string,
  refs: readonly AiSourceRef[] | null | undefined,
  options?: { dropUnknown?: boolean },
): string {
  const allowed = new Set(
    (refs ?? [])
      .map((ref) => Number(ref?.n))
      .filter((n) => Number.isFinite(n) && n >= 1),
  );
  let body = String(text ?? "").replace(PSEUDO_TAG_RE, "");
  if (options?.dropUnknown) {
    body = body.replace(CITATION_RE, (whole, digits: string) => {
      const n = Number(digits);
      return allowed.has(n) ? whole : "";
    });
  }
  return body
    .replace(/ {2,}/g, " ")
    .replace(/ +([.,;:!?])/g, "$1")
    .trim();
}
