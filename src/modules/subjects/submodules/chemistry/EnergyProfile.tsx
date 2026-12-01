"use client";

import { energyProfile } from "@/lib/chemistry/mechanism";

type Props = {
  energy: { label: string; energy: number; stepId?: string }[];
  width?: number;
  height?: number;
  /** Подпись справа от заголовка: «один горб», «два горба и интермедиат». */
  note?: string;
  className?: string;
};

/** Энергопрофиль механизма. Один и тот же рисунок в просмотре, сравнении и печати. */
export function EnergyProfile({ energy, width = 360, height = 130, note, className }: Props) {
  const geometry = energyProfile(energy, width, height);
  return (
    <figure className={className}>
      <figcaption className="mb-1 text-xs font-semibold">
        <span>Энергетический профиль</span>
        {note ? (
          <span className="font-normal text-[var(--muted-foreground)]"> · {note}</span>
        ) : null}
      </figcaption>
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full"
        role="img"
        aria-label={note ? `Энергетический профиль реакции: ${note}` : "Энергетический профиль реакции"}
      >
        <path d={geometry.d} fill="none" stroke="var(--accent)" strokeWidth={2} strokeLinecap="round" />
        {geometry.points.map((p) => (
          <g key={p.label}>
            <circle cx={p.x} cy={p.y} r={3.5} fill="var(--accent)" />
            <text
              x={p.x}
              y={p.y - 8}
              textAnchor="middle"
              fontSize={9}
              fill="var(--muted-foreground)"
            >
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </figure>
  );
}
