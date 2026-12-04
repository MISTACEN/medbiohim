/**
 * BM25 по термам русского текста.
 *
 * Классическая формула с k1=1.2 и b=0.75 плюс две поправки из спецификации:
 * длинные термы вопроса (те, что обычно и есть медицинские термины) весят
 * больше, и совпадение терма в заголовке источника поднимает фрагмент.
 *
 * Функция чистая: документы уже токенизированы, статистика считается по
 * переданному набору (то есть по шарду), никакого глобального состояния.
 */

const K1 = 1.2;
const B = 0.75;

/** Длинный терм вопроса: «пейсмекер», «оксигемоглобин», «хроноинотропия». */
const LONG_TERM_LENGTH = 6;
const LONG_TERM_BOOST = 1.35;
/** Повтор терми в вопросе — признак, что студент спрашивает именно о нём. */
const REPEAT_BOOST = 0.2;
const MAX_TERM_WEIGHT = 2;

/** Заголовок — сильный, но не решающий сигнал. */
const TITLE_BOOST_PER_TERM = 0.5;
const MAX_TITLE_BOOST = 2;

export type Bm25Document = {
  id: string;
  tokens: string[];
  titleTokens: string[];
};

export type Bm25Score = {
  id: string;
  score: number;
};

function averageLength(documents: Bm25Document[]): number {
  if (!documents.length) return 0;
  let total = 0;
  for (const doc of documents) total += doc.tokens.length;
  return total / documents.length;
}

function documentFrequency(documents: Bm25Document[], terms: Set<string>): Map<string, number> {
  const frequency = new Map<string, number>();
  for (const term of terms) frequency.set(term, 0);
  for (const doc of documents) {
    const seen = new Set(doc.tokens);
    for (const term of terms) {
      if (seen.has(term)) frequency.set(term, (frequency.get(term) ?? 0) + 1);
    }
  }
  return frequency;
}

/**
 * Вес терма в запросе. BM25 сам по себе учитывает редкость терма в корпусе,
 * но не различает «сердце» и «хроноинотропия» — оба получают одинаковый вес,
 * хотя второе в вопросе куда важнее.
 */
export function queryTermWeights(queryTokens: string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const token of queryTokens) counts.set(token, (counts.get(token) ?? 0) + 1);

  const weights = new Map<string, number>();
  for (const [term, count] of counts) {
    const lengthBoost = term.length >= LONG_TERM_LENGTH ? LONG_TERM_BOOST : 1;
    const repeatBoost = 1 + REPEAT_BOOST * (count - 1);
    weights.set(term, Math.min(lengthBoost * repeatBoost, MAX_TERM_WEIGHT));
  }
  return weights;
}

/**
 * Считает score для каждого документа. Документы без единого совпадения
 * получают 0 и в выдачу не попадают.
 */
export function scoreDocuments(
  documents: Bm25Document[],
  queryTokens: string[]
): Bm25Score[] {
  if (!documents.length || !queryTokens.length) return [];

  const weights = queryTermWeights(queryTokens);
  const terms = new Set(weights.keys());
  const df = documentFrequency(documents, terms);
  const total = documents.length;
  const average = averageLength(documents);

  const scores: Bm25Score[] = [];
  for (const doc of documents) {
    const length = doc.tokens.length;
    const lengthNorm = length > 0 ? 1 - B + B * (length / average) : 1;

    const termCounts = new Map<string, number>();
    for (const token of doc.tokens) termCounts.set(token, (termCounts.get(token) ?? 0) + 1);

    let score = 0;
    for (const [term, weight] of weights) {
      const tf = termCounts.get(term);
      if (!tf) continue;
      const frequency = df.get(term) ?? 0;
      if (frequency === 0) continue;
      const idf = Math.log(1 + (total - frequency + 0.5) / (frequency + 0.5));
      score += weight * idf * ((tf * (K1 + 1)) / (tf + K1 * lengthNorm));
    }

    if (score <= 0) {
      scores.push({ id: doc.id, score: 0 });
      continue;
    }

    const titleTokens = new Set(doc.titleTokens);
    let titleHits = 0;
    for (const term of terms) {
      if (titleTokens.has(term)) titleHits += 1;
    }
    const titleBoost = Math.min(1 + TITLE_BOOST_PER_TERM * titleHits, MAX_TITLE_BOOST);
    scores.push({ id: doc.id, score: score * titleBoost });
  }

  return scores;
}
