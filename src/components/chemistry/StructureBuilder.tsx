"use client";

/**
 * Сборка структурной формулы руками: студент кликает по клеткам, ставит атомы
 * и соединяет их связями. Из схемы сразу считаются формула и масса, а по
 * кнопке — SMILES, рисунок и название из PubChem.
 *
 * Зачем: в задачах кафедры часто нужно «написать структурную формулу», а не
 * выбрать вариант. Сетка проще редактора молекул и не требует установки
 * хемоинформатики: атомы и связи — это граф, из него же получается SMILES.
 */
import { useMemo, useRef, useState } from "react";
import { Copy, Download, Eraser, Loader2, Trash2 } from "lucide-react";
import { formulaFromGraph, graphToSmiles, type GraphAtom, type GraphBond } from "@/lib/chem-graph";
import { chemStructure, type ChemStructure } from "@/lib/features-api";

const COLS = 12;
const ROWS = 8;
const CELL = 42;

const ATOMS = ["C", "O", "N", "H", "S", "Cl", "Br", "F", "P", "Na", "K", "Ca"];

type Tool = { kind: "atom"; element: string } | { kind: "bond"; order: number } | { kind: "erase" };

const key = (row: number, col: number) => `${row}:${col}`;
const parseKey = (value: string) => {
  const [row, col] = value.split(":").map(Number);
  return { row, col };
};
const center = (value: string) => {
  const { row, col } = parseKey(value);
  return { x: col * CELL + CELL / 2, y: row * CELL + CELL / 2 };
};
const adjacent = (a: string, b: string) => {
  const first = parseKey(a);
  const second = parseKey(b);
  return Math.abs(first.row - second.row) + Math.abs(first.col - second.col) === 1;
};

const PRESETS: Record<string, { atoms: Array<[number, number, string]>; bonds: Array<[number, number, number, number, number]> }> = {
  "Бензол": {
    atoms: [[0, 0, "C"], [0, 1, "C"], [0, 2, "C"], [1, 2, "C"], [1, 1, "C"], [1, 0, "C"]],
    // Три чередующиеся двойные связи: с одиночными это был бы циклогексан C6H12.
    bonds: [[0, 0, 0, 1, 2], [0, 1, 0, 2, 1], [0, 2, 1, 2, 2], [1, 2, 1, 1, 1], [1, 1, 1, 0, 2], [1, 0, 0, 0, 1]],
  },
  "Этанол": {
    atoms: [[2, 0, "C"], [2, 1, "C"], [2, 2, "O"]],
    bonds: [[2, 0, 2, 1, 1], [2, 1, 2, 2, 1]],
  },
  "Уксусная кислота": {
    atoms: [[3, 0, "C"], [3, 1, "C"], [2, 1, "O"], [3, 2, "O"], [4, 1, "O"]],
    bonds: [[3, 0, 3, 1, 1], [3, 1, 2, 1, 2], [3, 1, 3, 2, 1], [3, 2, 4, 1, 1]],
  },
};

export default function StructureBuilder() {
  const [atoms, setAtoms] = useState<Record<string, string>>({});
  const [bonds, setBonds] = useState<Array<{ a: string; b: string; order: number }>>([]);
  const [tool, setTool] = useState<Tool>({ kind: "atom", element: "C" });
  const [bondStart, setBondStart] = useState<string | null>(null);
  const [smiles, setSmiles] = useState("");
  const [info, setInfo] = useState<ChemStructure | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const boxRef = useRef<HTMLDivElement | null>(null);

  const graphAtoms: GraphAtom[] = useMemo(
    () => Object.entries(atoms).map(([id, element]) => ({ id, element })),
    [atoms],
  );
  const graphBonds: GraphBond[] = useMemo(
    () => bonds.map((bond) => ({ a: bond.a, b: bond.b, order: bond.order })),
    [bonds],
  );
  const formula = useMemo(() => formulaFromGraph(graphAtoms, graphBonds), [graphAtoms, graphBonds]);

  function place(row: number, col: number) {
    const id = key(row, col);
    const occupied = atoms[id];
    if (tool.kind === "erase") {
      removeAtom(id);
      return;
    }
    if (tool.kind === "atom") {
      setAtoms((prev) => ({ ...prev, [id]: tool.element }));
      setInfo(null);
      return;
    }
    // связь
    if (!occupied) return;
    if (!bondStart) {
      setBondStart(id);
      return;
    }
    if (bondStart === id || !adjacent(bondStart, id)) {
      setBondStart(id);
      return;
    }
    const order = tool.order;
    setBonds((prev) => {
      const existing = prev.findIndex(
        (bond) => (bond.a === bondStart && bond.b === id) || (bond.a === id && bond.b === bondStart),
      );
      if (existing >= 0) {
        const next = [...prev];
        next[existing] = { a: bondStart, b: id, order };
        return next;
      }
      return [...prev, { a: bondStart, b: id, order }];
    });
    setBondStart(null);
    setInfo(null);
  }

  function removeAtom(id: string) {
    setAtoms((prev) => {
      const next = { ...prev };
      delete next[id];
      return next;
    });
    setBonds((prev) => prev.filter((bond) => bond.a !== id && bond.b !== id));
    setBondStart(null);
    setInfo(null);
  }

  function removeBond(a: string, b: string) {
    setBonds((prev) => prev.filter((bond) => !((bond.a === a && bond.b === b) || (bond.a === b && bond.b === a))));
    setInfo(null);
  }

  function clear() {
    setAtoms({});
    setBonds([]);
    setBondStart(null);
    setSmiles("");
    setInfo(null);
    setError("");
  }

  function loadPreset(name: string) {
    const preset = PRESETS[name];
    if (!preset) return;
    const nextAtoms: Record<string, string> = {};
    for (const [row, col, element] of preset.atoms) nextAtoms[key(row, col)] = element;
    setAtoms(nextAtoms);
    setBonds(
      preset.bonds.map(([rowA, colA, rowB, colB, order]) => ({
        a: key(rowA, colA),
        b: key(rowB, colB),
        order,
      })),
    );
    setSmiles("");
    setInfo(null);
    setBondStart(null);
  }

  async function drawStructure() {
    const value = graphToSmiles(graphAtoms, graphBonds);
    setSmiles(value);
    setError("");
    const box = boxRef.current;
    if (!box) return;
    box.innerHTML = "";
    if (!value) {
      setError("Сначала поставьте атомы и связи.");
      return;
    }
    try {
      const mod = await import("smiles-drawer");
      const ns = ((mod as { default?: Record<string, unknown> }).default ?? mod) as Record<string, unknown>;
      const Drawer = (ns.SmiDrawer ?? ns.default ?? ns) as new (options?: unknown) => {
        draw: (value: string, target: Element, theme?: string, ok?: unknown, fail?: unknown) => void;
      };
      const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      svg.setAttribute("width", "460");
      svg.setAttribute("height", "260");
      box.appendChild(svg);
      new Drawer({ width: 460, height: 260, padding: 12 }).draw(
        value,
        svg,
        "light",
        null,
        () => setError("Схема не читается как молекула: проверьте связи."),
      );
    } catch {
      setError("Не удалось нарисовать структуру.");
    }
  }

  async function askName() {
    const value = graphToSmiles(graphAtoms, graphBonds);
    if (!value) {
      setError("Сначала поставьте атомы и связи.");
      return;
    }
    setBusy(true);
    setError("");
    const res = await chemStructure({ smiles: value });
    setBusy(false);
    if (res.ok && res.data) setInfo(res.data);
    else setError("PubChem не нашёл такое соединение — проверьте схему.");
  }

  async function copySmiles() {
    try {
      await navigator.clipboard.writeText(smiles || graphToSmiles(graphAtoms, graphBonds));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function downloadSvg() {
    const svg = boxRef.current?.querySelector("svg");
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "formula.svg";
    link.click();
    URL.revokeObjectURL(url);
  }

  const bondLines = bonds.map((bond, index) => {
    const from = center(bond.a);
    const to = center(bond.b);
    const offsets = bond.order === 1 ? [0] : bond.order === 2 ? [-3, 3] : [-5, 0, 5];
    const dx = to.y - from.y;
    const dy = from.x - to.x;
    const length = Math.hypot(dx, dy) || 1;
    return offsets.map((offset, offsetIndex) => ({
      key: `${index}-${offsetIndex}`,
      x1: from.x + (dx / length) * offset,
      y1: from.y + (dy / length) * offset,
      x2: to.x + (dx / length) * offset,
      y2: to.y + (dy / length) * offset,
      a: bond.a,
      b: bond.b,
    }));
  }).flat();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Атом</span>
        {ATOMS.map((element) => (
          <button
            key={element}
            type="button"
            onClick={() => setTool({ kind: "atom", element })}
            className={
              tool.kind === "atom" && tool.element === element
                ? "h-8 min-w-8 rounded-lg bg-indigo-600 px-2 text-xs font-bold text-white"
                : "h-8 min-w-8 rounded-lg border border-slate-200 px-2 text-xs font-semibold text-slate-700"
            }
          >
            {element}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Связь</span>
        {([[1, "—"], [2, "="], [3, "≡"]] as Array<[number, string]>).map(([order, sign]) => (
          <button
            key={order}
            type="button"
            onClick={() => { setTool({ kind: "bond", order }); setBondStart(null); }}
            className={
              tool.kind === "bond" && tool.order === order
                ? "h-8 rounded-lg bg-indigo-600 px-3 text-sm font-bold text-white"
                : "h-8 rounded-lg border border-slate-200 px-3 text-sm font-semibold text-slate-700"
            }
          >
            {sign}
          </button>
        ))}
        <button
          type="button"
          onClick={() => { setTool({ kind: "erase" }); setBondStart(null); }}
          className={
            tool.kind === "erase"
              ? "inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--status-critical-fg)] px-3 text-xs font-bold text-white"
              : "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700"
          }
        >
          <Eraser className="h-3.5 w-3.5" /> Стереть
        </button>
        <button type="button" onClick={clear} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600">
          <Trash2 className="h-3.5 w-3.5" /> Очистить
        </button>
        <span className="text-xs text-slate-400">Пример:</span>
        {Object.keys(PRESETS).map((name) => (
          <button key={name} type="button" onClick={() => loadPreset(name)} className="h-8 rounded-full border border-slate-200 px-2.5 text-xs text-slate-600">
            {name}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <div
          className="relative rounded-xl border border-slate-200 bg-white"
          style={{ width: COLS * CELL, height: ROWS * CELL }}
        >
          <svg className="pointer-events-none absolute inset-0" width={COLS * CELL} height={ROWS * CELL}>
            {bondLines.map((line) => (
              <line
                key={line.key}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke="#334155"
                strokeWidth={2}
                strokeLinecap="round"
              />
            ))}
          </svg>
          {Array.from({ length: ROWS }).map((_, row) =>
            Array.from({ length: COLS }).map((__, col) => {
              const id = key(row, col);
              const element = atoms[id];
              const isStart = bondStart === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => place(row, col)}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    if (element) removeAtom(id);
                  }}
                  style={{ left: col * CELL, top: row * CELL, width: CELL, height: CELL }}
                  className={
                    "absolute flex items-center justify-center border border-slate-100 text-sm font-bold transition " +
                    (element
                      ? isStart
                        ? "rounded-full bg-indigo-600 text-white"
                        : "rounded-full bg-slate-900 text-white"
                      : "text-transparent hover:bg-slate-50")
                  }
                >
                  {element || "·"}
                </button>
              );
            }),
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          onClick={() => void drawStructure()}
          className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white"
        >
          Показать структуру
        </button>
        <button
          type="button"
          onClick={() => void askName()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Узнать название
        </button>
        <button type="button" onClick={downloadSvg} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">
          <Download className="h-3.5 w-3.5" /> SVG
        </button>
        <button type="button" onClick={() => void copySmiles()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">
          <Copy className="h-3.5 w-3.5" /> {copied ? "Скопировано" : "SMILES"}
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[minmax(0,460px)_minmax(0,1fr)]">
        <div ref={boxRef} className="flex h-[260px] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white" />
        <div className="space-y-2 text-sm">
          <div>
            <span className="text-slate-500">Брутто-формула: </span>
            <span className="font-mono font-semibold">{formula.formula || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500">Молярная масса: </span>
            <span className="font-mono font-semibold">{formula.mass || 0}</span> г/моль
          </div>
          <div>
            <span className="text-slate-500">Водородов по валентностям: </span>
            {formula.hydrogens}
          </div>
          {smiles && (
            <div className="break-all">
              <span className="text-slate-500">SMILES: </span>
              <span className="font-mono text-xs">{smiles}</span>
            </div>
          )}
          {info?.pubchem && (
            <div className="rounded-xl border border-slate-200 p-3">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-400">PubChem</div>
              <div className="mt-1 font-semibold">{info.pubchem.name || info.pubchem.iupacName}</div>
              {info.pubchem.url && (
                <a href={info.pubchem.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-700 underline">
                  Открыть карточку
                </a>
              )}
            </div>
          )}
          {error && <div className="text-sm text-[var(--status-critical-fg)]">{error}</div>}
          <div className="text-xs text-slate-400">
            Клик по клетке ставит выбранный атом. С выбранной связью: первый клик — начало, второй — соседняя клетка.
            Правый клик по атому убирает его.
          </div>
        </div>
      </div>
    </div>
  );
}
