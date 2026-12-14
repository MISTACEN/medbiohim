/** B-214: переход к странице банка вопросов по номеру (Enter в поле).
 *  Вынесен из `SubjectQuestionBank`, чтобы тот остался в архитектурном лимите. */
export function PageJump({
  pages,
  current,
  onGo,
  disabled,
}: {
  pages: number;
  current: number;
  onGo: (page: number) => void;
  disabled?: boolean;
}) {
  if (pages <= 1) return null;
  return (
    <label className="inline-flex items-center gap-1 text-xs text-[var(--muted)]">
      страница
      <input
        key={current}
        type="number"
        min={1}
        max={pages}
        defaultValue={current + 1}
        disabled={disabled}
        aria-label="Номер страницы"
        className="w-14 rounded-xl border border-[var(--border)] px-2 py-1 text-center text-xs text-[var(--muted)]"
        onKeyDown={(event) => {
          if (event.key !== "Enter") return;
          const next = Number((event.target as HTMLInputElement).value);
          if (!Number.isFinite(next)) return;
          onGo(Math.min(pages, Math.max(1, Math.round(next))) - 1);
        }}
      />
      из {pages}
    </label>
  );
}
