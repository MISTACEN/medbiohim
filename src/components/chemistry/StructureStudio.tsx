"use client";

/**
 * Конструктор формул: студент вводит структурную запись (SMILES) или брутто-
 * формулу, а мы рисуем структуру, считаем формулу и массу и добираем название
 * с синонимами из PubChem.
 *
 * Зачем: в задачах кафедры часто дана только структура — «назовите соединение»
 * или «напишите формулу». Раньше в таком случае шли в сторонний сайт. Здесь то
 * же самое внутри предмета: рисунок, формула, масса, название и ссылка на
 * первоисточник. Формула и масса считаются на сервере локально, поэтому ответ
 * есть даже без внешнего сервиса.
 */
import { useEffect, useRef, useState } from "react";
import { Copy, Download, Loader2, Search } from "lucide-react";
import { chemResolve, chemStructure, type ChemStructure } from "@/lib/features-api";
import StructureBuilder from "@/components/chemistry/StructureBuilder";

const EXAMPLES: Array<{ label: string; smiles: string }> = [
  { label: "Аспирин", smiles: "CC(=O)Oc1ccccc1C(=O)O" },
  { label: "Бензол", smiles: "c1ccccc1" },
  { label: "Глюкоза (открытая форма)", smiles: "OCC(O)C(O)C(O)C(O)C=O" },
  { label: "Кофеин", smiles: "CN1C=NC2=C1C(=O)N(C)C(=O)N2C" },
  { label: "Парацетамол", smiles: "CC(=O)Nc1ccc(O)cc1" },
  { label: "Глицин", smiles: "NCC(=O)O" },
];

type Mode = "smiles" | "formula" | "name";

function StructureParse() {
  const [mode, setMode] = useState<Mode>("smiles");
  const [query, setQuery] = useState("CC(=O)Oc1ccccc1C(=O)O");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [data, setData] = useState<ChemStructure | null>(null);
  const [drawError, setDrawError] = useState("");
  const [copied, setCopied] = useState("");
  const boxRef = useRef<HTMLDivElement | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  async function draw(smiles: string) {
    setDrawError("");
    const box = boxRef.current;
    if (!box) return;
    box.innerHTML = "";
    if (!smiles.trim()) return;
    // Библиотека рисует в переданный элемент и считает размеры по нему: пустой
    // SVG из разметки к моменту отрисовки имеет нулевой размер, и структура
    // схлопывается. Поэтому создаём SVG сами, с явными шириной и высотой.
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("width", "420");
    svg.setAttribute("height", "260");
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", "Структурная формула");
    box.appendChild(svg);
    svgRef.current = svg;
    try {
      const mod = await import("smiles-drawer");
      // Пакет отдаёт namespace: конструктор лежит в default.SmiDrawer, у самого
      // namespace метода draw нет. Цель передаётся в draw(smiles, target, theme).
      const ns = ((mod as { default?: Record<string, unknown> }).default ?? mod) as Record<string, unknown>;
      const Drawer = (ns.SmiDrawer ?? ns.default ?? ns) as new (options?: unknown) => {
        draw: (value: string, target: Element, theme?: string, ok?: unknown, fail?: unknown) => void;
      };
      const drawer = new Drawer({ width: 420, height: 260, padding: 12 });
      drawer.draw(
        smiles.trim(),
        svg,
        "light",
        null,
        () => setDrawError("Не удалось нарисовать структуру: проверьте запись SMILES."),
      );
    } catch {
      setDrawError("Не удалось нарисовать структуру: проверьте запись SMILES.");
    }
  }

  async function run(nextMode: Mode = mode, value: string = query) {
    const text = value.trim();
    if (!text || busy) return;
    setBusy(true);
    setError("");
    setData(null);
    try {
      if (nextMode === "name") {
        const resolved = await chemResolve(text);
        if (!resolved.ok || !resolved.data?.molecule) {
          setError("Вещество не найдено. Попробуйте другое название или введите SMILES.");
          setBusy(false);
          return;
        }
        const smiles = String(resolved.data.molecule.isomericSmiles || resolved.data.molecule.canonicalSmiles || "");
        const res = await chemStructure({ smiles });
        if (res.ok && res.data) {
          setData(res.data);
          void draw(smiles);
        } else {
          setError("Не удалось получить данные по веществу.");
        }
        setBusy(false);
        return;
      }

      const res =
        nextMode === "formula"
          ? await chemStructure({ formula: text })
          : await chemStructure({ smiles: text });
      if (res.ok && res.data) {
        setData(res.data);
        if (nextMode === "smiles") void draw(text);
        else {
          const pubchemSmiles = res.data.pubchem?.isomericSmiles;
          if (pubchemSmiles) void draw(String(pubchemSmiles));
        }
      } else {
        setError("Не удалось разобрать запись. Проверьте SMILES или формулу.");
      }
    } catch {
      setError("Сервис недоступен, попробуйте позже.");
    }
    setBusy(false);
  }

  useEffect(() => {
    void run("smiles", query);
    // рисуем один раз при открытии раздела
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function copy(value: string, what: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(what);
      window.setTimeout(() => setCopied(""), 1500);
    } catch {
      setCopied("");
    }
  }

  function downloadSvg() {
    const svg = svgRef.current;
    if (!svg) return;
    const blob = new Blob([svg.outerHTML], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "formula.svg";
    link.click();
    URL.revokeObjectURL(url);
  }

  const pubchem = data?.pubchem || null;
  const smilesForCopy = pubchem?.isomericSmiles || (data?.kind === "smiles" ? data.input : "");

  return (
    <section className="card space-y-4 p-5">
      <div>
        <h2 className="text-lg font-bold">Конструктор формул</h2>
        <p className="mt-1 text-sm text-slate-500">
          Введите структурную запись (SMILES), брутто-формулу или название — получите рисунок, формулу, массу и
          название вещества. Удобно, когда в задании дана только структура.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {([
          ["smiles", "По структуре (SMILES)"],
          ["formula", "По формуле"],
          ["name", "По названию"],
        ] as Array<[Mode, string]>).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setMode(id)}
            className={
              mode === id
                ? "rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
                : "rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
            }
          >
            {label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap gap-2">
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => { if (event.key === "Enter") void run(); }}
          placeholder={
            mode === "formula" ? "например C6H12O6" : mode === "name" ? "например аспирин" : "например CC(=O)O"
          }
          className="min-w-0 flex-1 rounded-xl border border-slate-200 px-3 py-2 font-mono text-sm"
        />
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
          Разобрать
        </button>
      </div>

      {mode === "smiles" && (
        <div className="flex flex-wrap gap-2">
          {EXAMPLES.map((example) => (
            <button
              key={example.smiles}
              type="button"
              onClick={() => { setQuery(example.smiles); void run("smiles", example.smiles); }}
              className="rounded-full border border-slate-200 px-2.5 py-1 text-xs text-slate-600 hover:border-indigo-300"
            >
              {example.label}
            </button>
          ))}
        </div>
      )}

      {error && <div className="rounded-xl bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]">{error}</div>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,420px)_minmax(0,1fr)]">
        <div className="rounded-xl border border-slate-200 bg-white p-2">
          <div ref={boxRef} className="flex h-[260px] w-full items-center justify-center overflow-hidden" />
          {drawError && <div className="px-2 pb-2 text-xs text-[var(--status-critical-fg)]">{drawError}</div>}
          <div className="flex flex-wrap gap-2 px-2 pb-2">
            <button type="button" onClick={downloadSvg} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600">
              <Download className="h-3.5 w-3.5" /> Скачать SVG
            </button>
            {smilesForCopy && (
              <button type="button" onClick={() => void copy(smilesForCopy, "smiles")} className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600">
                <Copy className="h-3.5 w-3.5" /> {copied === "smiles" ? "Скопировано" : "Копировать SMILES"}
              </button>
            )}
          </div>
        </div>

        <div className="space-y-3">
          {data && (
            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Что это за вещество</div>
              <div className="mt-2 space-y-1.5">
                <div>
                  <span className="text-slate-500">Название: </span>
                  <span className="font-semibold">{pubchem?.name || pubchem?.iupacName || "в PubChem не найдено"}</span>
                </div>
                {pubchem?.iupacName && pubchem.iupacName !== pubchem.name && (
                  <div>
                    <span className="text-slate-500">По номенклатуре ИЮПАК: </span>
                    {pubchem.iupacName}
                  </div>
                )}
                <div>
                  <span className="text-slate-500">Брутто-формула: </span>
                  <span className="font-mono font-semibold">{data.formula}</span>
                  {pubchem?.formula && pubchem.formula !== data.formula && (
                    <span className="ml-2 text-xs text-slate-400">в PubChem: {pubchem.formula}</span>
                  )}
                </div>
                <div>
                  <span className="text-slate-500">Молярная масса: </span>
                  <span className="font-mono font-semibold">{data.mass.toFixed(3)}</span> г/моль
                </div>
                {pubchem?.url && (
                  <div>
                    <a href={pubchem.url} target="_blank" rel="noreferrer" className="text-xs font-semibold text-indigo-700 underline">
                      Открыть в PubChem (CID {String(pubchem.cid)})
                    </a>
                  </div>
                )}
              </div>
            </div>
          )}

          {pubchem?.synonyms?.length ? (
            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Синонимы</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {pubchem.synonyms.slice(0, 8).map((synonym) => (
                  <span key={synonym} className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{synonym}</span>
                ))}
              </div>
            </div>
          ) : null}

          {data && (
            <div className="rounded-xl border border-slate-200 p-4 text-sm">
              <div className="text-xs font-bold uppercase tracking-wide text-slate-400">Состав</div>
              <div className="mt-2 flex flex-wrap gap-1.5">
                {Object.entries(data.atoms).map(([element, count]) => (
                  <span key={element} className="rounded-full bg-slate-100 px-2 py-0.5 font-mono text-xs">
                    {element} × {count}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/**
 * Раздел «Формулы»: два способа — собрать структуру руками на сетке или
 * разобрать готовую запись. По умолчанию открывается сборка: в задачах чаще
 * нужно нарисовать формулу, чем вводить SMILES.
 */
export default function StructureStudio() {
  const [view, setView] = useState<"builder" | "parse">("builder");
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setView("builder")}
          className={
            view === "builder"
              ? "rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
              : "rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
          }
        >
          Собрать вручную
        </button>
        <button
          type="button"
          onClick={() => setView("parse")}
          className={
            view === "parse"
              ? "rounded-xl bg-indigo-600 px-3 py-1.5 text-xs font-bold text-white"
              : "rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600"
          }
        >
          Разобрать запись
        </button>
      </div>
      {view === "builder" ? <StructureBuilder /> : <StructureParse />}
    </div>
  );
}
