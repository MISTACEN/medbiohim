/**
 * Методички и библиотека как источники для ИИ (задача 108).
 *
 * Лекционный RAG живёт в воркере (`workers/api/src/routes/ai/helpers/lecture.ts`),
 * но методички кафедры и учебники библиотеки в него не попадали. Этот модуль
 * отбирает релевантные фрагменты методичек/библиотеки тем же принципом, что и
 * лекции: основы слов (падежи), редкие слова весят больше, совпадение в
 * названии — приоритет, порог релевантности отсекает случайные упоминания.
 *
 * Результат — пронумерованные источники с типом (`methodical` / `library` /
 * `lecture`) и готовый блок для system-prompt, где модель обязана ставить
 * сноску `[N]` после утверждения из фрагмента.
 */

import type { SourceAuthority } from "./source-conflicts";
import type { SourceRefKind } from "./source-refs";

export type MethodicalDoc = {
  id: string;
  title: string;
  /** Тип документа: методичка, пособие, учебник, лекция и т.п. */
  kind?: string | null;
  subjectSlug?: string | null;
  /** Текст фрагмента/главы. Если пусто — документ не участвует в поиске. */
  text?: string | null;
  /** Ссылка на файл или страницу. */
  url?: string | null;
};

export type MethodicalSourceHit = {
  /** Номер сноски `[N]` в промпте и в ответе. */
  n: number;
  id: string;
  title: string;
  kind: SourceRefKind;
  kindLabel: string;
  authority: SourceAuthority;
  url: string | null;
  /** Вырезка вокруг первого совпадения (или начало текста). */
  excerpt: string;
  relevance: number;
};

export type MethodicalSelection = {
  hits: MethodicalSourceHit[];
  block: string;
};

/** Минимальная доля веса запроса, покрытая документом. */
export const METHODICAL_MIN_RELEVANCE = 0.34;
/** Документ слабее лидера в 1,6 раза — уже шум. */
export const METHODICAL_MIN_RELATIVE = 0.6;
/** Совпадение основы в названии весит как три в тексте. */
export const METHODICAL_TITLE_BOOST = 3;
/** Минимум совпадений в тексте на 1000 знаков без совпадения в названии. */
export const METHODICAL_MIN_DENSITY = 0.1;
/** Размер вырезки из текста документа. */
export const METHODICAL_EXCERPT_CHARS = 600;
export const METHODICAL_DEFAULT_LIMIT = 3;

/** Служебные и вопросные слова — они не описывают тему. */
const STOPWORDS = new Set([
  "объясни", "объясните", "объяснить", "расскажи", "расскажите", "опиши", "опишите",
  "подскажи", "подскажите", "покажи", "покажите", "напиши", "напишите", "ответь",
  "ответьте", "пожалуйста", "кратко", "коротко", "подробно", "простыми", "словами",
  "вопрос", "вопросы", "задание", "задания", "пример", "примеры", "тема", "тему",
  "это", "этот", "эта", "эти", "как", "что", "чем", "при", "для", "про", "или",
  "его", "ее", "они", "она", "оно", "быть", "бывает", "какой", "какая", "какие",
  "почему", "зачем", "где", "когда", "ли", "не", "на", "в", "с", "и", "а", "по",
  "из", "от", "до", "у", "о", "об", "к", "за", "то", "же", "бы", "мы", "вы", "я",
  "мне", "меня", "мой", "моя", "мои", "ваш", "ваша", "ваши", "нужно", "можно",
  "есть", "нет", "да", "так", "вот", "там", "тут", "уже", "ещё", "еще", "все", "всё",
  "такое", "такой", "такая", "такие", "работает", "работают", "значит", "называется",
  "делать", "делает", "быть", "может", "могут",
]);

const SUFFIXES = [
  "иями", "ями", "ами", "ого", "его", "ому", "ему", "ыми", "ими", "ией",
  "ов", "ев", "ий", "ия", "ии", "ей", "ой", "ая", "яя", "ые", "ие", "ых", "их",
  "ом", "ем", "ам", "ям", "ах", "ях", "ую", "юю", "ию", "ью", "ий",
  "и", "ы", "е", "у", "ю", "я", "а", "о", "ь", "й",
];

function normalize(value: unknown): string {
  return String(value ?? "")
    .normalize("NFKC")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function stem(token: string): string {
  if (token.length <= 4) return token;
  for (const suffix of SUFFIXES) {
    if (token.endsWith(suffix) && token.length - suffix.length >= 4) {
      return token.slice(0, -suffix.length);
    }
  }
  return token;
}

/** Основы значимых слов запроса (без повторов и служебных слов). */
export function methodicalQueryTokens(query: string): string[] {
  const out: string[] = [];
  for (const word of normalize(query).split(" ")) {
    if (word.length < 3 || STOPWORDS.has(word)) continue;
    const base = stem(word);
    if (base.length >= 3 && !out.includes(base)) out.push(base);
  }
  return out;
}

export type MethodicalDocKindInfo = {
  kind: SourceRefKind;
  label: string;
  authority: SourceAuthority;
};

/** Тип документа → канонический вид ссылки, подпись и authority. */
export function methodicalDocKind(kind: unknown): MethodicalDocKindInfo {
  const value = String(kind ?? "").trim().toLowerCase();
  if (value === "lecture" || value === "лекция") {
    return { kind: "lecture", label: "Лекция", authority: "course" };
  }
  if (value === "library" || value === "textbook" || value === "book" || value === "pdf" || value === "учебник" || value === "пособие") {
    return { kind: "library", label: value === "textbook" || value === "учебник" ? "Учебник" : "Библиотека", authority: "library" };
  }
  if (value === "guide" || value === "manual" || value === "methodical" || value === "методичка") {
    return { kind: "methodical", label: "Методичка", authority: "methodical" };
  }
  // Неизвестный, но текстовый материал кафедры считаем методичкой: он для
  // студента — часть курса, а не внешняя ссылка.
  return { kind: "methodical", label: "Методичка", authority: "methodical" };
}

function wordSet(text: string): Set<string> {
  return new Set(normalize(text).split(" ").filter(Boolean).map(stem));
}

type ScoredDoc = {
  doc: MethodicalDoc;
  score: number;
  relevance: number;
  titleMatches: number;
  anchor: number;
};

function scoreDoc(doc: MethodicalDoc, tokens: string[], idf: Map<string, number>): ScoredDoc | null {
  const title = normalize(doc.title);
  const titleWords = new Set(title.split(" ").filter(Boolean).map(stem));
  const bodyNorm = normalize(doc.text);
  const bodyWords = new Set(bodyNorm.split(" ").filter(Boolean).map(stem));
  if (!bodyWords.size) return null;
  const textLength = bodyNorm.length || 1;

  let totalWeight = 0;
  let covered = 0;
  let titleMatches = 0;
  let textHits = 0;
  for (const token of tokens) {
    const weight = idf.get(token) ?? 1;
    totalWeight += weight;
    const inTitle = titleWords.has(token);
    const inText = bodyWords.has(token);
    if (inTitle) titleMatches += 1;
    if (!inTitle && !inText) continue;
    covered += weight * (inTitle ? METHODICAL_TITLE_BOOST : 1);
    if (inText) textHits += 1;
  }
  if (!totalWeight || !covered) return null;

  // Доля веса запроса, покрытая документом; совпадение в названии уже учтено
  // бустом, поэтому один удачный термин даёт полное покрытие.
  const relevance = Math.min(1, covered / totalWeight);
  if (relevance < METHODICAL_MIN_RELEVANCE) return null;
  // Без совпадения в названии требуем плотность упоминаний: одно общее слово
  // в длинном документе ещё не делает его источником ответа.
  const density = (textHits / textLength) * 1000;
  if (!titleMatches && density < METHODICAL_MIN_DENSITY) return null;

  const score = covered * (1 + titleMatches * 0.2);
  return { doc, score, relevance, titleMatches, anchor: -1 };
}

function excerptAround(text: string, anchor: number): string {
  const clean = String(text ?? "").replace(/\s+/g, " ").trim();
  if (!clean) return "";
  if (clean.length <= METHODICAL_EXCERPT_CHARS) return clean;
  const start = Math.max(0, Math.min(anchor, clean.length - 1) - 120);
  const slice = clean.slice(start, start + METHODICAL_EXCERPT_CHARS).trim();
  return `${start > 0 ? "…" : ""}${slice}${start + METHODICAL_EXCERPT_CHARS < clean.length ? "…" : ""}`;
}

/**
 * Отбор методичек и библиотеки под запрос студента.
 * Пустой запрос или пустой список документов → пустой результат.
 */
export function selectMethodicalSources({
  docs,
  query,
  subjectSlug,
  limit = METHODICAL_DEFAULT_LIMIT,
}: {
  docs: readonly MethodicalDoc[];
  query: string;
  subjectSlug?: string | null;
  limit?: number;
}): MethodicalSourceHit[] {
  const tokens = methodicalQueryTokens(query);
  if (!tokens.length) return [];
  const subject = String(subjectSlug ?? "").trim().toLowerCase();
  const pool = (docs ?? []).filter((doc) => {
    if (!doc || !String(doc.id ?? "").trim() || !String(doc.title ?? "").trim()) return false;
    if (!String(doc.text ?? "").trim()) return false;
    if (!subject) return true;
    return !doc.subjectSlug || String(doc.subjectSlug).trim().toLowerCase() === subject;
  });
  if (!pool.length) return [];

  // idf по корпусу: слово, встречающееся почти в каждом документе, почти ничего
  // не доказывает; редкое — доказывает.
  const df = new Map<string, number>();
  for (const doc of pool) {
    const words = new Set([...wordSet(doc.title), ...wordSet(doc.text ?? "")]);
    for (const token of tokens) {
      if (words.has(token)) df.set(token, (df.get(token) ?? 0) + 1);
    }
  }
  const idf = new Map<string, number>();
  for (const token of tokens) {
    const share = (df.get(token) ?? 0) / pool.length;
    idf.set(token, Math.max(0.1, 1 - share));
  }

  const scored = pool
    .map((doc) => scoreDoc(doc, tokens, idf))
    .filter((entry): entry is ScoredDoc => entry !== null)
    .sort((a, b) => b.score - a.score || a.doc.title.localeCompare(b.doc.title, "ru"));
  if (!scored.length) return [];

  const top = scored[0].score;
  const kept = scored
    .filter((entry) => entry.score >= top * METHODICAL_MIN_RELATIVE)
    .slice(0, Math.max(1, Math.floor(Math.abs(limit)) || METHODICAL_DEFAULT_LIMIT));

  return kept.map((entry, index) => {
    const info = methodicalDocKind(entry.doc.kind);
    const cleanText = String(entry.doc.text ?? "").replace(/\s+/g, " ").trim().toLowerCase();
    const anchorToken = tokens.find((token) => cleanText.includes(token));
    const anchor = anchorToken ? cleanText.indexOf(anchorToken) : 0;
    return {
      n: index + 1,
      id: String(entry.doc.id),
      title: String(entry.doc.title).trim(),
      kind: info.kind,
      kindLabel: info.label,
      authority: info.authority,
      url: entry.doc.url ? String(entry.doc.url).trim() || null : null,
      excerpt: excerptAround(entry.doc.text ?? "", anchor),
      relevance: Math.round(entry.relevance * 100) / 100,
    };
  });
}

/**
 * Готовый блок для system-prompt тьютора. Номера `[N]` совпадают со списком
 * источников под ответом; методички и библиотека — приоритетные источники
 * наравне с лекциями курса.
 */
export function buildMethodicalBlock(hits: readonly MethodicalSourceHit[]): string {
  if (!hits?.length) return "";
  const parts = hits.map(
    (hit) => `[${hit.n}] ${hit.kindLabel} «${hit.title}»${hit.url ? ` (${hit.url})` : ""}:\n${hit.excerpt}`,
  );
  return (
    "\n\nМетодички и библиотека (фрагменты, пронумерованы). Используй их как первоисточник по предмету; " +
    "после каждого утверждения из фрагмента ставь его номер в квадратных скобках — [1], [2] и т.д. " +
    "Не ссылайся на номера, которых нет в списке. В квадратных скобках — только цифра, без слов. " +
    "Если в этих материалах нет ответа — не выдумывай ссылку, отвечай без сноски:\n\n" +
    parts.join("\n\n") +
    "\n\nНАПОМИНАНИЕ: после каждого утверждения из фрагмента методички или библиотеки обязателен его номер — [1], [2]."
  );
}
