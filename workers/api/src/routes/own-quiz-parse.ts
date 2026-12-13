/**
 * Разбор ответа модели для «свой конспект → тест».
 *
 * Вынесено отдельным модулем без зависимостей от Hono/Env: так правило
 * «годится только вопрос с одним верным вариантом» проверяется юнит-тестом,
 * не поднимая воркер целиком.
 */
export type QuizOption = { label: string; correct: boolean };
export type QuizQuestion = {
  text: string;
  options: QuizOption[];
  explanation?: string;
  /** Открытый вопрос: эталон, по которому студент сверяет свой ответ. */
  reference?: string;
};

const MAX_QUESTIONS = 10;

export function parseQuizJson(raw: string, options_: { allowOpen?: boolean } = {}): QuizQuestion[] {
  const text = String(raw || "");
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : text;
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let parsed: any;
  try {
    parsed = JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return [];
  }
  const list: any[] = Array.isArray(parsed) ? parsed : parsed.questions || parsed.items || [];
  const result: QuizQuestion[] = [];
  for (const item of list) {
    if (!item) continue;
    const questionText = String(item.text || item.question || item.q || "").trim();
    const optionsRaw: any[] = Array.isArray(item.options) ? item.options : Array.isArray(item.answers) ? item.answers : [];
    // Модель иногда отдаёт верный ответ индексом на уровне вопроса
    // («options»: ["H2O","CO2"], «correct»: 0) — строки без флагов.
    const correctIndex = Number(item.correct ?? item.answer_index ?? item.answerIndex ?? -1);
    const options: QuizOption[] = optionsRaw.map((option, index) => {
      if (typeof option === "string") return { label: option.trim(), correct: index === correctIndex };
      const label = String(option.label || option.text || option.value || "").trim();
      const correct = option.correct === true || Number(option.correct) === 1 || index === correctIndex;
      return { label, correct };
    }).filter((option) => option.label);
    const reference = String(item.reference || item.etalon || item.answer || "").trim();
    // Открытый вопрос: эталон вместо вариантов (идея Квизли — «ответь своими
    // словами, сверься с эталоном»). Годится, если эталон содержательный.
    if (options_.allowOpen && options.length < 2 && reference.length >= 20) {
      if (questionText.length < 8) continue;
      result.push({ text: questionText, options: [], reference, explanation: item.explanation || undefined });
      continue;
    }
    // Годится только вопрос с одним верным ответом и хотя бы двумя вариантами.
    const correctCount = options.filter((option) => option.correct).length;
    if (questionText.length < 8 || options.length < 2 || correctCount !== 1) continue;
    result.push({
      text: questionText,
      options: options.slice(0, 6),
      explanation: item.explanation || item.why || undefined,
    });
  }
  return result.slice(0, MAX_QUESTIONS);
}

