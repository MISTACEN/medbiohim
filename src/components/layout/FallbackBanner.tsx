"use client";

/**
 * Баннер резервного канала (C3 Layero-контура): основной API (/api/v1)
 * недоступен N запросов подряд — показываем ссылку на резервное зеркало.
 * Зеркало задаётся только env (MIGRATE-16): NEXT_PUBLIC_FALLBACK_MIRROR_URL —
 * абсолютный адрес, можно несколько через запятую. Ссылка ведёт на ТЕКУЩИЙ
 * путь (пользователь продолжает с того же места). Зашитого списка доменов
 * автора нет: пусто → зеркало неизвестно, баннер не показывается.
 * События канала — mbh:api-channel-down/up из src/lib/api/client.ts.
 */
import { useEffect, useState } from "react";
import { TriangleAlert } from "lucide-react";

/** Настроенные зеркала: без хвостового слеша, пустые пропущены. */
function mirrorList(): string[] {
  return (process.env.NEXT_PUBLIC_FALLBACK_MIRROR_URL || "")
    .split(",")
    .map((item) => item.trim().replace(/\/+$/, ""))
    .filter(Boolean);
}

function dynamicMirror(): string {
  const mirrors = mirrorList();
  if (!mirrors.length) return "";
  if (typeof window === "undefined") return mirrors[0];
  const current = window.location.origin;
  const other = mirrors.find((m) => m !== current) || "";
  if (!other) return "";
  return other + window.location.pathname + window.location.search;
}

export function FallbackBanner() {
  const [visible, setVisible] = useState(false);
  const [mirror, setMirror] = useState("");

  useEffect(() => {
    const down = () => setMirror(dynamicMirror());
    const up = () => setVisible(false);
    window.addEventListener("mbh:api-channel-down", down);
    window.addEventListener("mbh:api-channel-up", up);
    return () => {
      window.removeEventListener("mbh:api-channel-down", down);
      window.removeEventListener("mbh:api-channel-up", up);
    };
  }, []);

  if (!visible || !mirror) return null;

  return (
    <div className="sticky top-0 z-40 flex items-center justify-center gap-2 bg-[var(--status-warn-bg)] px-4 py-2 text-center text-xs font-semibold text-[var(--status-warn-fg)]">
      <TriangleAlert className="h-4 w-4 shrink-0" />
      <span>
        Связь с этим доменом потеряна. Открыть эту же страницу на зеркале:{" "}
        <a href={mirror} className="underline">
          {mirror.replace(/^https?:\/\//, "")}
        </a>
      </span>
    </div>
  );
}
