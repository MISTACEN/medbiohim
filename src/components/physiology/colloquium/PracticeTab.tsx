"use client";

import { useMemo, useState } from "react";
import { entryKey, type ProgressMap } from "./storage";
import { nextUnworked } from "./progress";
import type { Question, Topic, Verdict } from "./types";
import ProgressPanel from "./ProgressPanel";
import QuestionTrainer from "./QuestionTrainer";
import TopicFilter from "./TopicFilter";
import { VoiceAnswerButton } from "@/components/site-focus/VoiceAnswerButton";

/**
 * Отработка вопроса: выбор темы, список вопросов со статусом и карточка
 * тренажёра. Прогресс и «Дальше» считаются по keyPoints, а не по «прочитал».
 */
export default function PracticeTab({
  questions,
  topics,
  map,
  onRecord,
  topic,
  onTopicChange,
  subjectSlug,
  sectionId,
}: {
  questions: Question[];
  /** Предмет и раздел — место для голосового звонка. */
  subjectSlug: string;
  sectionId: string;
  topics: Topic[];
  map: ProgressMap;
  onRecord: (kind: "question" | "task", id: number, verdict: Verdict) => void;
  topic: string;
  onTopicChange: (topic: string) => void;
}) {
  const [activeId, setActiveId] = useState(questions[0]?.id ?? 0);

  const visible = useMemo(
    () => questions.filter((question) => topic === "all" || question.topic === topic),
    [questions, topic],
  );
  const active = visible.find((question) => question.id === activeId) ?? visible[0] ?? null;

  function goNext() {
    const next = nextUnworked(questions, map, active?.id);
    if (!next) return;
    onTopicChange("all");
    setActiveId(next.id);
  }

  const activeIndex = active ? questions.findIndex((item) => item.id === active.id) : -1;

  return (
    <section className="space-y-4" aria-label="Отработка вопросов">
      {/* Вход в звонок с текущего вопроса: номер берётся из полного списка,
          фильтр темы его не сдвигает. */}
      <div className="flex justify-end">
        <VoiceAnswerButton
          focus={
            active
              ? {
                  subjectSlug,
                  sectionId,
                  kind: "colloquium",
                  questionId: String(active.id),
                  questionIndex: activeIndex >= 0 ? activeIndex : 0,
                  total: questions.length,
                }
              : null
          }
          questions={questions.map((item) => ({ id: String(item.id), text: item.question || item.title, answer: item.answer }))}
        />
      </div>

      <ProgressPanel items={questions} topics={topics} map={map} onNext={goNext} />

      <div className="card space-y-3 p-4">
        <TopicFilter topics={topics} value={topic} onChange={onTopicChange} />
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Список вопросов">
          {visible.map((question) => {
            const verdict = map[entryKey("question", question.id)]?.verdict;
            const mark = verdict === "pass" ? "✓" : verdict === "partial" ? "~" : verdict === "fail" ? "!" : "";
            return (
              <button
                key={question.id}
                type="button"
                onClick={() => setActiveId(question.id)}
                aria-current={active?.id === question.id ? "true" : undefined}
                aria-label={`Открыть вопрос ${question.id}: ${question.title}`}
                className={
                  "h-11 w-11 rounded-xl border text-sm font-bold transition " +
                  (active?.id === question.id
                    ? "border-[var(--primary)] bg-[var(--primary)] text-white"
                    : verdict === "pass"
                      ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                      : verdict
                        ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
                        : "border-[var(--border)] bg-[var(--card)] text-[var(--muted)] hover:text-[var(--text)]")
                }
              >
                {question.id}
                {mark && <span className="ml-0.5 text-[10px]">{mark}</span>}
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
        <p className="card p-4 text-sm text-[var(--muted)]">В этой теме пока нет вопросов.</p>
      )}
    </section>
  );
}
