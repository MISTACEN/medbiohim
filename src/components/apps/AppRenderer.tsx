"use client";

/**
 * Запуск мини-приложения: загружает прогресс из `os_app_runs`, рисует блоки
 * схемы доверенными компонентами и сохраняет состояние (debounce 600 мс).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Check, Loader2, RotateCcw } from "lucide-react";
import { getAppRun, saveAppRun, type OsAppRow } from "@/lib/api/apps";
import { BlockView } from "./BlockView";
import { blockKey, KIND_LABELS } from "./model";

type SaveStatus = "idle" | "saving" | "saved" | "error";

export default function AppRenderer({ app, onBack }: { app: OsAppRow; onBack: () => void }) {
  const [state, setState] = useState<Record<string, unknown>>({});
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const stateRef = useRef<Record<string, unknown>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const canSaveRef = useRef(false);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setLoadError(null);
    void (async () => {
      const result = await getAppRun(app.id);
      if (cancelled) return;
      if (result.ok) {
        const loaded = result.data?.run?.state && typeof result.data.run.state === "object" ? result.data.run.state : {};
        stateRef.current = loaded;
        setState(loaded);
        canSaveRef.current = true;
      } else {
        setLoadError(result.error?.message || "Не удалось загрузить прогресс приложения");
        canSaveRef.current = false;
      }
      setLoading(false);
    })();
    return () => {
      cancelled = true;
      if (timerRef.current) clearTimeout(timerRef.current);
      if (canSaveRef.current) void saveAppRun(app.id, stateRef.current);
    };
  }, [app.id]);

  const persist = useCallback(
    (next: Record<string, unknown>) => {
      if (!canSaveRef.current) return;
      if (timerRef.current) clearTimeout(timerRef.current);
      setStatus("saving");
      timerRef.current = setTimeout(() => {
        void saveAppRun(app.id, next).then((result) => {
          setStatus(result.ok ? "saved" : "error");
        });
      }, 600);
    },
    [app.id],
  );

  const updateBlock = useCallback(
    (key: string, patch: Record<string, unknown>) => {
      setState((prev) => {
        const current = prev[key] && typeof prev[key] === "object" ? (prev[key] as Record<string, unknown>) : {};
        const next = { ...prev, [key]: { ...current, ...patch } };
        stateRef.current = next;
        persist(next);
        return next;
      });
    },
    [persist],
  );

  const resetProgress = useCallback(async () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    stateRef.current = {};
    setState({});
    const result = await saveAppRun(app.id, {});
    setStatus(result.ok ? "saved" : "error");
  }, [app.id]);

  const blocks = Array.isArray(app.schema?.blocks) ? app.schema.blocks : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <button type="button" onClick={onBack} className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline">
            <ArrowLeft className="h-3.5 w-3.5" /> К приложениям
          </button>
          <h2 className="mt-1 text-xl font-extrabold tracking-tight text-[var(--text)]">{app.title}</h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {KIND_LABELS[app.kind]} · версия {app.version} · блоков: {blocks.length}
          </p>
          {app.description ? <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{app.description}</p> : null}
        </div>
        <div className="flex shrink-0 items-center gap-2 text-xs">
          {status === "saving" ? <span className="inline-flex items-center gap-1 text-[var(--muted)]"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Сохраняем…</span> : null}
          {status === "saved" ? <span className="inline-flex items-center gap-1 text-[var(--status-ok-fg)]"><Check className="h-3.5 w-3.5" /> Прогресс сохранён</span> : null}
          {status === "error" ? <span className="text-[var(--status-critical-fg)]">Не удалось сохранить прогресс</span> : null}
          <button type="button" onClick={() => void resetProgress()} className="btn-secondary inline-flex min-h-8 items-center gap-1 text-xs" disabled={loading || Boolean(loadError)}>
            <RotateCcw className="h-3.5 w-3.5" /> Сбросить прогресс
          </button>
        </div>
      </div>

      {loadError ? (
        <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-4 py-3 text-sm text-[var(--status-warn-fg)]" role="alert">
          {loadError}. Приложение работает, но прогресс не сохранится.
        </div>
      ) : null}

      {loading ? (
        <div className="card inline-flex items-center gap-2 p-4 text-sm text-[var(--muted)]"><Loader2 className="h-4 w-4 animate-spin" /> Загружаем прогресс приложения…</div>
      ) : blocks.length === 0 ? (
        <div className="card p-4 text-sm text-[var(--muted)]">В приложении пока нет блоков.</div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {blocks.map((block, index) => {
            const key = blockKey(block, index);
            const wide = Number(block.layout?.w || 0) >= 10;
            return (
              <div key={`${key}-${index}`} className={wide ? "md:col-span-2" : ""}>
                <BlockView
                  block={block}
                  state={(state[key] as Record<string, unknown>) || {}}
                  update={(patch) => updateBlock(key, patch)}
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
