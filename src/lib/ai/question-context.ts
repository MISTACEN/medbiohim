/**
 * Контекст предмета, темы и конкретного вопроса для ИИ (пак 17, стр. 106).
 *
 * Тьютор отвечает по последнему сообщению студента, поэтому «объясни это»
 * без предмета и темы превращается в общий пересказ учебника, а вопрос из
 * банка теряет свои варианты и формулировку. Здесь чистая сборка контекста:
 * предмет (название + слаг), тема (название) и текст конкретного вопроса
 * складываются в короткий блок, который ставится перед вопросом студента.
 *
 * Блок детерминированный (без времени и случайности) — одинаковый вопрос
 * даёт одинаковый промпт, а значит ответы можно кэшировать общим ключом.
 * Слаг предмета возвращается отдельно: его ждёт `subject_slug` в `/ai/chat`,
 * по нему же ищутся материалы курса (RAG).
 */

export type TutorSubject = { name?: string | null; slug?: string | null } | null;
export type TutorTopic = { id?: string | null; title?: string | null } | null;
export type TutorQuestion = { id?: string | null; text?: string | null; kind?: string | null } | null;

export type TutorContextInput = {
  subject?: TutorSubject;
  topic?: TutorTopic;
  question?: TutorQuestion;
};

export type TutorContext = {
  /** Готовый блок для промпта; пустая строка — контекста нет. */
  block: string;
  /** Слаг предмета для `subject_slug` в /ai/chat (или null). */
  subjectSlug: string | null;
  /** Есть ли хоть что-то, кроме пустых строк. */
  hasContext: boolean;
};

/** Пределы полей: контекст не должен съедать бюджет токенов тьютора. */
export const TUTOR_CONTEXT_LIMITS = { subject: 120, topic: 200, question: 1500 } as const;

function clean(value: unknown, limit: number): string {
  const text = String(value ?? "").replace(/\s+/g, " ").trim();
  if (text.length <= limit) return text;
  return text.slice(0, Math.max(0, limit - 1)).trimEnd() + "…";
}

/** Слаг предмета: нижний регистр, пробелы → дефис, только [a-z0-9_-], до 80 знаков. */
export function normalizeSubjectSlug(value: unknown): string | null {
  const slug = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "-")
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/-{2,}/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return slug || null;
}

/**
 * Собрать контекст занятия.
 *
 * Порядок строк фиксирован: предмет → тема → вопрос. Пустые части опускаются,
 * чтобы «объясни тему» без вопроса не тащил в промпт пустой «Вопрос:».
 */
export function buildTutorContext(input: TutorContextInput | null | undefined): TutorContext {
  const subjectName = clean(input?.subject?.name, TUTOR_CONTEXT_LIMITS.subject);
  const subjectSlug = normalizeSubjectSlug(input?.subject?.slug);
  const topicTitle = clean(input?.topic?.title, TUTOR_CONTEXT_LIMITS.topic);
  const questionText = clean(input?.question?.text, TUTOR_CONTEXT_LIMITS.question);

  const lines: string[] = [];
  if (subjectName && subjectSlug) lines.push(`Предмет: ${subjectName} (${subjectSlug})`);
  else if (subjectName) lines.push(`Предмет: ${subjectName}`);
  else if (subjectSlug) lines.push(`Предмет: ${subjectSlug}`);
  if (topicTitle) lines.push(`Тема: ${topicTitle}`);
  if (questionText) lines.push(`Вопрос: ${questionText}`);

  if (!lines.length) return { block: "", subjectSlug, hasContext: false };
  return {
    block: ["Контекст вопроса:", ...lines].join("\n"),
    subjectSlug,
    hasContext: true,
  };
}

/**
 * Сообщение студента с контекстом: блок идёт перед текстом, сам текст не
 * переписывается. Пустой вопрос и пустой контекст → пустая строка (тьютору
 * нечего отвечать, и вызывающий код это увидит).
 */
export function withTutorContext(context: TutorContext, message: string): string {
  const text = String(message ?? "").trim();
  if (!text) return "";
  return context.block ? `${context.block}\n\n${text}` : text;
}
