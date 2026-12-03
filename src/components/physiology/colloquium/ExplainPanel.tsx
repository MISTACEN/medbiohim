"use client";

import { useState } from "react";
import { Loader2, Sparkles } from "lucide-react";
import { explainColloquium } from "./api";
import type { ExplainLevel, ExplainResult, Question } from "./types";

const LEVELS: { id: ExplainLevel; label: string }[] = [
  { id: "simple", label: "Проще" },
  { id: "deeper", label: "Глубже" },
  { id: "example", label: "Пример" },
];

/** «Объясни иначе»: три уровня пересказа от ИИ. */
export default function ExplainPanel({ question }: { question: Question }) {
  const [level, setLevel] = useState<ExplainLevel | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ExplainResult | null>(null);

  async function request(next: ExplainLevel) {
    if (busy) return;
    setBusy(true);
    setLevel(next);
    const res = await explainColloquium({ question, level: next });
    setResult(res);
    setBusy(false);
  }

  return (
    <section className="space-y-2" aria-label="Объяснить иначе">
      <div className="flex flex-wrap items-center gap-2">
        <Sparkles className="h-4 w-4 text-[var(--primary)]" aria-hidden />
        <span className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">Объясни иначе</span>
        {LEVELS.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => void request(item.id)}
            disabled={busy}
            aria-pressed={level === item.id}
            className={
              "min-h-11 rounded-xl border px-4 text-sm font-bold transition disabled:opacity-60 " +
              (level === item.id
                ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
                : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
            }
          >
            {item.label}
          </button>
        ))}
        {busy && <Loader2 className="h-4 w-4 animate-spin text-[var(--muted)]" aria-label="Объясняем" />}
      </div>
      {result && (
        <div className="rounded-xl border border-[var(--border)] bg-[var(--primary-soft)] p-3">
          <p className="text-xs font-bold text-[var(--muted)]">Объяснение ИИ, сверяйтесь с конспектом</p>
          <p className="mt-1 whitespace-pre-line text-sm leading-6 text-[var(--text)]">{result.text}</p>
          {result.source === "local" && (
            <p className="mt-1 text-xs text-[var(--muted)]">Сервер объяснений недоступен — показан пересказ из карточки.</p>
          )}
        </div>
      )}
    </section>
  );
}
