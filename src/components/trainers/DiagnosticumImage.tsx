"use client";

/**
 * Изображение микропрепарата в задании: снимок или честная заглушка.
 *
 * Ф3-06: основной кадр задания открывается в том же полноэкранном просмотрщике,
 * что и кадры в изучении — зум, панорама, полноэкранный режим и клавиши
 * (`+`, `-`, `0`, `F`). Раньше здесь был простой `<img>`, увеличить препарат
 * во время диагностики было нельзя.
 */
import { ImageLightbox } from "@/components/media/ImageLightbox";

export function DiagnosticumImage({ url, busy }: { url: string | null; busy: boolean }) {
  return (
    <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-slate-50">
      {url ? (
        <ImageLightbox
          src={url}
          alt="Микропрепарат для диагностики"
          title="Микропрепарат"
          caption="Нажмите на снимок, чтобы увеличить"
          className="w-full"
          imageClassName="max-h-[420px] w-full object-contain"
        />
      ) : (
        <div className="flex h-64 items-center justify-center text-sm text-slate-400">
          {busy ? "Загрузка изображения…" : "Изображение недоступно"}
        </div>
      )}
    </div>
  );
}
