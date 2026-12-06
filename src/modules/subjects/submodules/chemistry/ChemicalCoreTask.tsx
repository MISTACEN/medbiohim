"use client";

/**
 * Ф4-01: одно химическое задание — один ответ из трёх частей.
 *
 * Формула, строение и расчёт больше не живут в разных вкладках: студент видит
 * все части вопроса сразу, отвечает по порядку и не переключает контекст.
 * Что именно нужно в задании, решает `question.parts`: у расчётных задач по
 * растворам и газам третей части нет, у задачи на молярную массу этилового
 * спирта есть все три.
 *
 * Черновик пишется в localStorage по id вопроса и восстанавливается при
 * загрузке: перезагрузка страницы не должна стирать нарисованную структуру.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CheckCircle2, Eraser, XCircle } from "lucide-react";

import StructureCanvas, { type StructureCanvasChange } from "@/components/chemistry/StructureCanvas";
import type { LatticeBond } from "@/lib/chem-lattice";
import { formulaToUnicode } from "@/lib/chemistry/formula";
import type { PracticeQuestion } from "@/lib/chemistry/practice";
import {
  checkFormulaPart,
  checkStructurePart,
  PART_LABEL,
  type PartCheck,
} from "@/lib/chemistry/task-parts";
import {
  clearDraft,
  hasDraftContent,
  readDraft,
  writeDraft,
} from "@/lib/chemistry/answer-draft";

type Snapshot = { atoms: Record<string, string>; bonds: LatticeBond[] };

const EMPTY_CHECK: PartCheck = { status: "empty" };

function Verdict({ check, emptyLabel }: { check: PartCheck; emptyLabel: string }) {
  if (check.status === "empty") return <span className="text-xs text-slate-400">{emptyLabel}</span>;
  if (check.status === "correct") {
    return (
      <span className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--status-ok-fg)]">
        <CheckCircle2 className="h-4 w-4" /> {PART_LABEL.correct}
      </span>
    );
  }
  return (
    <span
      className={
        check.status === "invalid"
          ? "text-xs font-semibold text-[var(--status-warn-fg)]"
          : "inline-flex items-center gap-1 text-xs font-semibold text-[var(--status-critical-fg)]"
      }
    >
      {check.status === "incorrect" ? <XCircle className="h-4 w-4" /> : null}
      {check.message || PART_LABEL[check.status]}
    </span>
  );
}

function PartHead({ number, title, hint }: { number: number; title: string; hint?: string }) {
  return (
    <div className="flex flex-wrap items-baseline gap-2">
      <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
        {number}
      </span>
      <span className="text-sm font-semibold text-slate-700">{title}</span>
      {hint ? <span className="text-xs text-slate-500">{hint}</span> : null}
    </div>
  );
}

export function ChemicalCoreTask({
  question,
  value,
  onChange,
  disabled,
}: {
  question: PracticeQuestion;
  /** Числовая часть ответа: её проверяет и экспортирует PracticeRunner. */
  value: string;
  onChange: (next: string) => void;
  disabled?: boolean;
}) {
  const parts = question.parts;
  const formulaPart = parts?.formula;
  const structurePart = parts?.structure;

  const [formula, setFormula] = useState("");
  const [structure, setStructure] = useState<Snapshot>({ atoms: {}, bonds: [] });
  const [drawnFormula, setDrawnFormula] = useState("");
  const [formulaCheck, setFormulaCheck] = useState<PartCheck>(EMPTY_CHECK);
  const [structureCheck, setStructureCheck] = useState<PartCheck>(EMPTY_CHECK);
  const [restoredAt, setRestoredAt] = useState<number | null>(null);
  // id вопроса, для которого черновик уже прочитан. До этого рисунок не
  // монтируем: редактор берёт начальное состояние один раз, и если смонтировать
  // его раньше восстановления, черновик в холст не попадёт.
  const [restoredId, setRestoredId] = useState<string | null>(null);

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  // Восстановление черновика при смене вопроса (и при загрузке страницы).
  useEffect(() => {
    const draft = readDraft(question.id);
    if (!draft || !hasDraftContent(draft)) {
      setFormula("");
      setStructure({ atoms: {}, bonds: [] });
      setDrawnFormula("");
      setRestoredAt(null);
      setFormulaCheck(EMPTY_CHECK);
      setStructureCheck(EMPTY_CHECK);
      setRestoredId(question.id);
      return;
    }
    setFormula(draft.formula);
    setStructure(draft.structure);
    setRestoredAt(draft.savedAt || null);
    setFormulaCheck(EMPTY_CHECK);
    setStructureCheck(EMPTY_CHECK);
    setRestoredId(question.id);
    // Расчётную часть поднимаем в родителя: иначе после reload «Проверить
    // заполненные» считает задание пустым, хотя число на экране есть.
    if (draft.calculation && !value) onChangeRef.current(draft.calculation);
    // value намеренно не в зависимостях: восстановление — один раз на вопрос.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id]);

  const atomsKey = useMemo(() => JSON.stringify(structure.atoms), [structure.atoms]);
  const bondsKey = useMemo(() => JSON.stringify(structure.bonds), [structure.bonds]);

  // Сохранение черновика: любое изменение любой части переписывает запись.
  // До восстановления не сохраняем: иначе пустое начальное состояние затёрло
  // бы прочитанный черновик.
  useEffect(() => {
    if (disabled || restoredId !== question.id) return;
    const draft = {
      formula,
      structure,
      calculation: value,
    };
    if (!hasDraftContent({ ...draft, version: 1, savedAt: 0 })) {
      clearDraft(question.id);
      return;
    }
    writeDraft(question.id, draft);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [question.id, formula, atomsKey, bondsKey, value, disabled, restoredId]);

  const handleStructureChange = useCallback((payload: StructureCanvasChange) => {
    setStructure({ atoms: payload.atoms, bonds: payload.bonds });
    setDrawnFormula(payload.formula);
    setStructureCheck(EMPTY_CHECK);
  }, []);

  function checkFormula() {
    if (!formulaPart) return;
    setFormulaCheck(checkFormulaPart(formulaPart.expected, formula));
  }

  function checkStructure() {
    if (!structurePart) return;
    setStructureCheck(checkStructurePart(structurePart.expectedFormula, drawnFormula));
  }

  function resetStructure() {
    setStructure({ atoms: {}, bonds: [] });
    setDrawnFormula("");
    setStructureCheck(EMPTY_CHECK);
  }

  const restoreLabel = restoredAt
    ? new Date(restoredAt).toLocaleString("ru-RU", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" })
    : null;

  return (
    <div className="space-y-4">
      {restoreLabel ? (
        <p className="rounded-xl border border-dashed border-indigo-200 bg-indigo-50/50 px-3 py-2 text-xs text-indigo-700">
          Черновик ответа восстановлен — сохранён {restoreLabel}. Можно продолжать с того же места.
        </p>
      ) : null}

      {formulaPart ? (
        <section className="space-y-2">
          <PartHead number={1} title="Формула" hint={formulaPart.hint} />
          <div className="flex flex-wrap items-start gap-2">
            <textarea
              value={formula}
              disabled={disabled}
              onChange={(event) => {
                setFormula(event.target.value);
                setFormulaCheck(EMPTY_CHECK);
              }}
              onBlur={() => {
                const formatted = formulaToUnicode(formula);
                if (formatted !== formula) setFormula(formatted);
              }}
              rows={2}
              aria-label="Формула вещества"
              placeholder="Например, C6H12O6"
              className="min-w-56 flex-1 rounded-xl border border-[var(--border)] bg-white px-3 py-2 font-mono text-sm outline-none focus:border-indigo-400"
            />
            <button
              type="button"
              onClick={checkFormula}
              disabled={disabled || !formula.trim()}
              className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              Проверить формулу
            </button>
          </div>
          {formula.trim() ? (
            <p className="text-xs text-slate-500">
              Так это прочитает проверяющий: <span className="font-medium text-slate-700">{formulaToUnicode(formula)}</span>
            </p>
          ) : null}
          <Verdict check={formulaCheck} emptyLabel="Пока не проверяли" />
        </section>
      ) : null}

      {structurePart ? (
        <section className="space-y-2">
          <PartHead number={formulaPart ? 2 : 1} title="Строение" hint={structurePart.hint} />
          {restoredId === question.id ? (
            <StructureCanvas
              key={question.id}
              embedded
              initial={structure}
              onChange={handleStructureChange}
            />
          ) : (
            <p className="rounded-xl border border-dashed px-3 py-2 text-xs text-slate-500">Открываю черновик рисунка…</p>
          )}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={checkStructure}
              disabled={disabled || !drawnFormula}
              className="rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              Проверить строение
            </button>
            <button
              type="button"
              onClick={resetStructure}
              disabled={disabled}
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border)] px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
            >
              <Eraser className="h-3.5 w-3.5" /> Очистить рисунок
            </button>
            <span className="text-xs text-slate-500">
              Состав по рисунку: <span className="font-mono font-semibold">{drawnFormula || "—"}</span>
            </span>
          </div>
          <Verdict check={structureCheck} emptyLabel="Соберите строение и проверьте его" />
        </section>
      ) : null}

      <section className="space-y-2">
        <PartHead
          number={formulaPart ? (structurePart ? 3 : 2) : structurePart ? 2 : 1}
          title="Расчёт"
          hint={`Ответ в ${question.answer.unit}`}
        />
        <label className="flex flex-wrap items-center gap-2">
          <span className="sr-only">Ответ на задачу</span>
          <input
            value={value}
            disabled={disabled}
            onChange={(event) => onChange(event.target.value)}
            inputMode="decimal"
            placeholder={`Ответ, ${question.answer.unit}`}
            aria-label="Числовой ответ"
            className="w-44 rounded-lg border border-[var(--border)] bg-white px-3 py-1.5 text-sm"
          />
          <span className="text-xs text-slate-500">{question.answer.unit}</span>
        </label>
      </section>
    </div>
  );
}

export default ChemicalCoreTask;
