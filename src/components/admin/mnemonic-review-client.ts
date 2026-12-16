/**
 * Клиентское зеркало статусной модели мнемоник (У-788).
 *
 * Серверная истина живёт в workers/api/src/lib/mnemonic-review.ts — этот файл
 * повторяет только то, что нужно панели очереди (роли проверяющего, статусы,
 * подписи), и совпадает с ним по набору значений. Проверка совпадения — в
 * __tests__/mnemonic-queue.test.tsx.
 */

export type MnemonicStatus = "draft" | "pending" | "approved" | "rejected";

/** Роли, чьё решение делает ИИ-мнемонику контентом платформы. */
export const MNEMONIC_REVIEWER_ROLES: readonly string[] = ["teacher", "admin"];

export type MnemonicReviewInput = {
  status: MnemonicStatus | string;
  reviewedBy?: string | null;
  role?: string | null;
};

/** Можно ли публиковать: только approved + проверяющий teacher/admin. */
export function canPublishMnemonic({ status, reviewedBy, role }: MnemonicReviewInput): boolean {
  if (String(status || "") !== "approved") return false;
  if (!String(reviewedBy ?? "").trim()) return false;
  return MNEMONIC_REVIEWER_ROLES.includes(String(role ?? "").trim().toLowerCase());
}

/** Короткий текст статуса для интерфейса очереди. */
export function mnemonicStatusLabel(status: MnemonicStatus | string): string {
  switch (String(status || "")) {
    case "draft":
      return "Черновик";
    case "pending":
      return "На проверке";
    case "approved":
      return "Одобрено";
    case "rejected":
      return "Отклонено";
    default:
      return "Неизвестный статус";
  }
}
