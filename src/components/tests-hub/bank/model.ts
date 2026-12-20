import { resolveQuestionType } from "@/lib/question-types";

export type BankOption = string | { key?: unknown; label?: unknown; correct?: boolean };

/**
 * Вопрос на соответствие (`match` / `matching` / легаси `conformity`).
 * Набор написаний живёт в реестре `@/lib/question-types`, своей копии здесь нет (У-519).
 */
export function isMatchQuestionType(raw: unknown): boolean {
  return resolveQuestionType(raw)?.id === "matching";
}

export type BankQuestion = {
  id: string;
  text: string;
  answer?: string | null;
  answer_display?: string | null;
  options: BankOption[];
  type?: string;
  is_closed?: boolean | null;
  requires_order?: boolean;
  /** Правая колонка задания на соответствие (приходит с сервера). */
  match_right?: unknown[];
  topicTitle?: string | null;
  /** Разбор кафедры: у банков второй методички он есть почти у каждого вопроса. */
  explanation?: string | null;
  media?: Array<{ url?: string; label?: string; width?: number; height?: number; alt?: string }>;
};

export type EditOption = { label: string; correct: boolean };

export type EditDraft = { text: string; answer: string; options: EditOption[] };

export type BankContext = { subject: string; module: string; topic: string; mode: string; count: number };

/** Режим списка вопросов: все или только те, где мой последний ответ неверен. */
export type MistakeFilter = "all" | "wrong";

/**
 * Видимые вопросы банка (У-767).
 *
 * Фильтры складываются: тема ∧ «только мои ошибки». Список «моих ошибок»
 * приходит с сервера (`bank_progress.wrong_ids`) — там вердикт по последнему
 * ответу, включая перепроверки; клиент его только фильтрует.
 */
export function filterBankQuestions(
  questions: BankQuestion[],
  options: { topic?: string | null; mistake?: MistakeFilter; wrongIds?: Iterable<string> | null },
): BankQuestion[] {
  const topic = options.topic && options.topic !== "all" ? options.topic : null;
  const wrong = options.mistake === "wrong" ? new Set(Array.from(options.wrongIds ?? []).map(String)) : null;
  return questions.filter((question) => {
    if (topic && question.topicTitle !== topic) return false;
    if (wrong && !wrong.has(String(question.id))) return false;
    return true;
  });
}

export type ModeLinks = {
  practice: string;
  solve: string;
  exam: string;
  sequential: string;
};

export function labelOf(o: BankOption) {
  return typeof o === "string" ? o : String(o.label ?? "");
}

export function keyOf(o: BankOption, index: number) {
  if (typeof o === "string") return String.fromCharCode(65 + index);
  return o.key != null && String(o.key).trim() ? String(o.key) : String.fromCharCode(65 + index);
}

export function correctOf(o: BankOption) {
  return typeof o !== "string" && o.correct === true;
}

export function isAdminResponse(payload: any): boolean {
  const candidates = [
    payload?.data?.roles,
    payload?.data?.user?.roles,
    payload?.data?.user?.role,
    payload?.roles,
    payload?.user?.roles,
    payload?.user?.role,
  ];
  return candidates.some((value) => {
    const xs = Array.isArray(value) ? value : value == null ? [] : [value];
    return xs.some((item) => {
      if (typeof item === "string") return item.toLowerCase() === "admin";
      if (item && typeof item === "object") {
        return String(item.code ?? item.slug ?? item.name ?? item.role ?? "").toLowerCase() === "admin";
      }
      return false;
    });
  });
}
