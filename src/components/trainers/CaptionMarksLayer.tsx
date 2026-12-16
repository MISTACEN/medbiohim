"use client";

/**
 * Слой подписей структур поверх снимка препарата (п. 30 кампании).
 *
 * Подписи — только чтение: редактор ставит точки в `/admin/hotspots`, а здесь
 * они рисуются номерами на своих местах. Слой не перехватывает мышь и палец
 * (`pointer-events-none`), чтобы не мешать зума/панораме просмотрщика.
 */
import type { CaptionMark } from "@/shared/diagnosticum/caption-marks";

type Props = {
  marks: CaptionMark[];
  visible: boolean;
};

export function CaptionMarksLayer({ marks, visible }: Props) {
  if (!visible || !marks.length) return null;
  return (
    <div className="pointer-events-none absolute inset-0" data-caption-marks="" aria-hidden="true">
      {marks.map((mark) => (
        <span
          key={mark.index}
          data-caption-mark={mark.index}
          title={mark.text}
          className="absolute inline-flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border border-white/80 bg-[var(--primary-solid)] text-[10px] font-bold text-white shadow"
          style={{ left: mark.left, top: mark.top }}
        >
          {mark.index}
        </span>
      ))}
    </div>
  );
}
