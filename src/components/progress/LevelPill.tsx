"use client";

/**
 * У-800: бейдж уровня освоения вопроса. Презентационный, без запросов —
 * считает уровень из уже имеющейся статистики (`levelFromStats`).
 */
import { useMemo } from "react";
import { GraduationCap } from "lucide-react";

import {
  MASTERY_LEVEL_LABELS,
  levelFromStats,
  type MasteryStats,
} from "@/lib/mastery-levels";

export type LevelPillProps = {
  stats: MasteryStats;
  className?: string;
};

export function LevelPill({ stats, className }: LevelPillProps) {
  const progress = useMemo(() => levelFromStats(stats), [stats]);
  return (
    <span
      data-testid="level-pill"
      title={progress.reason}
      className={`inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-semibold text-[var(--text)] ${className ?? ""}`}
    >
      <GraduationCap className="h-3.5 w-3.5 text-[var(--primary)]" />
      Уровень: {MASTERY_LEVEL_LABELS[progress.level]}
      {progress.next && progress.ready ? <span className="text-[var(--muted)]">→ {MASTERY_LEVEL_LABELS[progress.next]}</span> : null}
    </span>
  );
}
