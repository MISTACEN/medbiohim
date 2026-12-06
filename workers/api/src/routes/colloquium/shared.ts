/** Общие типы и разбор данных коллоквиума: эталон, нормализация, keyPoints. */
export const MAX_TRANSCRIPT = 6000;
/** dataURL картинки: 1.5 МБ в байтах после декодирования base64. */
export const MAX_IMAGE_BYTES = 1_500_000;
export const RATE_LIMIT_REQUESTS = 30;
export const RATE_LIMIT_WINDOW_SECONDS = 600;
/** Порог зачёта: pass при >=70% покрытых тезисов, partial при >=35%. */
export const PASS_RATIO = 0.7;
export const PARTIAL_RATIO = 0.35;

export type ColloquiumVerdict = "pass" | "partial" | "fail";
export type ColloquiumKind = "question" | "task";
export type CoverageItem = { point: string; hit: boolean; evidence?: string };
/** Два независимых способа проверки билета: по эталону и по критериям. */
export type CheckMode = "criteria" | "reference";

export type ColloquiumItem = {
  id: number;
  topic: string;
  title: string;
  answer: string;
  simple: string;
  keyPoints: string[];
  traps: string[];
  /** true — тезисы заданы в данных, false — выведены из answer. */
  curated: boolean;
};

export type GradePayload = {
  verdict: ColloquiumVerdict;
  coverage: CoverageItem[];
  missed: string[];
  hint: string;
  weakTopic?: string;
  provider: "ai" | "rules";
};

/* ------------------------------------------------------------------ */
/* Нормализация текста и сопоставление тезисов                        */
/* ------------------------------------------------------------------ */

export const STOPWORDS = new Set([
  "для", "или", "при", "как", "что", "это", "его", "она", "они", "оно", "так",
  "там", "тут", "уже", "еще", "все", "весь", "вся", "был", "была", "были",
  "быть", "есть", "нет", "без", "над", "под", "про", "через", "между", "после",
  "перед", "тоже", "также", "только", "очень", "более", "менее", "который",
  "которая", "которые", "чем", "тем", "этот", "эта", "эти", "того",
  "чтобы", "может", "можно", "надо", "нужно", "идет", "идут", "затем",
  "тогда", "когда", "где", "куда", "откуда", "почему", "потому", "является",
  "своей", "своих", "своего", "этом", "этой", "этих", "них", "него", "нему",
  "время", "случае", "случай", "числе", "части", "стороны", "сторону",
]);

/** Нижний регистр, ё → е, пунктуация → пробел. */
export function normalizeText(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^0-9a-zа-я]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Грубая основа без словаря: первые 4 буквы (мембрана/мембранный, калий/калия).
 * Лемматизация не нужна — цель правил «увидел тезис или нет», а не разбор морфологии.
 */
export function wordKey(word: string): string {
  return word.length >= 4 ? word.slice(0, 4) : word;
}

export function significantWords(value: unknown): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const word of normalizeText(value).split(" ")) {
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    out.push(word);
  }
  return out;
}

/** Ограничение размера: длинный транскрипт режем, а не роняем запрос. */
export function clampTranscript(value: unknown): string {
  return String(value ?? "").trim().slice(0, MAX_TRANSCRIPT);
}

/** Запасной путь: одно предложение эталона = один тезис. */
export function deriveKeyPoints(answer: unknown, max = 6): string[] {
  return String(answer ?? "")
    .split(/(?<=[.!?;])\s+|\n+/)
    .map((sentence) => sentence.replace(/^[\s—–-]+/, "").trim())
    .filter((sentence) => sentence.length >= 12)
    .slice(0, max);
}

/** Тезисы эталона: заданные keyPoints, иначе предложения answer. */
export function keyPointsOf(item: ColloquiumItem, max = 6): string[] {
  const curated = item.keyPoints.map((point) => String(point || "").trim()).filter((point) => point.length >= 3);
  if (curated.length) return curated.slice(0, max);
  return deriveKeyPoints(item.answer || item.simple, max);
}

/* ------------------------------------------------------------------ */
/* Данные                                                             */
/* ------------------------------------------------------------------ */

type RawItem = Record<string, unknown>;

export type ColloquiumTicketItem = {
  kind: ColloquiumKind;
  questionId: number;
  /** Критерии билета: обязательные смысловые элементы (данные, не догадка). */
  criteria: string[];
};

export type ColloquiumTicket = {
  id: string;
  title: string;
  description: string;
  items: ColloquiumTicketItem[];
};

function toTicket(raw: unknown, fallbackIndex: number): ColloquiumTicket | null {
  const record = (raw && typeof raw === "object" ? raw : null) as RawItem | null;
  if (!record) return null;
  const id = String(record.id ?? "").trim() || `ticket-${fallbackIndex + 1}`;
  const items = (Array.isArray(record.items) ? record.items : [])
    .map((entry) => {
      const item = (entry && typeof entry === "object" ? entry : null) as RawItem | null;
      if (!item) return null;
      const questionId = Number(item.questionId ?? item.question_id ?? item.id);
      if (!Number.isInteger(questionId) || questionId <= 0) return null;
      const criteria = Array.isArray(item.criteria)
        ? item.criteria.map((point) => String(point ?? "").trim()).filter((point) => point.length >= 3)
        : [];
      return {
        kind: item.kind === "task" ? ("task" as const) : ("question" as const),
        questionId,
        criteria,
      };
    })
    .filter((item): item is ColloquiumTicketItem => item !== null);
  if (!items.length) return null;
  return {
    id,
    title: String(record.title ?? "").trim() || id,
    description: String(record.description ?? "").trim(),
    items,
  };
}

function toItem(raw: unknown, fallbackId: number): ColloquiumItem {
  const record = (raw && typeof raw === "object" ? raw : {}) as RawItem;
  const keyPoints = Array.isArray(record.keyPoints) ? record.keyPoints.map((point) => String(point ?? "")) : [];
  const traps = Array.isArray(record.traps) ? record.traps.map((trap) => String(trap ?? "")) : [];
  const id = Number(record.id);
  return {
    id: Number.isFinite(id) ? id : fallbackId,
    topic: String(record.topic || "").trim(),
    title: String(record.title || record.question || "").trim(),
    answer: String(record.answer || "").trim(),
    simple: String(record.simple || "").trim(),
    keyPoints,
    traps,
    curated: keyPoints.some((point) => point.trim().length >= 3),
  };
}

export function indexDataset(raw: unknown): {
  questions: Map<number, ColloquiumItem>;
  tasks: Map<number, ColloquiumItem>;
  tickets: Map<string, ColloquiumTicket>;
} {
  const source = Array.isArray(raw) ? { questions: raw, tasks: [] } : ((raw || {}) as RawItem);
  const build = (list: unknown): Map<number, ColloquiumItem> => {
    const map = new Map<number, ColloquiumItem>();
    if (!Array.isArray(list)) return map;
    list.forEach((entry, index) => {
      const item = toItem(entry, index + 1);
      if (Number.isFinite(item.id)) map.set(item.id, item);
    });
    return map;
  };
  const tickets = new Map<string, ColloquiumTicket>();
  if (Array.isArray(source.tickets)) {
    source.tickets.forEach((entry, index) => {
      const ticket = toTicket(entry, index);
      if (ticket) tickets.set(ticket.id, ticket);
    });
  }
  return { questions: build(source.questions), tasks: build(source.tasks), tickets };
}

export type ColloquiumDataset = {
  questions: Map<number, ColloquiumItem>;
  tasks: Map<number, ColloquiumItem>;
  tickets: Map<string, ColloquiumTicket>;
};

export function findItem(data: ColloquiumDataset, id: number, kind: ColloquiumKind): ColloquiumItem | null {
  return (kind === "task" ? data.tasks : data.questions).get(id) ?? null;
}

/** Элемент билета по стабильному id вопроса; чужая тема не подставляется. */
export function findTicketItem(
  data: ColloquiumDataset,
  ticketId: string,
  kind: ColloquiumKind,
  questionId: number,
): ColloquiumTicketItem | null {
  if (!ticketId) return null;
  const ticket = data.tickets.get(ticketId);
  if (!ticket) return null;
  return ticket.items.find((item) => item.kind === kind && item.questionId === questionId) ?? null;
}

/** Предложения эталона без markdown-разметки: сверка «по эталону». */
export function referencePoints(answer: unknown, max = 8): string[] {
  return String(answer ?? "")
    .split(/\n+/)
    .map((line) => line.replace(/^\s*#{1,6}\s*/, "").replace(/^\s*[-*•]\s*/, "").trim())
    .flatMap((line) => line.split(/(?<=[.!?;])\s+/))
    .map((line) => line.trim())
    .filter((line) => line.length >= 12)
    .slice(0, max);
}

/**
 * Тезисы для проверки: «по критериям» — критерии билета (данные) или keyPoints
 * вопроса; «по эталону» — предложения полного эталонного ответа.
 */
export function pointsForCheck(
  item: ColloquiumItem,
  mode: CheckMode,
  ticketItem: ColloquiumTicketItem | null,
): string[] {
  if (mode === "reference") return referencePoints(item.answer || item.simple);
  const criteria = ticketItem?.criteria ?? [];
  if (criteria.length) return criteria.slice(0, 8);
  return keyPointsOf(item);
}

/**
 * Данные вопросов грузятся один раз на инстанс воркера. Импорт ленивый и с
 * синтаксисом `assert`: бандлер воркера (esbuild 0.17 внутри wrangler 3) не
 * понимает новый `with { type: "json" }`, а JSON без атрибута не вшивается.
 * Модуль routes импортируется в node:test, поэтому тяжёлый файл здесь не
 * загружается на этапе линковки — тесты подставляют data через deps.
 */
let datasetPromise: Promise<ColloquiumDataset> | null = null;

export function loadDataset(): Promise<ColloquiumDataset> {
  if (!datasetPromise) {
    datasetPromise = (async () => {
      /* eslint-disable-next-line @typescript-eslint/ban-ts-comment -- старый синтаксис атрибутов понимает только бандлер воркера */
      // @ts-ignore
      const mod = await import("../../../../../src/data/physiology-colloquium.json", { assert: { type: "json" } });
      return indexDataset((mod as { default?: unknown }).default ?? mod);
    })().catch((error) => {
      // Не кэшируем отказ: следующий запрос попробует прочитать данные снова.
      datasetPromise = null;
      throw error;
    });
  }
  return datasetPromise;
}

export function readBody(raw: unknown): Record<string, unknown> {
  return raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
}
