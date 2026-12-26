"use client";

/**
 * Студия «Схемы и маски» (image occlusion): загрузка любой схемы из методички,
 * кликом закрываем подписи, затем проходим самопроверку через OcclusionEditor.
 *
 * Картинка читается в браузере как data URL и никуда не отправляется: ни запросов
 * к серверу, ни расхода ИИ. Демо-режим рисует рефлекторную дугу без внешних файлов.
 */
import { useRef, useState } from "react";
import { Eye, ImagePlus, RotateCcw, Sparkles, Trash2 } from "lucide-react";
import { OcclusionEditor } from "@/components/cards/OcclusionEditor";
import type { OcclusionRect } from "@/lib/image-occlusion";
import {
  addMaskAtPoint,
  demoOcclusionImageUrl,
  DEMO_OCCLUSION_LABELS,
  DEMO_OCCLUSION_RECTS,
} from "@/lib/occlusion-studio";

const MAX_IMAGE_BYTES = 12 * 1024 * 1024;

export function OcclusionStudio() {
  const [imageUrl, setImageUrl] = useState<string>("");
  const [rects, setRects] = useState<OcclusionRect[]>([]);
  const [mode, setMode] = useState<"edit" | "review">("edit");
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  function loadFile(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      setError("Нужен файл изображения (PNG, JPG, WebP, SVG).");
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      setError("Картинка больше 12 МБ — уменьшите разрешение снимка.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setImageUrl(String(reader.result || ""));
      setRects([]);
      setMode("edit");
      setError(null);
    };
    reader.onerror = () => setError("Не удалось прочитать файл изображения.");
    reader.readAsDataURL(file);
  }

  function loadDemo() {
    setImageUrl(demoOcclusionImageUrl());
    setRects([...DEMO_OCCLUSION_RECTS, ...DEMO_OCCLUSION_LABELS]);
    setMode("review");
    setError(null);
  }

  return (
    <div className="space-y-4" data-testid="occlusion-studio">
      <section className="card p-4">
        <h2 className="flex items-center gap-2 text-base font-bold text-[var(--text)]">
          <Eye className="h-5 w-5 text-[var(--primary)]" /> Схемы и маски — повторение с закрытыми подписями
        </h2>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Загрузите схему из методички (анатомия, гистология, физиология, формулы), закройте подписи
          кликами и переключитесь в режим «Проверить себя». Картинка остаётся только в вашем браузере.
        </p>

        <div className="mt-3 flex flex-wrap gap-2">
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label="Выбрать схему"
            onChange={(e) => {
              loadFile(e.target.files?.[0]);
              e.currentTarget.value = "";
            }}
          />
          <button type="button" onClick={() => fileRef.current?.click()} className="btn-primary inline-flex min-h-11 items-center gap-1.5 text-sm">
            <ImagePlus className="h-4 w-4" /> Загрузить схему
          </button>
          <button type="button" onClick={loadDemo} data-testid="occlusion-demo" className="btn-secondary inline-flex min-h-11 items-center gap-1.5 text-sm">
            <Sparkles className="h-4 w-4" /> Демо: рефлекторная дуга
          </button>
          {imageUrl ? (
            <button type="button" onClick={() => { setRects([]); setMode("edit"); }} className="btn-secondary inline-flex min-h-11 items-center gap-1.5 text-sm">
              <RotateCcw className="h-4 w-4" /> Сбросить маски
            </button>
          ) : null}
        </div>
        {error ? <p role="alert" className="mt-3 text-sm text-[var(--status-critical-fg)]">{error}</p> : null}
      </section>

      {imageUrl ? (
        <section className="space-y-3" aria-label="Рабочая область схемы">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              aria-pressed={mode === "edit"}
              onClick={() => setMode("edit")}
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${mode === "edit" ? "border-[var(--primary)] text-[var(--primary)]" : "border-[var(--border)]"}`}
            >
              Редактор масок
            </button>
            <button
              type="button"
              aria-pressed={mode === "review"}
              onClick={() => setMode("review")}
              data-testid="occlusion-review-mode"
              className={`rounded-xl border px-3 py-2 text-sm font-semibold ${mode === "review" ? "border-[var(--primary)] text-[var(--primary)]" : "border-[var(--border)]"}`}
            >
              Проверить себя
            </button>
            <span className="text-xs text-[var(--muted)]">
              Масок: {rects.filter((r) => r.kind !== "label").length}
            </span>
            {mode === "edit" && rects.length ? (
              <button type="button" onClick={() => setRects((prev) => prev.filter((r) => r.kind === "label"))} className="inline-flex items-center gap-1 text-xs text-[var(--status-critical-fg)]">
                <Trash2 className="h-3.5 w-3.5" /> Удалить все маски
              </button>
            ) : null}
          </div>

          {mode === "review" ? (
            <OcclusionEditor
              key={`${imageUrl.length}-${rects.length}`}
              imageUrl={imageUrl}
              imageAlt="Схема для самопроверки"
              rects={rects}
              initiallyHidden
            />
          ) : (
            <div className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3">
              <p className="mb-2 text-xs text-[var(--muted)]">Клик по месту подписи добавляет маску. Клик по красному значку — удаляет маску.</p>
              <div className="relative inline-block max-w-full select-none overflow-hidden rounded-xl border border-[var(--border)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={imageUrl} alt="Редактируемая схема" className="block h-auto w-full" draggable={false} />
                {/* Прозрачная кнопка на всю схему: клик мышью — маска в точке клика,
                    Enter/Space с клавиатуры — маска в центре (доступность без мыши). */}
                <button
                  type="button"
                  aria-label="Добавить маску на схему"
                  className="absolute inset-0 cursor-crosshair bg-transparent"
                  onClick={(e) => {
                    const bounds = e.currentTarget.getBoundingClientRect();
                    if (!bounds.width || !bounds.height) return;
                    const keyboard = e.detail === 0;
                    const nx = keyboard ? 0.5 : (e.clientX - bounds.left) / bounds.width;
                    const ny = keyboard ? 0.5 : (e.clientY - bounds.top) / bounds.height;
                    setRects((prev) => addMaskAtPoint(prev, nx, ny));
                  }}
                />
                {rects.map((rect, index) =>
                  rect.kind === "label" ? null : (
                    <button
                      key={rect.id || index}
                      type="button"
                      aria-label={`Удалить маску ${index + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setRects((prev) => prev.filter((r) => r.id !== rect.id));
                      }}
                      style={{ left: `${rect.x * 100}%`, top: `${rect.y * 100}%`, width: `${rect.w * 100}%`, height: `${rect.h * 100}%` }}
                      className="absolute z-10 flex items-center justify-center rounded-xl border-2 border-dashed border-[var(--status-critical-fg)] bg-[var(--status-critical-bg)] text-xs font-bold text-[var(--status-critical-fg)]"
                    >
                      {index + 1} ×
                    </button>
                  ),
                )}
              </div>
            </div>
          )}
        </section>
      ) : null}
    </div>
  );
}
