/**
 * Развёрнутый ответ с частичным баллом (Ф9-06).
 *
 * Эталон — список шагов, у каждого свой набор ключевых признаков. Ответ
 * считается покрытым по шагу, если в нём есть хоть один признак шага.
 *
 * Шкала намеренно грубая и предсказуемая — ровно три уровня, как в задании:
 *   все шаги            → 1,0;
 *   половина и больше   → 0,5;
 *   меньше половины     → 0.
 *
 * Это не «ИИ по смыслу»: проверка детерминированная и объяснимая — студент
 * видит, каких шагов не хватило. Семантическая проверка может прийти позже
 * как надстройка, но базовый балл обязан быть воспроизводимым.
 */

export type SolutionStep = {
  id?: string;
  text: string;
  /** Признаки шага в нормализованном виде; хотя бы один — шаг раскрыт. */
  keywords: string[];
};

export type LongAnswerResult = {
  /** null — шаблона нет, ответ уходит на ручную проверку. */
  score: number | null;
  covered: string[];
  missing: string[];
  total_steps: number;
  feedback: string;
};

export function normalizeLongAnswer(value: unknown): string {
  return String(value ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(/[^\p{L}\p{N}\s+]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function gradeLongAnswer(given: unknown, steps: SolutionStep[] | null | undefined): LongAnswerResult {
  const list = Array.isArray(steps) ? steps.filter((step) => step && String(step.text || "").trim()) : [];
  if (!list.length) {
    return {
      score: null,
      covered: [],
      missing: [],
      total_steps: 0,
      feedback: "Эталона по шагам нет — ответ проверит преподаватель.",
    };
  }

  const answer = normalizeLongAnswer(given);
  const covered: string[] = [];
  const missing: string[] = [];

  for (const step of list) {
    const keywords = (step.keywords || []).map((keyword) => normalizeLongAnswer(keyword)).filter(Boolean);
    const hit = answer && keywords.some((keyword) => answer.includes(keyword));
    (hit ? covered : missing).push(String(step.text));
  }

  const total = list.length;
  const ratio = covered.length / total;
  const score = covered.length === total ? 1 : ratio >= 0.5 ? 0.5 : 0;

  const parts = [`Раскрыто ${covered.length} из ${total} шагов — ${score} балла.`];
  if (missing.length) parts.push(`Не хватает: ${missing.map((text) => `«${text}»`).join("; ")}.`);

  return { score, covered, missing, total_steps: total, feedback: parts.join(" ") };
}
