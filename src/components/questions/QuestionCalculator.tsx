"use client";

/**
 * «Калькулятор» в карточке задания (Ф9-16).
 *
 * Идея: студент не переписывает числа из условия руками — при открытии
 * подбирается калькулятор по ключевым словам задачи и подставляются числа
 * из текста. Панель разворачивается ПОД заданием, а не поверх: решение
 * должно оставаться видимым. Всё, что подобрано автоматически, можно
 * поправить вручную — калькулятор остаётся обычной формой.
 */
import { useMemo, useState } from "react";
import { Calculator } from "lucide-react";
import { computeCalculator, listCalculators, type CalculatorView } from "@/lib/api/calculators";
import { extractNumbers, pickCalculator, prefillFields } from "@/lib/calc-match";

function prettyResult(data: any): string {
  const value = data?.result ?? data?.value ?? data?.output ?? data;
  if (value == null) return "—";
  if (typeof value === "number") return String(Number(value.toFixed(4)));
  if (typeof value === "object") return Object.entries(value).map(([k, v]) => `${k}: ${v}`).join(" · ");
  return String(value);
}

export default function QuestionCalculator({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CalculatorView[] | null>(null);
  const [chosen, setChosen] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});
  const [result, setResult] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const numbers = useMemo(() => extractNumbers(text), [text]);
  const current = useMemo(() => items?.find((item) => item.id === chosen) || null, [items, chosen]);

  async function ensureLoaded() {
    if (items) return items;
    const response: any = await listCalculators();
    const list = (response?.data?.items || []) as CalculatorView[];
    setItems(list);
    return list;
  }

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    const list = await ensureLoaded();
    if (!list.length) return;
    const match = pickCalculator(text, list);
    const id = match?.id || "";
    setChosen(id);
    setValues(match ? prefillFields(match, numbers) : {});
    setResult(null);
  }

  function choose(id: string) {
    setChosen(id);
    const item = (items || []).find((entry) => entry.id === id) || null;
    setValues(item ? prefillFields(item, numbers) : {});
    setResult(null);
  }

  async function run() {
    if (!chosen) return;
    setBusy(true);
    const response: any = await computeCalculator(chosen, values);
    setBusy(false);
    setResult(response?.ok ? prettyResult(response.data) : String(response?.error?.message || "Не удалось посчитать"));
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void toggle()}
        className="mt-3 ml-1.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--muted)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]"
        data-testid="question-calculator"
      >
        <Calculator className="h-3.5 w-3.5" />
        {open ? "Скрыть калькулятор" : "Калькулятор"}
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-indigo-100 bg-[var(--primary-soft)]/40 p-3" data-testid="question-calculator-panel">
          {numbers.length > 0 && (
            <p className="mb-2 text-[11px] text-[var(--muted)]">Числа из условия: {numbers.join(", ")} — подставлю в поля, если подходят по диапазону</p>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs">
              <span className="mb-1 block text-[var(--muted)]">Калькулятор</span>
              <select
                value={chosen}
                onChange={(event) => choose(event.target.value)}
                className="min-h-[40px] rounded-xl border border-[var(--border)] bg-white px-2 text-xs"
              >
                <option value="">— выберите —</option>
                {(items || []).map((item) => <option key={item.id} value={item.id}>{item.name || item.id}</option>)}
              </select>
            </label>
            {(current?.fields || []).map((field) => (
              <label key={field.key} className="text-xs">
                <span className="mb-1 block text-[var(--muted)]">{field.label}</span>
                <input
                  type="number"
                  inputMode="decimal"
                  value={values[field.key] ?? ""}
                  min={field.min}
                  max={field.max}
                  step={field.step}
                  onChange={(event) => setValues((prev) => ({ ...prev, [field.key]: event.target.value }))}
                  className="min-h-[40px] w-32 rounded-xl border border-[var(--border)] bg-white px-2 text-sm"
                />
              </label>
            ))}
            <button
              type="button"
              onClick={() => void run()}
              disabled={!chosen || busy}
              className="min-h-[40px] rounded-xl bg-slate-900 px-3 text-xs font-bold text-white disabled:opacity-40"
              data-testid="question-calculator-run"
            >
              {busy ? "Считаю…" : "Рассчитать"}
            </button>
            {result && <p className="text-sm font-semibold" data-testid="question-calculator-result">= {result}</p>}
          </div>
        </div>
      )}
    </>
  );
}
