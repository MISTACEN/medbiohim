"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import type { Mechanism } from "@/lib/chemistry/mechanism";
import {
  defaultComparePair,
  energyShapeNote,
  mechanismCatalog,
  resolveComparePair,
} from "@/lib/chemistry/mechanism";
import { MechanismFigure } from "./MechanismFigure";
import { MechanismCompare } from "./MechanismCompare";
import { MechanismPrintSheet } from "./MechanismPrintSheet";
import { EnergyProfile } from "./EnergyProfile";
import { EffectChips } from "@/components/chemistry/EffectChips";
import { RichChemText } from "@/components/chemistry/RichChemText";
import { explainEffect } from "@/lib/chemistry/effects";
import motion from "./MechanismMotion.module.css";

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
  const [mode, setMode] = useState<"single" | "compare">("single");
  const [printing, setPrinting] = useState(false);
  const [portalHost, setPortalHost] = useState<HTMLElement | null>(null);

  /** Выбранная пара для сравнения: по умолчанию SN1 vs SN2. */
  const [compareIds, setCompareIds] = useState(() => {
    const pair = defaultComparePair(catalog);
    return pair ? { left: pair.left.id, right: pair.right.id } : { left: "", right: "" };
  });
  const comparePair = useMemo(
    () => resolveComparePair(catalog, compareIds.left, compareIds.right),
    [catalog, compareIds],
  );
  const comparing = mode === "compare" && comparePair !== null;

  const stepCount = active.steps.length;
  const step = active.steps[Math.min(stepIdx, stepCount - 1)];

  useEffect(() => {
    setStepIdx(0);
    setPlaying(false);
  }, [active.id]);

  useEffect(() => {
    setPortalHost(document.body);
  }, []);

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

  /**
   * Печать: показываем печатный лист в портале, помечаем <html> областью печати
   * (`data-print-scope`) — CSS-модуль по этому атрибуту скрывает остальную
   * страницу, — и только потом зовём window.print().
   */
  useEffect(() => {
    if (!printing) return;
    const root = document.documentElement;
    root.dataset.printScope = "chem-mechanism";
    const done = () => {
      delete root.dataset.printScope;
      setPrinting(false);
    };
    window.addEventListener("afterprint", done);
    let closeTimer: number | null = null;
    const timer = window.setTimeout(() => {
      if (typeof window.print === "function") window.print();
      // Safari не всегда присылает afterprint: закрываемся сами.
      closeTimer = window.setTimeout(done, 500);
    }, 80);
    return () => {
      window.clearTimeout(timer);
      if (closeTimer !== null) window.clearTimeout(closeTimer);
      window.removeEventListener("afterprint", done);
      delete root.dataset.printScope;
    };
  }, [printing]);

  const go = useCallback(
    (delta: number) => {
      setPlaying(false);
      setStepIdx((i) => Math.max(0, Math.min(stepCount - 1, i + delta)));
    },
    [stepCount],
  );

  /** На печать всегда идёт активный механизм целиком; в сравнении — ещё и пара. */
  const printTargets = useMemo(() => {
    const targets: Mechanism[] = [active];
    if (comparing && comparePair) {
      for (const item of [comparePair.left, comparePair.right]) {
        if (!targets.some((t) => t.id === item.id)) targets.push(item);
      }
    }
    return targets;
  }, [active, comparing, comparePair]);

  const breaking = step.bonds.filter((b) => b.status === "breaking");
  const forming = step.bonds.filter((b) => b.status === "forming");

  return (
    <div className={className}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        {catalog.map((m) => (
          <button
            key={m.id}
            type="button"
            onClick={() => {
              setMechId(m.id);
              setMode("single");
            }}
            className={
              "rounded-lg border px-3 py-1.5 text-sm transition " +
              (!comparing && m.id === active.id
                ? "border-[var(--accent)] bg-[var(--accent)] font-semibold text-white"
                : "border-[var(--border)] text-[var(--foreground)] hover:border-[var(--accent)]")
            }
          >
            {m.name}
          </button>
        ))}
        <div className="ml-auto flex flex-wrap gap-2">
          {comparePair && (
            <button
              type="button"
              aria-pressed={comparing}
              title="Сравнить два механизма бок о бок"
              onClick={() => setMode(comparing ? "single" : "compare")}
              className={
                "rounded-lg border px-3 py-1.5 text-sm " +
                (comparing
                  ? "border-[var(--accent)] font-semibold"
                  : "border-[var(--border)] text-[var(--muted-foreground)]")
              }
            >
              {comparing ? "← по одному" : "Сравнить"}
            </button>
          )}
          <button
            type="button"
            onClick={() => setPrinting(true)}
            title={
              comparing
                ? "Печать активного механизма и выбранной пары — все шаги и профили"
                : "Печать активного механизма: все шаги и энергопрофиль"
            }
            className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-sm text-[var(--muted-foreground)] hover:border-[var(--accent)]"
          >
            Печать
          </button>
        </div>
      </div>

      {comparing && comparePair ? (
        <MechanismCompare
          left={comparePair.left}
          right={comparePair.right}
          catalog={catalog}
          onPairChange={(leftId, rightId) => setCompareIds({ left: leftId, right: rightId })}
        />
      ) : (
        <>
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
                {/* key по шагу перезапускает CSS-переход входа и пульсацию связей. */}
                <div key={step.id} className={motion.swap}>
                  <MechanismFigure step={step} showArrows={showArrows} />
                </div>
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
              {active.energy && active.energy.length > 1 && (
                <EnergyProfile energy={active.energy} note={energyShapeNote(active)} />
              )}
            </aside>
          </div>
        </>
      )}

      <p className="mt-3 text-xs text-[var(--muted-foreground)]">
        Красные стрелки — движение электронных пар: от неподелённой пары или связи к атому либо
        новой связи. Пунктирная красная связь рвётся, зелёная — образуется.{" "}
        {active.provenance?.note ?? ""}
      </p>

      {portalHost && printing
        ? createPortal(<MechanismPrintSheet mechanisms={printTargets} />, portalHost)
        : null}
    </div>
  );
}
