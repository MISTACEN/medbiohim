"use client";

import { useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { tasks, topics } from "./data";
import { nextUnworked } from "./progress";
import type { ProgressMap } from "./storage";
import type { Verdict } from "./types";
import QuestionTrainer from "./QuestionTrainer";
import TopicFilter from "./TopicFilter";

/** Вкладка «Ситуационные задачи»: та же проверка, но kind задача. */
export default function TasksTab({ map, onRecord, topic, onTopicChange }: {
  map: ProgressMap;
  onRecord: (id: number, verdict: Verdict) => void;
  topic: string;
  onTopicChange: (topic: string) => void;
}) {
  const [activeId, setActiveId] = useState(tasks[0]?.id ?? 0);

  const visible = useMemo(
    () => tasks.filter((task) => topic === "all" || task.topic === topic),
    [topic],
  );
  const active = visible.find((task) => task.id === activeId) ?? visible[0] ?? null;

  function goNext() {
    const next = nextUnworked(tasks, map, active?.id);
    if (!next) return;
    onTopicChange("all");
    setActiveId(next.id);
  }

  return (
    <section className="space-y-4" aria-label="Ситуационные задачи">
      <div className="card p-4">
        <h2 className="font-bold text-[var(--text)]">Ситуационные задачи</h2>
        <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
          {tasks.length} задач. Сначала ответьте своими словами — эталон откроется после попытки.
          Отработано: {tasks.filter((task) => map[task.id]?.verdict === "pass").length} из {tasks.length}.
        </p>
        <div className="mt-3">
          <TopicFilter topics={topics} value={topic} onChange={onTopicChange} />
        </div>
      </div>

      {active && (
        <QuestionTrainer
          key={active.id}
          question={active}
          attempts={map[active.id]?.attempts ?? 0}
          onGraded={(verdict) => onRecord(active.id, verdict)}
          onNext={goNext}
        />
      )}

      <div className="space-y-2">
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[var(--muted)]">Все задачи</h2>
        {visible.map((task) => (
          <button
            key={task.id}
            type="button"
            onClick={() => setActiveId(task.id)}
            aria-pressed={active?.id === task.id}
            aria-label={"Открыть задачу " + task.id + ": " + task.title}
            className={
              "flex w-full min-h-11 items-center gap-3 rounded-xl border p-3 text-left transition " +
              (active?.id === task.id
                ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]")
            }
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-sm font-extrabold text-[var(--text)]">
              {task.id}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-5 text-[var(--text)]">{task.title}</span>
              <span className="mt-0.5 block line-clamp-2 text-xs text-[var(--muted)]">{task.question}</span>
            </span>
            {map[task.id]?.verdict === "pass" && (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--status-ok-fg)]" aria-hidden />
            )}
          </button>
        ))}
      </div>
    </section>
  );
}
