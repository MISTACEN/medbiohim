"use client";

/**
 * Честная плашка звонка: если место известно, но вопроса нет — говорим прямо,
 * что делать, вместо пустого экрана экзаменатора.
 */
import { useSiteFocusContext } from "./SiteFocus";

export function OralFocusNotice({ className }: { className?: string }) {
  const { focus, questions, status, callRequested } = useSiteFocusContext();
  if (!callRequested) return null;

  if (status === "ready" && focus && questions?.length) {
    const number = (focus.questionIndex ?? 0) + 1;
    const total = focus.total ?? questions.length;
    return (
      <p className={"text-xs font-semibold text-[var(--muted)] " + (className ?? "")} role="status">
        Экзаменатор: вопрос {number} из {total}
      </p>
    );
  }

  if (status === "loading" || status === "idle") {
    return (
      <p className={"text-xs text-[var(--muted)] " + (className ?? "")} role="status">
        Готовим вопросы…
      </p>
    );
  }

  return (
    <p
      className={
        "rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-sm font-semibold text-[var(--status-warn-fg)] " +
        (className ?? "")
      }
      role="status"
    >
      Откройте раздел, чтобы отвечать голосом.
    </p>
  );
}
