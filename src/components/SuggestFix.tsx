"use client";
import { useState } from "react";
import { Pencil } from "lucide-react";
import { suggestQuestionFix } from "@/lib/api";
import { LoadingBar } from "@/components/ui/LoadingBar";
import { Button, Modal } from "@/components/ui";
import { describeApiError } from "@/lib/errors";

const FIELDS = [
  ["text", "Текст вопроса"],
  ["option", "Вариант ответа"],
  ["answer", "Правильный ответ"],
  ["explanation", "Объяснение"],
] as const;
type FixField = (typeof FIELDS)[number][0];

/**
 * У-773: «Предложить исправление» — студент пишет не жалобу, а готовое
 * значение поля (текст/вариант/эталон/объяснение). Уходит на
 * POST /questions/:id/suggest-fix, строка попадает в question_fixes со
 * статусом open и разбирается администратором.
 */
export function SuggestFix({ questionId }: { questionId: string }) {
  const [open, setOpen] = useState(false);
  const [field, setField] = useState<FixField>("text");
  const [optionIndex, setOptionIndex] = useState("");
  const [proposed, setProposed] = useState("");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  function reset() {
    setField("text");
    setOptionIndex("");
    setProposed("");
    setComment("");
    setError("");
    setDone(false);
  }
  function close() {
    setOpen(false);
    reset();
  }

  async function send() {
    setError("");
    const text = proposed.trim();
    if (!text) {
      setError("Опишите, каким должно быть значение.");
      return;
    }
    let index: number | undefined;
    if (field === "option") {
      const n = Number(optionIndex.trim());
      if (optionIndex.trim() === "" || !Number.isInteger(n) || n < 0) {
        setError("Укажите номер варианта: целое число от 0 (0 — первый вариант).");
        return;
      }
      index = n;
    }
    setBusy(true);
    const r = await suggestQuestionFix(questionId, {
      field,
      ...(index !== undefined ? { optionIndex: index } : {}),
      proposed: text,
      comment: comment.trim() || undefined,
    });
    if (r.ok) {
      setDone(true);
      setTimeout(() => close(), 1400);
    } else {
      setError(describeApiError(r.error));
    }
    setBusy(false);
  }

  return (
    <div className="inline-block">
      <LoadingBar active={busy} />
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-1.5 text-xs text-slate-400 hover:text-[var(--status-info-fg,#2563eb)]"
      >
        <Pencil className="h-3.5 w-3.5" />
        Предложить исправление
      </button>
      {open && (
        <Modal open onClose={close} labelledBy="question-suggest-fix-title">
          <h2 id="question-suggest-fix-title" className="text-lg font-bold">
            Предложить исправление
          </h2>
          {done ? (
            <div className="mt-4 rounded-xl bg-[var(--status-ok-bg)] p-4 text-sm text-[var(--status-ok-fg)]">
              ✓ Исправление отправлено. Спасибо! Администратор проверит предложение.
            </div>
          ) : (
            <>
              <p className="mt-1 text-sm text-slate-500">
                Напишите, каким должно быть значение — мы передадим его администратору.
              </p>
              <div className="mt-4 grid gap-3">
                <label className="grid gap-1 text-sm">
                  <span className="text-slate-500">Что исправить</span>
                  <select
                    aria-label="Что исправить"
                    value={field}
                    onChange={(e) => setField(e.target.value as FixField)}
                    className="rounded-xl border px-3 py-2 text-sm"
                  >
                    {FIELDS.map(([v, l]) => (
                      <option key={v} value={v}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
                {field === "option" && (
                  <label className="grid gap-1 text-sm">
                    <span className="text-slate-500">Номер варианта (0 — первый)</span>
                    <input
                      aria-label="Номер варианта"
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      value={optionIndex}
                      onChange={(e) => setOptionIndex(e.target.value)}
                      placeholder="0"
                      className="w-32 rounded-xl border px-3 py-2 text-sm"
                    />
                  </label>
                )}
                <label className="grid gap-1 text-sm">
                  <span className="text-slate-500">Правильное значение</span>
                  <textarea
                    aria-label="Правильное значение"
                    value={proposed}
                    onChange={(e) => setProposed(e.target.value)}
                    rows={4}
                    maxLength={4000}
                    placeholder="Как должно выглядеть это поле?"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </label>
                <label className="grid gap-1 text-sm">
                  <span className="text-slate-500">Комментарий (необязательно)</span>
                  <textarea
                    aria-label="Комментарий"
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    rows={2}
                    maxLength={2000}
                    placeholder="Почему текущее значение неверно?"
                    className="w-full rounded-xl border px-3 py-2 text-sm"
                  />
                </label>
              </div>
              {error && (
                <div className="mt-2 text-sm text-[var(--status-critical-fg)]" role="alert">
                  {error}
                </div>
              )}
              <div className="mt-4 flex justify-end gap-2">
                <Button variant="secondary" onClick={close}>
                  Отмена
                </Button>
                <Button loading={busy} disabled={!proposed.trim() || busy} onClick={() => void send()}>
                  {busy ? "Отправка…" : "Отправить"}
                </Button>
              </div>
            </>
          )}
        </Modal>
      )}
    </div>
  );
}
