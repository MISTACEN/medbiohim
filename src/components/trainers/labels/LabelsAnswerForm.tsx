"use client";

/**
 * Ответ на задание «Подписи (выбор)»: по одному select на метку.
 *
 * Варианты — настоящие подписи этой же легенды (сервер добавляет чужие только
 * при нехватке до четырёх). До ответа эталона нет; после — рядом с каждым
 * полем видно, верно ли сопоставлена метка, а полный список подписей рисует
 * родительская карточка блоком «Подписи (эталон)».
 */
import { useState } from "react";

import { Check, X } from "lucide-react";

import {
  parseLabelAnswer,
  slotAnswerLine,
  slotCorrect,
  slotTitle,
  type LegendSlot,
} from "./legend";

type LabelsAnswerFormProps = {
  slots: LegendSlot[];
  /** Настоящие подписи этой легенды: те же тексты, что в ключе сервера. */
  options: string[];
  answered: boolean;
  answer?: string | null;
  working?: boolean;
  selectClassName: string;
  onAnswer: (value: string) => void;
};

export function LabelsAnswerForm({
  slots,
  options,
  answered,
  answer,
  working = false,
  selectClassName,
  onAnswer,
}: LabelsAnswerFormProps) {
  const [values, setValues] = useState<Record<string, string>>({});
  // После ответа источник истины — сохранённый ответ, а не состояние формы.
  const chosen = answered ? parseLabelAnswer(answer) : values;
  const ready = slots.every((slot) => Boolean(values[slot.key]));

  return (
    <div className="mt-4 space-y-3">
      {slots.map((slot) => {
        const picked = chosen[slot.key] ?? "";
        const verdict = answered ? slotCorrect(slot, picked) : null;
        return (
          <div key={slot.key} className="space-y-1">
            <label className="text-sm font-medium text-slate-700" htmlFor={`labels-${slot.key}`}>
              {slotTitle(slot)}
            </label>
            <div className="flex items-center gap-2">
              <select
                id={`labels-${slot.key}`}
                aria-label={slotTitle(slot)}
                value={picked}
                disabled={answered || working}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, [slot.key]: event.target.value }))
                }
                className={selectClassName}
              >
                <option value="">— выберите подпись —</option>
                {options.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              {verdict === true ? (
                <Check className="h-4 w-4 shrink-0 text-[var(--status-ok-fg)]" aria-label="верно" />
              ) : verdict === false ? (
                <X className="h-4 w-4 shrink-0 text-[var(--status-critical-fg)]" aria-label="неверно" />
              ) : null}
            </div>
            {answered ? (
              <p className="text-xs text-slate-500">
                {verdict ? "Верно" : "Неверно"}
              </p>
            ) : null}
          </div>
        );
      })}
      {!answered && (
        <button
          onClick={() =>
            void onAnswer(slots.map((slot) => slotAnswerLine(slot, values[slot.key] ?? "")).join("\n"))
          }
          disabled={!ready || working}
          className="btn-primary mt-2"
        >
          Ответить
        </button>
      )}
    </div>
  );
}
