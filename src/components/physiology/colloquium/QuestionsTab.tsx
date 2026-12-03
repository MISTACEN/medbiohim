"use client";

import { useMemo, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { questions, topics } from "./data";
import { nextUnworked } from "./progress";
import type { ProgressMap } from "./storage";
import type { Verdict } from "./types";
import ProgressPanel from "./ProgressPanel";
import QuestionTrainer from "./QuestionTrainer";
import TopicFilter from "./TopicFilter";

/** Вкладка «Вопросы и ответы»: список 38 вопросов + режим отработки. */
export default function QuestionsTab({ map, onRecord, topic, onTopicChange }: {
  map: ProgressMap;
  onRecord: (id: number, verdict: Verdict) => void;
  topic: string;
  onTopicChange: (topic: string) => void;
}) {
  const [search, setSearch] = useState("");
  const [activeId, setActiveId] = useState(questions[0]?.id ?? 0);

  const visible = useMemo(() => questions.filter((question) => {
    if (topic !== "all" && question.topic !== topic) return false;
    if (!search.trim()) return true;
    const haystack = (question.title + " " + question.answer).toLowerCase();
    return haystack.includes(search.trim().toLowerCase());
  }), [topic, search]);

  const active = visible.find((question) => question.id === activeId) ?? visible[0] ?? null;

  function goNext() {
    const next = nextUnworked(questions, map, active?.id);
    if (!next) return;
    onTopicChange("all");
    setSearch("");
    setActiveId(next.id);
  }

  return (
    <section className="space-y-4" aria-label="Вопросы и ответы">
      <ProgressPanel items={questions} topics={topics} map={map} onNext={goNext} />

      <div className="card space-y-3 p-4">
        <TopicFilter topics={topics} value={topic} onChange={onTopicChange} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Найти вопрос или термин…"
          aria-label="Поиск по вопросам"
          className="min-h-11 w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
        />
        <p className="text-xs text-[var(--muted)]">Найдено вопросов: {visible.length}</p>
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
        <h2 className="text-sm font-extrabold uppercase tracking-wide text-[var(--muted)]">Все вопросы</h2>
        {visible.map((question) => (
          <button
            key={question.id}
            type="button"
            onClick={() => setActiveId(question.id)}
            aria-pressed={active?.id === question.id}
            aria-label={"Открыть вопрос " + question.id + ": " + question.title}
            className={
              "flex w-full min-h-11 items-center gap-3 rounded-xl border p-3 text-left transition " +
              (active?.id === question.id
                ? "border-[var(--primary)] bg-[var(--primary-soft)]"
                : "border-[var(--border)] bg-[var(--card)] hover:border-[var(--primary)]")
            }
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--primary-soft)] text-sm font-extrabold text-[var(--text)]">
              {question.id}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-bold leading-5 text-[var(--text)]">{question.title}</span>
              <span className="mt-0.5 block text-xs text-[var(--muted)]">{map[question.id]?.verdict === "pass" ? "отработан" : "не отработан"}</span>
            </span>
            {map[question.id]?.verdict === "pass" && (
              <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--status-ok-fg)]" aria-hidden />
            )}
          </button>
        ))}
        {visible.length === 0 && <p className="text-sm text-[var(--muted)]">По этому запросу вопросов нет.</p>}
      </div>
    </section>
  );
}
