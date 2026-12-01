"use client";

import type { Mechanism } from "@/lib/chemistry/mechanism";
import { energyShapeNote } from "@/lib/chemistry/mechanism";
import { RichChemText } from "@/components/chemistry/RichChemText";
import { MechanismFigure } from "./MechanismFigure";
import { EnergyProfile } from "./EnergyProfile";
import print from "./MechanismPrint.module.css";

/**
 * Печатный лист механизма: заголовок, сводка реакции, все шаги подряд и
 * энергопрофиль. Живёт в портале к <body> и виден только в @media print,
 * поэтому печатается выбранный механизм, а не вся страница модуля.
 */
export function MechanismPrintSheet({ mechanisms }: { mechanisms: Mechanism[] }) {
  return (
    <div className={print.sheet} data-mechanism-print-root="true">
      {mechanisms.map((mechanism) => (
        <section key={mechanism.id} className={print.section} data-print-mechanism={mechanism.id}>
          <h1 className={print.title}>{mechanism.name}</h1>
          <p className={print.summary}>{mechanism.reactionSummary}</p>

          <ol className={print.steps}>
            {mechanism.steps.map((step, index) => (
              <li key={step.id} className={print.step} data-print-step={step.id}>
                <h2 className={print.stepTitle}>
                  {index + 1}. {step.title}
                </h2>
                <div className={print.figure}>
                  <MechanismFigure step={step} animate={false} />
                </div>
                {step.description && (
                  <p className={print.text}>
                    <RichChemText text={step.description} />
                  </p>
                )}
                {step.note && (
                  <p className={print.text}>
                    <RichChemText text={step.note} />
                  </p>
                )}
              </li>
            ))}
          </ol>

          {mechanism.energy && mechanism.energy.length > 1 && (
            <div className={print.figure}>
              <EnergyProfile energy={mechanism.energy} note={energyShapeNote(mechanism)} />
            </div>
          )}

          {mechanism.provenance?.note && (
            <p className={print.footer}>{mechanism.provenance.note}</p>
          )}
        </section>
      ))}
    </div>
  );
}
