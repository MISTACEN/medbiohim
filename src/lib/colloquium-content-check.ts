/**
 * Пак 9, задача 64: проверка ответа по содержанию, а не только по ключевым
 * словам.
 *
 * Раньше локальная проверка (`grading.ts` коллоквиума) считала совпадение
 * основ слов: «мембрана пропускает крупные молекулы» и «мембрана НЕ пропускает
 * крупные молекулы» давали одинаковый зачёт. Здесь добавлены три смысловые
 * проверки, которые видны студенту и тесту:
 *   - отрицание: тезис эталона с «не» и ответ без «не» (и наоборот) —
 *     противоречие, а не совпадение;
 *   - числа: величина с единицей из эталона сверяется с величинами ответа
 *     (7–10 нм против 5–10 нм — ошибка с ожидаемым и найденным значением);
 *   - порядок: шаги механизма из блока «## Механизм» должны быть названы в том
 *     же порядке, что в эталоне.
 *
 * Модуль детерминированный и работает без сети; он не заменяет ИИ-проверку, а
 * даёт проверяемый минимум там, где ИИ недоступен или слова совпали случайно.
 */
import { normalizeOralText } from "./oral-rubric";

export type ContentErrorKind = "negation" | "number" | "order";

export type ContentError = {
  kind: ContentErrorKind;
  /** Тезис эталона, к которому относится ошибка (если есть). */
  point?: string;
  detail: string;
  expected?: string;
  found?: string;
};

export type ContentItem = {
  point: string;
  status: "hit" | "missing" | "contradiction";
  /** Предложение ответа, на котором основан вывод. */
  evidence: string;
};

export type ContentCheckResult = {
  items: ContentItem[];
  errors: ContentError[];
  /** Доля засчитанных тезисов, 0..100; противоречие не засчитывается. */
  score: number;
  verdict: "pass" | "partial" | "fail";
  feedback: string;
};

/** Порог совпадения тезиса — как в серверных правилах коллоквиума. */
export const CONTENT_POINT_THRESHOLD = 0.45;
export const CONTENT_PASS_SCORE = 70;
export const CONTENT_PARTIAL_SCORE = 35;

const NEGATIONS = new Set(["не", "нельзя", "никогда", "неверный", "неверно"]);
/** Отрицание учитывается только вплотную перед словом: «не пропускает» — да,
 * «нет стабильного потенциала» — «потенциала» уже не отрицается. */
const NEGATION_WINDOW = 1;

const STOP_WORDS = new Set([
  "это", "этот", "эта", "эти", "как", "так", "для", "при", "или", "его", "ее", "их", "она", "они",
  "оно", "который", "которая", "которые", "которое", "быть", "был", "была", "было", "были", "есть",
  "может", "могут", "можно", "также", "тоже", "только", "очень", "более", "менее", "между", "через",
  "после", "перед", "около", "почти", "затем", "потом", "чтобы", "если", "когда", "где", "чем", "что",
  "весь", "вся", "все", "свой", "свои", "своя", "свое", "него", "нее", "них", "ним", "ними", "себя",
  "собой", "друг", "друга", "другой", "другая", "другие", "каждый", "любой", "нас", "вас", "ваш",
  "наша", "наши", "наш", "этом", "этого", "этому", "этим", "этой", "этих", "происходит", "происходят",
  "является", "являются", "называется", "называют", "имеет", "имеют", "иметь", "должен", "должна",
  "должны",
]);

type Token = { word: string; key: string; negated: boolean };

function wordKey(word: string): string {
  if (word.length <= 3) return word;
  return word.slice(0, 5);
}

function isWord(token: string): boolean {
  return /^[a-zа-яё]+$/i.test(token);
}

/**
 * Токены текста: основа слова и признак отрицания перед ним (в окне из двух
 * слов). Отрицание доезжает и до существительного: «не пропускает крупные
 * молекулы» — «молекулы» тоже под отрицанием.
 */
export function contentTokens(text: string): Token[] {
  const words = normalizeOralText(text).split(" ").filter(Boolean);
  return words.map((word, index) => {
    let negated = false;
    for (let step = 1; step <= NEGATION_WINDOW; step += 1) {
      const previous = words[index - step];
      if (previous && NEGATIONS.has(previous)) {
        negated = true;
        break;
      }
    }
    return { word, key: wordKey(word), negated };
  });
}

function significant(tokens: Token[]): Token[] {
  return tokens.filter(
    (token) => token.word.length >= 3 && !STOP_WORDS.has(token.word) && isWord(token.word),
  );
}

function keysOf(tokens: Token[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const token of significant(tokens)) {
    if (seen.has(token.key)) continue;
    seen.add(token.key);
    out.push(token.key);
  }
  return out;
}

export function splitSentences(text: string): string[] {
  return String(text ?? "")
    .split(/[.!?;\n]+/u)
    .map((part) => part.replace(/^[\s#*\-–—•\d)\.]+/u, "").trim())
    .filter((part) => part.length >= 3);
}

/** Нужное число значимых слов тезиса при пороге 0.45. */
function neededMatches(count: number): number {
  return Math.max(1, Math.ceil(CONTENT_POINT_THRESHOLD * count));
}

/**
 * Сравнение отрицания у одного и того же слова. Смотрим все вхождения слова
 * в тезисе и в предложении: если хотя бы одно вхождение в предложении
 * совпадает по отрицанию с тезисом, противоречия нет. Иначе «с задержкой и
 * без задержки» в одном предложении ложно считалось бы спором с тезисом
 * «проводят без задержки».
 */
function negationMismatch(pointTokens: Token[], sentenceTokens: Token[], matched: string[]): string | null {
  const statesOf = (tokens: Token[], key: string): Set<boolean> => {
    const states = new Set<boolean>();
    for (const token of tokens) if (token.key === key) states.add(token.negated);
    return states;
  };
  for (const key of matched) {
    const inPoint = statesOf(pointTokens, key);
    const inSentence = statesOf(sentenceTokens, key);
    if (inPoint.size === 0 || inSentence.size === 0) continue;
    const common = [...inPoint].some((state) => inSentence.has(state));
    if (!common) return key;
  }
  return null;
}

type PointMatch = {
  matched: boolean;
  contradiction: boolean;
  evidence: string;
};

/**
 * Обороты, которыми пересказывают чужую ошибку («считают, что…»,
 * «ошибочно полагают…»). Такое предложение не считаем утверждением студента:
 * иначе пересказ ловушки из блока «Что путают» выглядел бы противоречием.
 */
const MISTAKE_MARKER = /(считают|считает|полагают|ошибочн|неверно|путают|ложно|миф|заблужд|по ошибке)/iu;

/**
 * Противоречие засчитываем, только когда предложение почти дословно повторяет
 * тезис (≥ 80 % его значимых слов) и отличается именно отрицанием. Иначе
 * пересказ «нейрогипофиз не синтезирует гормоны» против «выделяет гормоны,
 * синтезированные в ядрах» — про одно и то же, а слова разные: ложный спор.
 */
const CONTRADICTION_SHARE = 0.8;

/**
 * Почти дословное повторение тезиса (включая служебные слова и частицу «не»):
 * так мы отличаем «то же утверждение с перевёрнутым отрицанием» от пересказа
 * другими словами, где отрицание просто стоит при другом глаголе.
 */
function nearDuplicate(a: Token[], b: Token[]): boolean {
  const left = new Set(a.map((token) => token.key));
  const right = new Set(b.map((token) => token.key));
  let shared = 0;
  for (const key of left) if (right.has(key)) shared += 1;
  const union = left.size + right.size - shared;
  return union > 0 && shared / union >= CONTRADICTION_SHARE;
}

function matchPoint(point: string, sentences: Array<{ text: string; tokens: Token[] }>): PointMatch {
  const pointTokens = contentTokens(point);
  const pointKeys = keysOf(pointTokens);
  if (pointKeys.length === 0) return { matched: false, contradiction: false, evidence: "" };
  const need = neededMatches(pointKeys.length);
  let hitEvidence = "";
  for (const sentence of sentences) {
    const sentenceKeys = new Set(keysOf(sentence.tokens));
    const matched = pointKeys.filter((key) => sentenceKeys.has(key));
    if (matched.length < need) continue;
    if (nearDuplicate(pointTokens, sentence.tokens) && negationMismatch(pointTokens, sentence.tokens, matched)) {
      if (MISTAKE_MARKER.test(sentence.text)) continue;
      return { matched: true, contradiction: true, evidence: sentence.text };
    }
    if (!hitEvidence) hitEvidence = sentence.text;
  }
  return { matched: Boolean(hitEvidence), contradiction: false, evidence: hitEvidence };
}

/* ------------------------------------------------------------------ */
/* Числа                                                              */
/* ------------------------------------------------------------------ */

const UNIT_PATTERN =
  "(?:%|мм\\s*рт\\.?\\s*ст\\.?|ммоль|моль|мкм|мв|мс|мм|см|нм|мл|л|гц|кг|мг|кпа|па|мин|сут|ч|г)(?![а-яёa-z])";
const QUANTITY_RE = new RegExp(
  "(\\d+(?:[.,]\\d+)?)(?:\\s*[–—-]\\s*(\\d+(?:[.,]\\d+)?))?\\s*(" + UNIT_PATTERN + ")",
  "gi",
);

export type Quantity = { unit: string; values: number[] };

/** Числа с единицами измерения из текста: «7–10 нм» → нм: [7, 10]. */
export function extractQuantities(text: string): Quantity[] {
  const normalized = String(text ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/(\d),(\d)/g, "$1.$2");
  const byUnit = new Map<string, Set<number>>();
  QUANTITY_RE.lastIndex = 0;
  let match: RegExpExecArray | null = QUANTITY_RE.exec(normalized);
  while (match) {
    const unit = match[3].replace(/\s+/g, " ").replace(/\.$/, "").trim();
    const values = [match[1], match[2]].filter(Boolean).map((value) => Number(String(value).replace(",", ".")));
    const bag = byUnit.get(unit) ?? new Set<number>();
    for (const value of values) if (Number.isFinite(value)) bag.add(value);
    byUnit.set(unit, bag);
    match = QUANTITY_RE.exec(normalized);
  }
  return [...byUnit.entries()].map(([unit, set]) => ({ unit, values: [...set].sort((a, b) => a - b) }));
}

function formatValues(values: number[]): string {
  return values.join(", ");
}

/** Расхождения по числам: одна и та же единица, разные величины. */
export function numberErrors(reference: string, answer: string): ContentError[] {
  const expected = extractQuantities(reference);
  const found = extractQuantities(answer);
  if (expected.length === 0 || found.length === 0) return [];
  const errors: ContentError[] = [];
  for (const item of expected) {
    const other = found.find((entry) => entry.unit === item.unit);
    if (!other) continue;
    const extra = other.values.filter((value) => !item.values.includes(value));
    const missing = item.values.filter((value) => !other.values.includes(value));
    if (extra.length === 0 && missing.length === 0) continue;
    errors.push({
      kind: "number",
      detail:
        "Числа с единицей «" + item.unit + "» расходятся: в эталоне " + formatValues(item.values) +
        ", в ответе — " + formatValues(other.values) + ".",
      expected: formatValues(item.values) + " " + item.unit,
      found: formatValues(other.values) + " " + item.unit,
    });
  }
  return errors;
}

/* ------------------------------------------------------------------ */
/* Порядок шагов механизма                                            */
/* ------------------------------------------------------------------ */

/** Нумерованные шаги блока «## Механизм» (или любого блока с шагами). */
export function mechanismSteps(reference: string): string[] {
  const steps: string[] = [];
  let inMechanism = false;
  for (const line of String(reference ?? "").split(/\r?\n/)) {
    const heading = /^\s{0,3}#{2,4}\s+(.+?)\s*$/.exec(line);
    if (heading) {
      inMechanism = /механизм/i.test(heading[1]);
      continue;
    }
    if (!inMechanism) continue;
    const step = /^\s*\d+[).]\s+(.+?)\s*$/.exec(line);
    if (step) steps.push(step[1].replace(/[.;]+$/u, "").trim());
  }
  return steps.filter((step) => step.length >= 3);
}

type StepMatch = { step: number; score: number };

/** Доля совпадения в обе стороны для шага механизма: 0.7 — «почти тот же шаг». */
const STEP_MATCH_MIN = 0.7;

/**
 * Самый похожий шаг механизма для предложения ответа. Мало совпадения слов
 * предложения со шагом: нужно и обратное покрытие — иначе короткие пункты из
 * блока «Как устроено» («терминали — выброс медиатора») выдавались бы за шаг
 * механизма.
 */
export function bestStepFor(token: Token[], stepKeySets: Array<Set<string>>): StepMatch | null {
  const keys = keysOf(token);
  if (keys.length < 2) return null;
  let best: StepMatch | null = null;
  stepKeySets.forEach((set, index) => {
    if (set.size === 0) return;
    const matched = keys.filter((key) => set.has(key)).length;
    const forward = matched / keys.length;
    const backward = matched / set.size;
    if (forward < STEP_MATCH_MIN || backward < STEP_MATCH_MIN) return;
    const score = forward + backward;
    if (!best || score > best.score) best = { step: index, score };
  });
  return best;
}

export function orderErrors(reference: string, answer: string): ContentError[] {
  const steps = mechanismSteps(reference);
  if (steps.length < 2) return [];
  const stepKeySets = steps.map((step) => new Set(keysOf(contentTokens(step))));
  // Для каждого шага берём предложение, которое пересказывает его лучше всего,
  // а не первое похожее: вступление или блок «Как устроено» могут одним
  // словом напомнить поздний шаг и ложно сломать порядок.
  const bestSentence: number[] = steps.map(() => -1);
  const bestScore: number[] = steps.map(() => 0);
  splitSentences(answer).forEach((text, at) => {
    const match = bestStepFor(contentTokens(text), stepKeySets);
    if (!match) return;
    // При равном счёте берём более позднее предложение: в эталоне блок
    // «Механизм» идёт после «Что это», и его шаги и есть настоящий порядок.
    if (match.score >= bestScore[match.step]) {
      bestScore[match.step] = match.score;
      bestSentence[match.step] = at;
    }
  });
  for (let later = 1; later < steps.length; later += 1) {
    if (bestSentence[later] < 0) continue;
    for (let earlier = 0; earlier < later; earlier += 1) {
      if (bestSentence[earlier] < 0) continue;
      if (bestSentence[later] < bestSentence[earlier]) {
        return [
          {
            kind: "order",
            detail:
              "Нарушен порядок механизма: шаг «" + steps[later] + "» назван раньше шага «" + steps[earlier] + "».",
            expected: steps[earlier],
            found: steps[later],
          },
        ];
      }
    }
  }
  return [];
}

/* ------------------------------------------------------------------ */
/* Проверка целиком                                                   */
/* ------------------------------------------------------------------ */

/** Тезисы для проверки: keyPoints, иначе предложения эталона без markdown. */
export function contentPoints(reference: string, keyPoints?: readonly string[], max = 8): string[] {
  const curated = (keyPoints ?? []).map((point) => String(point ?? "").trim()).filter((point) => point.length >= 3);
  if (curated.length > 0) return curated.slice(0, max);
  const plain = String(reference ?? "").replace(/^\s*#{1,6}\s+.*$/gm, "\n").replace(/^[\s*\-•]+/gm, "");
  return splitSentences(plain).filter((part) => part.length >= 12).slice(0, max);
}

export function verdictOfScore(score: number): ContentCheckResult["verdict"] {
  if (score >= CONTENT_PASS_SCORE) return "pass";
  if (score >= CONTENT_PARTIAL_SCORE) return "partial";
  return "fail";
}

/**
 * Проверка ответа по содержанию: тезисы эталона + отрицания + числа + порядок
 * шагов механизма.
 */
export function checkAnswerContent(input: {
  reference: string;
  keyPoints?: readonly string[];
  answer: string;
}): ContentCheckResult {
  const reference = String(input?.reference ?? "");
  const answer = String(input?.answer ?? "");
  const points = contentPoints(reference, input?.keyPoints);
  const sentences = splitSentences(answer).map((text) => ({ text, tokens: contentTokens(text) }));

  const items: ContentItem[] = points.map((point) => {
    const result = matchPoint(point, sentences);
    if (!result.matched) {
      return { point, status: "missing" as const, evidence: "" };
    }
    if (result.contradiction) {
      return { point, status: "contradiction" as const, evidence: result.evidence };
    }
    return { point, status: "hit" as const, evidence: result.evidence };
  });

  const errors: ContentError[] = [];
  for (const item of items) {
    if (item.status !== "contradiction") continue;
    errors.push({
      kind: "negation",
      point: item.point,
      detail:
        "Противоречие с эталоном: тезис «" + item.point + "» в ответе сказан с обратным отрицанием" +
        (item.evidence ? " («" + item.evidence + "»)." : "."),
      expected: item.point,
      found: item.evidence,
    });
  }
  errors.push(...numberErrors(reference, answer));
  errors.push(...orderErrors(reference, answer));

  const hitCount = items.filter((item) => item.status === "hit").length;
  const score = items.length ? Math.round((hitCount / items.length) * 100) : 0;
  const verdict = verdictOfScore(score);

  const feedback: string[] = [];
  for (const error of errors) feedback.push(error.detail);
  const missing = items.filter((item) => item.status === "missing");
  if (missing.length > 0) {
    feedback.push("Не названо тезисов: " + missing.length + " из " + items.length + ". Первый: «" + missing[0].point + "».");
  }
  if (feedback.length === 0) {
    feedback.push(
      verdict === "pass"
        ? "Тезисы, числа и порядок механизма совпадают с эталоном."
        : "Тезисы совпали, но ответ короче эталона — сверьтесь с пропущенными блоками.",
    );
  }

  return { items, errors, score, verdict, feedback: feedback.join(" ") };
}
