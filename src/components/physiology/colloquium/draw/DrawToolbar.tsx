"use client";

import { BRUSH_SIZES, DRAW_COLORS, type DrawTool } from "./draw-types";

const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] " +
  "bg-[var(--card)] px-3 text-sm font-semibold text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-50";

export type DrawToolbarProps = {
  tool: DrawTool;
  color: string;
  brushSize: number;
  strokeCount: number;
  canClear: boolean;
  confirmingClear: boolean;
  onTool: (tool: DrawTool) => void;
  onColor: (color: string) => void;
  onSize: (size: number) => void;
  onUndo: () => void;
  onRequestClear: () => void;
  onConfirmClear: () => void;
  onCancelClear: () => void;
};

/** Панель инструментов: кисть/ластик, 6 цветов, 3 толщины, отмена и очистка. */
export default function DrawToolbar(props: DrawToolbarProps) {
  const {
    tool, color, brushSize, strokeCount, canClear, confirmingClear,
    onTool, onColor, onSize, onUndo, onRequestClear, onConfirmClear, onCancelClear,
  } = props;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2" role="toolbar" aria-label="Инструменты рисования">
        <button
          type="button"
          aria-pressed={tool === "pen"}
          onClick={() => onTool("pen")}
          className={BUTTON + (tool === "pen" ? " border-[var(--primary)] text-[var(--primary)]" : "")}
        >
          Кисть
        </button>
        <button
          type="button"
          aria-pressed={tool === "eraser"}
          onClick={() => onTool("eraser")}
          className={BUTTON + (tool === "eraser" ? " border-[var(--primary)] text-[var(--primary)]" : "")}
        >
          Ластик
        </button>
        <span className="mx-1 h-6 w-px bg-[var(--border)]" aria-hidden="true" />
        {DRAW_COLORS.map((item) => (
          <button
            key={item.id}
            type="button"
            aria-label={item.label}
            aria-pressed={color === item.value && tool === "pen"}
            onClick={() => onColor(item.value)}
            style={{ backgroundColor: item.value }}
            className={
              "min-h-11 min-w-11 rounded-full border-2 " +
              (color === item.value && tool === "pen" ? "border-[var(--text)]" : "border-transparent")
            }
          />
        ))}
        <span className="mx-1 h-6 w-px bg-[var(--border)]" aria-hidden="true" />
        {BRUSH_SIZES.map((size) => (
          <button
            key={size}
            type="button"
            aria-label={`Толщина ${size}`}
            aria-pressed={brushSize === size}
            onClick={() => onSize(size)}
            className={BUTTON + (brushSize === size ? " border-[var(--primary)]" : "")}
          >
            <span
              className="block rounded-full bg-current"
              style={{ width: size + 4, height: size + 4 }}
              aria-hidden="true"
            />
          </button>
        ))}
        <button type="button" onClick={onUndo} disabled={strokeCount === 0} className={BUTTON}>
          Отменить штрих
        </button>
        <button
          type="button"
          onClick={onRequestClear}
          disabled={!canClear}
          className={BUTTON}
        >
          Очистить
        </button>
      </div>

      {confirmingClear && (
        <div
          role="alertdialog"
          aria-label="Подтверждение очистки"
          className="flex flex-wrap items-center gap-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3"
        >
          <p className="text-sm text-[var(--text)]">Очистить весь рисунок? Вернуть его будет нельзя.</p>
          <button type="button" onClick={onConfirmClear} className={BUTTON}>
            Да, очистить
          </button>
          <button type="button" onClick={onCancelClear} className={BUTTON}>
            Отмена
          </button>
        </div>
      )}
    </div>
  );
}
