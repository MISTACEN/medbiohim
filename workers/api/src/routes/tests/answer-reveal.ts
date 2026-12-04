/**
 * Правило показа эталона в карточке теста (ANSWER-FLAGS-LEAK-2026-12-05).
 *
 * `GET /tests/:id?view=bank` — режим самостоятельной подготовки: вариантам
 * положен флаг `correct`, а вопросу — `answer`/`explanation`. Тот же маршрут
 * открывает экран попытки, поэтому без проверки контекста студент мог добавить
 * `?view=bank` и увидеть верные варианты ДО ответа (DevTools, второй таб).
 *
 * Теперь эталон отдаётся только вне контрольного контекста:
 * - это именно bank-вид (обычная карточка теста эталон не отдаёт никогда);
 * - у студента нет незавершённой попытки этого теста;
 * - тест не назначен ему как активная контрольная работа.
 *
 * Ошибка чтения закрывает показ (fail closed): лучше банк без подсветки, чем
 * утёкший эталон.
 */
import { hasActiveAssignment } from "./assignment-gate";

export type RevealContext = {
  /** Запрос с `?view=bank` — режим «банк для подготовки». */
  bankView: boolean;
  /** У пользователя есть незавершённая попытка этого теста. */
  inProgress: boolean;
  /** Тест назначен пользователю и дедлайн ещё не истёк. */
  assigned: boolean;
};

/** Чистое правило без БД: его проверяют тесты. */
export function decideAnswerReveal({ bankView, inProgress, assigned }: RevealContext): boolean {
  if (!bankView) return false;
  if (inProgress) return false;
  if (assigned) return false;
  return true;
}

export async function hasInProgressAttempt(db: any, userId: string, testId: string): Promise<boolean> {
  try {
    const { data, error } = await db
      .from("test_attempts")
      .select("id")
      .eq("test_id", testId)
      .eq("user_id", userId)
      .eq("status", "in_progress")
      .limit(1);
    // Не смогли проверить — считаем, что попытка идёт.
    if (error) return true;
    return Array.isArray(data) && data.length > 0;
  } catch {
    return true;
  }
}

/** Можно ли отдавать `correct`/`answer`/`explanation` в этой карточке теста. */
export async function mayRevealTestAnswers(
  db: any,
  userId: string,
  testId: string,
  bankView: boolean,
): Promise<boolean> {
  if (!bankView) return false;
  const inProgress = await hasInProgressAttempt(db, userId, testId);
  if (inProgress) return false;
  let assigned = true;
  try {
    assigned = await hasActiveAssignment(db, userId, testId);
  } catch {
    assigned = true;
  }
  return decideAnswerReveal({ bankView, inProgress, assigned });
}

/** Типы вопросов, у которых ответ — набор вариантов, а не один. */
const MULTI_ANSWER_TYPES = new Set([
  "multi", "multiple", "multi_choice", "multi-choice", "multi_select", "multi-select",
]);

/**
 * Признак множественного выбора для клиента. Считается по типу вопроса и по
 * числу верных вариантов (это структурная подсказка, а не сам эталон), чтобы
 * раннер мог рисовать чекбоксы, не получая флагов `correct`.
 */
export function isMultiAnswerQuestion(type: unknown, allowMultiple: unknown): boolean {
  if (allowMultiple === true) return true;
  return MULTI_ANSWER_TYPES.has(String(type ?? "").trim().toLowerCase());
}
