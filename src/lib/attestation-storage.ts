/**
 * Хранилище прогресса аттестаций (У-811).
 *
 * Ключ обязан включать пользователя: в одном браузере могут учиться двое (одна
 * машина в аудитории, общий компьютер), и без id один видел бы чужие «решено» и
 * чужие черновики. Гость получает свою полку — до входа прогресс не теряется.
 *
 * Черновики и выбранные ответы теперь тоже сохраняются: обновление страницы
 * посреди коллоквиума больше не обнуляет работу.
 */
export type AttestationProgress = {
  read: string[];
  correct: string[];
  tasks: string[];
  /** Тесты с вердиктом (в т.ч. неверным) — У-812: закрыт ли элемент программы. */
  checked: string[];
  answers: Record<string, number[]>;
  drafts: Record<string, string>;
};

export const EMPTY_ATTESTATION_PROGRESS: AttestationProgress = {
  read: [],
  correct: [],
  tasks: [],
  checked: [],
  answers: {},
  drafts: {},
};

const stringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.map((item) => String(item)) : [];

const numberArrays = (value: unknown): Record<string, number[]> => {
  const result: Record<string, number[]> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  for (const [key, list] of Object.entries(value as Record<string, unknown>)) {
    if (Array.isArray(list)) result[String(key)] = list.map((n) => Number(n)).filter((n) => Number.isFinite(n));
  }
  return result;
};

const textMap = (value: unknown): Record<string, string> => {
  const result: Record<string, string> = {};
  if (!value || typeof value !== "object" || Array.isArray(value)) return result;
  for (const [key, text] of Object.entries(value as Record<string, unknown>)) {
    if (typeof text === "string" && text) result[String(key)] = text;
  }
  return result;
};

/** Ключ localStorage: пользователь → предмет → аттестация. */
export function attestationStorageKey(subjectSlug: string | null | undefined, slug: string | null | undefined, userId?: string | null): string {
  const owner = userId ? String(userId) : "guest";
  return `attestation-progress:${owner}:${String(subjectSlug || "")}:${String(slug || "")}`;
}

/** Чтение сохранённого: битые данные и старый формат превращаются в пустой прогресс. */
export function parseAttestationProgress(raw: string | null | undefined): AttestationProgress {
  if (!raw) return EMPTY_ATTESTATION_PROGRESS;
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return EMPTY_ATTESTATION_PROGRESS;
    return {
      read: stringList(parsed.read),
      correct: stringList(parsed.correct),
      tasks: stringList(parsed.tasks),
      checked: stringList(parsed.checked),
      answers: numberArrays(parsed.answers),
      drafts: textMap(parsed.drafts),
    };
  } catch {
    return EMPTY_ATTESTATION_PROGRESS;
  }
}

export function serializeAttestationProgress(progress: AttestationProgress): string {
  return JSON.stringify({
    read: stringList(progress.read),
    correct: stringList(progress.correct),
    tasks: stringList(progress.tasks),
    checked: stringList(progress.checked),
    answers: numberArrays(progress.answers),
    drafts: textMap(progress.drafts),
  });
}
