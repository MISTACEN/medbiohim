"use client";

import { useEffect, useRef, useState } from "react";
import { fetchSdf, load3Dmol, type ThreeDmolViewer } from "@/lib/chemistry/threedmolClient";

type StyleMode = "stick" | "line" | "sphere";

/**
 * Подписи для студента: русское имя режима + английский id модели 3Dmol
 * (он же title и data-атрибут, чтобы режим можно было найти в DOM).
 */
const STYLE_MODES: ReadonlyArray<{ id: StyleMode; label: string }> = [
  { id: "stick", label: "Палочки" },
  { id: "sphere", label: "Шарики" },
  { id: "line", label: "Линии" },
];

type Props = {
  sdfUrl?: string;
  sdfText?: string;
  className?: string;
  height?: number;
  caption?: string;
  sourceLabel?: string;
  sourceUrl?: string;
};

const DEFAULT_HEIGHT = 320;
const NO_CONFORMER =
  "У этого вещества нет 3D-конформера в PubChem — откройте 2D.";

/** Interactive 3D via 3Dmol.js (CDN). Universal: /chemistry, ChemicalFigure, StructureView. */
export function Mol3DView({
  sdfUrl,
  sdfText,
  className,
  height = DEFAULT_HEIGHT,
  caption,
  sourceLabel,
  sourceUrl,
}: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const viewerRef = useRef<ThreeDmolViewer | null>(null);
  /** Текущий стиль/спин в ref: пересоздание viewer должно повторить состояние. */
  const styleRef = useRef<StyleMode>("stick");
  const spinRef = useRef(false);
  const spinAppliedRef = useRef(false);

  const [status, setStatus] = useState<"loading" | "ok" | "error">("loading");
  const [failure, setFailure] = useState<"module" | "sdf" | null>(null);
  const [style, setStyle] = useState<StyleMode>("stick");
  const [spinning, setSpinning] = useState(false);

  const heightPx = Number.isFinite(height) && height > 0 ? height : DEFAULT_HEIGHT;

  // Загрузка модуля, SDF и создание viewer. Cleanup обязателен: без него
  // WebGL-контексты копятся и после нескольких переключений 2D/3D канвас пустеет.
  useEffect(() => {
    let cancelled = false;
    const host = hostRef.current;
    setStatus("loading");
    setFailure(null);

    (async () => {
      const ns = await load3Dmol();
      // StrictMode прогоняет effect дважды; первый проход отменён и НЕ создаёт
      // второй viewer, потому что проверка стоит после await.
      if (cancelled || !host) return;

      if (!ns) {
        setStatus("error");
        setFailure("module");
        return;
      }

      let data = sdfText || null;
      if (!data && sdfUrl) data = await fetchSdf(sdfUrl);
      if (cancelled) return;
      if (!data) {
        setStatus("error");
        setFailure("sdf");
        return;
      }

      // Страховка от повторного effect с изменившимися sdfUrl/sdfText:
      // старый viewer уничтожаем до создания нового.
      destroyViewer(viewerRef.current, host);
      viewerRef.current = null;

      let viewer: ThreeDmolViewer;
      try {
        viewer = ns.createViewer(host, { backgroundColor: "white", antialias: true });
      } catch {
        setStatus("error");
        setFailure("module");
        return;
      }
      viewerRef.current = viewer;
      fitCanvas(host);

      try {
        viewer.addModel(data, "sdf");
        applyStyle(viewer, styleRef.current);
        viewer.zoomTo();
        if (spinRef.current) viewer.spin("y");
        spinAppliedRef.current = spinRef.current;
        viewer.render();
      } catch {
        destroyViewer(viewer, host);
        viewerRef.current = null;
        setStatus("error");
        setFailure("sdf");
        return;
      }

      setStatus("ok");
    })();

    return () => {
      cancelled = true;
      const viewer = viewerRef.current;
      viewerRef.current = null;
      spinAppliedRef.current = false;
      // spin(false) внутри destroyViewer останавливает анимацию до снятия canvas.
      destroyViewer(viewer, host);
    };
  }, [sdfUrl, sdfText]);

  // Смена стиля: только setStyle+render, камеру (zoomTo) не трогаем.
  useEffect(() => {
    styleRef.current = style;
    const viewer = viewerRef.current;
    if (!viewer || status !== "ok") return;
    applyStyle(viewer, style);
    viewer.render();
  }, [style, status]);

  // Вращение: включается/выключается без пересоздания viewer, переживает смену стиля.
  useEffect(() => {
    spinRef.current = spinning;
    const viewer = viewerRef.current;
    if (!viewer || status !== "ok" || spinAppliedRef.current === spinning) return;
    spinAppliedRef.current = spinning;
    try {
      viewer.spin(spinning ? "y" : false);
    } catch {
      /* 3Dmol может не поддерживать spin в этом рендерере — не роняем UI */
    }
    viewer.render();
  }, [spinning, status]);

  // Канвас обязан следовать за шириной контейнера (в т.ч. после поворота экрана
  // и переключения вкладок, когда layout меняется без window.resize).
  useEffect(() => {
    const host = hostRef.current;
    if (!host || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      const viewer = viewerRef.current;
      if (!viewer) return;
      try {
        viewer.resize();
        viewer.render();
      } catch {
        /* размер не критичен для корректности данных */
      }
    });
    observer.observe(host);
    return () => observer.disconnect();
  }, []);

  return (
    <figure className={className}>
      <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label="Режим отображения">
        {STYLE_MODES.map((mode) => (
          <button
            key={mode.id}
            type="button"
            title={mode.id}
            data-style={mode.id}
            aria-pressed={style === mode.id}
            onClick={() => setStyle(mode.id)}
            className={
              "rounded-lg border px-2.5 py-1 text-xs " +
              (style === mode.id ? "font-semibold" : "opacity-70")
            }
          >
            {mode.label}
          </button>
        ))}
        <button
          type="button"
          onClick={() => setSpinning((s) => !s)}
          aria-pressed={spinning}
          className="rounded-lg border px-2.5 py-1 text-xs"
        >
          {spinning ? "Стоп" : "Вращение"}
        </button>
      </div>

      <div
        ref={hostRef}
        data-testid="mol3d-host"
        className="w-full overflow-hidden rounded-xl border bg-white"
        style={{
          height: heightPx,
          width: "100%",
          position: "relative",
          display: status === "error" ? "none" : undefined,
        }}
      />

      {status === "loading" && (
        <p className="mt-2 text-center text-xs opacity-60">Загрузка 3D…</p>
      )}

      {status === "error" && failure === "sdf" && (
        <div className="mt-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-xs text-[var(--status-warn-fg)]">
          <p>{NO_CONFORMER}</p>
          {sdfUrl && (
            <p className="mt-1">
              <a className="underline" href={sdfUrl} target="_blank" rel="noreferrer">
                открыть SDF
              </a>
            </p>
          )}
        </div>
      )}

      {status === "error" && failure === "module" && (
        <p className="mt-2 text-center text-xs text-red-600">
          Не удалось загрузить 3Dmol.js — проверьте соединение и обновите страницу
        </p>
      )}

      <figcaption className="mt-2 space-y-0.5 text-xs opacity-75">
        {caption && <div>{caption}</div>}
        <div>
          <strong>3D:</strong> 3Dmol.js
          {sourceLabel ? ` · ${sourceLabel}` : ""}
          {sourceUrl && (
            <>
              {" · "}
              <a className="underline" href={sourceUrl} target="_blank" rel="noreferrer">
                источник
              </a>
            </>
          )}
        </div>
        <div className="opacity-60">Тяните мышью — поворот · колесо — zoom</div>
      </figcaption>
    </figure>
  );
}

/**
 * Полное уничтожение viewer: остановить спин, снять модели, отдать WebGL-контекст
 * и вычистить host. Без явного loseContext браузер держит контексты до GC,
 * а лимит WebGL-контекстов на страницу невелик — отсюда пустой канвас.
 */
function destroyViewer(viewer: ThreeDmolViewer | null, host: HTMLElement | null) {
  if (viewer) {
    try {
      viewer.spin(false);
    } catch {
      /* ignore */
    }
    try {
      viewer.clear();
    } catch {
      /* ignore */
    }
    try {
      viewer.dispose?.();
    } catch {
      /* ignore */
    }
  }
  if (!host) return;
  const canvases = Array.from(host.querySelectorAll("canvas"));
  for (const canvas of canvases) {
    try {
      const gl = canvas.getContext("webgl2") || canvas.getContext("webgl");
      if (gl && "getExtension" in gl) {
        const lose = gl.getExtension("WEBGL_lose_context");
        lose?.loseContext();
      }
    } catch {
      /* jsdom/старый браузер без WebGL — нечего освобождать */
    }
    canvas.width = 0;
    canvas.height = 0;
  }
  host.replaceChildren();
}

/** 3Dmol ставит канвасу пиксельные размеры — растягиваем его по CSS на всю ширину. */
function fitCanvas(host: HTMLElement) {
  for (const canvas of Array.from(host.querySelectorAll("canvas"))) {
    canvas.style.display = "block";
    canvas.style.width = "100%";
    canvas.style.height = "100%";
  }
}

function applyStyle(viewer: ThreeDmolViewer, mode: StyleMode) {
  viewer.setStyle({}, {});
  if (mode === "stick") {
    viewer.setStyle({}, { stick: { radius: 0.15 }, sphere: { scale: 0.25 } });
  } else if (mode === "line") {
    viewer.setStyle({}, { line: {} });
  } else {
    viewer.setStyle({}, { sphere: { scale: 0.35 } });
  }
}
