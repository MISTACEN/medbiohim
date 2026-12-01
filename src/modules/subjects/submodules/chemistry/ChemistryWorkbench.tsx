"use client";

import { FormEvent, useState } from "react";
import type { ChemicalMolecule } from "@/lib/chemistry/types";
import type { ProjectionKind } from "@/lib/chemistry/projections";
import { StructurePanelBody, StructureTabStrip, type StructureTab } from "./StructurePanels";

/**
 * Химическое ядро: resolver + 2D/3D/VSEPR/проекции/механизмы/карточка.
 *
 * Вкладки и сами панели живут в `StructurePanels` — тот же набор использует
 * раздел «Структуры» страницы предмета, поэтому модуль лекции и предмет
 * показывают одинаковые представления. Здесь остаётся только ввод запроса.
 */
export function ChemistryWorkbench({
  embedded = false,
  initialSubstances,
  initialQuery,
  initialTab,
}: {
  embedded?: boolean;
  /** Вещества из лекции: первое подставляется в запрос, остальные — чипами. */
  initialSubstances?: string[];
  /** Готовая запись (SMILES/формула/название), если её уже выбрали снаружи. */
  initialQuery?: string;
  initialTab?: StructureTab;
}) {
  const [query, setQuery] = useState(initialQuery ?? initialSubstances?.[0] ?? "glucose");
  const [molecule, setMolecule] = useState<ChemicalMolecule | null>(null);
  const [tab, setTab] = useState<StructureTab>(initialTab ?? "2d");
  const [projection, setProjection] = useState<ProjectionKind>("fischer");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function resolve(event?: FormEvent, override?: string) {
    event?.preventDefault();
    const term = (override ?? query).trim();
    if (!term) return;
    setLoading(true);
    setError("");
    try {
      const response = await fetch(`/api/v1/chemistry/resolve?query=${encodeURIComponent(term)}`);
      const data = await response.json();
      const payload = data?.data ?? data;
      if (!response.ok || data?.error) throw new Error(data?.error?.message || data?.error || "Не удалось найти вещество");
      const raw = payload?.molecule;
      if (!raw) throw new Error("Вещество не найдено");
      const normalized: ChemicalMolecule = {
        ...raw,
        molecularWeight: raw.molecularWeight ?? raw.weight,
        canonicalSmiles: raw.canonicalSmiles ?? raw.smiles,
        isomericSmiles: raw.isomericSmiles ?? raw.smiles,
        image2dUrl: raw.image2dUrl ?? raw.image,
        provenance: raw.provenance ?? { source: "pubchem", label: "PubChem" },
      };
      setMolecule(normalized);
      setTab("2d");
    } catch (e) {
      setMolecule(null);
      setError(e instanceof Error ? e.message : "Не удалось найти вещество");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className={embedded ? "space-y-4" : "mx-auto max-w-6xl space-y-6"}>
      {!embedded && (
        <header>
          <p className="text-sm font-medium text-slate-500">MedBioHim · Химическое ядро</p>
          <h1 className="mt-2 text-3xl font-bold">Химический справочник</h1>
          <p className="mt-2 max-w-3xl text-sm text-slate-600">
            Resolver + 2D/3D + проекции Фишера / Haworth / Newman / Chair. Механизмы со стрелками электронов — учебные
            SVG-схемы поверх того же ядра.
          </p>
        </header>
      )}

      <form onSubmit={resolve} className="flex flex-col gap-3 sm:flex-row">
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="glucose, benzene, SMILES:CCO…"
          className="min-w-0 flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 text-sm outline-none focus:border-indigo-300"
          aria-label="Химический запрос"
        />
        <button type="submit" disabled={loading} className="btn-primary disabled:opacity-50">
          {loading ? "Поиск…" : "Получить структуру"}
        </button>
      </form>

      {initialSubstances && initialSubstances.length > 1 ? (
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="text-[var(--muted)]">Из лекции:</span>
          {initialSubstances.map((substance) => (
            <button
              key={substance}
              type="button"
              onClick={() => {
                setQuery(substance);
                void resolve(undefined, substance);
              }}
              className="rounded-lg border border-[var(--border)] px-2 py-1 font-mono hover:border-indigo-300"
            >
              {substance}
            </button>
          ))}
        </div>
      ) : null}

      {error && <p role="alert" className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-fg)]">{error}</p>}

      {/* Панели видны и без молекулы: «Механизмы» — учебные схемы, им вещество не нужно. */}
      <section className="space-y-5 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 sm:p-6">
        <StructureTabStrip value={tab} onChange={setTab} />
        <StructurePanelBody
          molecule={molecule}
          tab={tab}
          projection={projection}
          onProjectionChange={setProjection}
          emptyHint="Введите название, SMILES или брутто-формулу — 2D, 3D, VSEPR, проекции и карточка откроются здесь."
        />
      </section>
    </section>
  );
}

export default ChemistryWorkbench;
