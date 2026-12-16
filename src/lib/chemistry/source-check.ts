/**
 * Сверка перенесённых вопросов с оригинальными страницами сборников
 * (пак 7, стр. 48).
 *
 * «Перенесённый» вопрос — строка банка сайта (тема, номер, текст, варианты,
 * ответ). «Оригинал» — оцифрованная страница сборника/методички (тот же номер,
 * текст задания, варианты, ключ). Модуль сравнивает их детерминированно:
 *
 *  - текст задания — по коэффициенту Дайса на множестве слов (OCR и переносы
 *    строк не должны давать ложную тревогу, а пропущенная фраза — должна);
 *  - варианты ответа — по множеству нормализованных подписей;
 *  - ключ ответа — по нормализованной записи;
 *  - номер страницы — если он указан и там и там.
 *
 * Модуль самодостаточен (без импортов и алиасов), чтобы его напрямую
 * импортировал скрипт-отчёт `tools/ops/chem-source-verify.mjs` под Node.
 */

export type TransferredQuestion = {
  /** Тема как в банке: «1.1» или «1.1 Классификация…». */
  theme?: string | null;
  number: number | string;
  stem?: string | null;
  options?: unknown;
  answer?: unknown;
  answerRaw?: unknown;
  sourcePage?: number | string | null;
};

export type SourceUnit = {
  /** Тема как в источнике: «Тема 1.1. Классификация…» или «1.1». */
  topic?: string | null;
  /** Номера заданий, которые покрывает запись (диапазон — несколькими числами). */
  numbers?: Array<number | string> | number | string;
  text?: string | null;
  stem?: string | null;
  options?: unknown;
  answer?: unknown;
  page?: number | string | null;
};

export type SourceCheckStatus =
  | "match"
  | "stem-differs"
  | "options-differ"
  | "answer-differs"
  | "page-differs"
  | "missing-in-source";

export type SourceCheck = {
  topic: string;
  number: string;
  status: SourceCheckStatus;
  similarity: number;
  differences: string[];
  /** Первые слова обоих текстов — чтобы человеку было видно, о чём речь. */
  transferredPreview: string;
  sourcePreview: string;
};

export type SourceVerifySummary = {
  total: number;
  matched: number;
  counts: Record<SourceCheckStatus, number>;
  problems: SourceCheck[];
  /** Есть в оригинале, но не перенесено на сайт. */
  sourceOnly: string[];
  sourceOnlyCount: number;
  averageSimilarity: number;
  threshold: number;
};

export type VerifyOptions = {
  /** Порог сходства текста, ниже которого задание считается другим (0…1). */
  threshold?: number;
};

const SUBSCRIPTS = "₀₁₂₃₄₅₆₇₈₉";
const SUPERSCRIPTS = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻";

/** Приводит химическую запись к ASCII: H₂SO₄ → H2SO4, Fe³⁺ → Fe3+. */
function asciiChemistry(text: string): string {
  return text
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (digit) => String(SUBSCRIPTS.indexOf(digit)))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]/g, (sign) => {
      const index = SUPERSCRIPTS.indexOf(sign);
      return index < 10 ? String(index) : index === 10 ? "+" : "-";
    });
}

/** Чистит текст задания от markdown-артефактов оцифровки и пунктуации. */
export function normalizeStem(text: unknown): string {
  return asciiChemistry(String(text ?? ""))
    .replace(/```+/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/^\s*(?:\d+[.)]|[-*])\s+/gm, " ")
    .replace(/[—–−]/g, "-")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Слова текста без коротких шумовых токенов (1 символ). */
export function stemTokens(text: unknown): string[] {
  return normalizeStem(text)
    .split(" ")
    .filter((token) => token.length > 1 || /\d/.test(token));
}

/**
 * Сходство текстов: коэффициент Дайса по мультимножеству слов, 0…1.
 * 1 — тексты совпадают слово в слово после нормализации.
 */
export function textSimilarity(a: unknown, b: unknown): number {
  const left = stemTokens(a);
  const right = stemTokens(b);
  if (!left.length && !right.length) return 1;
  if (!left.length || !right.length) return 0;
  const counts = new Map<string, number>();
  for (const token of left) counts.set(token, (counts.get(token) ?? 0) + 1);
  let intersection = 0;
  for (const token of right) {
    const available = counts.get(token) ?? 0;
    if (available > 0) {
      intersection += 1;
      counts.set(token, available - 1);
    }
  }
  return (2 * intersection) / (left.length + right.length);
}

/** Тема → числовой идентификатор: «Тема 1.1. Классификация…» → «1.1». */
export function topicId(value: unknown): string {
  const text = String(value ?? "");
  const match = text.match(/(\d+)\s*[.,]\s*(\d+)/);
  return match ? `${Number(match[1])}.${Number(match[2])}` : text.trim();
}

/** Номер задания в канонический строковый вид: 3, «3.», «№ 3» → «3». */
export function numberKey(value: unknown): string {
  const text = String(value ?? "").trim();
  const match = text.match(/\d+/);
  return match ? String(Number(match[0])) : text;
}

/** Номера, которые покрывает запись оригинала (чисел может быть несколько). */
export function sourceNumbers(unit: SourceUnit): string[] {
  const raw = unit.numbers ?? (unit as { number?: unknown }).number;
  const list = Array.isArray(raw) ? raw : [raw];
  const result: string[] = [];
  for (const item of list) {
    if (item == null) continue;
    const text = String(item);
    // Диапазон «6-7» или «6–7» разворачиваем в два номера.
    const range = text.match(/^(\d+)\s*[-–—]\s*(\d+)$/);
    if (range) {
      const from = Number(range[1]);
      const to = Number(range[2]);
      if (to >= from && to - from <= 50) {
        for (let n = from; n <= to; n += 1) result.push(String(n));
        continue;
      }
    }
    const key = numberKey(text);
    if (key) result.push(key);
  }
  return [...new Set(result)];
}

/** Варианты ответа как список нормализованных подписей (без букв/номеров «А.», «1)»). */
export function optionsList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      if (item && typeof item === "object") {
        const record = item as { label?: unknown; text?: unknown };
        return normalizeStem(record.label ?? record.text ?? "");
      }
      return normalizeStem(item);
    })
    .map((label) => label.replace(/^(?:[а-яa-z]|\d+)\s+/, ""))
    .filter(Boolean);
}

/** Ответ к канонической строке: число/массив/строка без разницы форматирования. */
export function answerKey(value: unknown): string {
  if (value == null) return "";
  if (Array.isArray(value)) {
    return value.map((item) => answerKey(item)).filter(Boolean).join("|");
  }
  return String(value)
    .replace(/[₀-₉]/g, "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[–—−]/g, "-")
    .replace(/(\d)[.,](\d)/g, "$1.$2")
    .replace(/[\s-]+/g, "")
    .replace(/[.;,]+$/g, "")
    .trim();
}

function preview(text: unknown, words = 9): string {
  const tokens = String(text ?? "")
    .replace(/```+/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, "[рис]")
    .replace(/\s+/g, " ")
    .trim()
    .split(" ");
  const head = tokens.slice(0, words).join(" ");
  return tokens.length > words ? `${head}…` : head;
}

function pageNumber(value: unknown): string | null {
  if (value == null) return null;
  const match = String(value).match(/\d+/);
  return match ? String(Number(match[0])) : null;
}

function setsEqual(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false;
  const left = [...a].sort();
  const right = [...b].sort();
  return left.every((item, index) => item === right[index]);
}

/**
 * Сверяет один перенесённый вопрос с записью оригинала. Оригинал должен уже
 * соответствовать теме и номеру (поиск делает `verifyBankAgainstSource`).
 */
export function verifyTransferredQuestion(
  transferred: TransferredQuestion,
  source: SourceUnit | null | undefined,
  options: VerifyOptions = {},
): SourceCheck {
  const threshold = options.threshold ?? 0.72;
  const topic = topicId(transferred.theme);
  const number = numberKey(transferred.number);
  const base = {
    topic,
    number,
    transferredPreview: preview(transferred.stem),
    sourcePreview: preview(source?.text ?? source?.stem),
  };
  if (!source) {
    return {
      ...base,
      status: "missing-in-source",
      similarity: 0,
      differences: ["В оцифрованном оригинале нет задания с таким номером в этой теме"],
    };
  }

  const transferredStem = transferred.stem ?? "";
  const sourceStem = source.text ?? source.stem ?? "";
  const similarity = textSimilarity(transferredStem, sourceStem);
  const differences: string[] = [];

  if (similarity < threshold) {
    differences.push(
      `Текст задания расходится с оригиналом (сходство ${Math.round(similarity * 100)}%, порог ${Math.round(
        threshold * 100,
      )}%)`,
    );
  }

  const transferredOptions = optionsList(transferred.options);
  const sourceOptions = optionsList(source.options);
  if (transferredOptions.length && sourceOptions.length && !setsEqual(transferredOptions, sourceOptions)) {
    const missing = sourceOptions.filter((item) => !transferredOptions.includes(item));
    const extra = transferredOptions.filter((item) => !sourceOptions.includes(item));
    const details: string[] = [];
    if (missing.length) details.push(`нет вариантов оригинала: ${missing.map((item) => `«${item}»`).join(", ")}`);
    if (extra.length) details.push(`лишние варианты: ${extra.map((item) => `«${item}»`).join(", ")}`);
    differences.push(
      `Варианты ответа не совпадают (в оригинале ${sourceOptions.length}, перенесено ${transferredOptions.length})${
        details.length ? `: ${details.join("; ")}` : ""
      }`,
    );
  }

  const transferredAnswer = answerKey(transferred.answer ?? transferred.answerRaw);
  const sourceAnswer = answerKey(source.answer);
  if (transferredAnswer && sourceAnswer && transferredAnswer !== sourceAnswer) {
    differences.push(`Ключ ответа: в оригинале «${sourceAnswer}», перенесено «${transferredAnswer}»`);
  }

  const transferredPage = pageNumber(transferred.sourcePage);
  const sourcePage = pageNumber(source.page);
  if (transferredPage && sourcePage && transferredPage !== sourcePage) {
    differences.push(`Страница: в оригинале ${sourcePage}, указано ${transferredPage}`);
  }

  let status: SourceCheckStatus = "match";
  if (similarity < threshold) status = "stem-differs";
  else if (differences.some((item) => item.startsWith("Варианты"))) status = "options-differ";
  else if (differences.some((item) => item.startsWith("Ключ"))) status = "answer-differs";
  else if (differences.some((item) => item.startsWith("Страница"))) status = "page-differs";

  return { ...base, status, similarity, differences };
}

function sourceIndex(source: SourceUnit[]): { byKey: Map<string, SourceUnit>; byNumber: Map<string, SourceUnit[]> } {
  const byKey = new Map<string, SourceUnit>();
  const byNumber = new Map<string, SourceUnit[]>();
  for (const unit of source) {
    const topic = topicId(unit.topic);
    for (const number of sourceNumbers(unit)) {
      const key = `${topic}#${number}`;
      if (!byKey.has(key)) byKey.set(key, unit);
      const list = byNumber.get(number) ?? [];
      list.push(unit);
      byNumber.set(number, list);
    }
  }
  return { byKey, byNumber };
}

/**
 * Сверяет весь перенесённый банк с оцифрованным оригиналом. Вопрос ищется по
 * теме и номеру; если тема не указана у одной из сторон — по номеру, когда он
 * в оригинале однозначен.
 */
export function verifyBankAgainstSource(
  transferred: TransferredQuestion[],
  source: SourceUnit[],
  options: VerifyOptions = {},
): SourceVerifySummary {
  const threshold = options.threshold ?? 0.72;
  const { byKey, byNumber } = sourceIndex(source);
  const usedSource = new Set<SourceUnit>();
  const counts: Record<SourceCheckStatus, number> = {
    match: 0,
    "stem-differs": 0,
    "options-differ": 0,
    "answer-differs": 0,
    "page-differs": 0,
    "missing-in-source": 0,
  };
  const problems: SourceCheck[] = [];
  let similaritySum = 0;

  for (const question of transferred) {
    const topic = topicId(question.theme);
    const number = numberKey(question.number);
    let unit = byKey.get(`${topic}#${number}`);
    if (!unit && !topic) {
      const candidates = byNumber.get(number) ?? [];
      if (candidates.length === 1) unit = candidates[0];
    }
    const check = verifyTransferredQuestion(question, unit, { threshold });
    counts[check.status] += 1;
    similaritySum += check.similarity;
    if (check.status !== "match") problems.push(check);
    if (unit) usedSource.add(unit);
  }

  const sourceOnly: string[] = [];
  for (const unit of source) {
    if (usedSource.has(unit)) continue;
    const topic = topicId(unit.topic);
    for (const number of sourceNumbers(unit)) sourceOnly.push(`${topic}#${number}`);
  }

  return {
    total: transferred.length,
    matched: counts.match,
    counts,
    problems,
    sourceOnly,
    sourceOnlyCount: sourceOnly.length,
    averageSimilarity: transferred.length ? Math.round((similaritySum / transferred.length) * 1000) / 1000 : 0,
    threshold,
  };
}

/** Короткая человеческая сводка для отчёта скрипта. */
export function formatSummary(summary: SourceVerifySummary): string {
  const lines = [
    `Перенесено вопросов: ${summary.total}`,
    `Совпало с оригиналом: ${summary.matched} (${summary.total ? Math.round((summary.matched / summary.total) * 100) : 0}%)`,
    `Среднее сходство текста: ${Math.round(summary.averageSimilarity * 100)}%`,
    `Нет в оригинале: ${summary.counts["missing-in-source"]}`,
    `Текст расходится: ${summary.counts["stem-differs"]}`,
    `Варианты расходятся: ${summary.counts["options-differ"]}`,
    `Ключ ответа расходится: ${summary.counts["answer-differs"]}`,
    `Страница расходится: ${summary.counts["page-differs"]}`,
    `Есть в оригинале, но не перенесено: ${summary.sourceOnlyCount}`,
  ];
  return lines.join("\n");
}
