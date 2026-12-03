"use client";

/**
 * Что показываем студенту в переключателе. Остальные режимы (`identify`,
 * `structures`, `differential`, `schema`) остались в API ради старых попыток и
 * ссылок, но в интерфейсе дублируют «разбор препарата».
 *
 * Вынесено из `DiagnosticumRunner`, чтобы раннер укладывался в лимит строк.
 */

import type { DiagnosticumMode, DiagnosticumOverview } from "@/lib/diagnosticum-api";

const STUDENT_MODES: DiagnosticumMode[] = ["complex", "exam", "electronogram"];

/**
 * «Подписи (выбор)» — отдельный режим: он доступен только там, где у карточек
 * есть настоящая легенда (≥2 подписи). Флаг `available` приходит из обзора
 * (`GET /diagnosticum`), поэтому чип честно скрыт, если строить задание не из
 * чего; сервер в этом случае всё равно отвечает 404.
 */
const LABELS_MODE = "labels";

type DiagnosticumModeChipsProps = {
  modes: DiagnosticumOverview["modes"] | undefined;
  mode: DiagnosticumMode;
  onSelect: (mode: DiagnosticumMode) => void;
};

type ModeEntry = { mode: DiagnosticumMode; title: string; available?: boolean };

export function DiagnosticumModeChips({ modes, mode, onSelect }: DiagnosticumModeChipsProps) {
  const entries = (modes ?? []) as ModeEntry[];
  const labelsEntry = entries.find((item) => String(item.mode) === LABELS_MODE);
  const showLabels = Boolean(labelsEntry) && labelsEntry?.available !== false;

  const chipClass = (active: boolean) =>
    "rounded-full border px-3 py-1.5 text-sm font-semibold transition " +
    (active
      ? "border-indigo-300 bg-indigo-50 text-indigo-800"
      : "border-[var(--border)] bg-white text-slate-600 hover:border-indigo-200");

  return (
    <div className="flex flex-wrap gap-2">
      {entries
        .filter((item) => STUDENT_MODES.includes(item.mode))
        .map((item) => (
          <button
            key={item.mode}
            type="button"
            onClick={() => onSelect(item.mode)}
            className={chipClass(mode === item.mode)}
          >
            {item.title}
          </button>
        ))}
      {showLabels ? (
        <button
          key={LABELS_MODE}
          type="button"
          onClick={() => onSelect(LABELS_MODE as unknown as DiagnosticumMode)}
          className={chipClass(String(mode) === LABELS_MODE)}
        >
          {labelsEntry?.title || "Подписи (выбор)"}
        </button>
      ) : null}
    </div>
  );
}
