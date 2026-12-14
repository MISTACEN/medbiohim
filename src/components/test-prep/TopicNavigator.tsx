"use client";

/**
 * Навигатор полного прохода: не сетка из 340 кнопок, а темы.
 *
 * При `count=all` вопросов слишком много для одного ряда номеров, зато у
 * каждого есть `topic_title`. Компонент показывает темы с прогрессом
 * «3 из 12», раскрывает вопросы темы и ведёт к первому неотвеченному —
 * так проход по теме закрывается целиком, а не перескакивает случайно.
 */
import { useState } from "react";
import { Check, ChevronDown, ChevronRight } from "lucide-react";

import type { PreparationController } from "@/components/test-prep/usePreparation";
import { firstUnansweredInTopic, topicAnswered } from "@/lib/question-topics";

function plural(count: number, one: string, few: string, many: string) {
  const tail10 = Math.abs(count) % 10;
  const tail100 = Math.abs(count) % 100;
  if (tail10 === 1 && tail100 !== 11) return one;
  if (tail10 >= 2 && tail10 <= 4 && (tail100 < 12 || tail100 > 14)) return few;
  return many;
}

export function TopicNavigator({ page }: { page: PreparationController }) {
  const { questions, topicGroups, topicAt, idx, setIdx, checked } = page;
  const [opened, setOpened] = useState<Record<number, boolean>>({});

  const isAnswered = (question: { id: string }) => Boolean(checked[question.id]);
  const currentTopic = topicAt?.index ?? -1;
  const answeredTotal = questions.filter(isAnswered).length;

  return (
    <section className="card space-y-2 p-3" aria-label="Темы полного прохода">
      <div className="flex flex-wrap items-center justify-between gap-2 px-1">
        <span className="text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
          {currentTopic >= 0 && topicAt ? `Тема ${currentTopic + 1} из ${topicAt.total}` : "Темы"}
        </span>
        <span className="text-[11px] font-semibold text-[var(--muted)]">
          {answeredTotal} из {questions.length} отвечено
        </span>
      </div>

      <ol className="space-y-1">
        {topicGroups.map((group, groupIndex) => {
          const answered = topicAnswered(group, isAnswered);
          const active = groupIndex === currentTopic;
          const open = opened[groupIndex] ?? active;
          const complete = group.count > 0 && answered >= group.count;

          return (
            <li
              key={group.title}
              className={`rounded-xl border transition ${
                active ? "border-[var(--primary)] bg-[var(--primary-soft)]/60" : "border-[var(--border)]"
              }`}
            >
              <div className="flex items-stretch gap-1 p-1">
                <button
                  type="button"
                  onClick={() => {
                    const target = firstUnansweredInTopic(group, isAnswered);
                    if (target >= 0) setIdx(target);
                  }}
                  aria-current={active ? "step" : undefined}
                  className="min-w-0 flex-1 rounded-xl px-2 py-1.5 text-left transition hover:bg-white/70"
                >
                  <span className="flex items-center gap-1.5">
                    <span className="truncate text-[13px] font-semibold text-[var(--text)]">
                      {groupIndex + 1}. {group.title}
                    </span>
                    {complete && <Check className="h-3.5 w-3.5 shrink-0 text-[var(--status-ok-fg)]" />}
                  </span>
                  <span className="mt-0.5 block text-[11px] text-[var(--muted)]">
                    {group.count} {plural(group.count, "вопрос", "вопроса", "вопросов")} · отвечено {answered}
                  </span>
                </button>
                <button
                  type="button"
                  aria-expanded={open}
                  aria-label={open ? `Свернуть вопросы темы «${group.title}»` : `Показать вопросы темы «${group.title}»`}
                  onClick={() => setOpened((current) => ({ ...current, [groupIndex]: !open }))}
                  className="grid w-8 shrink-0 place-items-center rounded-xl text-[var(--muted)] transition hover:bg-white/70 hover:text-[var(--primary)]"
                >
                  {open ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
                </button>
              </div>

              {open && (
                <div className="flex flex-wrap gap-1 px-2 pb-2">
                  {group.questions.map((question, questionIndex) => {
                    const globalIndex = group.indexes[questionIndex];
                    const done = isAnswered(question);
                    const current = globalIndex === idx;
                    return (
                      <button
                        key={question.id}
                        type="button"
                        onClick={() => setIdx(globalIndex)}
                        aria-current={current ? "step" : undefined}
                        aria-label={`Вопрос ${globalIndex + 1}${done ? " (отвечен)" : ""}`}
                        className={`h-8 min-w-8 rounded-xl px-1.5 text-xs font-bold transition ${
                          current
                            ? "bg-[var(--primary-solid)] text-white"
                            : done
                              ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                              : "bg-[var(--background)] text-[var(--muted)] hover:bg-slate-200"
                        }`}
                      >
                        {globalIndex + 1}
                      </button>
                    );
                  })}
                </div>
              )}
            </li>
          );
        })}
      </ol>

      {topicGroups.length === 0 && (
        <p className="px-1 pb-1 text-xs text-[var(--muted)]">
          В этой сессии нет вопросов с темами — навигация по темам недоступна.
        </p>
      )}
    </section>
  );
}
