"use client";

import { Check, Lightbulb, X } from "lucide-react";
import type { GradeResult } from "./types";

const VERDICT_COPY: Record<GradeResult["verdict"], string> = {
  pass: "Ответ засчитан",
  partial: "Засчитано частично",
  fail: "Пока не засчитано",
};

const VERDICT_TONE: Record<GradeResult["verdict"], string> = {
  pass: "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]",
  partial: "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]",
  fail: "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]",
};

/** Разбор ответа: вердикт, ключевые тезисы с цитатами и «чего не хватило». */
export default function GradeResultView({ result }: { result: GradeResult }) {
  return (
    <section className="space-y-3" aria-label="Результат проверки" aria-live="polite">
      <div className={"flex flex-wrap items-center gap-3 rounded-xl border p-3 " + VERDICT_TONE[result.verdict]}>
        <span className="text-sm font-extrabold">{VERDICT_COPY[result.verdict]}</span>
        <span className="text-xs font-semibold">совпадение с тезисами: {result.score}%</span>
      </div>

      {result.keyPoints.length > 0 && (
        <ul className="space-y-2">
          {result.keyPoints.map((point) => (
            <li key={point.text} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
              <div className="flex items-start gap-2">
                <span
                  className={
                    "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full " +
                    (point.hit ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]" : "bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]")
                  }
                  aria-hidden
                >
                  {point.hit ? <Check className="h-3.5 w-3.5" /> : <X className="h-3.5 w-3.5" />}
                </span>
                <div className="min-w-0">
                  <p className="text-sm leading-6 text-[var(--text)]">
                    <span className="sr-only">{point.hit ? "Учтено: " : "Не учтено: "}</span>
                    {point.text}
                  </p>
                  {point.hit && point.quote && (
                    <blockquote className="mt-1 border-l-2 border-[var(--border)] pl-2 text-xs italic leading-5 text-[var(--muted)]">
                      «{point.quote}»
                    </blockquote>
                  )}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}

      {result.missed.length > 0 && (
        <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3">
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--status-warn-fg)]">Чего не хватило</h4>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
            {result.missed.map((item) => <li key={item}>{item}</li>)}
          </ul>
        </div>
      )}

      {result.hint && (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
          <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-warn-fg)]" aria-hidden />
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">Подсказка</h4>
            <p className="mt-1 text-sm leading-6 text-[var(--text)]">{result.hint}</p>
          </div>
        </div>
      )}

      {result.feedback && <p className="text-sm leading-6 text-[var(--muted)]">{result.feedback}</p>}
      {result.source === "local" && (
        <p className="text-xs leading-5 text-[var(--muted)]">
          Сервер проверки недоступен — вердикт собран по совпадению ключевых слов. Сверьтесь с эталоном.
        </p>
      )}
    </section>
  );
}
