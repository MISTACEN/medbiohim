"use client";

import { ArrowRight } from "lucide-react";
import { summarize, topicStats } from "./progress";
import type { ProgressMap } from "./storage";
import type { Question, Topic } from "./types";

/** «Отработано X из N», полоса прогресса и слабые темы (< 60% pass). */
export default function ProgressPanel({ items, topics, map, onNext }: {
  items: Question[];
  topics: Topic[];
  map: ProgressMap;
  onNext?: () => void;
}) {
  const summary = summarize(items, map);
  const stats = topicStats(items, topics, map);
  const weak = stats.filter((stat) => stat.weak);

  return (
    <section className="card space-y-3 p-4" aria-label="Прогресс отработки">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-lg font-extrabold text-[var(--text)]">
            Отработано {summary.passed} из {summary.total}
          </h2>
          <p className="text-xs text-[var(--muted)]">
            попыток: {summary.attempted} · засчитано {summary.percent}%
          </p>
        </div>
        {onNext && (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white"
          >
            Дальше <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      <div
        role="progressbar"
        aria-label="Отработано вопросов"
        aria-valuemin={0}
        aria-valuemax={summary.total}
        aria-valuenow={summary.passed}
        className="h-2 rounded-full bg-[var(--primary-soft)]"
      >
        <div className="h-2 rounded-full bg-[var(--primary)]" style={{ width: summary.percent + "%" }} />
      </div>

      <div>
        <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">Слабые темы</h3>
        {weak.length === 0 ? (
          <p className="mt-1 text-sm text-[var(--muted)]">
            {summary.total === 0
              ? "В этом разделе пока нет вопросов."
              : summary.attempted === 0
                ? "По темам ещё нет попыток — слабые места станут видны после первых ответов."
                : "Слабых тем нет — так держать."}
          </p>
        ) : (
          <ul className="mt-2 flex flex-wrap gap-2">
            {weak.map((topic) => (
              <li key={topic.id} className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-warn-fg)]">
                {topic.title}: {topic.passed} из {topic.attempted} ({Math.round(topic.share * 100)}%)
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
