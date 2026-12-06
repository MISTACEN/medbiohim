/**
 * Хранилище активной серии экзамена: только номер сессии и быстрая подсказка
 * для восстановления. Источник истины — сервер (`diagnosticum_sessions`).
 */
export const EXAM_STORAGE_KEY = "mbh:diagnosticum:exam";

export type SavedExam = {
  sessionId?: string;
  attemptId?: string;
  total?: number;
  index?: number;
  scores?: number[];
};

export function clearExamStorage() {
  try {
    window.sessionStorage.removeItem(EXAM_STORAGE_KEY);
  } catch {
    /* приватный режим: хранилища нет — чистить нечего */
  }
}

/**
 * Ф3-04: «Продолжить» из истории кладёт в хранилище только номер серии.
 *
 * Так же начинается продолжение с другого устройства: список серий приходит с
 * сервера, а локально нужен лишь указатель на неё. Задание, ответы и остаток
 * времени восстанавливаются по `GET /diagnosticum/sessions/:id`.
 */
export function saveExamSessionId(sessionId: string) {
  if (!sessionId) return false;
  try {
    window.sessionStorage.setItem(EXAM_STORAGE_KEY, JSON.stringify({ sessionId } satisfies SavedExam));
    return true;
  } catch {
    /* приватный режим: серия откроется заново из истории, потери данных нет */
    return false;
  }
}
