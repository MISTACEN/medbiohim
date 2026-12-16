"use client";

/**
 * У-805: редактор/просмотр image occlusion — картинка со схемой и слой масок
 * поверх областей. Кнопка «Показать / Скрыть» открывает и прячет ответы.
 *
 * В `SrsReview` не встроен намеренно: он занят и упирается в бюджет 600 строк.
 * Использование: `<OcclusionEditor imageUrl={url} rects={normalizeRects(pixelRects, w, h)} />`.
 */
import { useMemo, useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import {
  maskRectForReview,
  visibleLabelRects,
  type OcclusionRect,
} from "@/lib/image-occlusion";

export type OcclusionEditorProps = {
  imageUrl: string;
  imageAlt?: string;
  /** Прямоугольники в долях 0..1 (можно получить через normalizeRects). */
  rects: readonly OcclusionRect[];
  /** Сначала показывать картинку закрытой масками. */
  initiallyHidden?: boolean;
  className?: string;
};

export function OcclusionEditor({
  imageUrl,
  imageAlt = "Схема к карточке",
  rects,
  initiallyHidden = true,
  className,
}: OcclusionEditorProps) {
  const [hidden, setHidden] = useState(initiallyHidden);
  const masks = useMemo(() => rects.filter((rect) => (rect.kind ?? "mask") === "mask"), [rects]);
  const labels = useMemo(
    () => visibleLabelRects(rects, hidden ? masks : []),
    [rects, masks, hidden],
  );

  return (
    <section
      data-testid="occlusion-editor"
      aria-label="Схема с закрытыми областями"
      className={`rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 ${className ?? ""}`}
    >
      <div className="relative overflow-hidden rounded-xl border border-[var(--border)]">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={imageUrl} alt={imageAlt} className="block w-full select-none" draggable={false} />

        {labels.map((label, index) => (
          <span
            key={`label-${label.id ?? index}`}
            className="pointer-events-none absolute flex items-center justify-center text-[10px] font-semibold text-[var(--text)]"
            style={maskRectForReview(label, index)}
          >
            {label.label ?? ""}
          </span>
        ))}

        {hidden &&
          masks.map((mask, index) => (
            <span
              key={`mask-${mask.id ?? index}`}
              data-testid="occlusion-mask"
              aria-hidden="true"
              className="absolute rounded-xl border border-[var(--border)] bg-[var(--card)]"
              style={maskRectForReview(mask, index)}
            />
          ))}
      </div>

      <div className="mt-3 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setHidden((value) => !value)}
          data-testid="occlusion-toggle"
          className="btn-primary inline-flex min-h-11 items-center gap-1.5 text-sm"
        >
          {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
          {hidden ? "Показать" : "Скрыть"}
        </button>
        <span className="text-xs text-[var(--muted)]">
          {masks.length} област{masks.length === 1 ? "ь" : masks.length < 5 ? "и" : "ей"} закрыто
        </span>
      </div>
    </section>
  );
}
