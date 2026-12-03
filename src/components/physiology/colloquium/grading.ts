import type { GradeResult, KeyPointCheck, Question } from "./types";

/**
 * Локальная проверка ответа по ключевым тезисам.
 *
 * Это запасной путь: основной вердикт даёт /api/v1/colloquium/grade. Если
 * сервер недоступен, студент всё равно получает разбор — по совпадению
 * значимых слов с keyPoints (а если их ещё нет — с предложениями эталона).
 */

const STOP_WORDS = new Set([
  "который", "которая", "которые", "которых", "этого", "этот", "эта", "эти", "также",
  "через", "между", "после", "перед", "более", "менее", "очень", "может", "можно",
  "нужно", "будет", "есть", "были", "было", "все", "всё", "для", "при", "как", "что",
  "чем", "это", "его", "её", "их", "или", "но", "не", "на", "по", "из", "от", "до",
  "за", "под", "над", "том", "же", "ли", "бы", "то", "они", "она", "оно", "себя",
  "свой", "свои", "такой", "такие", "только", "если", "когда", "где", "чтобы",
]);

const WORD_RE = /[a-zа-я0-9]+/gi;

function normalize(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е");
}

function words(value: string): string[] {
  const found = normalize(value).match(WORD_RE) ?? [];
  return found.filter((word) => word.length >= 3 && !STOP_WORDS.has(word));
}

function stem(word: string): string {
  return word.length > 6 ? word.slice(0, 5) : word;
}

function stems(value: string): Set<string> {
  return new Set(words(value).map(stem));
}

function sentences(value: string): string[] {
  return value
    .split(/[.!?;\n]+/)
    .map((part) => part.trim())
    .filter((part) => part.length > 20);
}

function fallbackPoints(question: Question): string[] {
  if (question.keyPoints.length > 0) return question.keyPoints;
  return sentences(question.answer).slice(0, 4);
}

function quoteFor(point: string, transcript: string): string {
  const needed = new Set(words(point).map(stem));
  if (needed.size === 0) return "";
  let best = "";
  let bestScore = 0;
  for (const sentence of sentences(transcript)) {
    const present = stems(sentence);
    let score = 0;
    for (const word of needed) if (present.has(word)) score += 1;
    if (score > bestScore) {
      bestScore = score;
      best = sentence;
    }
  }
  return bestScore > 0 ? best.slice(0, 180) : "";
}

function checkPoint(point: string, transcript: string): KeyPointCheck {
  const needed = [...new Set(words(point).map(stem))];
  const present = stems(transcript);
  const matched = needed.filter((word) => present.has(word)).length;
  const ratio = needed.length === 0 ? 0 : matched / needed.length;
  const hit = needed.length <= 2 ? matched >= 1 : ratio >= 0.45;
  return { text: point, hit, quote: hit ? quoteFor(point, transcript) : "" };
}

function hintFor(missed: string[]): string {
  const first = missed[0];
  if (!first) return "Ответ полный. Проговорите его вслух ещё раз — на экзамене важна формулировка.";
  const wordsOfPoint = first.split(/\s+/).slice(0, 6).join(" ");
  return "Чего коснуться: «" + wordsOfPoint + "…». Сформулируйте этот тезис своими словами.";
}

export function localGrade(question: Question, transcript: string): GradeResult {
  const points = fallbackPoints(question);
  const checks = points.map((point) => checkPoint(point, transcript));
  const missed = checks.filter((check) => !check.hit).map((check) => check.text);
  const hitCount = checks.length - missed.length;
  const score = checks.length === 0 ? 0 : Math.round((hitCount / checks.length) * 100);
  const verdict = checks.length === 0
    ? "partial"
    : score >= 70
      ? "pass"
      : score >= 40
        ? "partial"
        : "fail";
  const feedback = verdict === "pass"
    ? "Ключевые тезисы на месте — можно сверяться с эталоном."
    : verdict === "partial"
      ? "Часть тезисов раскрыта; добавьте то, чего не хватило."
      : "Пока мало тезисов из эталона. Попробуйте пересказать план ответа по пунктам.";
  return {
    verdict,
    score,
    keyPoints: checks,
    missed,
    hint: hintFor(missed),
    feedback,
    source: "local",
  };
}

const VERDICT_MAP: Record<string, GradeResult["verdict"]> = {
  pass: "pass",
  passed: "pass",
  correct: "pass",
  accepted: "pass",
  ok: "pass",
  partial: "partial",
  partly: "partial",
  incomplete: "partial",
  fail: "fail",
  failed: "fail",
  incorrect: "fail",
  wrong: "fail",
};

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : null;
}

function asText(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function asList(value: unknown): string[] {
  if (Array.isArray(value)) return value.map(asText).filter(Boolean);
  if (typeof value === "string") return value.split(/[;\n]+/).map((part) => part.trim()).filter(Boolean);
  return [];
}

export function unwrapPayload(payload: unknown): Record<string, unknown> | null {
  const root = asRecord(payload);
  if (!root) return null;
  const nested = asRecord(root.data);
  if (nested && !root.verdict && !root.keyPoints && !root.key_points && !root.missed) return nested;
  return root;
}

/** Приводит ответ сервера к GradeResult; форму ответа сервер может менять. */
export function normalizeGrade(payload: unknown, fallback: GradeResult): GradeResult {
  const root = unwrapPayload(payload);
  if (!root) return fallback;

  const rawVerdict = asText(root.verdict).toLowerCase();
  const accepted = typeof root.accepted === "boolean" ? root.accepted : null;
  const verdict = VERDICT_MAP[rawVerdict]
    ?? (accepted === true ? "pass" : accepted === false ? "fail" : fallback.verdict);

  const missed = asList(root.missed ?? root.missing);
  const missedSet = new Set(missed);

  const rawPoints = (root.coverage ?? root.keyPoints ?? root.key_points) as unknown;
  const points: KeyPointCheck[] = Array.isArray(rawPoints)
    ? rawPoints.map((item) => {
        if (typeof item === "string") return { text: item, hit: !missedSet.has(item), quote: "" };
        const record = asRecord(item) ?? {};
        const pointText = asText(record.point ?? record.text ?? record.title);
        const hitValue = record.hit ?? record.matched ?? record.found ?? record.ok;
        return {
          text: pointText,
          hit: typeof hitValue === "boolean" ? hitValue : !missedSet.has(pointText),
          quote: asText(record.evidence ?? record.quote ?? record.proof ?? record.snippet),
        };
      }).filter((item) => item.text.length > 0)
    : [];

  const keyPoints = points.length > 0
    ? points
    : fallback.keyPoints.map((point) => ({ ...point, hit: point.hit && !missedSet.has(point.text) }));

  const rawScore = Number(root.score);
  let score = fallback.score;
  if (Number.isFinite(rawScore) && rawScore >= 0) {
    score = Math.round(rawScore <= 1 ? rawScore * 100 : rawScore);
    score = Math.max(0, Math.min(100, score));
  } else if (keyPoints.length > 0) {
    score = Math.round((keyPoints.filter((point) => point.hit).length / keyPoints.length) * 100);
  }

  return {
    verdict,
    score,
    keyPoints,
    missed: missed.length > 0 ? missed : keyPoints.filter((point) => !point.hit).map((point) => point.text),
    hint: asText(root.hint ?? root.nudge) || fallback.hint,
    feedback: asText(root.feedback ?? root.reason ?? root.comment) || fallback.feedback,
    source: "server",
  };
}
