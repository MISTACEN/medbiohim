"use client";

import { effectByKey, effectRole, effectSigns } from "@/lib/chemistry/effects";

const TONE: Record<string, { fg: string; bg: string; border: string }> = {
  acceptor: {
    fg: "var(--status-critical-fg)",
    bg: "var(--status-critical-bg)",
    border: "var(--status-critical-border)",
  },
  donor: { fg: "var(--status-ok-fg)", bg: "var(--status-ok-bg)", border: "var(--status-ok-border)" },
  mixed: { fg: "var(--status-warn-fg)", bg: "var(--status-warn-bg)", border: "var(--status-warn-border)" },
};

/** Заместитель с его эффектами: запись группы, знаки, объяснение в title. */
export function EffectChip({ effectKey, note }: { effectKey: string; note?: string }) {
  const entry = effectByKey(effectKey);
  if (!entry) {
    return (
      <span className="rounded border border-dashed border-[var(--border)] px-1.5 py-0.5 text-xs text-[var(--muted-foreground)]">
        {effectKey}
      </span>
    );
  }
  const tone = TONE[effectRole(entry)];
  return (
    <span
      className="inline-flex items-center gap-1 rounded border px-1.5 py-0.5 align-baseline text-xs"
      style={{ color: tone.fg, backgroundColor: tone.bg, borderColor: tone.border }}
      title={note ? `${entry.note} ${note}` : entry.note}
    >
      <span className="font-semibold">{entry.group.replace(/^[−-]/, "")}</span>
      <span className="opacity-80">{effectSigns(entry)}</span>
    </span>
  );
}

export function EffectChips({
  effects,
  className,
}: {
  effects: { key: string; note?: string }[];
  className?: string;
}) {
  if (effects.length === 0) return null;
  return (
    <span className={"inline-flex flex-wrap items-center gap-1 " + (className ?? "")}>
      {effects.map((e, i) => (
        <EffectChip key={`${e.key}-${i}`} effectKey={e.key} note={e.note} />
      ))}
    </span>
  );
}
