"use client";

/**
 * Самопроверка развёрнутого ответа.
 *
 * Эталон на абзац нельзя сравнить с пересказом построчно: любое сравнение
 * давало ложное «не засчитано». Поэтому решение принимает студент, а система
 * честно подписывает его как самопроверку — и в интерфейсе, и в прогрессе.
 */
export type SelfAssessment = "matched" | "not_matched";

export type SelfCheckProps = {
  /** Сколько терминов эталона студент упомянул / не упомянул (подсказка). */
  matchedTerms?: string[];
  missingTerms?: string[];
  /** Уже сделанный выбор: кнопки остаются, чтобы его можно было исправить. */
  chosen?: SelfAssessment | null;
  busy?: boolean;
  onChoose: (verdict: SelfAssessment) => void;
};

export function SelfCheck({ matchedTerms, missingTerms, chosen, busy, onChoose }: SelfCheckProps) {
  const matched = Array.isArray(matchedTerms) ? matchedTerms : [];
  const missing = Array.isArray(missingTerms) ? missingTerms : [];
  const total = matched.length + missing.length;

  const buttonClass = (active: boolean) =>
    "rounded-xl border px-3 py-1.5 text-xs font-semibold disabled:opacity-50 " +
    (active
      ? "border-indigo-500 bg-[var(--primary-solid)] text-white"
      : "border-[var(--border)] bg-white text-[var(--muted)] hover:border-indigo-400");

  return (
    <div className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-white/70 p-3 text-left" data-testid="self-check">
      <div className="text-xs font-bold uppercase tracking-wide opacity-70">Самопроверка</div>
      <p className="mt-1 text-sm">
        Сверьте свой ответ с эталоном выше по смыслу и отметьте результат. Автоматически
        развёрнутый ответ не оценивается: пересказ не совпадает с эталоном дословно.
      </p>
      {total > 0 ? (
        <div className="mt-2 text-xs opacity-80" data-testid="self-check-terms">
          Ключевые термины эталона: {matched.length} из {total} есть в вашем ответе.
          {missing.length ? <> Проверьте, не забыли ли: {missing.join(", ")}.</> : null}
        </div>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="button"
          disabled={busy}
          aria-pressed={chosen === "matched"}
          className={buttonClass(chosen === "matched")}
          onClick={() => onChoose("matched")}
        >
          Совпало по смыслу
        </button>
        <button
          type="button"
          disabled={busy}
          aria-pressed={chosen === "not_matched"}
          className={buttonClass(chosen === "not_matched")}
          onClick={() => onChoose("not_matched")}
        >
          Не совпало
        </button>
      </div>
      <p className="mt-2 text-[11px] opacity-70">
        Выбор сохранится в прогрессе с пометкой «самопроверка». Это не автоматическая проверка.
      </p>
    </div>
  );
}
