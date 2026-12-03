"use client";

import type { Topic } from "./types";

/** Чипы тем: одна и та же разметка в вопросах и задачах. */
export default function TopicFilter({ topics, value, onChange }: {
  topics: Topic[];
  value: string;
  onChange: (id: string) => void;
}) {
  const items = [{ id: "all", title: "Все темы" }, ...topics];
  return (
    <div className="flex flex-wrap gap-2" role="group" aria-label="Фильтр по темам">
      {items.map((topic) => (
        <button
          key={topic.id}
          type="button"
          onClick={() => onChange(topic.id)}
          aria-pressed={value === topic.id}
          className={
            "min-h-11 rounded-xl border px-3 text-xs font-bold transition " +
            (value === topic.id
              ? "border-[var(--primary)] bg-[var(--primary-soft)] text-[var(--text)]"
              : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
          }
        >
          {topic.title}
        </button>
      ))}
    </div>
  );
}
