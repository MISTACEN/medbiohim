"use client";

/**
 * Представления одной молекулы: 2D, 3D, VSEPR, проекции, механизмы и карточка
 * вещества.
 *
 * Вынесены из `ChemistryWorkbench`, чтобы у структур был не второй рабочий стол,
 * а один и тот же набор вкладок в двух местах: раздел «Структуры» на странице
 * предмета (`StructuresArea`) и химический модуль в панели лекции
 * (`ChemistryWorkbench`). Раньше вкладки и разметка панелей были скопированы в
 * обоих компонентах, и правка одной копии оставляла вторую в старом виде.
 */
import { useState, type ReactNode } from "react";
import { Copy } from "lucide-react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import type { ProjectionKind } from "@/lib/chemistry/projections";
import { mechanismDemos } from "@/lib/chemistry/mechanism";
import { StructureView } from "./StructureView";
import { ProjectionView } from "./ProjectionView";
import { VseprView } from "./VseprView";
import { MechanismView } from "./MechanismView";
import { ConjugationView } from "@/components/chemistry/ConjugationView";

export type StructureTab = "2d" | "3d" | "vsepr" | "projection" | "mechanisms" | "conjugation" | "card";

export const STRUCTURE_TABS: Array<{ key: StructureTab; label: string; hint: string }> = [
  { key: "2d", label: "2D", hint: "Плоская структурная формула" },
  { key: "3d", label: "3D", hint: "Трёхмерная модель молекулы" },
  { key: "vsepr", label: "VSEPR", hint: "Стерическое число, геометрия и гибридизация" },
  { key: "projection", label: "Проекции", hint: "Fischer, Haworth, Newman и кресло" },
  { key: "mechanisms", label: "Механизмы", hint: "Стрелки электронных пар и энергопрофиль" },
  { key: "conjugation", label: "Сопряжение", hint: "Где перекрываются p-орбитали: подсветка π-системы и неподелённых пар" },
  { key: "card", label: "Карточка вещества", hint: "Название, формула, масса, синонимы, источник" },
];

export const PROJECTION_TABS: Array<{ key: ProjectionKind; label: string }> = [
  { key: "fischer", label: "Fischer" },
  { key: "haworth", label: "Haworth" },
  { key: "newman", label: "Newman" },
  { key: "chair", label: "Кресло" },
];

/** Что добавить к карточке поверх `ChemicalMolecule`: считает сервер. */
export type StructurePanelExtras = {
  atoms?: Record<string, number>;
  synonyms?: string[];
  iupacName?: string | null;
};

const ACTIVE = "border-[var(--accent)] bg-[var(--accent)] font-semibold text-white";
const IDLE = "border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]";

/** Полоса вкладок представлений. `role="tablist"` — навигация для скринридера. */
export function StructureTabStrip({
  value,
  onChange,
  className,
}: {
  value: StructureTab;
  onChange: (tab: StructureTab) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label="Представления структуры" className={className ?? "flex flex-wrap gap-2"}>
      {STRUCTURE_TABS.map((tab) => (
        <button
          key={tab.key}
          type="button"
          role="tab"
          aria-selected={value === tab.key}
          title={tab.hint}
          onClick={() => onChange(tab.key)}
          className={`rounded-lg border px-3 py-2 text-sm transition ${value === tab.key ? ACTIVE : IDLE}`}
        >
          {tab.label}
        </button>
      ))}
    </div>
  );
}

function ProjectionTabs({
  value,
  onChange,
}: {
  value: ProjectionKind;
  onChange: (kind: ProjectionKind) => void;
}) {
  return (
    <div role="tablist" aria-label="Проекции" className="flex flex-wrap gap-2">
      {PROJECTION_TABS.map((projection) => (
        <button
          key={projection.key}
          type="button"
          role="tab"
          aria-selected={value === projection.key}
          onClick={() => onChange(projection.key)}
          className={`rounded-lg border px-3 py-1.5 text-xs transition ${
            value === projection.key ? ACTIVE : IDLE
          }`}
        >
          {projection.label}
        </button>
      ))}
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <span className="text-[var(--muted)]">{label}: </span>
      <span className="font-semibold">{children}</span>
    </div>
  );
}

/** Короткая сводка рядом с рисунком: название, формула, масса, SMILES, источник. */
export function MoleculeFacts({ molecule }: { molecule: ChemicalMolecule }) {
  const smiles = molecule.isomericSmiles || molecule.canonicalSmiles;
  return (
    <div className="space-y-3 text-sm">
      <h2 className="text-2xl font-semibold">{molecule.name}</h2>
      {molecule.formula && <Row label="Формула">{molecule.formula}</Row>}
      {molecule.molecularWeight != null && (
        <Row label="Молекулярная масса">{molecule.molecularWeight}</Row>
      )}
      {smiles && (
        <p className="break-all text-xs">
          <span className="text-[var(--muted)]">SMILES: </span>
          <span className="font-mono">{smiles}</span>
        </p>
      )}
      <div className="space-y-1 rounded-xl border border-[var(--border)] p-4 text-xs">
        <p>
          <strong>Источник записи:</strong> {molecule.provenance.label || molecule.provenance.source}
        </p>
        {molecule.cid != null && <p>CID: {molecule.cid}</p>}
        {molecule.provenance.sourceUrl && (
          <a
            className="mt-2 inline-block font-semibold text-[var(--accent)] underline"
            href={molecule.provenance.sourceUrl}
            target="_blank"
            rel="noreferrer"
          >
            Открыть источник
          </a>
        )}
      </div>
      <p className="text-xs text-[var(--muted)]">
        Fischer и Haworth — попробуйте глюкозу. Newman и кресло — учебные шаблоны.
      </p>
    </div>
  );
}

/** Карточка вещества: всё, что известно о найденной молекуле. */
export function MoleculeCard({
  molecule,
  extras,
}: {
  molecule: ChemicalMolecule;
  extras?: StructurePanelExtras;
}) {
  const [copied, setCopied] = useState(false);
  const smiles = molecule.isomericSmiles || molecule.canonicalSmiles || "";
  const iupac = extras?.iupacName ?? undefined;
  const atoms = Object.entries(extras?.atoms ?? {});
  const synonyms = extras?.synonyms ?? [];

  async function copySmiles() {
    try {
      await navigator.clipboard.writeText(smiles);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  return (
    <div className="space-y-4 text-sm">
      <div>
        <h2 className="text-2xl font-semibold">{molecule.name}</h2>
        {iupac && iupac !== molecule.name && (
          <p className="mt-1 text-xs text-[var(--muted)]">ИЮПАК: {iupac}</p>
        )}
      </div>

      <div className="grid gap-2 rounded-xl border border-[var(--border)] p-4 sm:grid-cols-2">
        {molecule.formula && (
          <Row label="Брутто-формула">
            <span className="font-mono">{molecule.formula}</span>
          </Row>
        )}
        {molecule.molecularWeight != null && (
          <Row label="Молярная масса">
            <span className="font-mono">{molecule.molecularWeight}</span> г/моль
          </Row>
        )}
        <Row label="Источник">{molecule.provenance.label || molecule.provenance.source}</Row>
        {molecule.cid != null && <Row label="PubChem CID">{molecule.cid}</Row>}
      </div>

      {smiles && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">SMILES</div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="break-all font-mono text-xs">{smiles}</code>
            <button
              type="button"
              onClick={() => void copySmiles()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border)] px-2.5 py-1 text-xs font-semibold"
            >
              <Copy className="h-3.5 w-3.5" /> {copied ? "Скопировано" : "Копировать"}
            </button>
          </div>
        </div>
      )}

      {atoms.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Состав</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {atoms.map(([element, count]) => (
              <span
                key={element}
                className="rounded-full border border-[var(--border)] px-2 py-0.5 font-mono text-xs"
              >
                {element} × {count}
              </span>
            ))}
          </div>
        </div>
      )}

      {synonyms.length > 0 && (
        <div className="rounded-xl border border-[var(--border)] p-4">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Синонимы</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {synonyms.slice(0, 8).map((synonym) => (
              <span
                key={synonym}
                className="rounded-full border border-[var(--border)] px-2 py-0.5 text-xs"
              >
                {synonym}
              </span>
            ))}
          </div>
        </div>
      )}

      {molecule.provenance.sourceUrl && (
        <a
          className="inline-block text-xs font-semibold text-[var(--accent)] underline"
          href={molecule.provenance.sourceUrl}
          target="_blank"
          rel="noreferrer"
        >
          Открыть в PubChem
        </a>
      )}
    </div>
  );
}

/** Содержимое активной вкладки. Механизмы не зависят от молекулы. */
export function StructurePanelBody({
  molecule,
  tab,
  projection,
  onProjectionChange,
  extras,
  emptyHint,
}: {
  molecule: ChemicalMolecule | null | undefined;
  tab: StructureTab;
  projection?: ProjectionKind;
  onProjectionChange?: (kind: ProjectionKind) => void;
  extras?: StructurePanelExtras;
  /** Чем подсказать ввод, пока молекулы нет (у раздела и у панели лекции он свой). */
  emptyHint?: string;
}) {
  const [ownProjection, setOwnProjection] = useState<ProjectionKind>("fischer");
  const activeProjection = projection ?? ownProjection;

  if (tab === "mechanisms") {
    return <MechanismView mechanisms={mechanismDemos} />;
  }

  if (!molecule) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
        {emptyHint ??
          "Введите SMILES, брутто-формулу, название или нарисуйте схему по клеткам — представления появятся здесь, для всех вкладок сразу."}
      </p>
    );
  }

  if (tab === "conjugation") {
    return <ConjugationView smiles={molecule.isomericSmiles || molecule.canonicalSmiles} name={molecule.name} />;
  }

  if (tab === "card") {
    return <MoleculeCard molecule={molecule} extras={extras} />;
  }

  if (tab === "vsepr") {
    return <VseprView molecule={molecule} />;
  }

  if (tab === "projection") {
    return (
      <div className="space-y-4">
        <ProjectionTabs
          value={activeProjection}
          onChange={(kind) => {
            setOwnProjection(kind);
            onProjectionChange?.(kind);
          }}
        />
        <ProjectionView molecule={molecule} kind={activeProjection} />
      </div>
    );
  }

  return (
    <div className="grid gap-6 md:grid-cols-[minmax(0,1.1fr)_1fr]">
      <StructureView molecule={molecule} representation={tab === "3d" ? "3d" : "2d"} />
      <MoleculeFacts molecule={molecule} />
    </div>
  );
}
