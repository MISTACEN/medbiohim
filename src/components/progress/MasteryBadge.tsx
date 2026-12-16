"use client";

/**
 * Бейдж надёжности освоенности темы (У-806).
 *
 * Стоит рядом с процентом темы и честно говорит, можно ли ему верить:
 * «низкая» — данных мало или они устарели, процент не доказательство.
 * Только токены темы (var(--…)), без сырых цветов — дизайн-контракт.
 */
import { assessMastery, type MasteryInput } from "@/lib/mastery-confidence";

const TONE: Record<string, { fg: string; bg: string; border: string; label: string }> = {
  low: { fg: "var(--status-critical-fg)", bg: "var(--status-critical-bg)", border: "var(--status-critical-border)", label: "низкая" },
  medium: { fg: "var(--status-warn-fg)", bg: "var(--status-warn-bg)", border: "var(--status-warn-border)", label: "средняя" },
  high: { fg: "var(--status-ok-fg)", bg: "var(--status-ok-bg)", border: "var(--status-ok-border)", label: "высокая" },
};

export function MasteryBadge({
  input,
  percent,
}: {
  input: MasteryInput;
  /** Процент темы рядом с которым стоит бейдж (для aria-подписи). */
  percent?: number | null;
}) {
  const assessment = assessMastery(input);
  const tone = TONE[assessment.level] ?? TONE.low;
  const aria = `Надёжность оценки освоения: ${tone.label}. ${assessment.note}${percent != null ? `, освоенность ${Math.round(percent)}%` : ""}`;
  return (
    <span
      data-testid="mastery-badge"
      title={assessment.note}
      aria-label={aria}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold"
      style={{ color: tone.fg, background: tone.bg, borderColor: tone.border }}
    >
      надёжность: {tone.label}
    </span>
  );
}
