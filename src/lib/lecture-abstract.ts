/**
 * У-790 «Умный конспект лекции»: 10 тезисов и 5 вопросов из текста лекции
 * без ИИ — детерминированно, чтобы результат можно было проверить тестом и
 * отдать на модерацию преподавателю как черновик.
 */

export type LectureSplit = {
  paragraphs: string[];
  sentences: string[];
};

export type AbstractQuestion = {
  id: string;
  question: string;
  /** Ровно три варианта, один верный. */
  options: string[];
  correctIndex: number;
};

const SENTENCE_STOP = /(?<=[.!?…])\s+(?=[«"А-ЯЁA-Z0-9])/u;
const WORD_RE = /[а-яёa-z0-9-]+/giu;

/** Текст без markdown-разметки: заголовки, списки, ссылки, код и теги. */
function cleanMarkdown(text: string): string {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/```[\s\S]*?```/g, "\n")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/^#{1,6}\s*/gm, "")
    .replace(/^>\s?/gm, "")
    .replace(/^[-*+]\s+/gm, "")
    .replace(/^\d+[.)]\s+/gm, "")
    .replace(/[*_`~]/g, "")
    .replace(/[ \t]+/g, " ");
}

function words(sentence: string): string[] {
  return sentence.toLowerCase().match(WORD_RE) ?? [];
}

function normalizeSentence(sentence: string): string {
  return words(sentence).join(" ");
}

/** Абзацы и предложения лекции. */
export function splitLecture(text: string): LectureSplit {
  const cleaned = cleanMarkdown(text);
  const paragraphs = cleaned
    .split(/\n\s*\n/)
    .map((part) => part.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const sentences: string[] = [];
  for (const paragraph of paragraphs) {
    for (const part of paragraph.split(SENTENCE_STOP)) {
      const sentence = part.replace(/\s+/g, " ").trim();
      if (sentence) sentences.push(sentence);
    }
  }
  return { paragraphs, sentences };
}

function thesisScore(sentence: string): number {
  const tokens = words(sentence);
  const unique = new Set(tokens).size;
  const longTerms = tokens.filter((word) => word.length >= 7).length;
  const digits = tokens.filter((word) => /\d/.test(word)).length;
  let score = Math.min(tokens.length, 28) * 1 + longTerms * 2.2 + Math.min(unique, 30) * 0.4 + (digits ? 1.5 : 0);
  if (sentence.length > 280) score -= (sentence.length - 280) * 0.05;
  if (sentence.length < 45) score -= 2;
  if (/^(таким образом|итак|например|см\.|рис\.)/i.test(sentence)) score -= 3;
  return score;
}

function jaccard(a: Set<string>, b: Set<string>): number {
  if (!a.size || !b.size) return 0;
  let shared = 0;
  for (const word of a) if (b.has(word)) shared += 1;
  return shared / (a.size + b.size - shared);
}

/**
 * До `n` самых содержательных предложений: длина, длинные термины, цифры.
 * Дубли (точные и почти точные) выбрасываются; результат — в порядке текста.
 */
export function pickTheses(text: string, n = 10): string[] {
  const { sentences } = splitLecture(text);
  const strict = sentences.filter((sentence) => sentence.length >= 30 && words(sentence).length >= 5);
  const candidates = strict.length >= n ? strict : sentences.filter((sentence) => sentence.length >= 12 && words(sentence).length >= 3);
  const scored = candidates
    .map((sentence, index) => ({ sentence, index, score: thesisScore(sentence) }))
    .sort((a, b) => b.score - a.score || a.index - b.index);

  const picked: { sentence: string; index: number; wordSet: Set<string> }[] = [];
  for (const item of scored) {
    if (picked.length >= n) break;
    const key = normalizeSentence(item.sentence);
    if (!key) continue;
    const wordSet = new Set(key.split(" "));
    const duplicate = picked.some(
      (other) => normalizeSentence(other.sentence) === key || jaccard(other.wordSet, wordSet) >= 0.8,
    );
    if (duplicate) continue;
    picked.push({ sentence: item.sentence, index: item.index, wordSet });
  }
  return picked.sort((a, b) => a.index - b.index).map((item) => item.sentence);
}

function lowerFirst(sentence: string): string {
  return sentence ? sentence[0].toLowerCase() + sentence.slice(1) : sentence;
}

/** Перебор чисел в утверждении: первое число меняется на другое. */
function mutateNumber(sentence: string): string | null {
  const match = /\d+(?:[.,]\d+)?/.exec(sentence);
  if (!match) return null;
  const raw = match[0];
  const [intPart, fracPart] = raw.split(/[.,]/);
  const next = String(Number(intPart) + (Number(intPart) > 100 ? 7 : 1));
  const replacement = fracPart ? `${next}${raw.includes(",") ? "," : "."}${fracPart}` : next;
  return sentence.slice(0, match.index) + replacement + sentence.slice(match.index + raw.length);
}

/** Подмена самого длинного термина словом из другого тезиса. */
function mutateTerm(sentence: string, pool: readonly string[], ownIndex: number): string | null {
  const ownWords = words(sentence);
  const ownSet = new Set(ownWords);
  const target = [...new Set(ownWords)].filter((word) => word.length >= 6).sort((a, b) => b.length - a.length)[0];
  if (!target) return null;
  for (let offset = 1; offset <= pool.length; offset += 1) {
    const other = pool[(ownIndex + offset) % pool.length];
    if (other === sentence) continue;
    const foreign = [...new Set(words(other))]
      .filter((word) => word.length >= 6 && !ownSet.has(word))
      .sort((a, b) => b.length - a.length)[0];
    if (!foreign) continue;
    const pattern = new RegExp(target.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "iu");
    const next = sentence.replace(pattern, foreign);
    if (next !== sentence) return next;
  }
  return null;
}

function distractorsFor(correct: string, pool: readonly string[], index: number, sourceKeys: Set<string>): string[] {
  const fallbacks = [
    mutateNumber(correct),
    mutateTerm(correct, pool, index),
    `Неверно, что ${lowerFirst(correct)}`,
  ];
  const out: string[] = [];
  const seen = new Set<string>([normalizeSentence(correct)]);
  for (const candidate of fallbacks) {
    if (!candidate) continue;
    const key = normalizeSentence(candidate);
    if (!key || seen.has(key) || sourceKeys.has(key)) continue;
    seen.add(key);
    out.push(candidate);
    if (out.length === 2) break;
  }
  // Страховка: третий вариант всегда можно получить отрицанием.
  let extra = 1;
  while (out.length < 2) {
    const candidate = `Неверно, что ${lowerFirst(correct)} (вариант ${extra})`;
    extra += 1;
    const key = normalizeSentence(candidate);
    if (!seen.has(key) && !sourceKeys.has(key)) {
      seen.add(key);
      out.push(candidate);
    }
  }
  return out;
}

/**
 * `n` вопросов «что верно?»: верный вариант — тезис лекции, два других —
 * изменённые утверждения (число, термин или отрицание), которых в тексте нет.
 */
export function makeQuestions(text: string, n = 5): AbstractQuestion[] {
  const count = Number.isFinite(n) && n > 0 ? Math.floor(n) : 5;
  const { sentences } = splitLecture(text);
  const sourceKeys = new Set(sentences.map(normalizeSentence));
  const pool = pickTheses(text, Math.max(count, 10));
  const chosen = pool.slice(0, Math.min(count, pool.length));

  return chosen.map((correct, index) => {
    const [first, second] = distractorsFor(correct, pool, index, sourceKeys);
    const correctIndex = index % 3;
    const others = [first, second];
    const options: string[] = [];
    let otherIndex = 0;
    for (let slot = 0; slot < 3; slot += 1) {
      if (slot === correctIndex) options.push(correct);
      else options.push(others[otherIndex++] ?? `Неверно, что ${lowerFirst(correct)} (${slot})`);
    }
    return {
      id: `abstract-q-${index + 1}`,
      question: `Вопрос ${index + 1}. Какое утверждение верно по тексту лекции?`,
      options,
      correctIndex,
    };
  });
}
