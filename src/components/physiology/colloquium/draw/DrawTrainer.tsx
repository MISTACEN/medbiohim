"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MAX_IMAGE_CHARS, DRAW_COLORS, type DrawTool, type Stroke } from "./draw-types";
import {
  exportCanvas,
  paintSegment,
  paintStroke,
  pixelRatio,
  readPoint,
  removeDrawing,
  renderScene,
  saveDrawing,
  syncCanvasSize,
  loadDrawing,
} from "./draw-canvas";
import { getQuestionContext, NEUTRAL_HINT } from "./expected-elements";
import { checkDrawing, type DrawCheckOutcome } from "./draw-check";
import DrawToolbar from "./DrawToolbar";
import DrawCheckPanel from "./DrawCheckPanel";

type DrawTrainerProps = { questionId?: number; title?: string };

const BUTTON =
  "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-[var(--border)] " +
  "bg-[var(--card)] px-3 text-sm font-semibold text-[var(--text)] disabled:cursor-not-allowed disabled:opacity-50";

/**
 * Тренажёр рисунка: студент рисует схему по вопросу коллоквиума, ИИ сверяет её
 * с ожидаемыми элементами. Штрихи живут в ref (частая перерисовка не нужна),
 * в state — только счётчик для кнопок и результат проверки.
 */
export default function DrawTrainer({ questionId, title }: DrawTrainerProps) {
  const [tool, setTool] = useState<DrawTool>("pen");
  const [color, setColor] = useState<string>(DRAW_COLORS[0].value);
  const [brushSize, setBrushSize] = useState(4);
  const [strokeCount, setStrokeCount] = useState(0);
  const [hasRestored, setHasRestored] = useState(false);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [checking, setChecking] = useState(false);
  const [outcome, setOutcome] = useState<DrawCheckOutcome | null>(null);
  const [notice, setNotice] = useState("");

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const strokesRef = useRef<Stroke[]>([]);
  const activeRef = useRef<Stroke | null>(null);
  const restoredRef = useRef<HTMLImageElement | null>(null);

  const { title: dataTitle, expected } = useMemo(
    () => getQuestionContext(questionId),
    [questionId],
  );
  const heading = title || dataTitle || "Рисунок по вопросу коллоквиума";

  const paintAll = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ratio = pixelRatio();
    const size = syncCanvasSize(canvas, ratio);
    renderScene(canvas.getContext("2d"), strokesRef.current, ratio, restoredRef.current, size);
  }, []);

  useEffect(() => {
    paintAll();
    if (typeof ResizeObserver !== "function") return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => paintAll());
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [paintAll]);

  useEffect(() => {
    const saved = loadDrawing(questionId);
    if (!saved || typeof Image !== "function") return;
    const image = new Image();
    image.onload = () => {
      restoredRef.current = image;
      setHasRestored(true);
      paintAll();
    };
    image.src = saved;
    return () => {
      image.onload = null;
    };
  }, [questionId, paintAll]);

  const persist = useCallback(() => {
    const dataUrl = exportCanvas(canvasRef.current);
    if (!dataUrl) return;
    if (dataUrl.length > MAX_IMAGE_CHARS) {
      setNotice("Рисунок слишком большой для автосохранения — скачайте PNG.");
      return;
    }
    setNotice(saveDrawing(questionId, dataUrl) ? "" : "Не удалось сохранить рисунок в браузере.");
  }, [questionId]);

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.preventDefault();
    if (typeof canvas.setPointerCapture === "function") {
      try {
        canvas.setPointerCapture(event.pointerId);
      } catch {
        /* синтетическое событие без активного указателя */
      }
    }
    const stroke: Stroke = {
      tool,
      color,
      width: brushSize,
      points: [readPoint(canvas, event.clientX, event.clientY)],
    };
    activeRef.current = stroke;
    strokesRef.current = [...strokesRef.current, stroke];
    setStrokeCount(strokesRef.current.length);
    setConfirmingClear(false);
    paintStroke(canvas.getContext("2d"), stroke, pixelRatio());
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const stroke = activeRef.current;
    const canvas = canvasRef.current;
    if (!stroke || !canvas) return;
    event.preventDefault();
    const point = readPoint(canvas, event.clientX, event.clientY);
    const last = stroke.points[stroke.points.length - 1];
    if (last && last.x === point.x && last.y === point.y) return;
    stroke.points.push(point);
    paintSegment(canvas.getContext("2d"), stroke, point, pixelRatio());
  };

  const finishStroke = () => {
    if (!activeRef.current) return;
    activeRef.current = null;
    setStrokeCount(strokesRef.current.length);
    persist();
  };

  const handleUndo = () => {
    if (!strokesRef.current.length) return;
    strokesRef.current = strokesRef.current.slice(0, -1);
    setStrokeCount(strokesRef.current.length);
    paintAll();
    persist();
  };

  const handleClear = () => {
    strokesRef.current = [];
    activeRef.current = null;
    restoredRef.current = null;
    setStrokeCount(0);
    setHasRestored(false);
    setConfirmingClear(false);
    setOutcome(null);
    removeDrawing(questionId);
    paintAll();
  };

  const handleDownload = () => {
    const dataUrl = exportCanvas(canvasRef.current);
    if (!dataUrl) {
      setNotice("Не удалось экспортировать рисунок.");
      return;
    }
    const link = document.createElement("a");
    link.href = dataUrl;
    link.download = `drawing-${questionId ?? "question"}.png`;
    link.rel = "noopener";
    document.body.appendChild(link);
    link.click();
    link.remove();
  };

  const handleCheck = async () => {
    const dataUrl = exportCanvas(canvasRef.current);
    if (!dataUrl) {
      setOutcome({ status: "error", message: "Не удалось получить изображение рисунка." });
      return;
    }
    setChecking(true);
    setOutcome(null);
    const result = await checkDrawing({ questionId, image: dataUrl });
    setOutcome(result);
    setChecking(false);
  };

  return (
    <section className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <header className="space-y-1">
        <h2 className="text-lg font-bold text-[var(--text)]">Схема на рисунке</h2>
        <p className="text-sm text-[var(--muted)]">{heading}</p>
      </header>

      <div className="rounded-xl bg-[var(--status-info-bg)] p-3 text-sm text-[var(--text)]">
        <p className="font-semibold">Что нарисовать</p>
        {expected.length > 0 ? (
          <ul className="mt-1 list-disc space-y-1 pl-5">
            {expected.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ) : (
          <p className="mt-1">{NEUTRAL_HINT}</p>
        )}
      </div>

      <DrawToolbar
        tool={tool}
        color={color}
        brushSize={brushSize}
        strokeCount={strokeCount}
        canClear={strokeCount > 0 || hasRestored}
        confirmingClear={confirmingClear}
        onTool={setTool}
        onColor={(value) => {
          setColor(value);
          setTool("pen");
        }}
        onSize={setBrushSize}
        onUndo={handleUndo}
        onRequestClear={() => setConfirmingClear(true)}
        onConfirmClear={handleClear}
        onCancelClear={() => setConfirmingClear(false)}
      />

      <canvas
        ref={canvasRef}
        data-testid="draw-surface"
        data-strokes={strokeCount}
        role="img"
        aria-label={`Рисунок к вопросу: ${heading}`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishStroke}
        onPointerCancel={finishStroke}
        onPointerLeave={(event) => {
          if (event.buttons === 0) finishStroke();
        }}
        className="h-[420px] w-full rounded-xl border border-[var(--border)] bg-white"
        style={{ touchAction: "none" }}
      />
      <p className="text-xs text-[var(--muted)]">
        Рисуйте пальцем или мышью. За пределами холста страница прокручивается как обычно.
      </p>
      {notice && (
        <p role="status" className="text-sm text-[var(--status-warn-fg)]">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={handleCheck}
          disabled={checking}
          className={BUTTON + " border-[var(--primary)] bg-[var(--primary)] text-white"}
        >
          {checking ? "Проверяем…" : "Проверить рисунок"}
        </button>
        <button type="button" onClick={handleDownload} className={BUTTON}>
          Скачать PNG
        </button>
      </div>

      <DrawCheckPanel checking={checking} outcome={outcome} />
    </section>
  );
}
