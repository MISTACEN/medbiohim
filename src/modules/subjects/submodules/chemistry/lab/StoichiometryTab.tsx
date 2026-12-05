"use client";

/**
 * Вкладка «Стехиометрия»: уравнение реакции + масса известного реагента →
 * масса и количество искомого продукта с пошаговым разбором.
 *
 * Панель не заменяет решатель уравнений (раздел «Реакции») и калькуляторы
 * растворов (раздел «Растворы»): здесь считается только количественная задача
 * по массе, а коэффициенты либо подбираются автоматически, либо проверяются,
 * если студент ввёл их сам.
 */
import { useMemo, useState } from "react";
import { Scale, TriangleAlert } from "lucide-react";

import { readReaction, molarMassOf, stoichiometry, type ReactionDisplay, type StoichiometryResult } from "@/lib/chemistry/stoichiometry";
import { ExportRow, Field } from "./ui";
import { download, fmt } from "./model";

type Example = {
  label: string;
  equation: string;
  masses: Record<string, string>;
  target: string;
};

const EXAMPLES: Example[] = [
  { label: "H2 + O2 → H2O", equation: "H2 + O2 -> H2O", masses: { H2: "4" }, target: "H2O" },
  { label: "Fe2O3 + Al", equation: "Fe2O3 + Al -> Fe + Al2O3", masses: { Fe2O3: "16" }, target: "Fe" },
  { label: "CaCO3 → CaO", equation: "CaCO3 -> CaO + CO2", masses: { CaCO3: "100" }, target: "CaO" },
  { label: "Zn + HCl", equation: "Zn + HCl -> ZnCl2 + H2", masses: { Zn: "6.5" }, target: "H2" },
];

export function StoichiometryTab() {
  const [equation, setEquation] = useState(EXAMPLES[0].equation);
  const [masses, setMasses] = useState<Record<string, string>>(EXAMPLES[0].masses);
  const [target, setTarget] = useState(EXAMPLES[0].target);

  const reaction = useMemo(() => {
    try {
      return { ok: true as const, data: readReaction(equation) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : "Не удалось разобрать уравнение" };
    }
  }, [equation]);

  const products = reaction.ok ? reaction.data.products.map((term) => term.formula) : [];
  // Цель могла исчезнуть при смене уравнения — берём первый продукт.
  const activeTarget = products.includes(target) ? target : products[0] ?? "";

  const known = useMemo(() => {
    if (!reaction.ok) return [];
    return reaction.data.reactants
      .map((term) => ({ formula: term.formula, mass: Number(masses[term.formula] ?? 0) }))
      .filter((item) => Number.isFinite(item.mass) && item.mass > 0);
  }, [reaction, masses]);

  const result = useMemo(() => {
    if (!reaction.ok) return { ok: false as const, message: reaction.message };
    if (known.length === 0) {
      return { ok: false as const, message: "Укажите массу хотя бы одного реагента — без навески расчёт невозможен." };
    }
    try {
      return { ok: true as const, data: stoichiometry({ equation, known, target: activeTarget }) };
    } catch (error) {
      return { ok: false as const, message: error instanceof Error ? error.message : "Не удалось рассчитать" };
    }
  }, [reaction, known, equation, activeTarget]);

  function applyExample(example: Example) {
    setEquation(example.equation);
    setMasses(example.masses);
    setTarget(example.target);
  }

  function exportCsv(data: StoichiometryResult, display: ReactionDisplay) {
    const rows = [
      ...display.reactants
        .filter((term) => data.known.some((item) => item.formula === term.formula))
        .map((term) => {
          const item = data.known.find((candidate) => candidate.formula === term.formula);
          return {
            "Вещество": term.formula,
            "Роль": item?.excess ? "реагент (избыток)" : "реагент",
            "M, г/моль": fmt(molarMassOf(term.formula).mass, 3),
            "n, моль": fmt(item?.moles ?? 0, 3),
            "m, г": fmt(item?.mass ?? 0, 3),
          };
        }),
      {
        "Вещество": data.target.formula,
        "Роль": "продукт",
        "M, г/моль": fmt(data.target.molarMass, 3),
        "n, моль": fmt(data.target.moles, 3),
        "m, г": fmt(data.target.mass, 3),
      },
    ];
    download("stoichiometry", rows, [
      { key: "Вещество", label: "Вещество" },
      { key: "Роль", label: "Роль" },
      { key: "M, г/моль", label: "M, г/моль" },
      { key: "n, моль", label: "n, моль" },
      { key: "m, г", label: "m, г" },
    ]);
  }

  return (
    <div className="space-y-4">
      <label className="block text-sm">
        <span className="mb-1 block font-medium text-[var(--muted)]">
          Уравнение реакции (знак «-&gt;», «→» или «=»; коэффициенты можно не писать)
        </span>
        <input
          type="text"
          value={equation}
          onChange={(event) => setEquation(event.target.value)}
          placeholder="H2 + O2 -> H2O"
          spellCheck={false}
          autoComplete="off"
          className="w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2 font-mono text-sm"
        />
      </label>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs text-[var(--muted)]">Примеры:</span>
        {EXAMPLES.map((example) => (
          <button
            key={example.equation}
            type="button"
            onClick={() => applyExample(example)}
            className="rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-semibold hover:bg-slate-50"
          >
            {example.label}
          </button>
        ))}
      </div>

      {reaction.ok ? (
        <>
          <div className="rounded-xl border border-[var(--border)] bg-slate-50 p-3">
            <div className="text-xs font-semibold uppercase tracking-wider text-[var(--muted)]">
              {reaction.data.coefficientsFromInput ? "Уравнение с вашими коэффициентами" : "Уравнение подобрано решателем"}
            </div>
            <p className="mt-1 font-mono text-sm font-bold">{reaction.data.balanced}</p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {reaction.data.reactants.map((term) => (
              <Field
                key={term.formula}
                label={`Масса ${term.formula} (0 — не учитывать)`}
                value={Number(masses[term.formula] ?? 0)}
                onChange={(value) =>
                  setMasses((previous) => ({ ...previous, [term.formula]: Number.isFinite(value) ? String(value) : "0" }))
                }
                unit="г"
              />
            ))}
            <label className="text-sm">
              <span className="mb-1 block font-medium text-[var(--muted)]">Что ищем</span>
              <select
                value={activeTarget}
                onChange={(event) => setTarget(event.target.value)}
                className="w-full rounded-xl border border-[var(--border)] bg-white px-3 py-2"
              >
                {products.map((formula) => (
                  <option key={formula} value={formula}>{formula}</option>
                ))}
              </select>
            </label>
          </div>
        </>
      ) : null}

      {!result.ok ? (
        <p role="alert" className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
          {result.message}
        </p>
      ) : (
        <>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] p-3">
              <div className="text-xs text-[var(--status-ok-fg)]">m({result.data.target.formula})</div>
              <div className="text-2xl font-bold tabular-nums text-[var(--status-ok-fg)]">{fmt(result.data.target.mass, 3)} г</div>
              <div className="text-xs text-[var(--status-ok-fg)]">n = {fmt(result.data.target.moles, 3)} моль</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <div className="text-xs text-[var(--muted)]">M({result.data.target.formula})</div>
              <div className="text-xl font-bold tabular-nums">{fmt(result.data.target.molarMass, 3)} г/моль</div>
            </div>
            <div className="rounded-xl border border-[var(--border)] p-3">
              <div className="text-xs text-[var(--muted)]">Лимитирующий реагент</div>
              <div className="text-xl font-bold">{result.data.limiting}</div>
              <div className="text-xs text-[var(--muted)]">ξ = {fmt(result.data.extent, 3)} моль реакции</div>
            </div>
          </div>

          {result.data.known.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[420px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wider text-slate-500">
                  <tr>
                    <th className="px-3 py-2">Реагент</th>
                    <th className="px-3 py-2 text-right">M, г/моль</th>
                    <th className="px-3 py-2 text-right">n, моль</th>
                    <th className="px-3 py-2 text-right">m вступило, г</th>
                    <th className="px-3 py-2 text-right">остаток, г</th>
                  </tr>
                </thead>
                <tbody>
                  {result.data.known.map((item) => (
                    <tr key={item.formula} className={item.excess ? "bg-[var(--status-warn-bg)]/40" : ""}>
                      <td className="border-t border-[var(--border)] px-3 py-2 font-mono font-medium">{item.formula}</td>
                      <td className="border-t border-[var(--border)] px-3 py-2 text-right tabular-nums">{fmt(item.molarMass, 3)}</td>
                      <td className="border-t border-[var(--border)] px-3 py-2 text-right tabular-nums">{fmt(item.moles, 3)}</td>
                      <td className="border-t border-[var(--border)] px-3 py-2 text-right tabular-nums">{fmt(item.consumedMass, 3)}</td>
                      <td className="border-t border-[var(--border)] px-3 py-2 text-right tabular-nums">
                        {item.excess ? `${fmt(item.excessMass, 3)} · избыток` : "0"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="rounded-xl border border-[var(--border)] p-3">
            <div className="text-sm font-semibold">Ход решения</div>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[var(--muted)]">
              {result.data.steps.map((step) => <li key={step}>{step}</li>)}
            </ol>
          </div>

          {result.data.warnings.map((warning) => (
            <p key={warning} className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
              {warning}
            </p>
          ))}

          <div className="flex flex-wrap items-start justify-between gap-2">
            <ul className="max-w-2xl space-y-1 text-xs text-[var(--muted)]">
              {result.data.notes.map((note) => <li key={note}>· {note}</li>)}
            </ul>
            <ExportRow onCsv={() => reaction.ok && exportCsv(result.data, reaction.data)} />
          </div>
        </>
      )}

      <p className="flex items-start gap-2 rounded-xl border border-[var(--border)] p-3 text-xs text-[var(--muted)]">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn-fg)]" />
        <span>
          Массы считаются по средним атомным массам периодической таблицы и выходу 100 %. Расчёт не учитывает
          равновесие, потери и побочные реакции — для реальной навески это верхняя оценка.
        </span>
      </p>

      <p className="flex items-center gap-1.5 text-xs text-[var(--muted)]">
        <Scale className="h-3.5 w-3.5" />
        Если задать массы двух реагентов, выход ограничит тот, которого не хватает; второй останется в избытке.
      </p>
    </div>
  );
}
