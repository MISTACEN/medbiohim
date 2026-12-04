/**
 * Что делать с новой сдачей ДЗ (B-161).
 *
 * У студента одна карточка задания и кнопка «Сдать заново»: пока работа ждёт
 * проверки, новая версия должна обновлять ту же сдачу, а не упираться в 409
 * «Работа уже сдана и ожидает проверки». Проверенная работа (есть оценка)
 * получает новую строку — история версий сохраняется.
 */

const PENDING_STATUSES = new Set(["submitted", "pending", "awaiting_review", "on_review"]);

export type ExistingSubmission = { id?: unknown; status?: unknown } | null | undefined;

export function isPendingSubmission(status: unknown): boolean {
  return PENDING_STATUSES.has(String(status || "").trim().toLowerCase());
}

export type SubmissionPlan = { action: "insert" } | { action: "update"; id: string };

/**
 * План записи по последним сдачам (от новых к старым).
 *
 * - есть сдача, ожидающая проверки → обновляем её (id), оценка и комментарий
 *   сбрасываются: преподаватель увидит новую версию;
 * - иначе — вставляем новую строку (первая сдача или повтор после проверки).
 */
export function planSubmission(rows: ExistingSubmission[]): SubmissionPlan {
  for (const row of rows) {
    if (!row) continue;
    if (isPendingSubmission(row.status) && row.id) {
      return { action: "update", id: String(row.id) };
    }
  }
  return { action: "insert" };
}
