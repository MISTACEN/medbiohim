"use client";

/**
 * Лестница подсказок вместо одной кнопки «Полный разбор».
 *
 * Шаг открывается только по нажатию и только по порядку: сначала «что требует
 * вопрос», потом правило, решение и разбор остальных вариантов. Подсказки не
 * трогают вердикт — это отдельный слой объяснения, а не часть проверки.
 *
 * Если разбор не разбит на разделы, лестницы нет: одна кнопка «Показать
 * разбор». Выдумывать шаги из абзаца нельзя — студент должен видеть, что
 * структуры в тексте действительно нет.
 */
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown, Loader2 } from "lucide-react";

import { buildHintLadderPlan } from "@/components/test-prep/hint-ladder";

export type HintLadderProps = {
  /** Готовый разбор. Пусто — загрузим через `onLoad` при первом шаге. */
  content?: string | null;
  /** Сколько подсказок уже открыто в прогрессе (поле `hints_used`). */
  hintsUsed?: number;
  /** Сохранить новое число открытых подсказок. */
  onHintUsed?: (count: number) => void;
  /** Ленивая загрузка разбора: ИИ или серверный кэш. */
  onLoad?: () => Promise<string | null | void> | void;
  busy?: boolean;
  error?: string | null;
  /** Рендер тела шага; по умолчанию — обычный текст с переносами. */
  renderContent?: (text: string) => ReactNode;
  title?: string;
  className?: string;
};

function defaultRender(text: string): ReactNode {
  return <div className="whitespace-pre-wrap text-sm leading-relaxed">{text}</div>;
}

export function HintLadder({
  content,
  hintsUsed = 0,
  onHintUsed,
  onLoad,
  busy = false,
  error,
  renderContent = defaultRender,
  title = "Разбор по шагам",
  className = "",
}: HintLadderProps) {
  const [loaded, setLoaded] = useState("");
  const [revealed, setRevealed] = useState(0);
  const [pending, setPending] = useState(false);

  const text = String(content || "").trim() ? String(content) : loaded;
  const hasText = Boolean(String(text || "").trim());
  const plan = useMemo(() => buildHintLadderPlan(text), [text]);
  const total = plan.mode === "steps" ? plan.steps.length : 1;
  const openCount = plan.mode === "steps"
    ? Math.min(revealed, plan.steps.length)
    : revealed > 0
      ? 1
      : 0;

  // Прогресс приходит из сессии: после перезагрузки открытые шаги не должны
  // схлопываться. Растёт только вверх — повторное сохранение не откатывает.
  useEffect(() => {
    if (!hasText || !Number.isFinite(hintsUsed) || hintsUsed <= 0) return;
    setRevealed((prev) => (prev >= hintsUsed ? prev : hintsUsed));
  }, [hasText, hintsUsed]);

  async function loadText(): Promise<string> {
    if (hasText) return String(text);
    if (!onLoad) return "";
    const value = await onLoad();
    const next = typeof value === "string" ? value.trim() : "";
    if (next) setLoaded(next);
    return next;
  }

  async function reveal(nextCount: number) {
    if (busy || pending) return;
    setPending(true);
    try {
      const value = await loadText();
      if (!value.trim()) return;
      const loadedPlan = buildHintLadderPlan(value);
      const loadedTotal = loadedPlan.mode === "steps" ? loadedPlan.steps.length : 1;
      const count = Math.max(1, Math.min(nextCount, loadedTotal));
      setRevealed((prev) => (prev >= count ? prev : count));
      onHintUsed?.(count);
    } finally {
      setPending(false);
    }
  }

  const working = busy || pending;
  const step = plan.mode === "steps" ? plan.steps[openCount] ?? null : null;

  return (
    <section
      data-testid="hint-ladder"
      aria-label={title}
      className={
        "rounded-xl border border-[var(--primary)]/30 bg-[var(--background)] px-3 py-2.5 text-left "
        + className
      }
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">{title}</div>
        <div className="text-[11px] text-[var(--muted)]" data-testid="hint-count">
          Открыто подсказок: {openCount} из {total}
        </div>
      </div>

      {error ? <p className="mt-2 text-xs text-[var(--status-critical-fg)]">{error}</p> : null}
      {working && !hasText ? (
        <p className="mt-2 flex items-center gap-1.5 text-xs text-[var(--muted)]">
          <Loader2 aria-hidden="true" className="h-3 w-3 animate-spin" /> ИИ собирает разбор…
        </p>
      ) : null}

      {plan.mode === "steps" ? (
        <>
          {plan.steps.slice(0, openCount).map((item, index) => (
            <div
              key={item.id}
              data-testid={`hint-body-${index + 1}`}
              className="mt-2 rounded-lg bg-white/70 p-2.5"
            >
              <div className="text-xs font-bold text-[var(--foreground)]">
                {index + 1}. {item.title}
              </div>
              <div className="mt-1">{renderContent(item.body)}</div>
            </div>
          ))}

          {openCount >= plan.steps.length && plan.rest ? (
            <details className="mt-2 text-xs text-[var(--muted)]">
              <summary className="cursor-pointer font-semibold">Дополнительно: ошибки и самопроверка</summary>
              <div className="mt-1.5">{renderContent(plan.rest)}</div>
            </details>
          ) : null}

          {openCount < plan.steps.length && step ? (
            <button
              type="button"
              data-testid={`hint-step-${openCount + 1}`}
              disabled={working}
              onClick={() => void reveal(openCount + 1)}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-50"
            >
              {working ? (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              Подсказка {openCount + 1} · {plan.steps[openCount]?.title ?? ""}
            </button>
          ) : null}
        </>
      ) : (
        <>
          {openCount > 0 && hasText ? (
            <div data-testid="hint-whole-body" className="mt-2 rounded-lg bg-white/70 p-2.5">
              {renderContent(String(text))}
            </div>
          ) : hasText || onLoad ? (
            <button
              type="button"
              data-testid="hint-fallback"
              disabled={working}
              onClick={() => void reveal(1)}
              className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--primary)]/40 px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:bg-[var(--primary-soft)] disabled:opacity-50"
            >
              {working ? (
                <Loader2 aria-hidden="true" className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <ChevronDown aria-hidden="true" className="h-3.5 w-3.5" />
              )}
              {hasText ? "Показать разбор" : "Разбор по шагам"}
            </button>
          ) : null}
        </>
      )}
    </section>
  );
}
