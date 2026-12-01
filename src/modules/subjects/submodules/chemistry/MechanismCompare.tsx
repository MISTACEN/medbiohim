"use client";

import { useEffect, useMemo, useState } from "react";
import type { Mechanism, MechanismStep } from "@/lib/chemistry/mechanism";
import {
  bondDelta,
  compareCaption,
  energyShapeNote,
  pairMechanismSteps,
  shortMechanismName,
  stepPairDiff,
} from "@/lib/chemistry/mechanism";
import { MechanismFigure } from "./MechanismFigure";
import { EnergyProfile } from "./EnergyProfile";
import motion from "./MechanismMotion.module.css";

type Side = {
  key: "left" | "right";
  mechanism: Mechanism;
  step: MechanismStep | null;
  prev: MechanismStep | null;
  onlyHere: string[];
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

function PairPicker({
  catalog,
  left,
  right,
  onPairChange,
}: {
  catalog: Mechanism[];
  left: Mechanism;
  right: Mechanism;
  onPairChange: (leftId: string, rightId: string) => void;
}) {
  const selectClass =
    "rounded-md border border-[var(--border)] bg-[var(--card)] px-2 py-1 text-xs text-[var(--foreground)]";
  return (
    <div className="mb-3 flex flex-wrap items-center gap-3 text-xs">
      <label className="flex items-center gap-1.5">
        <span className="text-[var(--muted-foreground)]">первый:</span>
        <select
          aria-label="Первый механизм"
          className={selectClass}
          value={left.id}
          onChange={(event) => onPairChange(event.target.value, right.id)}
        >
          {catalog.map((m) => (
            <option key={m.id} value={m.id}>
              {shortMechanismName(m)}
            </option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1.5">
        <span className="text-[var(--muted-foreground)]">второй:</span>
        <select
          aria-label="Второй механизм"
          className={selectClass}
          value={right.id}
          onChange={(event) => onPairChange(left.id, event.target.value)}
        >
          {catalog.map((m) => (
            <option key={m.id} value={m.id}>
              {shortMechanismName(m)}
            </option>
          ))}
        </select>
      </label>
      <span className="text-[var(--muted-foreground)]">
        шагов: {left.steps.length} и {right.steps.length}
      </span>
    </div>
  );
}

/**
 * Два механизма бок о бок: общие кнопки шагов, две схемы и два энергопрофиля.
 * Пара приходит извне (MechanismView хранит выбор), поэтому сравнивать можно
 * любые механизмы каталога, а не только SN1/SN2.
 */
export function MechanismCompare({
  left,
  right,
  catalog,
  onPairChange,
  className,
}: {
  left: Mechanism;
  right: Mechanism;
  catalog?: Mechanism[];
  onPairChange?: (leftId: string, rightId: string) => void;
  className?: string;
}) {
  const [stepIdx, setStepIdx] = useState(0);
  const pairs = useMemo(() => pairMechanismSteps(left, right), [left, right]);
  const active = pairs[Math.min(stepIdx, pairs.length - 1)];
  const diff = stepPairDiff(active.left, active.right);

  useEffect(() => {
    setStepIdx(0);
  }, [left.id, right.id]);

  const sides: Side[] = [
    {
      key: "left",
      mechanism: left,
      step: active.left,
      prev: stepIdx > 0 ? (left.steps[stepIdx - 1] ?? null) : null,
      onlyHere: diff.leftOnly,
    },
    {
      key: "right",
      mechanism: right,
      step: active.right,
      prev: stepIdx > 0 ? (right.steps[stepIdx - 1] ?? null) : null,
      onlyHere: diff.rightOnly,
    },
  ];

  return (
    <div className={className}>
      {catalog && onPairChange && (
        <PairPicker
          catalog={catalog}
          left={left}
          right={right}
          onPairChange={onPairChange}
        />
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2" role="group" aria-label="Шаги сравнения">
        {pairs.map((pair) => (
          <button
            key={pair.index}
            type="button"
            aria-pressed={pair.index === stepIdx}
            onClick={() => setStepIdx(pair.index)}
            title={
              pair.left && pair.right
                ? pair.left.title
                : !pair.left
                  ? `у ${shortMechanismName(left)} этого шага нет`
                  : `у ${shortMechanismName(right)} этого шага нет`
            }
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
        {sides.map(({ key, mechanism, step, prev, onlyHere }) => (
          <section
            key={`${key}-${mechanism.id}`}
            data-compare-side={key}
            data-mechanism-id={mechanism.id}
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
            {onlyHere.length > 0 && (
              <p className="text-xs text-[var(--status-warn-fg)]">
                отличие: {onlyHere.join(", ")}
              </p>
            )}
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
        {shortMechanismName(left)}: {energyShapeNote(left) || "профиль не задан"} ·{" "}
        {shortMechanismName(right)}: {energyShapeNote(right) || "профиль не задан"}. Общие кнопки
        шагов двигают обе схемы; под каждой схемой — что изменилось по сравнению с её предыдущим
        шагом, а красная строка «отличие» показывает то, чего на этой стороне нет.
      </p>
    </div>
  );
}
