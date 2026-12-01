"use client";

import { useEffect, useState } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { loadRdkit } from "@/lib/chemistry/rdkitClient";
import type { AiStructureToken } from "@/lib/chemistry/aiStructures";

type Rendered = { smiles: string; svg: string | null; error?: string };

/**
 * Структурные формулы к ответу ИИ. Рисуются RDKit в браузере по SMILES из
 * разметки `[smiles:...]`. Блок встроенный и сворачиваемый: он не перекрывает
 * вопрос и варианты, решение задачи остаётся на экране.
 */
export function AiStructureCards({ tokens, className }: { tokens: AiStructureToken[]; className?: string }) {
  const [rendered, setRendered] = useState<Rendered[]>([]);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    let cancelled = false;
    if (tokens.length === 0) {
      setRendered([]);
      return;
    }
    (async () => {
      const rdkit = await loadRdkit();
      if (cancelled) return;
      const next: Rendered[] = tokens.map((token) => {
        if (!rdkit) return { smiles: token.smiles, svg: null, error: "RDKit не загрузился" };
        try {
          const mol = rdkit.get_mol(token.smiles);
          if (!mol) return { smiles: token.smiles, svg: null, error: "SMILES не разобран" };
          const svg = mol.get_svg(260, 190);
          mol.delete();
          return { smiles: token.smiles, svg };
        } catch (error) {
          return { smiles: token.smiles, svg: null, error: String(error) };
        }
      });
      if (!cancelled) setRendered(next);
    })();
    return () => {
      cancelled = true;
    };
  }, [tokens]);

  if (tokens.length === 0) return null;

  return (
    <div className={"mt-2 rounded-xl border border-[var(--border)] bg-[var(--card)] " + (className ?? "")}>
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        className="flex w-full items-center justify-between gap-2 px-3 py-2 text-left text-xs font-semibold text-[var(--muted-foreground)]"
        aria-expanded={open}
      >
        <span>Структуры к разбору · {tokens.length}</span>
        {open ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
      </button>
      {open && (
        <div className="grid gap-2 px-3 pb-3 sm:grid-cols-2">
          {tokens.map((token, index) => {
            const item = rendered[index];
            return (
              <figure key={token.smiles} className="rounded-lg border border-[var(--border)] p-2">
                <figcaption className="mb-1 text-[11px] leading-snug text-[var(--muted-foreground)]">
                  {token.label || token.smiles}
                </figcaption>
                {item?.svg ? (
                  <div className="[&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: item.svg }} />
                ) : (
                  <p className="text-[11px] text-[var(--muted-foreground)]">
                    {item?.error ?? "Рисую структуру…"}
                  </p>
                )}
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}
