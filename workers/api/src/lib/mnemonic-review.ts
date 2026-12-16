/**
 * У-788: мнемоники от ИИ попадают в контент только после проверки
 * преподавателем. Модуль — чистая статусная модель без I/O: её вызывают и
 * будущий роут очереди мнемоник, и клиентская панель, поэтому никакой
 * Supabase/Hono здесь нет.
 *
 * Жизненный цикл предложения:
 *
 *   draft ──submit──▶ pending ──approve──▶ approved (публикуется)
 *                        │
 *                        └──reject───▶ rejected ──revise──▶ draft
 *
 * Публиковать (считать контентом платформы) можно только approved-запись,
 * у которой стоит проверяющий с ролью teacher/admin. Студент-администратор
 * очереди (модератор) видеть очередь может, но публикацию не подтверждает.
 */

export type MnemonicStatus = "draft" | "pending" | "approved" | "rejected";
export type MnemonicAction = "submit" | "approve" | "reject" | "revise";

export const MNEMONIC_STATUSES: readonly MnemonicStatus[] = ["draft", "pending", "approved", "rejected"];

/** Роли, чьё решение делает ИИ-мнемонику контентом платформы. */
export const MNEMONIC_REVIEWER_ROLES: readonly string[] = ["teacher", "admin"];

const MNEMONIC_TRANSITIONS: Record<MnemonicStatus, Partial<Record<MnemonicAction, MnemonicStatus>>> = {
  draft: { submit: "pending" },
  pending: { approve: "approved", reject: "rejected", revise: "draft" },
  approved: {},
  rejected: { revise: "draft" },
};

export type MnemonicReviewInput = {
  status: MnemonicStatus | string;
  /** Кто подтвердил публикацию (id проверяющего). Пустой — публикации нет. */
  reviewedBy?: string | null;
  /** Роль проверяющего: публикация возможна только за teacher/admin. */
  role?: string | null;
};

/**
 * Можно ли публиковать мнемонику в контент: только approved + живой проверяющий
 * с ролью teacher/admin. Любой другой набор — ложь (в том числе approved без
 * проверяющего или с ролью student/moderator).
 */
export function canPublishMnemonic({ status, reviewedBy, role }: MnemonicReviewInput): boolean {
  if (String(status || "") !== "approved") return false;
  if (!String(reviewedBy ?? "").trim()) return false;
  return MNEMONIC_REVIEWER_ROLES.includes(String(role ?? "").trim().toLowerCase());
}

/**
 * Следующий статус по действию модерации. Недопустимый переход — бросок:
 * вызывающий код обязан превратить его в 422, а не молча оставить запись
 * в старом состоянии.
 */
export function nextMnemonicStatus(current: MnemonicStatus | string, action: MnemonicAction | string): MnemonicStatus {
  const from = String(current || "") as MnemonicStatus;
  const transitions = MNEMONIC_TRANSITIONS[from];
  const next = transitions?.[String(action || "") as MnemonicAction];
  if (!next) {
    throw new Error(`Недопустимый переход мнемоники: ${current || "?"} + ${action || "?"}`);
  }
  return next;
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
