/** Проверка ответа: правила по тезисам, подсказка, разбор ответа модели. */
import {
  PARTIAL_RATIO,
  PASS_RATIO,
  clampTranscript,
  keyPointsOf,
  normalizeText,
  wordKey,
  significantWords,
  type ColloquiumItem,
  type ColloquiumVerdict,
  type CoverageItem,
  type GradePayload,
} from "./shared.ts";

export function buildCoverage(
  points: string[],
  transcript: string,
  options: { curated?: boolean } = {},
): { coverage: CoverageItem[]; covered: number; total: number; ratio: number } {
  const threshold = options.curated ? 0.6 : 0.45;
  const have = new Set(normalizeText(transcript).split(" ").filter(Boolean).map(wordKey));
  const coverage = points.map((point) => {
    const want = significantWords(point);
    if (!want.length) return { point, hit: false } as CoverageItem;
    const hits = want.filter((word) => have.has(wordKey(word)));
    // Перестановки слов не важны: сравниваем множества, а не порядок.
    const need = Math.max(1, Math.ceil(threshold * want.length));
    const hit = hits.length >= need;
    return {
      point,
      hit,
      ...(hit ? { evidence: `найдено: ${hits.slice(0, 5).join(", ")}`.slice(0, 180) } : {}),
    } as CoverageItem;
  });
  const covered = coverage.filter((entry) => entry.hit).length;
  return { coverage, covered, total: coverage.length, ratio: coverage.length ? covered / coverage.length : 0 };
}

export function verdictFor(ratio: number): ColloquiumVerdict {
  if (ratio >= PASS_RATIO) return "pass";
  if (ratio >= PARTIAL_RATIO) return "partial";
  return "fail";
}

function short(value: string, max = 90): string {
  const text = String(value || "").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

export function buildHint(verdict: ColloquiumVerdict, covered: number, total: number, missed: string[]): string {
  if (verdict === "pass") {
    return missed.length
      ? `Основное названо (${covered} из ${total}). Можно добавить: ${short(missed[0])}.`
      : `Основные тезисы эталона отражены (${covered} из ${total}).`;
  }
  if (verdict === "partial") {
    const list = missed.slice(0, 2).map((point) => short(point, 70)).join("; ");
    return `Названо ${covered} из ${total} тезисов. Не хватает: ${list}.`;
  }
  const first = missed[0] ? ` Начните с тезиса: ${short(missed[0], 70)}.` : "";
  return `Ответ почти не совпал с эталоном (${covered} из ${total}).${first}`;
}

/** Правила: вердикт без сети, тот же контракт, что у ИИ-пути. */
export function gradeByRules(item: ColloquiumItem, transcript: string, overridePoints?: string[]): GradePayload {
  const points = overridePoints && overridePoints.length ? overridePoints : keyPointsOf(item);
  // Критерии билета курируются в данных, а не выведены из текста эталона.
  const curated = overridePoints && overridePoints.length ? true : item.curated;
  const result = buildCoverage(points, transcript, { curated });
  const verdict = verdictFor(result.ratio);
  const missed = result.coverage.filter((entry) => !entry.hit).map((entry) => entry.point);
  return {
    verdict,
    coverage: result.coverage,
    missed,
    hint: buildHint(verdict, result.covered, result.total, missed),
    ...(verdict !== "pass" && item.topic ? { weakTopic: item.topic } : {}),
    provider: "rules",
  };
}

/* ------------------------------------------------------------------ */
/* Промпты и терпимый разбор ответа модели                            */
/* ------------------------------------------------------------------ */

export function buildGradePrompt(item: ColloquiumItem, transcript: string, points: string[]): string {
  const list = points.map((point, index) => `${index}. ${point}`).join("\n");
  return [
    `Вопрос: ${item.title}`,
    item.answer ? `Эталонный ответ: ${item.answer.slice(0, 1500)}` : "",
    `Тезисы эталона:\n${list}`,
    `Ответ студента: ${clampTranscript(transcript)}`,
    "",
    "Для КАЖДОГО тезиса по его номеру реши, отражён ли он в ответе студента.",
    "Не добавляй новых тезисов и не меняй их нумерацию.",
    "Ответь одной строкой JSON без markdown:",
    '{"coverage":[{"index":0,"hit":true,"evidence":"слова из ответа"}],"hint":"одна фраза, что подтянуть"}',
  ].filter(Boolean).join("\n");
}

export const GRADE_SYSTEM = [
  "Ты экзаменатор по нормальной физиологии.",
  "Проверяешь, отражены ли в свободном ответе студента заданные тезисы эталона.",
  "Не снижай за орфографию, порядок слов и краткость: важно наличие смысла.",
  "Не придумывай тезисы сверх списка и не переписывай его.",
  "Морфологический признак (тезис) помечай hit:true только если в ответе студента есть слова-источник;",
  "для каждого hit указывай evidence — слова из ответа студента. Если источника в ответе нет, оставь hit:false.",
  "Не подтверждай тезис без источника: «не проверено» лучше ложного подтверждения.",
].join(" ");

export function asObject(raw: string): Record<string, unknown> | null {
  const cleaned = String(raw || "").replace(/^```(?:json)?/i, "").replace(/```$/i, "").trim();
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try {
    const value = JSON.parse(cleaned.slice(start, end + 1));
    return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

function truthy(value: unknown): boolean {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") return value > 0;
  const word = normalizeText(value);
  return ["true", "1", "да", "yes", "есть", "hit", "covered"].includes(word);
}

function pointIndex(points: string[], value: unknown): number {
  const raw = typeof value === "number" ? value : Number.parseInt(String(value ?? ""), 10);
  if (Number.isInteger(raw) && raw >= 0 && raw < points.length) return raw;
  const needle = normalizeText(value);
  if (!needle) return -1;
  const exact = points.findIndex((point) => normalizeText(point) === needle);
  if (exact >= 0) return exact;
  return points.findIndex((point) => {
    const haystack = normalizeText(point);
    return haystack.includes(needle) || needle.includes(haystack.slice(0, 24));
  });
}

export type ParsedGrade = {
  /** null — модель не высказалась об этом тезисе. */
  hits: Array<{ hit: boolean; evidence?: string } | null>;
  hint: string;
};

/**
 * Разбор ответа модели: JSON в обёртке, русские ключи, «coverage» как массив
 * объектов, как карта «тезис: да/нет» и как список индексов. Чего не разобрали —
 * остаётся null, и решает правило, а не догадка.
 */
export function parseAiGrade(raw: string, points: string[]): ParsedGrade | null {
  const obj = asObject(raw);
  if (!obj || !points.length) return null;
  const hits: ParsedGrade["hits"] = points.map(() => null);
  let touched = 0;

  const list = Array.isArray(obj.coverage)
    ? obj.coverage
    : Array.isArray(obj.points)
      ? obj.points
      : Array.isArray(obj.покрытие)
        ? obj.покрытие
        : null;

  if (list) {
    for (const entry of list) {
      if (entry && typeof entry === "object" && !Array.isArray(entry)) {
        const record = entry as Record<string, unknown>;
        const index = pointIndex(points, record.index ?? record.n ?? record.number ?? record.point ?? record.тезис);
        if (index < 0) continue;
        const hit = truthy(record.hit ?? record.covered ?? record.ok ?? record["да"]);
        const evidence = String(record.evidence ?? record.quote ?? record.цитата ?? "").trim();
        hits[index] = { hit, ...(evidence ? { evidence: evidence.slice(0, 180) } : {}) };
        touched += 1;
      } else if (typeof entry === "string") {
        const index = pointIndex(points, entry);
        if (index >= 0 && hits[index] === null) {
          hits[index] = { hit: true };
          touched += 1;
        }
      }
    }
  } else if (Array.isArray(obj.covered)) {
    for (const value of obj.covered) {
      const index = pointIndex(points, value);
      if (index >= 0) {
        hits[index] = { hit: true };
        touched += 1;
      }
    }
  } else if (obj.coverage && typeof obj.coverage === "object") {
    for (const [key, value] of Object.entries(obj.coverage as Record<string, unknown>)) {
      const index = pointIndex(points, key);
      if (index < 0) continue;
      hits[index] = { hit: truthy(value) };
      touched += 1;
    }
  }

  if (!touched) return null;
  const hint = String(obj.hint ?? obj.подсказка ?? obj.comment ?? "").trim().slice(0, 300);
  return { hits, hint };
}

/**
 * Подтверждённое правилами остаётся подтверждённым: модель не отнимает.
 * Правило F5-04: модель НЕ добавляет морфологический признак без источника.
 * ИИ может подтвердить тезис, который правила не подтвердили, только если указал
 * слова-источник (evidence) из ответа студента. Без источника hit остаётся false
 * и помечается «не проверено» — ложное подтверждение отклоняется, найденное
 * эталоном (правилами) не удаляется.
 */
export function mergeGrade(rules: GradePayload, parsed: ParsedGrade, item: ColloquiumItem): GradePayload {
  const coverage = rules.coverage.map((entry, index) => {
    const ai = parsed.hits[index];
    if (!ai) return entry;
    // Подтверждено правилами (эталон): остаётся подтверждённым, источник — лучший из имеющихся.
    if (entry.hit) {
      return {
        point: entry.point,
        hit: true,
        ...(ai.evidence ? { evidence: ai.evidence } : entry.evidence ? { evidence: entry.evidence } : {}),
      } as CoverageItem;
    }
    // Правила не подтвердили: модель подтверждает ТОЛЬКО при наличии источника (evidence).
    if (ai.hit && ai.evidence) {
      return { point: entry.point, hit: true, evidence: ai.evidence } as CoverageItem;
    }
    // Модель пометила hit без источника → отказ/конверт «не проверено»: hit остаётся false.
    if (ai.hit && !ai.evidence) {
      return {
        point: entry.point,
        hit: false,
        evidence: "не проверено: источник не указан",
      } as CoverageItem;
    }
    // Модель подтвердила, что тезис не отражён: оставляем как есть (не добавляем).
    return entry;
  });
  const covered = coverage.filter((entry) => entry.hit).length;
  const verdict = verdictFor(coverage.length ? covered / coverage.length : 0);
  const missed = coverage.filter((entry) => !entry.hit).map((entry) => entry.point);
  return {
    verdict,
    coverage,
    missed,
    hint: parsed.hint || buildHint(verdict, covered, coverage.length, missed),
    ...(verdict !== "pass" && item.topic ? { weakTopic: item.topic } : {}),
    provider: "ai",
  };
}
