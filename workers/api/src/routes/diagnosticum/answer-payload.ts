/**
 * Ответ `/diagnosticum/answer` для браузера.
 *
 * Вынесено из `session.ts`, чтобы файл маршрута оставался в архитектурном
 * бюджете (400 строк). Форма ответа не меняется: экзамен не отдаёт разбор и
 * эталон до конца серии, остальные режимы — части, методичку и вердикты слов.
 */
import type { GradeResult } from "./grading";
import type { AttemptRow } from "./shared";
import type { AiDebug } from "./ai-grade";
import type { TextOutcome } from "./text-answers";

export function answerPayload(
  attempt: AttemptRow,
  result: GradeResult,
  text: { outcomes: Record<string, TextOutcome>; debug: Record<string, AiDebug> },
): Record<string, unknown> {
  // Экзамен: до завершения серии не показываем ни разбор, ни название
  // препарата — только балл, иначе эталон утекает после первого ответа.
  if (attempt.mode === "exam") {
    return { correct: result.correct, score: result.score, hints_used: 0, exam: true };
  }
  return {
    correct: result.correct,
    score: result.score,
    hints_used: Number(attempt.hints_used || 0),
    parts: result.parts,
    // Методички у ЭМ и подписей нет: пустой ключ, чтобы клиент не звал панель.
    guide_key: attempt.mode === "electronogram" ? "" : attempt.guide_key.replace(/^labels:.*$/u, ""),
    section: attempt.section || "",
    // Как проверяли свободный ввод: точное совпадение, правило или ИИ.
    ...(Object.keys(text.outcomes).length ? { text: text.outcomes } : {}),
    // Диагностика ИИ-вызова: провайдер, удалось ли разобрать ответ.
    ...(Object.keys(text.debug).length ? { ai: text.debug } : {}),
  };
}
