"use client";

/**
 * Ф3-03: снимок микропрепарата в карточке повторения.
 *
 * Вынесено из `SrsReview` (бюджет компонента — 600 строк). Показывается на
 * обеих сторонах карточки: вопрос и ответ — это один и тот же препарат.
 * Увеличение — существующий `ImageLightbox`, без вложенной кнопки в кнопку.
 */
import { ImageLightbox } from "@/components/media/ImageLightbox";

export function SrsCardImage({ url }: { url?: string | null }) {
  if (!url) return null;
  return (
    <ImageLightbox
      src={url}
      alt="Микропрепарат к карточке"
      caption="Микропрепарат"
      className="overflow-hidden rounded-xl border border-[var(--border)]"
      imageClassName="max-h-[420px] w-full object-contain"
    />
  );
}
