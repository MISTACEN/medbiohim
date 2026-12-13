"use client";

/**
 * «Задача до объяснения» (механика 3.7 из матрицы: Brilliant).
 *
 * Смысл: студент сначала видит задачу темы, пытается ответить сам, и только
 * потом читает лекцию — тогда объяснение падает на подготовленную почву.
 * Поэтому здесь нет ни эталона, ни вердикта: варианты можно выбрать, чтобы
 * зафиксировать свою версию, а сверка — в материале темы.
 *
 * Запрос ленивый: одна тема — один запрос по нажатию. В загрузку страницы
 * ничего не добавляется (у страницы свой бюджет запросов).
 */
import { useState } from "react";
import { Lightbulb, Loader2 } from "lucide-react";

import { listTopicHooks } from "@/lib/api/content";

type HookOption = { index: number; label?: string; text?: string; key?: string };
type HookQuestion = { id: string; text: string; options?: HookOption[] };

function optionText(option: HookOption): string {
  return String(option.label ?? option.text ?? option.key ?? "").trim();
}

export function HookQuestions({ topicId, topicTitle }: { topicId: string; topicTitle?: string }) {
  const [state, setState] = useState<"idle" | "loading" | "empty" | "ready">("idle");
  const [items, setItems] = useState<HookQuestion[]>([]);
  const [picked, setPicked] = useState<Record<string, number>>({});

  async function load() {
    setState("loading");
    try {
      const result: any = await listTopicHooks(topicId);
      const list = (result?.ok ? result.data?.items ?? [] : []) as HookQuestion[];
      setItems(list);
      setState(list.length ? "ready" : "empty");
    } catch {
      setItems([]);
      setState("empty");
    }
  }

  if (!topicId) return null;

  if (state === "idle" || state === "loading") {
    return (
      <button
        type="button"
        onClick={() => void load()}
        disabled={state === "loading"}
        data-testid="hooks-open"
        className="mb-3 inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold text-[var(--foreground)] disabled:opacity-60"
      >
        {state === "loading" ? (
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        ) : (
          <Lightbulb className="h-4 w-4 text-[var(--accent)]" aria-hidden />
        )}
        Подумать до объяснения
      </button>
    );
  }

  if (state === "empty") {
    return (
      <p className="mb-3 text-xs text-[var(--muted)]" data-testid="hooks-empty">
        По теме «{topicTitle || "эта тема"}» задач до объяснения пока нет.
      </p>
    );
  }

  return (
    <section
      data-testid="hooks-block"
      className="mb-4 space-y-3 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3"
    >
      <header className="flex items-center gap-2 text-sm font-semibold text-[var(--foreground)]">
        <Lightbulb className="h-4 w-4 text-[var(--accent)]" aria-hidden />
        Сначала задача — объяснение в материале темы
      </header>
      {items.map((question, index) => (
        <div key={question.id} className="space-y-2">
          <p className="whitespace-pre-line text-sm leading-relaxed text-[var(--foreground)]">
            {items.length > 1 ? `${index + 1}. ` : ""}
            {question.text}
          </p>
          <div className="flex flex-wrap gap-2">
            {(question.options || []).map((option) => {
              const active = picked[question.id] === option.index;
              return (
                <button
                  key={`${question.id}-${option.index}`}
                  type="button"
                  onClick={() => setPicked((prev) => ({ ...prev, [question.id]: option.index }))}
                  aria-pressed={active}
                  className={`min-h-[44px] rounded-xl border px-3 text-left text-sm ${
                    active
                      ? "border-[var(--accent)] bg-[var(--card)] font-semibold text-[var(--accent)]"
                      : "border-[var(--border)] text-[var(--foreground)]"
                  }`}
                >
                  {optionText(option)}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <p className="text-xs text-[var(--muted)]">
        Ответ не показывается: сверьте свою версию с материалом темы, а затем пройдите тренировку.
      </p>
    </section>
  );
}
