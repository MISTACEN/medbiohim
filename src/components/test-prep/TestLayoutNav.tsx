"use client";

/**
 * Навигация по вопросам в трёх форматах из настроек:
 *
 * - `top` — сетка номеров над вопросом (как раньше);
 * - `sidebar` — вертикальный список «номер + статус» слева (десктоп), на
 *   телефоне автоматически откатывается к `top`, иначе половина экрана уходит
 *   под колонку;
 * - `list` — все задания подряд списком с началом текста и статусом.
 *
 * Статусы считаются той же функцией `mapTone`, что и в сетке, поэтому в трёх
 * видах цвет значит одно и то же: верно / частично / ошибка / без ответа.
 */
import clsx from "clsx";

import { QuestionNavigator } from "@/components/test-prep/QuestionNavigator";
import { mapTone, TONE_CLASS, TONE_LABEL } from "@/components/test-prep/result-tone";
import type { TestLayout } from "@/components/test-prep/useTestLayout";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import type { QuestionView } from "@/components/test-prep/view";

export function TestLayoutNav({
  page,
  view,
  layout,
}: {
  page: PreparationController;
  view: Pick<QuestionView, "hideNumbers">;
  layout: TestLayout;
}) {
  const { questions, checked, grading, checking, idx, setIdx } = page;

  if (layout === "top") {
    return <QuestionNavigator page={page} view={view} />;
  }

  if (layout === "sidebar") {
    return (
      <aside
        aria-label="Номера вопросов"
        className="card hidden max-h-[70vh] w-full flex-col overflow-y-auto p-2 lg:flex"
      >
        <div className="px-1 pb-2 text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
          Вопросы
        </div>
        <ul className="space-y-0.5">
          {questions.map((item, index) => {
            const tone = mapTone({
              answered: Boolean(checked[item.id]),
              grading: grading[item.id],
              checking: Boolean(checking?.[item.id]),
            });
            const current = index === idx;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setIdx(index)}
                  aria-label={`Вопрос ${index + 1}: ${TONE_LABEL[tone]}`}
                  aria-current={current ? "step" : undefined}
                  className={clsx(
                    "flex w-full items-center gap-2 rounded-xl px-2 py-1.5 text-left text-xs transition",
                    current ? "bg-[var(--primary-soft)] font-semibold text-indigo-800" : "hover:bg-[var(--background)]",
                  )}
                >
                  <span className="w-7 shrink-0 text-right font-mono text-[11px] text-[var(--muted)]">{index + 1}</span>
                  <span className={clsx("h-2 w-2 shrink-0 rounded-full", TONE_CLASS[tone])} aria-hidden="true" />
                  <span className="truncate text-[var(--muted)]">{TONE_LABEL[tone]}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </aside>
    );
  }

  // list: все задания подряд, с началом текста — «пролистать и найти нужное»
  return (
    <nav aria-label="Все вопросы списком" className="card max-h-[45vh] overflow-y-auto p-2">
      <ol className="divide-y divide-[var(--border)]">
        {questions.map((item, index) => {
          const tone = mapTone({
            answered: Boolean(checked[item.id]),
            grading: grading[item.id],
            checking: Boolean(checking?.[item.id]),
          });
          const current = index === idx;
          const text = String((item as { text?: unknown }).text ?? "").replace(/\s+/g, " ").trim();
          return (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setIdx(index)}
                aria-current={current ? "step" : undefined}
                className={clsx(
                  "flex w-full items-start gap-2 px-1.5 py-2 text-left text-xs transition",
                  current ? "bg-[var(--primary-soft)]" : "hover:bg-[var(--background)]",
                )}
              >
                <span className="mt-0.5 w-7 shrink-0 text-right font-mono text-[11px] text-[var(--muted)]">{index + 1}</span>
                <span className={clsx("mt-1 h-2 w-2 shrink-0 rounded-full", TONE_CLASS[tone])} aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-[var(--muted)]">{text || `Вопрос ${index + 1}`}</span>
                  <span className="mt-0.5 block text-[11px] text-[var(--muted)]">{TONE_LABEL[tone]}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
