"use client";

/**
 * Рисование структурной формулы по клеткам — по образцу графического редактора
 * acetyl.ru: атом в узле решётки, связь к любому из восьми соседей (поэтому
 * бензол выходит настоящим шестиугольником), кратные связи, готовые кольца и
 * группы, отмена действий и живое название вещества.
 *
 * Название даёт PubChem: схема превращается в SMILES обходом графа, и по нему
 * платформа возвращает имя, синонимы и ссылку. Если вещество не найдено,
 * формула и масса всё равно считаются — расчёт локальный.
 */
import { useEffect, useMemo, useRef, useState, type MouseEvent } from "react";
import { Copy, Download, Eraser, Loader2, Redo2, Trash2, Undo2 } from "lucide-react";
import { formulaFromGraph, graphToSmiles } from "@/lib/chem-graph";
import {
  FRAGMENTS,
  areNeighbours,
  keyOf,
  parseKey,
  placeFragment,
  type LatticeAtom,
  type LatticeBond,
} from "@/lib/chem-lattice";
import { chemStructure, type ChemStructure } from "@/lib/features-api";
import { drawMolecule } from "@/lib/smiles-drawer-loader";

const ROWS = 6;
const COLS = 10;
const STEP = 52;
const PAD = 26;
const ATOMS = ["C", "O", "N", "S", "Cl", "F", "Br", "I", "P", "Na", "K"];

type Tool = { kind: "atom"; element: string } | { kind: "bond"; order: number } | { kind: "erase" };

/** Что схема отдаёт наружу: SMILES, локальная формула/масса и ответ PubChem. */
export type StructureCanvasChange = {
  smiles: string;
  formula: string;
  mass: number;
  info: ChemStructure | null;
  /** Снимок рисунка: нужен, чтобы сохранить черновик ответа и восстановить его. */
  atoms: Record<string, string>;
  bonds: LatticeBond[];
};
type Snapshot = { atoms: Record<string, string>; bonds: LatticeBond[] };

const pointOf = (id: string) => {
  const { r, c } = parseKey(id);
  return { x: PAD + c * STEP, y: PAD + r * STEP };
};

export default function StructureCanvas({
  embedded = false,
  onChange,
  initial,
}: {
  /**
   * Встроенный режим: поле и инструменты без собственного превью и карточки —
   * их показывает контейнер (`StructuresArea`), иначе одна и та же структура
   * рисуется дважды в одной колонке.
   */
  embedded?: boolean;
  /** Схема изменилась: контейнер обновляет молекулу для вкладок 2D/3D/VSEPR. */
  onChange?: (payload: StructureCanvasChange) => void;
  /** Начальный рисунок: восстановление черновика ответа после перезагрузки. */
  initial?: Snapshot;
} = {}) {
  // Состояние схемы — один объект: два обновления в одном такте (например,
  // «Очистить» и сразу шаблон) должны видеть результат друг друга, иначе
  // обработчики читают старое замыкание и шаблон добавляется к старой схеме.
  const [state, setState] = useState<Snapshot>(() =>
    initial && Object.keys(initial.atoms).length
      ? { atoms: { ...initial.atoms }, bonds: initial.bonds.map((bond) => ({ ...bond })) }
      : { atoms: {}, bonds: [] },
  );
  const stateRef = useRef<Snapshot>(state);
  const atoms = state.atoms;
  const bonds = state.bonds;
  const [tool, setToolView] = useState<Tool>({ kind: "atom", element: "C" });
  // Инструмент тоже в ref: выбор атома и клик по узлу в одном такте иначе
  // размещают предыдущий элемент (выбрал O — поставился C).
  const toolRef = useRef<Tool>({ kind: "atom", element: "C" });
  const setTool = (next: Tool) => {
    toolRef.current = next;
    setToolView(next);
  };
  // Якорь (атом, от которого тянется следующая связь) держим и в ref: несколько
  // кликов подряд в одном такте иначе читают старое значение из замыкания.
  const [anchor, setAnchorView] = useState<string | null>(null);
  const anchorRef = useRef<string | null>(null);
  const setAnchor = (id: string | null) => {
    anchorRef.current = id;
    setAnchorView(id);
  };
  const [info, setInfo] = useState<ChemStructure | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const [history, setHistory] = useState<Snapshot[]>([]);
  const [future, setFuture] = useState<Snapshot[]>([]);
  const previewRef = useRef<HTMLDivElement | null>(null);
  const cache = useRef(new Map<string, ChemStructure | null>());

  const atomList: LatticeAtom[] = useMemo(
    () =>
      Object.entries(atoms).map(([id, element]) => {
        const { r, c } = parseKey(id);
        return { id, element, r, c };
      }),
    [atoms],
  );

  const formula = useMemo(() => formulaFromGraph(atomList, bonds), [atomList, bonds]);
  const smiles = useMemo(() => graphToSmiles(atomList, bonds), [atomList, bonds]);

  function commit(mutator: (prev: Snapshot) => Snapshot) {
    const prev = stateRef.current;
    const next = mutator(prev);
    stateRef.current = next;
    setHistory((historyPrev) => [...historyPrev.slice(-39), prev]);
    setFuture([]);
    setState(next);
  }

  const bondExists = (list: LatticeBond[], a: string, b: string) =>
    list.some((bond) => (bond.a === a && bond.b === b) || (bond.a === b && bond.b === a));

  function undo() {
    if (!history.length) return;
    const last = history[history.length - 1];
    const current = stateRef.current;
    setFuture((prev) => [current, ...prev].slice(0, 40));
    setHistory((prev) => prev.slice(0, -1));
    stateRef.current = last;
    setState(last);
    setAnchor(null);
  }

  function redo() {
    if (!future.length) return;
    const [first, ...rest] = future;
    const current = stateRef.current;
    setHistory((prev) => [...prev.slice(-39), current]);
    setFuture(rest);
    stateRef.current = first;
    setState(first);
    setAnchor(null);
  }

  const nodeUnder = (event: MouseEvent<SVGSVGElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    const c = Math.round((x - PAD) / STEP);
    const r = Math.round((y - PAD) / STEP);
    if (r < 0 || c < 0 || r >= ROWS || c >= COLS) return null;
    const dx = x - (PAD + c * STEP);
    const dy = y - (PAD + r * STEP);
    if (Math.hypot(dx, dy) > STEP * 0.45) return null;
    return keyOf(r, c);
  };

  function handleNode(id: string) {
    const current = stateRef.current;
    const existing = current.atoms[id];
    const activeTool = toolRef.current;
    if (activeTool.kind === "erase") {
      if (!existing) return;
      commit((prev) => {
        const nextAtoms = { ...prev.atoms };
        delete nextAtoms[id];
        return {
          atoms: nextAtoms,
          bonds: prev.bonds.filter((bond) => bond.a !== id && bond.b !== id),
        };
      });
      setAnchor(null);
      return;
    }
    if (activeTool.kind === "atom") {
      if (existing) {
        setAnchor(id);
        return;
      }
      const from = anchorRef.current;
      commit((prev) => {
        const nextAtoms = { ...prev.atoms, [id]: activeTool.element };
        const nextBonds =
          from && areNeighbours(from, id) && !bondExists(prev.bonds, from, id)
            ? [...prev.bonds, { a: from, b: id, order: 1 }]
            : prev.bonds;
        return { atoms: nextAtoms, bonds: nextBonds };
      });
      setAnchor(id);
      return;
    }
    // инструмент связи
    if (!existing) return;
    const fromAtom = anchorRef.current;
    if (!fromAtom || fromAtom === id) {
      setAnchor(id);
      return;
    }
    if (!areNeighbours(fromAtom, id)) {
      setAnchor(id);
      setError("Связь можно ставить только между соседними узлами.");
      return;
    }
    const from = fromAtom;
    const wanted = activeTool.order;
    commit((prev) => {
      const index = prev.bonds.findIndex(
        (bond) => (bond.a === from && bond.b === id) || (bond.a === id && bond.b === from),
      );
      const nextBonds = [...prev.bonds];
      if (index >= 0) {
        const order = nextBonds[index].order;
        nextBonds[index] = { ...nextBonds[index], order: order >= 3 ? 1 : order + 1 };
      } else {
        nextBonds.push({ a: from, b: id, order: wanted });
      }
      return { atoms: prev.atoms, bonds: nextBonds };
    });
    setAnchor(id);
    setError("");
  }

  function insertFragment(name: string) {
    const fragment = FRAGMENTS[name];
    if (!fragment) return;
    const current = stateRef.current;
    const liveAnchor = anchorRef.current && current.atoms[anchorRef.current] ? anchorRef.current : null;
    const occupied = new Set(Object.keys(current.atoms));
    const origin = liveAnchor ? parseKey(liveAnchor) : { r: 0, c: 0 };
    const placed = placeFragment(fragment, origin, ROWS, COLS, occupied);
    if (!placed) {
      setError("Не хватило места на поле — очистите часть схемы.");
      return;
    }
    const from = liveAnchor;
    commit((prev) => {
      const nextAtoms = { ...prev.atoms };
      placed.forEach((atom) => {
        nextAtoms[atom.id] = atom.element;
      });
      const nextBonds = [...prev.bonds];
      fragment.bonds.forEach(([i, j, order]) => {
        nextBonds.push({ a: placed[i].id, b: placed[j].id, order });
      });
      if (
        from &&
        prev.atoms[from] &&
        placed.length &&
        areNeighbours(from, placed[0].id) &&
        !bondExists(prev.bonds, from, placed[0].id)
      ) {
        nextBonds.push({ a: from, b: placed[0].id, order: 1 });
      }
      return { atoms: nextAtoms, bonds: nextBonds };
    });
    setAnchor(placed[0].id);
    setError("");
  }

  function clearAll() {
    commit(() => ({ atoms: {}, bonds: [] }));
    setAnchor(null);
    setInfo(null);
    setError("");
  }

  // Наружу отдаём результат в стабильном эффекте: колбэк держим в ref, иначе
  // новая функция из пропсов на каждом рендере зациклила бы обновление.
  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);
  useEffect(() => {
    onChangeRef.current?.({ smiles, formula: formula.formula, mass: formula.mass, info, atoms, bonds });
  }, [smiles, formula.formula, formula.mass, info, atoms, bonds]);

  // живое название: схема → SMILES → PubChem (с задержкой и кэшем)
  useEffect(() => {
    setError("");
    if (atomList.length < 1) {
      setInfo(null);
      return;
    }
    const key = smiles;
    if (!key) return;
    const timeout = window.setTimeout(() => {
      const cached = cache.current.get(key);
      if (cached !== undefined) {
        setInfo(cached);
        return;
      }
      setBusy(true);
      void chemStructure({ smiles: key }).then((res) => {
        const value = res.ok && res.data ? res.data : null;
        cache.current.set(key, value);
        setInfo(value);
        setBusy(false);
        if (!value) setError("Вещество с такой схемой не найдено — формула и масса посчитаны локально.");
      });
    }, 900);
    return () => window.clearTimeout(timeout);
  }, [smiles, atomList.length]);

  async function drawPreview() {
    const box = previewRef.current;
    if (!box || !smiles) return;
    await drawMolecule(box, smiles, { width: 420, height: 240 }, setError);
  }

  async function copySmiles() {
    try {
      await navigator.clipboard.writeText(smiles);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  }

  function downloadCanvas() {
    const svg = document.getElementById("structure-canvas") as SVGSVGElement | null;
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "formula.svg";
    link.click();
    URL.revokeObjectURL(url);
  }

  const width = PAD * 2 + (COLS - 1) * STEP;
  const height = PAD * 2 + (ROWS - 1) * STEP;

  const bondLines = bonds.flatMap((bond, index) => {
    const from = pointOf(bond.a);
    const to = pointOf(bond.b);
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const nx = -dy / length;
    const ny = dx / length;
    const offsets = bond.order === 1 ? [0] : bond.order === 2 ? [-3.2, 3.2] : [-5, 0, 5];
    return offsets.map((offset, part) => ({
      key: `${index}-${part}`,
      x1: from.x + nx * offset,
      y1: from.y + ny * offset,
      x2: to.x + nx * offset,
      y2: to.y + ny * offset,
    }));
  });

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
            onClick={() => setTool({ kind: "bond", order })}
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
          onClick={() => setTool({ kind: "erase" })}
          className={
            tool.kind === "erase"
              ? "inline-flex h-8 items-center gap-1.5 rounded-lg bg-[var(--status-critical-fg)] px-3 text-xs font-bold text-[var(--status-solid-ink)]"
              : "inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700"
          }
        >
          <Eraser className="h-3.5 w-3.5" /> Стереть
        </button>
        <button type="button" onClick={undo} disabled={!history.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40">
          <Undo2 className="h-3.5 w-3.5" /> Отменить
        </button>
        <button type="button" onClick={redo} disabled={!future.length} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-700 disabled:opacity-40">
          <Redo2 className="h-3.5 w-3.5" /> Вернуть
        </button>
        <button type="button" onClick={clearAll} className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600">
          <Trash2 className="h-3.5 w-3.5" /> Очистить
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-bold uppercase tracking-wide text-slate-400">Готовое</span>
        {Object.keys(FRAGMENTS).map((name) => (
          <button key={name} type="button" onClick={() => insertFragment(name)} className="h-8 rounded-full border border-slate-200 px-2.5 text-xs text-slate-600">
            {name}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto">
        <svg
          id="structure-canvas"
          width={width}
          height={height}
          onClick={(event) => {
            const id = nodeUnder(event);
            if (id) handleNode(id);
          }}
          className="rounded-xl border border-slate-200 bg-white"
          role="img"
          aria-label="Поле для рисования структурной формулы"
        >
          {bondLines.map((line) => (
            <line key={line.key} x1={line.x1} y1={line.y1} x2={line.x2} y2={line.y2} stroke="#0f172a" strokeWidth={2} strokeLinecap="round" />
          ))}
          {atomList.map((atom) => {
            const { x, y } = pointOf(atom.id);
            const selected = anchor === atom.id;
            return (
              <g key={atom.id}>
                <circle cx={x} cy={y} r={15} fill={selected ? "#4f46e5" : "#0f172a"} />
                <text x={x} y={y + 4.5} textAnchor="middle" fontSize={12} fontWeight={700} fill="#ffffff">
                  {atom.element}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        {embedded ? null : (
          <button type="button" onClick={() => void drawPreview()} className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white">
            Показать структуру
          </button>
        )}
        <button type="button" onClick={downloadCanvas} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">
          <Download className="h-3.5 w-3.5" /> SVG
        </button>
        <button type="button" onClick={() => void copySmiles()} className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600">
          <Copy className="h-3.5 w-3.5" /> {copied ? "Скопировано" : "SMILES"}
        </button>
        {busy && <span className="inline-flex items-center gap-1.5 text-xs text-slate-500"><Loader2 className="h-3.5 w-3.5 animate-spin" /> ищу название</span>}
      </div>

      {embedded && (
        <p className="text-xs text-[var(--muted)]">
          Формула: <span className="font-mono font-semibold">{formula.formula || "—"}</span>
          {formula.mass ? <> · {formula.mass} г/моль</> : null}
        </p>
      )}

      {embedded ? null : (
      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div ref={previewRef} className="flex h-[240px] w-full items-center justify-center overflow-hidden rounded-xl border border-slate-200 bg-white" />
        <div className="space-y-2 text-sm">
          <div>
            <span className="text-slate-500">Название: </span>
            <span className="font-semibold">{info?.pubchem?.name || info?.pubchem?.iupacName || "пока не найдено"}</span>
          </div>
          {info?.pubchem?.synonyms?.length ? (
            <div className="text-xs text-slate-500">Синонимы: {info.pubchem.synonyms.slice(0, 4).join(", ")}</div>
          ) : null}
          <div>
            <span className="text-slate-500">Брутто-формула: </span>
            <span className="font-mono font-semibold">{formula.formula || "—"}</span>
          </div>
          <div>
            <span className="text-slate-500">Молярная масса: </span>
            <span className="font-mono font-semibold">{formula.mass || 0}</span> г/моль
          </div>
          <div className="break-all text-xs text-slate-500">SMILES: <span className="font-mono">{smiles || "—"}</span></div>
          {info?.pubchem?.url && (
            <a href={info.pubchem.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-700 underline">
              Карточка вещества
            </a>
          )}
          {error && <div className="text-xs text-[var(--status-critical-fg)]">{error}</div>}
          <div className="text-xs text-slate-400">
            Клик по пустому узлу ставит атом и продолжает цепь; клик по атому делает его началом следующей связи.
            Инструментом связи повторный клик по паре атомов усиливает связь (— → = → ≡). Шаблон вставляется от выделенного атома.
          </div>
        </div>
      </div>
      )}
    </div>
  );
}
