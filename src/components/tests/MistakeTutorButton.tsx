"use client";

/**
 * У-779: кнопка «Разобрать ошибку с ИИ» — диалог «почему я ошибся».
 *
 * Отправляет только собранный `buildMistakePrompt` через существующий
 * `/ai/explain` (`aiExplain`, общий кэш вопроса). История диалога живёт в
 * состоянии компонента и не сохраняется на сервере.
 */
import { useEffect, useRef, useState } from "react";
import { Bot, Loader2, Send, X } from "lucide-react";
import { aiExplain } from "@/lib/ai-explain-api";
import { describeApiError } from "@/lib/errors";
import {
  buildMistakePrompt,
  mistakePromptText,
  type MistakeTutorInput,
} from "@/lib/mistake-tutor";
import { useDialogA11y } from "@/components/ui/dialogA11y";

type Turn = { role: "user" | "assistant"; content: string };

export type MistakeTutorButtonProps = {
  questionId: string;
  question: string;
  myAnswer?: string | null;
  correctAnswer: string;
  explanation?: string | null;
  options?: readonly string[] | null;
  subjectName?: string | null;
  className?: string;
};

export function MistakeTutorButton({
  questionId,
  question,
  myAnswer,
  correctAnswer,
  explanation,
  options,
  subjectName,
  className,
}: MistakeTutorButtonProps) {
  const [open, setOpen] = useState(false);
  const [input, setInput] = useState("");
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  const base: MistakeTutorInput = { question, myAnswer, correctAnswer, explanation, options, subjectName };

  // Доступность диалога (A11Y-MODALS): Escape, Tab-ловушка, возврат фокуса.
  const dialogRef = useDialogA11y<HTMLElement>({
    open,
    onEscape: () => setOpen(false),
  });

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [turns, busy]);

  async function ask(text: string) {
    const extra = text.trim();
    if (busy) return;
    const prompt = extra
      ? `${mistakePromptText(base)}\n\nУточняющий вопрос студента: ${extra}`
      : mistakePromptText(base);
    const promptMessages = buildMistakePrompt(base);
    setError("");
    setInput("");
    setTurns((prev) => [...prev, ...(extra ? [{ role: "user" as const, content: extra }] : []), { role: "user" as const, content: promptMessages[1].content }]);
    setBusy(true);
    const res = await aiExplain({ questionId, prompt, subjectName: subjectName ?? null });
    setBusy(false);
    if (!res.ok) {
      setError(describeApiError(res.error) || "Не удалось разобрать ошибку. Попробуйте ещё раз.");
      return;
    }
    const answer = String(res.data?.text || "").trim() || "Модель вернула пустой ответ. Попробуйте переформулировать вопрос.";
    setTurns((prev) => [...prev, { role: "assistant", content: answer }]);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-testid="mistake-tutor-open"
        className={`inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--text)] transition hover:bg-[var(--primary-soft)] ${className ?? ""}`}
      >
        <Bot className="h-4 w-4 text-[var(--primary)]" /> Разобрать ошибку с ИИ
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="presentation" onClick={() => setOpen(false)}>
          <section
            ref={dialogRef}
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label="Разбор ошибки с ИИ"
            data-testid="mistake-tutor-dialog"
            className="flex max-h-[85vh] w-full max-w-xl flex-col rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <header className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-sm font-extrabold text-[var(--text)]">Почему я ошибся?</h2>
                <p className="mt-0.5 text-[11px] text-[var(--muted)]">ИИ может ошибаться — сверяйтесь с пояснением кафедры.</p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Закрыть"
                className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-full border border-[var(--border)] text-[var(--muted)]"
              >
                <X className="h-4 w-4" />
              </button>
            </header>

            <div ref={listRef} className="mt-3 flex-1 space-y-2 overflow-y-auto" data-testid="mistake-tutor-turns">
              {turns.length === 0 && (
                <p className="text-xs text-[var(--muted)]">
                  Нажмите «Спросить» — разберём, что именно вы перепутали и почему неверный вариант оказался ловушкой.
                </p>
              )}
              {turns.map((turn, index) => (
                <div
                  key={index}
                  className={
                    turn.role === "user"
                      ? "ml-auto max-w-[90%] rounded-xl bg-[var(--primary-soft)] px-3 py-2 text-xs text-[var(--text)]"
                      : "max-w-[95%] whitespace-pre-wrap rounded-xl border border-[var(--border)] px-3 py-2 text-xs text-[var(--text)]"
                  }
                >
                  {turn.role === "user" ? "Вы" : "Репетитор"}: {turn.content}
                </div>
              ))}
              {busy && (
                <p className="flex items-center gap-2 text-xs text-[var(--muted)]" role="status">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Разбираем ошибку…
                </p>
              )}
            </div>

            {error && <p role="alert" className="mt-2 text-xs font-semibold text-[var(--status-critical-fg)]">{error}</p>}

            <form
              className="mt-3 flex items-end gap-2"
              onSubmit={(event) => {
                event.preventDefault();
                void ask(input);
              }}
            >
              <textarea
                rows={2}
                value={input}
                onChange={(event) => setInput(event.target.value)}
                placeholder="Уточнить: почему именно этот вариант?"
                aria-label="Уточняющий вопрос"
                data-testid="mistake-tutor-input"
                className="min-h-11 flex-1 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm text-[var(--text)]"
              />
              <button type="submit" disabled={busy} className="btn-primary inline-flex min-h-11 items-center gap-1.5 text-sm" data-testid="mistake-tutor-send">
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />} Спросить
              </button>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
