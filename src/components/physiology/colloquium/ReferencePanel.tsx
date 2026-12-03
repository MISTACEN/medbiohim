"use client";

import { BookOpen } from "lucide-react";
import type { Question } from "./types";

export type ReferenceMode = "answer" | "cheatsheet";

/** Эталон. Показывается только после попытки ответа (гейт — в QuestionTrainer). */
export default function ReferencePanel({ question, mode }: { question: Question; mode: ReferenceMode }) {
  return (
    <section className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4" aria-label="Эталон ответа">
      <div className="flex items-center gap-2">
        <BookOpen className="h-4 w-4 text-[var(--primary)]" aria-hidden />
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--primary)]">
          {mode === "cheatsheet" ? "Эталон и шпаргалка" : "Эталон"}
        </h4>
      </div>
      <p className="mt-2 whitespace-pre-line text-sm leading-6 text-[var(--text)]">{question.answer}</p>

      {mode === "cheatsheet" && (
        <div className="mt-3 space-y-3">
          {question.simple && (
            <div className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] p-3">
              <h5 className="text-xs font-extrabold uppercase tracking-wide text-[var(--status-ok-fg)]">Простыми словами</h5>
              <p className="mt-1 text-sm leading-6 text-[var(--text)]">{question.simple}</p>
            </div>
          )}
          {question.keyPoints.length > 0 && (
            <div>
              <h5 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">Ключевые тезисы</h5>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
                {question.keyPoints.map((point) => <li key={point}>{point}</li>)}
              </ul>
            </div>
          )}
          {question.traps.length > 0 && (
            <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3">
              <h5 className="text-xs font-extrabold uppercase tracking-wide text-[var(--status-warn-fg)]">Ловушки</h5>
              <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
                {question.traps.map((trap) => <li key={trap}>{trap}</li>)}
              </ul>
            </div>
          )}
          {question.source && (
            <p className="text-xs leading-5 text-[var(--muted)]">Источник: {question.source}</p>
          )}
        </div>
      )}
    </section>
  );
}
