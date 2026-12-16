"use client";

/**
 * У-790: кнопка «Конспект» — показывает черновик из 10 тезисов и 5 вопросов
 * по тексту лекции. Всё детерминированно и без ИИ; публикуется только после
 * проверки преподавателем, о чём честно написано в карточке.
 */
import { useMemo, useState } from "react";
import { NotebookPen } from "lucide-react";
import { makeQuestions, pickTheses } from "@/lib/lecture-abstract";

export type LectureAbstractCardProps = {
  text: string;
  /** Заголовок лекции — для подписи, необязателен. */
  title?: string;
  className?: string;
};

export function LectureAbstractCard({ text, title, className }: LectureAbstractCardProps) {
  const [open, setOpen] = useState(false);
  const draft = useMemo(() => {
    if (!open) return null;
    return { theses: pickTheses(text, 10), questions: makeQuestions(text, 5) };
  }, [open, text]);

  return (
    <section
      data-testid="lecture-abstract"
      className={`rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 ${className ?? ""}`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
          <NotebookPen className="h-4 w-4 text-[var(--primary)]" /> Умный конспект
        </h2>
        <button
          type="button"
          onClick={() => setOpen((value) => !value)}
          data-testid="lecture-abstract-toggle"
          className="btn-primary inline-flex min-h-11 items-center text-sm"
        >
          {open ? "Скрыть конспект" : "Конспект"}
        </button>
      </div>

      {open && draft && (
        <div className="mt-3 space-y-4" data-testid="lecture-abstract-body">
          <p className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs text-[var(--status-warn-fg)]">
            Черновик — публикуется после проверки преподавателем.
          </p>

          {draft.theses.length === 0 ? (
            <p className="text-xs text-[var(--muted)]">В тексте лекции недостаточно предложений для тезисов.</p>
          ) : (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
                Тезисы{title ? `: ${title}` : ""}
              </h3>
              <ol className="mt-1 list-decimal space-y-1 pl-5 text-sm text-[var(--text)]" data-testid="lecture-abstract-theses">
                {draft.theses.map((thesis, index) => (
                  <li key={index}>{thesis}</li>
                ))}
              </ol>
            </div>
          )}

          {draft.questions.length > 0 && (
            <div>
              <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Вопросы для самопроверки</h3>
              <div className="mt-2 space-y-3" data-testid="lecture-abstract-questions">
                {draft.questions.map((question) => (
                  <div key={question.id} className="rounded-xl border border-[var(--border)] p-3">
                    <p className="text-sm font-semibold text-[var(--text)]">{question.question}</p>
                    <ul className="mt-1 space-y-1 text-xs text-[var(--text)]">
                      {question.options.map((option, index) => (
                        <li key={index} className={index === question.correctIndex ? "font-semibold text-[var(--status-ok-fg)]" : ""}>
                          {option}
                          {index === question.correctIndex ? " — верный ответ" : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
