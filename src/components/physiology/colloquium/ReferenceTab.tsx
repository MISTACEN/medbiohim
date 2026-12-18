"use client";

import { useMemo, useState } from "react";
import { ChevronDown } from "lucide-react";
import AnswerBody from "./AnswerBody";
import QuestionSources from "./QuestionSources";
import type { Question, Topic } from "./types";
import TopicFilter from "./TopicFilter";

/**
 * Справочник: полные ответы без проверки. Нужен, чтобы быстро посмотреть или
 * заучить формулировку — но основная работа идёт во вкладке «Отработка».
 */
export default function ReferenceTab({
  questions,
  topics,
  topic,
  onTopicChange,
  sectionId,
}: {
  questions: Question[];
  topics: Topic[];
  topic: string;
  onTopicChange: (topic: string) => void;
  /** id раздела коллоквиума: по нему под эталоном открывается своя методичка. */
  sectionId?: string;
}) {
  const [search, setSearch] = useState("");
  const [opened, setOpened] = useState<Record<number, boolean>>({});

  const visible = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return questions.filter((question) => {
      if (topic !== "all" && question.topic !== topic) return false;
      if (!needle) return true;
      return (question.title + " " + question.answer).toLowerCase().includes(needle);
    });
  }, [questions, topic, search]);

  return (
    <section className="space-y-4" aria-label="Справочник ответов">
      <div className="card space-y-3 p-4">
        <div>
          <h2 className="font-bold text-[var(--text)]">Справочник ответов</h2>
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">
            Эталоны с источниками. Это режим «посмотреть и запомнить» — проверка себя живёт во вкладке
            «Отработка».
          </p>
        </div>
        <TopicFilter topics={topics} value={topic} onChange={onTopicChange} />
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Найти вопрос или термин…"
          aria-label="Поиск по справочнику"
          className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm text-[var(--text)] outline-none focus:border-[var(--primary)]"
        />
        <p className="text-xs text-[var(--muted)]">Найдено: {visible.length}</p>
      </div>

      {visible.map((question) => (
        <article key={question.id} className="card overflow-hidden">
          <button
            type="button"
            onClick={() => setOpened((state) => ({ ...state, [question.id]: !state[question.id] }))}
            aria-expanded={Boolean(opened[question.id])}
            aria-label={`Открыть ответ ${question.id}: ${question.question}`}
            className="flex min-h-11 w-full items-start gap-3 p-4 text-left"
          >
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-[var(--primary-soft)] text-sm font-extrabold text-[var(--text)]">
              {question.id}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block font-bold text-[var(--text)]">{question.question}</span>
              <span className="mt-1 block text-xs text-[var(--muted)]">{question.title}</span>
            </span>
            <ChevronDown
              className={"mt-1 h-4 w-4 shrink-0 text-[var(--muted)] transition " + (opened[question.id] ? "rotate-180" : "")}
              aria-hidden
            />
          </button>
          {opened[question.id] && (
            <div className="space-y-3 border-t border-[var(--border)] bg-[var(--surface)] p-4 text-[var(--on-surface)]">
              <div>
                <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--primary)]">Ответ</h3>
                <AnswerBody text={question.answer} />
              </div>
              {question.simple && (
                <div className="rounded-xl border border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]/70 p-3">
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--status-ok-fg)]">
                    Простыми словами
                  </h3>
                  <p className="mt-1 text-sm leading-6 text-[var(--status-ok-fg)]">{question.simple}</p>
                </div>
              )}
              {question.traps.length > 0 && (
                <div>
                  <h3 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">Ловушки</h3>
                  <ul className="mt-1 list-disc space-y-1 pl-5 text-sm leading-6 text-[var(--text)]">
                    {question.traps.map((trap) => (
                      <li key={trap}>{trap}</li>
                    ))}
                  </ul>
                </div>
              )}
              {question.source && <QuestionSources question={question} sectionId={sectionId} />}
            </div>
          )}
        </article>
      ))}
    </section>
  );
}
