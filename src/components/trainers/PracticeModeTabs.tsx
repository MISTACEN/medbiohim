"use client";

/**
 * Ф3-04: полоса режимов практики вынесена из `HistologyTrainer`.
 *
 * Раннер, история и режимы жили в одном файле и упирались в бюджет 600 строк;
 * вкладки — самая независимая часть экрана. Поведение прежнее: роль `tab`,
 * стрелки/Home/End (B-125) и те же подписи.
 */
import type { KeyboardEvent } from "react";

/** Режимы практики: диагностикум и своя серия — один выбор, а не два блока. */
export const PRACTICE_MODES = [
  { id: "complex", label: "Разбор" },
  { id: "exam", label: "Экзамен" },
  { id: "electronogram", label: "Электронограммы" },
  { id: "labels", label: "Подписи" },
  { id: "cards", label: "Своя серия" },
  { id: "atlas", label: "Атлас" },
] as const;

export type PracticeMode = (typeof PRACTICE_MODES)[number]["id"];

/** Одна строка вместо абзаца: подсказка меняется вместе с выбранным режимом. */
export const PRACTICE_HINTS: Record<PracticeMode, string> = {
  complex: "Разбор: препарат, структуры и утверждения в одном задании, с методичкой.",
  exam: "Экзамен: без подсказок и эталонов; длина серии и таймер — до старта.",
  electronogram: "Электронограммы: отдельный банк структур, без подсказок.",
  labels: "Подписи: сопоставьте метку (А, Б, 1…) с настоящей подписью из легенды; эталон — после ответа.",
  cards: "Своя серия: тип, режим ответа, количество и темы.",
  atlas: "Атлас: все препараты курса с карточками и методичками.",
};

/**
 * Клавиатурная навигация по вкладкам режимов: стрелки и Home/End.
 * `role="tab"` без этого не даёт перейти на соседний режим без мыши (B-125).
 */
function handlePracticeKeys(
  event: KeyboardEvent<HTMLDivElement>,
  ids: readonly string[],
  current: string,
  select: (id: string) => void,
) {
  const index = ids.indexOf(current);
  let next = -1;
  if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % ids.length;
  else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + ids.length) % ids.length;
  else if (event.key === "Home") next = 0;
  else if (event.key === "End") next = ids.length - 1;
  if (next < 0) return;
  event.preventDefault();
  select(ids[next]);
  document.getElementById(`practice-tab-${ids[next]}`)?.focus();
}

export function PracticeModeTabs({
  practice,
  onSelect,
}: {
  practice: PracticeMode;
  onSelect: (id: PracticeMode) => void;
}) {
  return (
    <div
      className="flex flex-wrap gap-2"
      role="tablist"
      aria-label="Режим практики"
      aria-orientation="horizontal"
      onKeyDown={(event) =>
        handlePracticeKeys(event, PRACTICE_MODES.map((item) => item.id), practice, (id) =>
          onSelect(id as PracticeMode),
        )
      }
    >
      {PRACTICE_MODES.map((item) => (
        <button
          key={item.id}
          id={`practice-tab-${item.id}`}
          type="button"
          role="tab"
          aria-selected={practice === item.id}
          aria-controls={`practice-panel-${item.id}`}
          tabIndex={practice === item.id ? 0 : -1}
          onClick={() => onSelect(item.id)}
          className={
            "rounded-full border px-3 py-1.5 text-sm font-semibold transition " +
            (practice === item.id
              ? "border-indigo-400 bg-indigo-50 text-indigo-800"
              : "border-[var(--border)] bg-white text-slate-600 hover:border-indigo-200")
          }
        >
          {item.label}
        </button>
      ))}
    </div>
  );
}
