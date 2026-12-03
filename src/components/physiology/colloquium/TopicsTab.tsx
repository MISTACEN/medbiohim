"use client";

import { BookOpen } from "lucide-react";
import { summarize } from "./progress";
import type { ProgressMap } from "./storage";
import type { Question, Topic } from "./types";

/** Вкладка «Темы»: карточки разделов, клик открывает вопросы темы. */
export default function TopicsTab({ topics, questions, map, onOpen }: {
  topics: Topic[];
  questions: Question[];
  map: ProgressMap;
  onOpen: (topicId: string) => void;
}) {
  return (
    <section className="grid gap-3 md:grid-cols-2" aria-label="Темы коллоквиума">
      {topics.map((topic) => {
        const scoped = questions.filter((question) => question.topic === topic.id);
        const summary = summarize(scoped, map);
        return (
          <button
            key={topic.id}
            type="button"
            onClick={() => onOpen(topic.id)}
            className="card flex min-h-11 items-start gap-4 p-5 text-left transition hover:border-[var(--primary)]"
            aria-label={"Открыть тему: " + topic.title}
          >
            <span className="rounded-xl bg-[var(--primary-soft)] p-3 text-[var(--primary)]">
              <BookOpen className="h-5 w-5" aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--text)]">{topic.title}</span>
              <span className="mt-1 block text-sm leading-6 text-[var(--muted)]">{topic.description}</span>
              <span className="mt-3 block text-xs font-semibold text-[var(--muted)]">
                {scoped.length} вопросов · отработано {summary.passed} · открыть →
              </span>
            </span>
          </button>
        );
      })}
    </section>
  );
}
