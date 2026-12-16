"use client";

/**
 * Интерактивный слой указателей на снимке (п. 31 кампании).
 *
 * Раньше указатели были неподвижными кружками с `title`: на телефоне подсказка
 * не появляется, а с легендой маркер никак не связан. Теперь каждый маркер —
 * кнопка: нажатие выбирает структуру (повторное — снимает выбор), выбранный
 * маркер подсвечивается и в легенде, стрелки ←/→ перебирают указатели.
 * Перебор и попадание кликом живут в `@/shared/histology/hotspot-marks`.
 */
import type { KeyboardEvent } from "react";

import { hotspotStep, type HotspotMark } from "@/shared/histology/hotspot-marks";

type Props = {
  marks: HotspotMark[];
  /** Позиция выбранного указателя в массиве `marks`; `null` — ничего не выбрано. */
  active: number | null;
  onSelect: (position: number | null) => void;
};

export function HotspotLayer({ marks, active, onSelect }: Props) {
  if (!marks.length) return null;

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "ArrowRight" && event.key !== "ArrowLeft") return;
    event.preventDefault();
    onSelect(hotspotStep(marks.length, active, event.key === "ArrowRight" ? 1 : -1));
  }

  return (
    <div className="absolute inset-0" data-hotspot-layer="" onKeyDown={handleKeyDown}>
      {marks.map((mark, position) => {
        const isActive = active === position;
        return (
          <button
            key={mark.index}
            type="button"
            data-hotspot={mark.index}
            aria-label={`Указатель ${mark.index}: ${mark.label}`}
            aria-pressed={isActive}
            title={mark.label}
            onClick={(event) => {
              event.stopPropagation();
              onSelect(isActive ? null : position);
            }}
            className={
              "absolute inline-flex h-6 w-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[10px] font-bold shadow transition-transform " +
              (isActive
                ? "scale-125 border-[var(--primary-solid)] bg-white text-[var(--primary-solid)]"
                : "border-white/80 bg-[var(--primary-solid)] text-white")
            }
            style={{ left: mark.left, top: mark.top }}
          >
            {mark.index}
          </button>
        );
      })}
    </div>
  );
}
