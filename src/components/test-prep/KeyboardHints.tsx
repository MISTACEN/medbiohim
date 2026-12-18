"use client";

/**
 * Подсказка по клавиатуре внизу экрана прохождения.
 *
 * Не липкая и не перекрывает кнопки: живёт в потоке под карточкой вопроса,
 * поэтому липкий ряд CTA (B-019) остаётся кликабельным. В экзамене разбора
 * нет — `R` из подсказки убирается, чтобы не обещать недоступное действие;
 * `S` (пропустить) живёт по тому же правилу: только в тренировке.
 */
export function KeyboardHints({ explanation = false }: { explanation?: boolean }) {
  return (
    <p
      data-testid="hotkey-hints"
      className="px-1 pb-1 text-center text-[11px] font-medium leading-relaxed text-[var(--muted)]"
    >
      <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 py-0.5 font-mono text-[10px]">1–5</kbd>
      {" выбор · "}
      <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 py-0.5 font-mono text-[10px]">Enter</kbd>
      {" дальше"}
      {explanation ? (
        <>
          {" · "}
          <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 py-0.5 font-mono text-[10px]">S</kbd>
          {" пропустить · "}
          <kbd className="rounded border border-[var(--border)] bg-[var(--card)] px-1 py-0.5 font-mono text-[10px]">R</kbd>
          {" разбор"}
        </>
      ) : null}
    </p>
  );
}
