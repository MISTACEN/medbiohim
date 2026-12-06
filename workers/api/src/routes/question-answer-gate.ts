/**
 * B-242: `GET /questions/:id` отдавал `answer`, `correct_keys` и
 * `options[].correct` любому авторизованному — студент мог открыть карточку
 * вопроса в DevTools во время контрольной (id вопросов есть в payload попытки)
 * и увидеть эталон до ответа.
 *
 * Правило: эталон скрыт, пока вопрос входит в тест, по которому у студента есть
 * незавершённая попытка. Ошибка чтения закрывает показ (fail closed) — как в
 * `tests/answer-reveal.ts`: лучше карточка без эталона, чем утёкший ответ.
 */
// Расширение обязательно: файл запускают и напрямую через `node --test`.
import { hasActiveAssignment } from "./tests/assignment-gate.ts";

export async function questionInOpenAttempt(db: any, userId: string, questionId: string): Promise<boolean> {
  try {
    const { data: links, error } = await db
      .from("test_questions")
      .select("test_id")
      .eq("question_id", questionId)
      .limit(200);
    if (error) return true;
    const testIds = [...new Set<string>((links || []).map((row: any) => String(row?.test_id || "")).filter(Boolean))];
    if (!testIds.length) return false;

    const { data: attempts, error: attemptsError } = await db
      .from("test_attempts")
      .select("id")
      .eq("user_id", userId)
      .eq("status", "in_progress")
      .in("test_id", testIds)
      .limit(1);
    if (attemptsError) return true;
    if (Array.isArray(attempts) && attempts.length > 0) return true;

    // Открытое назначение — тоже контрольный контекст: попытку могли ещё не
    // начать, а вопрос уже выдан. Ошибка чтения закрывает показ.
    const assigned = await Promise.all(
      testIds.slice(0, 10).map((testId) => hasActiveAssignment(db, userId, testId).catch(() => true)),
    );
    return assigned.some(Boolean);
  } catch {
    return true;
  }
}

/** Можно ли отдавать эталон в карточке вопроса. */
export function decideQuestionAnswerReveal(inOpenAttempt: boolean): boolean {
  return !inOpenAttempt;
}
