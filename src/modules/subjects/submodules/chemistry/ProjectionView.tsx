"use client";

import { useMemo, useState } from "react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import type { ProjectionKind } from "@/lib/chemistry/projections";
import { renderProjection } from "@/lib/chemistry/projections";

type Props = {
  molecule: ChemicalMolecule;
  kind: ProjectionKind;
  className?: string;
};

/**
 * Вкладка «Проекции». Держит состояние переключателей (угол поворота Newman/sawhorse,
 * флип кресла, α/β-аномер, D/L-ряд), потому что проекция — это не картинка, а
 * выбранная конформация/аномер. Вкладки представлений рисует StructurePanels.
 */
export function ProjectionView({ molecule, kind, className }: Props) {
  const [angle, setAngle] = useState(60);
  const [flipped, setFlipped] = useState(false);
  const [anomer, setAnomer] = useState<"alpha" | "beta">("alpha");
  const [series, setSeries] = useState<"D" | "L">("D");

  const result = useMemo(
    () =>
      renderProjection(kind, {
        name: molecule.name,
        smiles: molecule.isomericSmiles || molecule.canonicalSmiles,
        formula: molecule.formula,
        newman: kind === "newman" ? { angle } : undefined,
        sawhorse: kind === "sawhorse" ? { angle } : undefined,
        chair: kind === "chair" ? { flipped } : undefined,
        haworth: kind === "haworth" ? { anomer } : undefined,
        fischer: kind === "fischer" ? { series } : undefined,
      }),
    [kind, molecule, angle, flipped, anomer, series],
  );

  const rotate = kind === "newman" || kind === "sawhorse";
  const conformation = angle % 120 === 0 ? "заслонённая" : "заторможённая";

  return (
    <figure className={className}>
      {result.applicable !== false && (
        <div className="mb-2 flex flex-wrap items-center gap-2 text-xs">
          {rotate && (
            <button
              type="button"
              onClick={() => setAngle((value) => (value + 60) % 360)}
              aria-pressed={false}
              className="rounded-lg border px-2.5 py-1 font-medium hover:border-[var(--accent)]"
            >
              Повернуть на 60° · {angle}° ({conformation})
            </button>
          )}
          {kind === "chair" && (
            <button
              type="button"
              onClick={() => setFlipped((value) => !value)}
              aria-pressed={flipped}
              className={
                "rounded-lg border px-2.5 py-1 font-medium hover:border-[var(--accent)]" +
                (flipped ? " border-[var(--accent)] font-semibold" : "")
              }
            >
              {flipped ? "Флип: ax ↔ eq ✓" : "Флип кольца (ax ↔ eq)"}
            </button>
          )}
          {kind === "haworth" && (
            <div role="group" aria-label="Аномер" className="flex gap-1">
              {(["alpha", "beta"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setAnomer(value)}
                  aria-pressed={anomer === value}
                  className={
                    "rounded-lg border px-2.5 py-1 font-medium hover:border-[var(--accent)]" +
                    (anomer === value ? " border-[var(--accent)] font-semibold" : "")
                  }
                >
                  {value === "alpha" ? "α-аномер" : "β-аномер"}
                </button>
              ))}
            </div>
          )}
          {kind === "fischer" && (
            <div role="group" aria-label="Ряд" className="flex gap-1">
              {(["D", "L"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSeries(value)}
                  aria-pressed={series === value}
                  className={
                    "rounded-lg border px-2.5 py-1 font-medium hover:border-[var(--accent)]" +
                    (series === value ? " border-[var(--accent)] font-semibold" : "")
                  }
                >
                  {value}-ряд
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      <div
        className="flex min-h-72 items-center justify-center overflow-auto rounded-xl border bg-white p-3"
        dangerouslySetInnerHTML={{ __html: result.svg }}
      />
      <figcaption className="mt-3 space-y-1 text-xs opacity-80">
        <p>
          <strong>Проекция:</strong> {kind}
          {" · "}
          <strong>Точность:</strong> {result.fidelity}
        </p>
        {result.note && <p>{result.note}</p>}
        <p className="opacity-60">
          Источник: MedBioHim projection renderer (educational). Не raster PubChem.
        </p>
      </figcaption>
    </figure>
  );
}
