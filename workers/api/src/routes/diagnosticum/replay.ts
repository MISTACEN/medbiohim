/**
 * Повторная доставка ответа диагностикума (B-145).
 *
 * Отдельный модуль без рантайм-зависимостей: его можно проверить юнит-тестом
 * (`workers/api/test/diagnosticum-replay.test.js`) без поднятия Hono/Supabase.
 */
import type { AttemptRow } from "./shared";

/**
 * Повторная доставка ответа (B-145).
 *
 * `POST /diagnosticum/answer` идемпотентен по `attempt_id` — это и есть ключ
 * повтора: двойной клик, авто-отправка по таймеру вместе с кнопкой или retry
 * после обрыва приходят с тем же id. Раньше второй запрос упирался в
 * `answered_at is null` и отдавал 409, хотя ответ уже был принят и сохранён.
 *
 * Возвращаем ровно тот результат, который увидел первый запрос, из колонок
 * попытки. `null` — если сохранённого разбора нет (старые попытки): тогда
 * честный 409, а не выдуманный результат.
 */
export function replayAnswer(attempt: AttemptRow): Record<string, unknown> | null {
  if (!attempt.answered_at) return null;
  const correct = attempt.correct === true;
  const score = Number(attempt.score ?? 0);
  const hintsUsed = Number(attempt.hints_used ?? 0);

  if (attempt.mode === "exam") {
    // Экзамен не отдаёт разбор до конца серии — только балл.
    return { correct, score, hints_used: 0, exam: true, replayed: true };
  }

  const feedback =
    attempt.feedback && typeof attempt.feedback === "object"
      ? (attempt.feedback as Record<string, unknown>)
      : null;
  const parts = Array.isArray(feedback?.parts) ? feedback.parts : null;
  if (!feedback || !parts) return null;

  const guideKey = attempt.mode === "electronogram"
    ? ""
    : String(feedback.guide_key || attempt.guide_key || "").replace(/^labels:.*$/u, "");
  const text = feedback.text && typeof feedback.text === "object" ? { text: feedback.text } : {};

  return {
    correct,
    score,
    hints_used: hintsUsed,
    parts,
    guide_key: guideKey,
    section: String(attempt.section || ""),
    ...text,
    replayed: true,
  };
}
