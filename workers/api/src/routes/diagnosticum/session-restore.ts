/**
 * Ф3-04: выдача серии диагностикума для восстановления.
 *
 * Вынесено из `sessions.ts`: маршрутный файл держится в бюджете 400 строк, а
 * форма ответа «серия для продолжения» — это отдельное правило. Здесь нет
 * Hono: функция собирает payload из строки сессии и попыток.
 *
 * Ключ ответа по-прежнему не покидает сервер: в статусе `in_progress` уходит
 * только вопрос без `guide_key` и без эталона; разбор — лишь после `finish`.
 */
import { hintsTotalFor } from "./model";
import { publicQuestion } from "./shared";
import { remainingSessionSec } from "./sessions-clock";
import { reviewOf, type AttemptRow } from "./sessions-model";

/** Строка `diagnosticum_sessions` в объёме, нужном для ответа. */
export type SessionRowForRestore = {
  id: string | number;
  mode: string;
  section?: string | null;
  timer_sec?: number | null;
  status?: string | null;
  score?: number | null;
  correct_count?: number | null;
  total_count?: number | null;
  created_at?: string | null;
  finished_at?: string | null;
};

/**
 * Ответ `GET /diagnosticum/sessions/:id`.
 *
 * `remaining_sec` считается от начала серии: после перезагрузки клиент ставит
 * остаток, а не полный `timer_sec` (дефект Ф3-04).
 */
export function sessionRestorePayload(session: SessionRowForRestore, attempts: AttemptRow[]) {
  const finished = String(session.status) === "finished";
  return {
    session_id: String(session.id),
    mode: session.mode,
    section: String(session.section || ""),
    timer_sec: session.timer_sec ?? null,
    // Ф3-04: остаток считается на сервере — клиент после reload ставит его,
    // а не полный timer_sec. Для завершённой серии остатка нет (null).
    started_at: session.created_at ?? null,
    remaining_sec: remainingSessionSec(session),
    status: session.status,
    total: Number(session.total_count ?? attempts.length),
    score: finished ? session.score ?? null : null,
    correct_count: finished ? session.correct_count ?? null : null,
    finished_at: session.finished_at ?? null,
    items: attempts.map((row) =>
      finished
        ? reviewOf(row)
        : {
            attempt_id: row.id,
            index: Number(row.session_index ?? 0),
            section: String(row.section || ""),
            question: row.question ? publicQuestion(row.question) : null,
            answered: Boolean(row.answered_at),
            hints_total: hintsTotalFor(session.mode),
          },
    ),
  };
}
