"use client";

import { useState } from "react";
import { checkBloodAnswer, type BloodCalcTask } from "./blood-tasks";

/**
 * Тренажёр расчётной задачи по крови: условие → ответ с допуском → разбор,
 * какие границы нормы нарушены. Проверка детерминирована (формула + допуск),
 * поэтому не идёт через ИИ.
 */
export default function BloodCalcTrainer({
  task,
  onDone,
}: {
  task: BloodCalcTask;
  onDone?: (verdict: "pass" | "fail") => void;
}) {
  const [value, setValue] = useState("");
  const [submitted, setSubmitted] = useState(false);
  const [result, setResult] = useState<ReturnType<typeof checkBloodAnswer> | null>(null);

  function submit() {
    const num = Number(value);
    if (!Number.isFinite(num)) return;
    const check = checkBloodAnswer(task, num);
    setResult(check);
    setSubmitted(true);
    onDone?.(check.check.correct ? "pass" : "fail");
  }

  const [low, high] =
    task.sex === "male" ? [4.0, 5.0] : [3.7, 4.7];

  return (
    <div className="card space-y-4 p-4" aria-label={`Расчётная задача по крови №${task.id}`}>
      <div>
        <h3 className="font-bold text-[var(--text)]">Расчётная задача по крови №{task.id}</h3>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{task.statement}</p>
      </div>

      <div className="space-y-2">
        <label htmlFor={`blood-calc-${task.id}`} className="text-sm font-medium text-[var(--text)]">
          Эритроцитов в 1 л (×10¹²/л):
        </label>
        <div className="flex gap-2">
          <input
            id={`blood-calc-${task.id}`}
            type="number"
            step="0.01"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            className="w-40 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
            aria-label="Ответ: число эритроцитов в 1 литре, ×10¹²/л"
          />
          <button
            type="button"
            onClick={submit}
            className="rounded-xl border border-[var(--primary)] bg-[var(--primary)] px-4 py-2 text-sm font-bold text-white"
          >
            Проверить расчёт
          </button>
        </div>
        <p className="text-xs text-[var(--muted)]">
          Норма для {task.sex === "male" ? "мужчин" : "женщин"}: {low}–{high} ×10¹²/л, допуск ±
          {Math.round(task.tolerance * 100)} %.
        </p>
      </div>

      {result ? (
        <div className="space-y-2" role="status" aria-live="polite">
          <p
            className={
              "text-sm font-bold " +
              (result.check.correct ? "text-[var(--status-ok-fg)]" : "text-[var(--status-err-fg, #c0392b)]")
            }
          >
            {result.summary}
          </p>
          {result.check.withinTolerance && result.check.deviation > 0 ? (
            <p className="text-xs text-[var(--muted)]">
              Отклонение от эталона: {(result.check.deviation * 100).toFixed(1)} %.
            </p>
          ) : null}
          <details className="text-sm text-[var(--muted)]">
            <summary className="cursor-pointer font-medium text-[var(--text)]">Пошаговое решение</summary>
            <ol className="mt-2 space-y-1">
              {task.steps.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          </details>
        </div>
      ) : (
        <p className="text-xs text-[var(--muted)]">
          {submitted ? "Отметьте ответ — итог выше." : "Введите ответ и нажмите «Проверить расчёт»."}
        </p>
      )}
    </div>
  );
}
