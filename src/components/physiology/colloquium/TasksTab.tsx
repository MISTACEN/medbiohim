"use client";

import { useMemo, useState } from "react";
import { entryKey, type ProgressMap } from "./storage";
import { nextUnworked } from "./progress";
import type { Question, Topic, Verdict } from "./types";
import QuestionTrainer from "./QuestionTrainer";
import TopicFilter from "./TopicFilter";

/** Ситуационные задачи: та же проверка по тезисам, но kind: "task". */
export default function TasksTab({
  tasks,
  topics,
  map,
  onRecord,
  topic,
  onTopicChange,
}: {
  tasks: Question[];
  topics: Topic[];
  map: ProgressMap;
  onRecord: (kind: "question" | "task", id: number, verdict: Verdict) => void;
  topic: string;
  onTopicChange: (topic: string) => void;
}) {
  const [activeId, setActiveId] = useState(tasks[0]?.id ?? 0);

  const visible = useMemo(
    () => tasks.filter((task) => topic === "all" || task.topic === topic),
    [tasks, topic],
  );
  const active = visible.find((task) => task.id === activeId) ?? visible[0] ?? null;
  const passed = tasks.filter((task) => map[entryKey("task", task.id)]?.verdict === "pass").length;

  function goNext() {
    const next = nextUnworked(tasks, map, active?.id);
    if (!next) return;
    onTopicChange("all");
    setActiveId(next.id);
  }

  return (
    <section className="space-y-4" aria-label="Ситуационные задачи">
      <div className="card space-y-3 p-4">
        <div>
          <h2 className="font-bold text-[var(--text)]">Ситуационные задачи</h2>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
            {tasks.length} задач. Сначала разберите условие своими словами — эталон и подсказка появятся после
            попытки. Отработано: {passed} из {tasks.length}.
          </p>
        </div>
        <TopicFilter topics={topics} value={topic} onChange={onTopicChange} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Список задач">
          {visible.map((task) => {
            const verdict = map[entryKey("task", task.id)]?.verdict;
            return (
              <button
                key={task.id}
                type="button"
                onClick={() => setActiveId(task.id)}
                aria-current={active?.id === task.id ? "true" : undefined}
                aria-label={`Открыть задачу ${task.id}: ${task.title}`}
                className={
                  "h-11 w-11 rounded-xl border text-sm font-bold transition " +
                  (active?.id === task.id
                    ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                    : verdict === "pass"
                      ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                      : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
                }
              >
                {task.id}
              </button>
            );
          })}
        </div>
      </div>

      {active ? (
        <QuestionTrainer
          key={active.kind + ":" + active.id}
          question={active}
          attempts={map[entryKey(active.kind, active.id)]?.attempts ?? 0}
          onGraded={(verdict) => onRecord(active.kind, active.id, verdict)}
          onNext={goNext}
        />
      ) : (
        <p className="card p-4 text-sm text-[var(--muted)]">В этой теме пока нет задач.</p>
      )}
    </section>
  );
}
