"use client";

import { useMemo, useState } from "react";
import type { Mechanism, MechanismStep } from "@/lib/chemistry/mechanism";
import {
  bondDelta,
  compareCaption,
  energyShapeNote,
  pairMechanismSteps,
} from "@/lib/chemistry/mechanism";
import { MechanismFigure } from "./MechanismFigure";
import { EnergyProfile } from "./EnergyProfile";
import motion from "./MechanismMotion.module.css";

type Side = {
  mechanism: Mechanism;
  step: MechanismStep | null;
  prev: MechanismStep | null;
};

function ChangedBonds({ prev, step }: { prev: MechanismStep | null; step: MechanismStep }) {
  const delta = bondDelta(prev, step);
  const parts = [
    ...delta.breaking.map((b) => `${b} рвётся`),
    ...delta.forming.map((b) => `${b} образуется`),
    ...delta.vanished.map((b) => `${b} исчезла`),
    ...delta.appeared.map((b) => `${b} новая`),
  ];
  if (parts.length === 0) return null;
  return (
    <p className="text-xs text-[var(--muted-foreground)]">изменилось: {parts.join(", ")}</p>
  );
}

/**
 * SN1 и SN2 бок о бок: общие кнопки шагов, две схемы и два энергопрофиля.
 * Вынесено из MechanismView, чтобы просмотр одного механизма оставался
 * читаемым и не превышал лимит размера компонента.
 */
export function MechanismCompare({
  left,
  right,
  className,
}: {
  left: Mechanism;
  right: Mechanism;
  className?: string;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const pairs = useMemo(() => pairMechanismSteps(left, right), [left, right]);
  const active = pairs[Math.min(stepIdx, pairs.length - 1)];

  const sides: Side[] = [
    {
      mechanism: left,
      step: active.left,
      prev: stepIdx > 0 ? (left.steps[stepIdx - 1] ?? null) : null,
    },
    {
      mechanism: right,
      step: active.right,
      prev: stepIdx > 0 ? (right.steps[stepIdx - 1] ?? null) : null,
    },
  ];

  return (
    <div className={className}>
      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Шаги сравнения">
        {pairs.map((pair) => (
          <button
            key={pair.index}
            type="button"
            aria-pressed={pair.index === stepIdx}
            onClick={() => setStepIdx(pair.index)}
            className={
              "rounded-lg border px-3 py-1.5 text-sm " +
              (pair.index === stepIdx
                ? "border-[var(--accent)] font-semibold"
                : "border-[var(--border)] text-[var(--muted-foreground)]")
            }
          >
            {pair.label}
          </button>
        ))}
        <span className="ml-auto text-xs text-[var(--muted-foreground)]">
          шаг {active.number} из {pairs.length}
        </span>
      </div>

      <div className="grid gap-4 md:grid-cols-2">
        {sides.map(({ mechanism, step, prev }) => (
          <section
            key={mechanism.id}
            className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3"
            aria-label={mechanism.name}
          >
            <h4 className="text-sm font-semibold">{mechanism.name}</h4>
            <p className="mt-0.5 font-mono text-xs text-[var(--muted-foreground)]">
              {mechanism.reactionSummary}
            </p>

            <div className="mt-2 overflow-hidden rounded-lg border border-[var(--border)] p-1">
              {step ? (
                <div key={`${mechanism.id}-${step.id}`} className={motion.swap}>
                  <MechanismFigure step={step} />
                </div>
              ) : (
                <p className="px-2 py-10 text-center text-xs text-[var(--muted-foreground)]">
                  на этом шаге цепочка уже закончилась
                </p>
              )}
            </div>

            <p className="mt-2 text-xs font-semibold">{compareCaption(mechanism)}</p>
            {step && <p className="text-xs text-[var(--muted-foreground)]">{step.title}</p>}
            {step && <ChangedBonds prev={prev} step={step} />}
          </section>
        ))}
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        {sides.map(({ mechanism }) => (
          <section
            key={`${mechanism.id}-energy`}
            className="rounded-xl border border-[var(--border)] p-3"
          >
            {mechanism.energy && mechanism.energy.length > 1 ? (
              <EnergyProfile energy={mechanism.energy} note={energyShapeNote(mechanism)} />
            ) : (
              <p className="text-xs text-[var(--muted-foreground)]">профиль не задан</p>
            )}
          </section>
        ))}
      </div>

      <p className="mt-2 text-xs text-[var(--muted-foreground)]">
        Разница видна на профилях: у SN2 один горб — атака нуклеофила и уход уходящей группы
        синхронны; у SN1 два горба и «яма» карбокатиона между ними. Стрелки на обеих схемах
        двигайте общими кнопками шагов.
      </p>
    </div>
  );
}
