"use client";

/**
 * «Сопряжение»: где именно перекрываются орбитали.
 *
 * Задание «найдите p,π-сопряжение» студент видит как строку CH₂=CH–OCH₃ и не
 * может представить, что с чем перекрывается. Здесь та же молекула нарисована
 * ещё раз, но с подсветкой: фиолетовым — атомы и связи, чьи p-орбитали
 * перекрываются бок о бок, синим — гетероатом, чья неподелённая пара уходит в
 * π-систему. Под картинкой — вердикт: тип сопряжения и почему именно он.
 *
 * RDKit рисует только один цвет подсветки за вызов (сборка 2026.3.6 читает
 * `atoms`/`highlightColour`, новые ключи молча игнорирует — проверено по
 * `renderMolecule`), поэтому при двух типах сопряжения показываются две
 * картинки с подписями, а не одна двухцветная.
 *
 * Если RDKit не загрузился (офлайн, CDN закрыт), экран не остаётся пустым и не
 * врёт: вердикт и системы считаются по SMILES встроенным разбором
 * (`graphFromSmiles`), картинки честно не показываются, а рядом лежит шпаргалка
 * по признакам сопряжения.
 */

import { useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";

import {
  analyzeConjugation,
  graphFromRdkitJson,
  type ConjugationVerdict,
} from "@/lib/chemistry/conjugation";
import { graphFromSmiles } from "@/lib/chemistry/conjugation-smiles";
import { loadRdkit, renderMolecule } from "@/lib/chemistry/rdkitClient";
import {
  DONOR_RGBA,
  EXAMPLES,
  PI_RGBA,
  ExampleButtons,
  OrbitalLegend,
  RulesTable,
  StructureFigure,
  SystemList,
  TautomerBlock,
  VerdictCard,
  VerdictChip,
  planHighlights,
  type Analysis,
  type Example,
} from "@/components/chemistry/ConjugationParts";


/** Одна молекула: структура с подсветкой, вердикт и разбор систем. */
export function ConjugationView({ smiles, name }: { smiles?: string | null; name?: string }) {
  const [picked, setPicked] = useState<Example | null>(null);
  const [analysis, setAnalysis] = useState<Analysis>({ status: "idle" });

  const propSmiles = (smiles ?? "").trim();
  const active = (picked?.smiles ?? propSmiles).trim();

  // Сменилась молекула снаружи — пример больше не актуален.
  useEffect(() => {
    setPicked(null);
  }, [smiles]);

  useEffect(() => {
    const clean = active;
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
        const rdkit = await loadRdkit();
        if (!alive) return;
        if (rdkit) {
          // RDKit загружен, но молекулу не разобрал — это ошибка записи, не офлайн.
          setAnalysis({ status: "invalid" });
          return;
        }
        // RDKit нет: картинок не будет, но вердикт по SMILES посчитать можно.
        const offline = graphFromSmiles(clean);
        if (!alive) return;
        setAnalysis(offline ? { status: "text", result: analyzeConjugation(offline) } : { status: "invalid" });
        return;
      }

      // Рисунок есть, но JSON недоступен — индексы под подсветку взять неоткуда,
      // поэтому показываем разбор текстом, а не подсветку «на глазок».
      const rdkitGraph = graphFromRdkitJson(base.json);
      if (!rdkitGraph) {
        const offline = graphFromSmiles(clean);
        setAnalysis(offline ? { status: "text", result: analyzeConjugation(offline) } : { status: "invalid" });
        return;
      }
      const result = analyzeConjugation(rdkitGraph);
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
  }, [active]);

  const title = picked ? `Пример: ${picked.label}` : name;

  return (
    <div className="space-y-4 text-sm">
      <ExampleButtons active={picked?.smiles ?? null} onPick={(value) => setPicked(EXAMPLES.find((item) => item.smiles === value) ?? null)} />

      {!active ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-sm text-[var(--muted)]">
          Введите молекулу, выберите готовый пример или нарисуйте схему — здесь появятся структура с подсветкой
          сопряжённого фрагмента и разбор, где именно перекрываются орбитали.
        </p>
      ) : analysis.status === "loading" ? (
        <p className="flex items-center gap-2 rounded-xl border border-[var(--border)] p-6 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Разбираем сопряжение…
        </p>
      ) : analysis.status === "invalid" ? (
        <p className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]">
          Не удалось разобрать SMILES «{active}». Проверьте запись: например, C=C–C=O записывается как CC=CC=O без
          стрелок и пробелов.
        </p>
      ) : analysis.status === "text" ? (
        <div className="space-y-3">
          <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
            <strong>RDKit не загрузился</strong> (офлайн или CDN недоступен) — картинок и подсветки нет. Вердикт ниже
            посчитан по самой записи SMILES, а разобрать молекулу можно по признакам в шпаргалке.
          </p>
          <header className="flex flex-wrap items-baseline gap-2">
            {title && <h3 className="text-lg font-semibold">{title}</h3>}
            <code className="break-all font-mono text-xs text-[var(--muted)]">{active}</code>
            {picked && propSmiles && (
              <button type="button" onClick={() => setPicked(null)} className="text-xs underline text-[var(--muted)]">
                вернуться к молекуле
              </button>
            )}
          </header>
          <VerdictCard result={analysis.result} expected={picked?.expect} />
          <SystemList result={analysis.result} />
          <TautomerBlock result={analysis.result} />
          <OrbitalLegend />
          <RulesTable />
        </div>
      ) : analysis.status === "ready" ? (
        <div className="space-y-4">
          <header className="flex flex-wrap items-baseline gap-2">
            {title && <h3 className="text-lg font-semibold">{title}</h3>}
            <code className="break-all font-mono text-xs text-[var(--muted)]">{active}</code>
            {picked && propSmiles && (
              <button type="button" onClick={() => setPicked(null)} className="text-xs underline text-[var(--muted)]">
                вернуться к молекуле
              </button>
            )}
          </header>

          <VerdictCard result={analysis.result} expected={picked?.expect} />

          <div className={`grid gap-3 ${analysis.piSvg && analysis.donorSvg ? "sm:grid-cols-2" : ""}`}>
            {analysis.piSvg && (
              <StructureFigure
                svg={analysis.piSvg}
                caption="π-система"
                hint="Фиолетовым — атомы и связи, чьи p-орбитали перекрываются бок о бок."
                swatch="bg-[var(--status-pending-fg)]"
              />
            )}
            {analysis.donorSvg && (
              <StructureFigure
                svg={analysis.donorSvg}
                caption="Неподелённая пара"
                hint="Синим — гетероатом, чья неподелённая пара уходит в π-систему соседа."
                swatch="bg-[var(--status-info-fg)]"
              />
            )}
            {!analysis.piSvg && !analysis.donorSvg && analysis.plainSvg && (
              <StructureFigure
                svg={analysis.plainSvg}
                caption="Структура"
                hint="Сопряжённых кратных связей не найдено: подсвечивать нечего."
                swatch="bg-[var(--muted)]"
              />
            )}
          </div>

          <SystemList result={analysis.result} />
          <TautomerBlock result={analysis.result} />

          {analysis.result.verdict === "none" && !analysis.result.enolNote && (
            <p className="rounded-xl border border-[var(--border)] p-3 text-xs text-[var(--muted)]">
              Сопряжения нет: либо все связи σ-одинарные, либо двойные связи разнесены на две σ-связи, либо рядом с
              кратной связью нет гетероатома с неподелённой парой. Карбоновая кислота с изолированной COOH тоже сюда
              относится — перекрывание OH с её же C=O считают локальным резонансом карбоксила.
            </p>
          )}

          <OrbitalLegend />
        </div>
      ) : null}
    </div>
  );
}

type ListCard =
  | { status: "loading" }
  | { status: "invalid" }
  | {
      status: "ready";
      svg: string | null;
      verdict: ConjugationVerdict;
      why: string;
      systems: number;
      enol: boolean;
    };

const MAX_LIST = 6;

const LIST_PRESETS: Array<{ label: string; smiles: string[] }> = [
  {
    label: "Набор по типам",
    smiles: ["COC=C", "C=CC(=O)O", "CC(=O)CC(=O)O", "CC(O)=CC(=O)O", "Oc1ccccc1", "[O-][N+](=O)c1ccccc1"],
  },
  {
    label: "Ароматика и кольца",
    smiles: ["c1ccccc1", "Cc1ccccc1", "C=Cc1ccccc1", "Oc1ccccc1", "[O-][N+](=O)c1ccccc1", "C1C=CC=C1"],
  },
];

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
 * шести молекул не берём, иначе карточки на телефоне выдавливают ввод. Если
 * RDKit не загрузился, карточки остаются без картинок, но с вердиктом и
 * объяснением — список всё равно можно сверить.
 */
export function ConjugationListPanel({ className }: { className?: string }) {
  const [input, setInput] = useState("");
  const [list, setList] = useState<string[]>([]);
  const [cards, setCards] = useState<Record<string, ListCard>>({});
  const [note, setNote] = useState("");
  const [textOnly, setTextOnly] = useState(false);

  const parsed = useMemo(() => parseSmilesList(input), [input]);

  useEffect(() => {
    if (!list.length) return;
    let alive = true;

    void (async () => {
      for (const smiles of list) {
        setCards((prev) => ({ ...prev, [smiles]: { status: "loading" } }));
        const base = await renderMolecule(smiles, { width: 420, height: 280 });
        if (!alive) return;
        const rdkitGraph = base ? graphFromRdkitJson(base.json) : null;
        const graph = rdkitGraph ?? graphFromSmiles(smiles);
        if (!graph) {
          setCards((prev) => ({ ...prev, [smiles]: { status: "invalid" } }));
          continue;
        }
        const result = analyzeConjugation(graph);

        // Без RDKit-графа подсветку не рисуем: индексы атомов не с чем сверить.
        if (!rdkitGraph) {
          setTextOnly(true);
          setCards((prev) => ({
            ...prev,
            [smiles]: {
              status: "ready",
              svg: base?.svg ?? null,
              verdict: result.verdict,
              why: result.verdictWhy,
              systems: result.systems.length,
              enol: Boolean(result.enolNote ?? result.tautomerNote),
            },
          }));
          continue;
        }

        const plan = planHighlights(result);
        let svg = base?.svg ?? "";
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
            why: result.verdictWhy,
            systems: result.systems.length,
            enol: Boolean(result.enolNote ?? result.tautomerNote),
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
          структура с подсветкой (если RDKit загрузился) и вердикт, чтобы сверить строки между собой.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--muted)]">Готовые наборы:</span>
        {LIST_PRESETS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => setInput(preset.smiles.join("\n"))}
            className="rounded-full border border-[var(--border)] px-2.5 py-1 text-xs font-semibold hover:border-[var(--accent)]"
          >
            {preset.label}
          </button>
        ))}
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

      {textOnly && list.length > 0 && (
        <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
          RDKit не загрузился — картинок нет. Вердикты посчитаны по SMILES, объяснение есть в каждой карточке.
        </p>
      )}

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
                  ) : card?.status === "ready" ? (
                    <p className="px-1 text-left text-[11px] leading-snug text-slate-600">{card.why}</p>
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
