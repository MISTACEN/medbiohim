"use client";

/**
 * «Сопряжение»: где именно перекрываются орбитали.
 *
 * Задание «найдите p,π-сопряжение» студент видит как строку CH₂=CH–OCH₃ и не
 * может представить, что с чем перекрывается. Здесь та же молекула нарисована
 * ещё раз, но с подсветкой: фиолетовым — атомы и связи, чьи p-орбитали
 * перекрываются бок о бок, синим — гетероатом, чья неподелённая пара уходит в
 * π-систему. Под картинкой — вердикт и «почему».
 *
 * RDKit рисует только один цвет подсветки за вызов (сборка 2026.3.6 читает
 * `atoms`/`highlightColour`, новые ключи молча игнорирует — проверено по
 * `renderMolecule`), поэтому при двух типах сопряжения показываются две
 * картинки с подписями, а не одна двухцветная.
 *
 * Если RDKit не загрузился, экран не остаётся пустым: выводится таблица
 * признаков сопряжения, по которой задание можно разобрать вручную.
 */

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import {
  analyzeConjugation,
  graphFromRdkitJson,
  type ConjugationResult,
  type ConjugationSystemType,
  type ConjugationVerdict,
} from "@/lib/chemistry/conjugation";
import { loadRdkit, renderMolecule } from "@/lib/chemistry/rdkitClient";

const PI_RGBA: [number, number, number, number] = [0.55, 0.36, 0.96, 0.5];
const DONOR_RGBA: [number, number, number, number] = [0.02, 0.55, 0.93, 0.5];

const VERDICT_TEXT: Record<ConjugationVerdict, string> = {
  "p-pi": "p,π-сопряжение",
  "pi-pi": "π,π-сопряжение",
  both: "оба типа сопряжения",
  aromatic: "ароматическая система",
  none: "сопряжения нет",
};

const VERDICT_CLASS: Record<ConjugationVerdict, string> = {
  "p-pi": "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]",
  "pi-pi": "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  both: "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  aromatic: "border-[var(--status-pending-border)] bg-[var(--status-pending-bg)] text-[var(--status-pending-fg)]",
  none: "border-[var(--status-neutral-border)] bg-[var(--status-neutral-bg)] text-[var(--status-neutral-fg)]",
};

const TYPE_TEXT: Record<ConjugationSystemType, string> = {
  "pi-pi": "π,π",
  "p-pi": "p,π",
  aromatic: "ароматика",
};

type Analysis =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "unavailable" }
  | { status: "invalid" }
  | {
      status: "ready";
      result: ConjugationResult;
      plainSvg: string | null;
      piSvg: string | null;
      donorSvg: string | null;
    };

type Highlights = {
  pi: { atoms: number[]; bonds: number[] };
  donor: { atoms: number[]; bonds: number[] };
};

/** Какие атомы и связи красить: π-система отдельно, донор пары отдельно. */
function planHighlights(result: ConjugationResult): Highlights {
  const piAtoms = new Set<number>();
  const piBonds = new Set<number>();
  const donorAtoms = new Set<number>();
  const donorBonds = new Set<number>();

  for (const system of result.systems) {
    for (const index of system.atomIdx) {
      if (index !== system.donorIdx) piAtoms.add(index);
    }
    for (const index of system.bondIdx) {
      if (index !== system.donorBondIdx) piBonds.add(index);
    }
    if (system.donorIdx != null) donorAtoms.add(system.donorIdx);
    if (system.donorBondIdx != null) donorBonds.add(system.donorBondIdx);
  }

  const sorted = (values: Set<number>) => [...values].sort((left, right) => left - right);
  return { pi: { atoms: sorted(piAtoms), bonds: sorted(piBonds) }, donor: { atoms: sorted(donorAtoms), bonds: sorted(donorBonds) } };
}

/** Одна картинка RDKit с подписью и цветовым маркером. */
function StructureFigure({
  svg,
  caption,
  hint,
  swatch,
}: {
  svg: string;
  caption: string;
  hint: string;
  swatch: string;
}) {
  return (
    <figure className="rounded-xl border border-[var(--border)] p-2">
      <figcaption className="flex items-center gap-2 text-xs font-semibold">
        <span className={`inline-block h-2.5 w-2.5 rounded-full ${swatch}`} aria-hidden />
        {caption}
      </figcaption>
      <div className="mt-1 flex min-h-[180px] items-center justify-center rounded-lg bg-white p-1">
        <div
          role="img"
          aria-label={`Структура: ${caption}`}
          className="w-full [&_svg]:h-auto [&_svg]:w-full"
          dangerouslySetInnerHTML={{ __html: svg }}
        />
      </div>
      <p className="mt-1 text-[11px] text-[var(--muted)]">{hint}</p>
    </figure>
  );
}

function VerdictChip({ verdict }: { verdict: ConjugationVerdict }) {
  return (
    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${VERDICT_CLASS[verdict]}`}>
      {VERDICT_TEXT[verdict]}
    </span>
  );
}

/** Шпаргалка: что искать глазами. Заменяет картинки, когда RDKit недоступен. */
function RulesTable() {
  const rows: Array<{ type: string; sign: string; example: string }> = [
    { type: "p,π", sign: "Одинокая пара O/N/S рядом с sp²-атомом двойной связи", example: "CH₂=CH–OCH₃, Ar–NH₂" },
    { type: "π,π", sign: "Две двойные связи через одну σ-связь", example: "C=C–C=O, C=C–C=C" },
    { type: "ароматика", sign: "Замкнутое кольцо с делокализованными π-электронами", example: "бензол, пиридин" },
    { type: "нет", sign: "Только σ-связи или двойные связи разнесены на две σ-связи", example: "этанол, ацетоуксусная кислота" },
  ];
  return (
    <div className="space-y-2">
      <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
        RDKit не загрузился, поэтому подсветки нет. Ниже — признаки, по которым сопряжение разбирается вручную.
      </p>
      <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
        <table className="w-full text-left text-xs">
          <thead className="bg-[var(--status-neutral-bg)] text-[var(--muted)]">
            <tr>
              <th className="px-3 py-2 font-semibold">Тип</th>
              <th className="px-3 py-2 font-semibold">Признак</th>
              <th className="px-3 py-2 font-semibold">Пример</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.type} className="border-t border-[var(--border)]">
                <td className="px-3 py-2 font-mono font-semibold">{row.type}</td>
                <td className="px-3 py-2">{row.sign}</td>
                <td className="px-3 py-2 font-mono text-[var(--muted)]">{row.example}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/** σ «лоб в лоб», π «бок о бок» и неподелённая пара — без библиотек. */
function OrbitalLegend() {
  return (
    <figure className="rounded-xl border border-[var(--border)] p-3">
      <figcaption className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
        Как читать подсветку
      </figcaption>
      <div className="mt-2 grid gap-2 sm:grid-cols-3">
        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 110" role="img" aria-label="σ-перекрытие: орбитали лоб в лоб" className="h-auto w-full">
            <circle cx="46" cy="55" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <circle cx="154" cy="55" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="100" cy="55" rx="36" ry="14" fill="var(--accent)" opacity="0.45" />
            <text x="46" y="59" textAnchor="middle" fontSize="11" fill="currentColor">C</text>
            <text x="154" y="59" textAnchor="middle" fontSize="11" fill="currentColor">C</text>
            <text x="100" y="92" textAnchor="middle" fontSize="12" fill="currentColor">σ: лоб в лоб</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Одна σ-связь: вращение свободное, сопряжения нет.</p>
        </div>

        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 110" role="img" aria-label="π-перекрытие: орбитали бок о бок" className="h-auto w-full">
            <circle cx="72" cy="55" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <circle cx="128" cy="55" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="72" cy="30" rx="13" ry="19" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="128" cy="30" rx="13" ry="19" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="72" cy="80" rx="13" ry="19" fill="var(--status-pending-fg)" opacity="0.45" />
            <ellipse cx="128" cy="80" rx="13" ry="19" fill="var(--status-pending-fg)" opacity="0.45" />
            <line x1="86" y1="30" x2="114" y2="30" stroke="var(--status-pending-fg)" strokeWidth="2" strokeDasharray="3 3" />
            <text x="100" y="103" textAnchor="middle" fontSize="12" fill="currentColor">π: бок о бок</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Двойная связь: p-орбитали параллельны и перекрываются сбоку.</p>
        </div>

        <div className="rounded-lg border border-[var(--border)] p-2">
          <svg viewBox="0 0 200 110" role="img" aria-label="p-орбиталь с неподелённой парой" className="h-auto w-full">
            <circle cx="52" cy="55" r="12" fill="var(--card)" stroke="var(--text)" strokeWidth="1.5" />
            <ellipse cx="104" cy="55" rx="26" ry="20" fill="var(--status-info-fg)" opacity="0.3" stroke="var(--status-info-fg)" strokeWidth="1.5" />
            <circle cx="98" cy="50" r="2.2" fill="currentColor" />
            <circle cx="110" cy="60" r="2.2" fill="currentColor" />
            <path d="M 134 55 L 168 55" stroke="var(--status-info-fg)" strokeWidth="2" />
            <path d="M 168 55 L 158 50 L 158 60 z" fill="var(--status-info-fg)" />
            <text x="100" y="93" textAnchor="middle" fontSize="12" fill="currentColor">p: пара в π</text>
          </svg>
          <p className="mt-1 text-[11px] text-[var(--muted)]">Неподелённая пара гетероатома уходит в соседнюю π-систему.</p>
        </div>
      </div>
    </figure>
  );
}

/** Одна молекула: структура с подсветкой, вердикт и разбор систем. */
export function ConjugationView({ smiles, name }: { smiles?: string | null; name?: string }) {
  const [analysis, setAnalysis] = useState<Analysis>({ status: "idle" });

  useEffect(() => {
    const clean = (smiles ?? "").trim();
    if (!clean) {
      setAnalysis({ status: "idle" });
      return;
    }
    let alive = true;
    setAnalysis({ status: "loading" });

    void (async () => {
      const base = await renderMolecule(clean, { width: 720, height: 420 });
      if (!alive) return;
      if (!base) {
        // Отделяем «RDKit не загрузился» от «SMILES не разобрался»: во втором
        // случае шпаргалка по правилам не нужна, нужна ошибка ввода.
        const rdkit = await loadRdkit();
        if (!alive) return;
        setAnalysis(rdkit ? { status: "invalid" } : { status: "unavailable" });
        return;
      }
      const graph = graphFromRdkitJson(base.json);
      if (!graph) {
        setAnalysis({ status: "invalid" });
        return;
      }
      const result = analyzeConjugation(graph);
      const plan = planHighlights(result);

      let piSvg: string | null = null;
      if (plan.pi.atoms.length || plan.pi.bonds.length) {
        const highlighted = await renderMolecule(clean, {
          width: 720,
          height: 420,
          highlightAtoms: plan.pi.atoms,
          highlightBonds: plan.pi.bonds,
          highlightColour: PI_RGBA,
        });
        piSvg = highlighted?.svg ?? null;
      }
      if (!alive) return;

      let donorSvg: string | null = null;
      if (plan.donor.atoms.length) {
        const highlighted = await renderMolecule(clean, {
          width: 720,
          height: 420,
          highlightAtoms: plan.donor.atoms,
          highlightBonds: plan.donor.bonds,
          highlightColour: DONOR_RGBA,
        });
        donorSvg = highlighted?.svg ?? null;
      }
      if (!alive) return;

      setAnalysis({ status: "ready", result, plainSvg: base.svg, piSvg, donorSvg });
    })();

    return () => {
      alive = false;
    };
  }, [smiles]);

  if (!smiles) {
    return (
      <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
        Введите молекулу или нарисуйте схему — здесь появятся структура с подсветкой сопряжённого фрагмента и
        разбор, где именно перекрываются орбитали.
      </p>
    );
  }

  if (analysis.status === "loading") {
    return (
      <p className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-6 text-sm text-[var(--muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> Разбираем сопряжение…
      </p>
    );
  }

  if (analysis.status === "invalid") {
    return (
      <p className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]">
        Не удалось разобрать SMILES «{smiles}». Проверьте запись: например, C=C–C=O записывается как CC=CC=O без
        стрелок и пробелов.
      </p>
    );
  }

  if (analysis.status === "unavailable") {
    return (
      <div className="space-y-3 text-sm">
        <p className="font-mono text-xs text-[var(--muted)]">{smiles}</p>
        <RulesTable />
      </div>
    );
  }

  if (analysis.status !== "ready") return null;

  const { result, plainSvg, piSvg, donorSvg } = analysis;
  const both = Boolean(piSvg && donorSvg);

  return (
    <div className="space-y-4 text-sm">
      <header className="flex flex-wrap items-baseline gap-2">
        {name && <h3 className="text-lg font-semibold">{name}</h3>}
        <code className="break-all font-mono text-xs text-[var(--muted)]">{smiles}</code>
      </header>

      <div className={`rounded-xl border p-4 ${VERDICT_CLASS[result.verdict]}`}>
        <p className="text-xl font-bold sm:text-2xl">{VERDICT_TEXT[result.verdict]}</p>
        <p className="mt-1 text-xs opacity-80">
          {result.systems.length
            ? `Найдено систем: ${result.systems.length}. Подсвеченные атомы и связи — те, где p-орбитали перекрываются.`
            : "Кратных связей, связанных сопряжением, нет: электроны каждой связи остаются на своей орбитали."}
        </p>
      </div>

      <div className={`grid gap-3 ${both ? "sm:grid-cols-2" : ""}`}>
        {piSvg && (
          <StructureFigure
            svg={piSvg}
            caption="π-система"
            hint="Фиолетовым — атомы и связи, чьи p-орбитали перекрываются бок о бок."
            swatch="bg-[var(--status-pending-fg)]"
          />
        )}
        {donorSvg && (
          <StructureFigure
            svg={donorSvg}
            caption="Неподелённая пара"
            hint="Синим — гетероатом, чья неподелённая пара уходит в π-систему соседа."
            swatch="bg-[var(--status-info-fg)]"
          />
        )}
        {!piSvg && !donorSvg && plainSvg && (
          <StructureFigure
            svg={plainSvg}
            caption="Структура"
            hint="Сопряжённых кратных связей не найдено: подсвечивать нечего."
            swatch="bg-[var(--muted)]"
          />
        )}
      </div>

      {result.systems.length > 0 && (
        <ul className="space-y-2">
          {result.systems.map((system, index) => (
            <li key={`${system.type}-${system.label}-${index}`} className="rounded-xl border border-[var(--border)] p-3">
              <div className="flex flex-wrap items-baseline gap-2">
                <span className="rounded-full border border-[var(--border)] px-2 py-0.5 text-[11px] font-semibold">
                  {TYPE_TEXT[system.type]}
                </span>
                <span className="font-mono text-xs font-semibold">{system.label}</span>
                <span className="text-[11px] text-[var(--muted)]">атомы: {system.atomIdx.join(", ")}</span>
              </div>
              <p className="mt-1 text-xs text-[var(--muted)]">{system.why}</p>
            </li>
          ))}
        </ul>
      )}

      {result.enolNote && (
        <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
          <strong>Кето-енольная таутомерия.</strong> {result.enolNote}
        </p>
      )}

      {result.verdict === "none" && !result.enolNote && (
        <p className="rounded-xl border border-[var(--border)] p-3 text-xs text-[var(--muted)]">
          Сопряжения нет: либо все связи σ-одинарные, либо двойные связи разнесены на две σ-связи, либо рядом с
          кратной связью нет гетероатома с неподелённой парой. Карбоновая кислота с изолированной COOH тоже сюда
          относится — перекрывание OH с её же C=O считают локальным резонансом карбоксила.
        </p>
      )}

      <OrbitalLegend />
    </div>
  );
}

type ListCard =
  | { status: "loading" }
  | { status: "invalid" }
  | { status: "ready"; svg: string | null; verdict: ConjugationVerdict; systems: number; enol: boolean };

const MAX_LIST = 6;

function parseSmilesList(input: string): { items: string[]; note: string } {
  const seen = new Set<string>();
  const items: string[] = [];
  for (const raw of input.split(/[\n,;]+/)) {
    const value = raw.trim();
    if (!value || seen.has(value)) continue;
    seen.add(value);
    items.push(value);
  }
  const note = items.length > MAX_LIST ? `Показаны первые ${MAX_LIST} из ${items.length} молекул.` : "";
  return { items: items.slice(0, MAX_LIST), note };
}

/**
 * «Разобрать список»: задание на соответствие целиком.
 *
 * Строки могут быть через перевод строки, запятую или точку с запятой; больше
 * шести молекул не берём, иначе карточки на телефоне выдавливают ввод.
 */
export function ConjugationListPanel({ className }: { className?: string }) {
  const [input, setInput] = useState("");
  const [list, setList] = useState<string[]>([]);
  const [cards, setCards] = useState<Record<string, ListCard>>({});
  const [note, setNote] = useState("");

  const parsed = useMemo(() => parseSmilesList(input), [input]);

  useEffect(() => {
    if (!list.length) return;
    let alive = true;

    void (async () => {
      for (const smiles of list) {
        setCards((prev) => ({ ...prev, [smiles]: { status: "loading" } }));
        const base = await renderMolecule(smiles, { width: 420, height: 280 });
        if (!alive) return;
        const graph = base ? graphFromRdkitJson(base.json) : null;
        const result = graph ? analyzeConjugation(graph) : null;
        if (!base || !result) {
          setCards((prev) => ({ ...prev, [smiles]: { status: "invalid" } }));
          continue;
        }

        const plan = planHighlights(result);
        let svg = base.svg;
        if (plan.pi.atoms.length || plan.pi.bonds.length) {
          const highlighted = await renderMolecule(smiles, {
            width: 420,
            height: 280,
            highlightAtoms: plan.pi.atoms,
            highlightBonds: plan.pi.bonds,
            highlightColour: PI_RGBA,
          });
          svg = highlighted?.svg ?? svg;
        } else if (plan.donor.atoms.length) {
          const highlighted = await renderMolecule(smiles, {
            width: 420,
            height: 280,
            highlightAtoms: plan.donor.atoms,
            highlightBonds: plan.donor.bonds,
            highlightColour: DONOR_RGBA,
          });
          svg = highlighted?.svg ?? svg;
        }
        if (!alive) return;
        setCards((prev) => ({
          ...prev,
          [smiles]: {
            status: "ready",
            svg,
            verdict: result.verdict,
            systems: result.systems.length,
            enol: Boolean(result.enolNote),
          },
        }));
      }
    })();

    return () => {
      alive = false;
    };
  }, [list]);

  return (
    <section className={`space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 ${className ?? ""}`}>
      <div>
        <h2 className="text-lg font-bold">Разобрать список</h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Задание на соответствие целиком: до шести SMILES через перевод строки или запятую. В каждой карточке —
          структура с подсветкой и вердикт, чтобы сверить строки между собой.
        </p>
      </div>

      <textarea
        value={input}
        onChange={(event) => setInput(event.target.value)}
        rows={3}
        aria-label="SMILES молекул для разбора"
        placeholder={"COC=C\nC=CC(=O)O\nCC(=O)CC(=O)O\nCCO\nCCN\nc1ccccc1"}
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 font-mono text-sm outline-none"
      />

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => {
            setCards({});
            setList(parsed.items);
            setNote(parsed.note);
          }}
          disabled={!parsed.items.length}
          className="rounded-xl bg-[var(--accent)] px-4 py-2 text-sm font-bold text-white disabled:opacity-50"
        >
          Разобрать
        </button>
        <span className="text-xs text-[var(--muted)]">
          {parsed.items.length ? `К разбору: ${parsed.items.length}` : "Пусто — вставьте SMILES"}
        </span>
        {note && <span className="text-xs text-[var(--status-warn-fg)]">{note}</span>}
      </div>

      {list.length > 0 && (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.map((smiles) => {
            const card = cards[smiles];
            return (
              <article key={smiles} className="rounded-xl border border-[var(--border)] p-3">
                <div className="flex items-start justify-between gap-2">
                  <code className="break-all font-mono text-xs">{smiles}</code>
                  {card?.status === "ready" && <VerdictChip verdict={card.verdict} />}
                </div>
                <div className="mt-2 flex min-h-[130px] items-center justify-center rounded-lg bg-white p-1">
                  {card?.status === "ready" && card.svg ? (
                    <div className="w-full [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: card.svg }} />
                  ) : card?.status === "invalid" ? (
                    <span className="text-center text-xs text-slate-500">
                      Не удалось разобрать SMILES. Проверьте запись или дождитесь загрузки RDKit.
                    </span>
                  ) : (
                    <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                  )}
                </div>
                {card?.status === "ready" && (
                  <p className="mt-1 text-[11px] text-[var(--muted)]">
                    {card.systems ? `Систем: ${card.systems}` : "Систем нет"}
                    {card.enol ? " · возможна енольная форма" : ""}
                  </p>
                )}
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
}
