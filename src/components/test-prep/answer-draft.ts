/**
 * У-763: черновик ответа test-prep — переживает перезагрузку страницы.
 *
 * Хранилище только браузерное (localStorage): серверный черновик не нужен,
 * а потерять набранный текст из-за случайного F5 нельзя. Ключ — по id вопроса,
 * поэтому у каждого вопроса свой черновик, а новые попытки не смешивают ответы.
 * Устроено так же, как черновик химической практики (lib/chemistry/answer-draft).
 */

export const DRAFT_VERSION = 1;
export const DRAFT_KEY_PREFIX = "medbiohim:prep-draft:v1:";

export type PrepAnswerDraft = {
  version: number;
  /** Строка ответа в том же виде, в каком её отправляет попытка. */
  answer: string;
  /** Когда черновик сохранён (мс). */
  savedAt: number;
};

export function draftKey(questionId: string): string {
  return DRAFT_KEY_PREFIX + String(questionId || "unknown");
}

function storage(): Storage | null {
  try {
    if (typeof window === "undefined" || !window.localStorage) return null;
    return window.localStorage;
  } catch {
    // Приватный режим/запрет cookies: черновик не работает, но задание — да.
    return null;
  }
}

function emptyDraft(): PrepAnswerDraft {
  return { version: DRAFT_VERSION, answer: "", savedAt: 0 };
}

/** Разбор без исключений: битый JSON и чужая версия — «черновика нет». */
export function parseDraft(raw: string | null): PrepAnswerDraft | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<PrepAnswerDraft>;
    if (!parsed || parsed.version !== DRAFT_VERSION) return null;
    return {
      version: DRAFT_VERSION,
      answer: typeof parsed.answer === "string" ? parsed.answer : "",
      savedAt: Number(parsed.savedAt) || 0,
    };
  } catch {
    return null;
  }
}

export function readDraft(questionId: string): PrepAnswerDraft | null {
  const store = storage();
  if (!store) return null;
  try {
    return parseDraft(store.getItem(draftKey(questionId)));
  } catch {
    return null;
  }
}

export function hasDraftContent(draft: PrepAnswerDraft | null): boolean {
  if (!draft) return false;
  return Boolean(draft.answer.trim());
}

export function writeDraft(
  questionId: string,
  draft: { answer: string; savedAt?: number },
): void {
  const store = storage();
  if (!store) return;
  const payload: PrepAnswerDraft = {
    version: DRAFT_VERSION,
    answer: typeof draft.answer === "string" ? draft.answer : "",
    savedAt: draft.savedAt ?? Date.now(),
  };
  try {
    store.setItem(draftKey(questionId), JSON.stringify(payload));
  } catch {
    // Квота закончилась — черновик не критичен, задание продолжается.
  }
}

export function clearDraft(questionId: string): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(draftKey(questionId));
  } catch {
    // ignore
  }
}

export { emptyDraft };
