"use client";

import { useId } from "react";
import type { ElectronArrow, MechanismStep } from "@/lib/chemistry/mechanism";
import { ATOM_RADIUS, arrowGeometry, bondStyle } from "@/lib/chemistry/mechanism";
import { effectByKey, effectRole } from "@/lib/chemistry/effects";
import { usePrefersReducedMotion } from "@/hooks/usePrefersReducedMotion";
import motion from "./MechanismMotion.module.css";

type Props = {
  step: MechanismStep;
  width?: number;
  height?: number;
  showArrows?: boolean;
  /** Печать и prefers-reduced-motion: без SMIL-прорисовки и пульсации. */
  animate?: boolean;
};

/** Шаг механизма как настоящий SVG: стрелки считаются от атомов и связей. */
export function MechanismFigure({
  step,
  width = 480,
  height = 300,
  showArrows = true,
  animate = true,
}: Props) {
  const uid = useId().replace(/[:]/g, "");
  const full = `arrow-full-${uid}`;
  const half = `arrow-half-${uid}`;
  const reducedMotion = usePrefersReducedMotion();
  const canAnimate = animate && !reducedMotion;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-auto w-full"
      role="img"
      aria-label={`${step.title}. ${step.description ?? ""}`}
      data-step-id={step.id}
    >
      <defs>
        <marker id={full} markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,6 Z" fill="var(--status-critical-fg)" />
        </marker>
        <marker id={half} markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto">
          <path d="M0,0 L8,3 L0,3 Z" fill="var(--status-critical-fg)" />
        </marker>
      </defs>

      {step.bonds.map((bond) => {
        const a = step.atoms.find((t) => t.id === bond.from);
        const b = step.atoms.find((t) => t.id === bond.to);
        if (!a || !b) return null;
        const st = bondStyle(bond.status);
        const offsets = bond.order === 3 ? [-5, 0, 5] : bond.order === 2 ? [-4, 4] : [0];
        const changed = bond.status === "breaking" || bond.status === "forming";
        return (
          <g
            key={bond.id}
            className={changed && canAnimate ? motion.bondPulse : undefined}
            data-bond-status={bond.status ?? "unchanged"}
          >
            {offsets.map((off) => (
              <line
                key={off}
                x1={a.x}
                y1={a.y + off}
                x2={b.x}
                y2={b.y + off}
                stroke={st.stroke}
                strokeWidth={st.width}
                strokeLinecap="round"
                strokeDasharray={st.dash}
              />
            ))}
          </g>
        );
      })}

      {showArrows &&
        step.arrows.map((arrow: ElectronArrow) => {
          const geo = arrowGeometry(arrow.from, arrow.to, step, arrow.curvature ?? 0.35);
          if (!geo) return null;
          return (
            <g key={arrow.id}>
              <path
                d={geo.d}
                fill="none"
                stroke="var(--status-critical-fg)"
                strokeWidth={2}
                strokeLinecap="round"
                pathLength={1}
                strokeDasharray={1}
                strokeDashoffset={canAnimate ? 1 : 0}
                markerEnd={arrow.type === "single-electron" ? `url(#${half})` : `url(#${full})`}
              >
                {canAnimate && (
                  <animate
                    attributeName="stroke-dashoffset"
                    from="1"
                    to="0"
                    dur="0.45s"
                    fill="freeze"
                  />
                )}
              </path>
              {arrow.label && (
                <text
                  x={geo.labelAt.x}
                  y={geo.labelAt.y}
                  textAnchor="middle"
                  fontSize={11}
                  fill="var(--status-critical-fg)"
                >
                  {arrow.label}
                </text>
              )}
            </g>
          );
        })}

      {(step.effects ?? []).map((ref, i) => {
        const atom = step.atoms.find((a) => a.id === ref.atomId);
        if (!atom) return null;
        const effect = effectByKey(ref.key);
        const tone =
          effect && effectRole(effect) === "acceptor"
            ? "var(--status-critical-fg)"
            : effect && effectRole(effect) === "donor"
              ? "var(--status-ok-fg)"
              : "var(--status-warn-fg)";
        return (
          <circle
            key={`${ref.key}-${i}`}
            cx={atom.x}
            cy={atom.y}
            r={ATOM_RADIUS + 7}
            fill="none"
            stroke={tone}
            strokeWidth={1.3}
            strokeDasharray="3 3"
            opacity={0.9}
          />
        );
      })}

      {step.atoms.map((atom) => (
        <g key={atom.id}>
          <circle
            cx={atom.x}
            cy={atom.y}
            r={ATOM_RADIUS}
            fill="var(--card)"
            stroke="var(--foreground)"
            strokeWidth={1.5}
          />
          <text
            x={atom.x}
            y={atom.y + 5}
            textAnchor="middle"
            fontSize={13}
            fontWeight={600}
            fill="var(--foreground)"
          >
            {atom.label}
          </text>
          {atom.charge && (
            <text
              x={atom.x + 13}
              y={atom.y - 9}
              fontSize={11}
              fontWeight={700}
              fill="var(--status-critical-fg)"
            >
              {atom.charge}
            </text>
          )}
          {Array.from({ length: atom.lonePairs ?? 0 }).map((_, i, arr) => {
            const angle = Math.PI / 2 + (i - (arr.length - 1) / 2) * 0.34;
            return (
              <circle
                key={i}
                cx={atom.x + Math.cos(angle) * 24}
                cy={atom.y + Math.sin(angle) * 24}
                r={2}
                fill="var(--status-critical-fg)"
              />
            );
          })}
        </g>
      ))}
    </svg>
  );
}
