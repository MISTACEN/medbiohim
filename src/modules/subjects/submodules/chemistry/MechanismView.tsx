"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Mechanism } from "@/lib/chemistry/mechanism";
import { energyProfile, mechanismCatalog } from "@/lib/chemistry/mechanism";
import { MechanismFigure } from "./MechanismFigure";
import { EffectChips } from "@/components/chemistry/EffectChips";
import { RichChemText } from "@/components/chemistry/RichChemText";
import { explainEffect } from "@/lib/chemistry/effects";

type Props = {
  mechanism?: Mechanism;
  mechanisms?: Mechanism[];
  className?: string;
};

const KIND_LABEL: Record<string, string> = {
  substitution: "замещение",
  elimination: "элиминирование",
  addition: "присоединение",
  aromatic: "ароматическое",
};

/** Просмотр механизма: шаги, стрелки электронов, энергопрофиль. */
export function MechanismView({ mechanism, mechanisms, className }: Props) {
  const catalog = mechanisms ?? mechanismCatalog;
  const [mechId, setMechId] = useState(mechanism?.id ?? catalog[0].id);
  const active = useMemo(
    () => catalog.find((m) => m.id === mechId) ?? mechanism ?? catalog[0],
    [catalog, mechId, mechanism],
  );
  const [stepIdx, setStepIdx] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [showArrows, setShowArrows] = useState(true);

  const stepCount = active.steps.length;
  const step = active.steps[Math.min(stepIdx, stepCount - 1)];

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [active.id]);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setStepIdx((i) => {
        if (i >= stepCount - 1) {
          setPlaying(false);
          return i;
        }
        return i + 1;
      });
    }, 1600);
    return () => window.clearInterval(timer);
  }, [playing, stepCount]);

  const go = useCallback(
    (delta: number) => {
      setPlaying(false);
      setStepIdx((i) => Math.max(0, Math.min(stepCount - 1, i + delta)));
    },
    [stepCount],
  );

  const breaking = step.bonds.filter((b) => b.status === "breaking");
  const forming = step.bonds.filter((b) => b.status === "forming");
  const energy = active.energy ? energyProfile(active.energy, 360, 130) : null;

  return (
    <div className={className}>
      <div className="mb-3 flex flex-wrap gap-2">
        {catalog.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => setMechId(m.id)}
            className={
              "rounded-lg border px-3 py-1.5 text-sm transition " +
              (m.id === active.id
                ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-white"
                : "border-[var(--border)] text-[var(--foreground)] hover:border-[var(--accent)]")
            }
          >
            {m.name}
          </button>
        ))}
      </div>

      <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="text-lg font-semibold">{active.name}</h3>
        <span className="font-mono text-sm text-[var(--muted-foreground)]">
          {active.reactionSummary}
        </span>
        {active.kind && (
          <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs text-[var(--muted-foreground)]">
            {KIND_LABEL[active.kind] ?? active.kind}
          </span>
        )}
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_260px]">
        <div>
          <div className="mb-3 flex flex-wrap items-center gap-2">
            {active.steps.map((s, i) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setStepIdx(i);
                }}
                className={
                  "rounded-lg border px-3 py-1.5 text-sm " +
                  (i === stepIdx
                    ? "border-[var(--accent)] font-semibold"
                    : "border-[var(--border)] text-[var(--muted-foreground)]")
                }
              >
                {i + 1}. {s.title}
              </button>
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--card)] p-2">
            <MechanismFigure step={step} showArrows={showArrows} />
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => go(-1)}
              disabled={stepIdx === 0}
              className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40"
              aria-label="Предыдущий шаг"
            >
              ←
            </button>
            <button
              type="button"
              onClick={() => go(1)}
              disabled={stepIdx >= stepCount - 1}
              className="rounded-md border border-[var(--border)] px-2 py-1 disabled:opacity-40"
              aria-label="Следующий шаг"
            >
              →
            </button>
            <button
              type="button"
              onClick={() => {
                if (playing) setPlaying(false);
                else {
                  setStepIdx(0);
                  setPlaying(true);
                }
              }}
              className="rounded-md border border-[var(--border)] px-2 py-1"
            >
              {playing ? "пауза" : "проиграть по шагам"}
            </button>
            <label className="ml-auto flex items-center gap-1.5 text-[var(--muted-foreground)]">
              <input
                type="checkbox"
                checked={showArrows}
                onChange={(e) => setShowArrows(e.target.checked)}
              />
              стрелки e⁻
            </label>
          </div>
        </div>

        <aside className="space-y-3 text-sm">
          {step.description && (
            <p className="text-[var(--muted-foreground)]">
              <RichChemText text={step.description} />
            </p>
          )}
          {step.note && (
            <p className="rounded-lg border border-dashed border-[var(--border)] px-3 py-2 text-xs">
              <RichChemText text={step.note} />
            </p>
          )}
          {(step.effects ?? []).length > 0 && (
            <div className="space-y-1.5">
              <p className="text-xs font-semibold">Электронные эффекты</p>
              <EffectChips effects={step.effects ?? []} />
              <ul className="space-y-1 text-xs text-[var(--muted-foreground)]">
                {(step.effects ?? []).map((ref, i) => {
                  const text = explainEffect(ref.key);
                  return text ? (
                    <li key={`${ref.key}-${i}`}>
                      {text}
                      {ref.note ? ` ${ref.note}.` : ""}
                    </li>
                  ) : null;
                })}
              </ul>
            </div>
          )}
          <div className="space-y-1 text-xs">
            {breaking.length > 0 && (
              <p>
                <span className="font-semibold text-[var(--status-critical-fg)]">
                  Рвётся:
                </span>{" "}
                {breaking.map((b) => `${b.from}–${b.to}`).join(", ")}
              </p>
            )}
            {forming.length > 0 && (
              <p>
                <span className="font-semibold text-[var(--status-ok-fg)]">
                  Образуется:
                </span>{" "}
                {forming.map((b) => `${b.from}–${b.to}`).join(", ")}
              </p>
            )}
          </div>
          {energy && (
            <figure>
              <figcaption className="mb-1 text-xs font-semibold">
                Энергетический профиль
              </figcaption>
              <svg viewBox="0 0 360 130" className="w-full" role="img" aria-label="Энергетический профиль реакции">
                <path
                  d={energy.d}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={2}
                  strokeLinecap="round"
                />
                {energy.points.map((p) => (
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
          )}
        </aside>
      </div>

      <p className="mt-3 text-xs text-[var(--muted-foreground)]">
        Красные стрелки — движение электронных пар: от неподелённой пары или связи к атому либо
        новой связи. Пунктирная красная связь рвётся, зелёная — образуется. {active.provenance?.note ?? ""}
      </p>
    </div>
  );
}
