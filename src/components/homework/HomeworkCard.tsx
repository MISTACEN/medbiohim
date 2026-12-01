"use client";

import { useEffect, useState } from "react";
import { CalendarDays, ChevronDown, Loader2, Paperclip, Send, X } from "lucide-react";

import { SkeletonList } from "@/components/ui/Skeleton";

import { SUBMISSION_LABELS, fmtDate, isDone, isOverdue, type Homework } from "./model";
import type { HomeworkDataView } from "./useHomeworkData";

/** Карточка одного задания: заголовок со сроком, описание, сдача ответа и оценка. */
export function HomeworkCard({ hw, item }: { hw: HomeworkDataView; item: Homework }) {
  const open = hw.openId === item.id;
  const done = isDone(item);
  const overdue = !done && isOverdue(item);
  const mine = hw.submissions[item.id] || [];
  const graded = mine.find((s) => s.grade != null || s.teacher_comment);
  // Последняя сдача — её и показываем вместо пустой формы (B-029). Пустой
  // список означает «ещё не сдавал»: тогда форма открыта сразу.
  const latest = [...mine].sort((a, b) =>
    String(b.submitted_at || "").localeCompare(String(a.submitted_at || "")),
  )[0];
  const [editing, setEditing] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  // Карточку свернули — режим правки и подтверждение больше не нужны.
  useEffect(() => {
    setEditing(false);
    setConfirmOpen(false);
  }, [open]);
  return (
    <li className="card overflow-hidden">
      <button
        type="button"
        onClick={() => void hw.openCard(item.id)}
        aria-expanded={open}
        className="flex w-full items-start gap-3 px-4 py-3 text-left"
      >
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold">{item.title || "Без названия"}</span>
            {done && <span className="rounded-full bg-[var(--status-ok-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-ok-fg)]">Выполнено</span>}
            {overdue && <span className="rounded-full bg-[var(--status-critical-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--status-critical-fg)]">Просрочено</span>}
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[var(--muted)]">
            {item.subjects?.name && <span>{item.subjects.name}</span>}
            {(item.due_at || item.due_date) && (
              <span className={"inline-flex items-center gap-1 " + (overdue ? "font-semibold text-[var(--status-critical-fg)]" : "")}>
                <CalendarDays className="h-3.5 w-3.5" /> до {fmtDate(item.due_at || item.due_date)}
              </span>
            )}
            {graded?.grade != null && (
              <span className="font-semibold text-indigo-600">Оценка: {String(graded.grade)}</span>
            )}
          </div>
        </div>
        <ChevronDown className={"mt-1 h-4 w-4 shrink-0 transition-transform " + (open ? "rotate-180" : "")} />
      </button>

      {open && (
        <div className="border-t border-[var(--border)] bg-[var(--background)] px-4 py-3">
          {item.description && <p className="whitespace-pre-line text-sm">{item.description}</p>}

          {graded?.grade != null && (
            <div className="mt-3 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
              <div className="text-sm font-semibold text-indigo-700">Оценка: {String(graded.grade)}</div>
              {graded.teacher_comment && (
                <p className="mt-1 whitespace-pre-line text-sm text-slate-700">Комментарий преподавателя: {graded.teacher_comment}</p>
              )}
            </div>
          )}

          {!done && (
            <div className="mt-3 space-y-2">
              {latest && !editing ? (
                <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                  <p className="text-sm font-semibold">Вы уже сдали это задание</p>
                  <p className="mt-1 text-xs text-[var(--muted)]">
                    {SUBMISSION_LABELS[String(latest.status || "").toLowerCase()] || "Сдано"}
                    {latest.submitted_at ? ` · ${fmtDate(latest.submitted_at)}` : ""}
                  </p>
                  {latest.text_answer && (
                    <p className="mt-2 whitespace-pre-line text-sm">{latest.text_answer}</p>
                  )}
                  {latest.file_id && <p className="mt-2 text-xs text-[var(--muted)]">К ответу приложен файл.</p>}
                  <button
                    type="button"
                    onClick={() => setEditing(true)}
                    className="mt-3 rounded-xl border px-3 py-2 text-sm font-semibold"
                  >
                    Изменить ответ
                  </button>
                </div>
              ) : (
                <>
                  <textarea
                    value={hw.answer}
                    onChange={(e) => hw.setAnswer(e.target.value)}
                    rows={3}
                    placeholder="Ваш ответ на задание…"
                    className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2 text-sm outline-none focus:border-indigo-400"
                  />
                  {/* P-105: некоторые задания требуют файл (реферат, рисунок). */}
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <label className="inline-flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2 font-semibold">
                      <Paperclip className="h-4 w-4" />
                      {hw.attachment ? "Заменить файл" : "Приложить файл"}
                      <input
                        type="file"
                        className="sr-only"
                        accept=".pdf,.doc,.docx,.txt,.rtf,.png,.jpg,.jpeg,.webp"
                        onChange={(e) => hw.setAttachment(e.target.files?.[0] ?? null)}
                      />
                    </label>
                    {hw.attachment && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs">
                        {hw.attachment.name}
                        <button
                          type="button"
                          aria-label="Убрать файл"
                          onClick={() => hw.setAttachment(null)}
                          className="rounded-full p-0.5 hover:bg-slate-200"
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={hw.busyId === item.id}
                      onClick={() => {
                        // Повторная сдача — только после подтверждения (B-029).
                        if (latest) setConfirmOpen(true);
                        else void hw.submit(item);
                      }}
                      className="btn-primary inline-flex items-center gap-2 text-sm"
                    >
                      {hw.busyId === item.id ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                      {latest ? "Сдать заново" : "Сдать задание"}
                    </button>
                    {latest && (
                      <button
                        type="button"
                        onClick={() => setEditing(false)}
                        className="rounded-xl border px-3 py-2 text-sm font-semibold"
                      >
                        Отмена
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={hw.busyId === item.id}
                      onClick={() => void hw.toggleDone(item)}
                      className="rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-40"
                    >
                      Отметить выполненным
                    </button>
                  </div>
                </>
              )}
            </div>
          )}
          {done && (
            <button
              type="button"
              disabled={hw.busyId === item.id}
              onClick={() => void hw.toggleDone(item)}
              className="mt-3 rounded-xl border px-3 py-2 text-sm font-semibold disabled:opacity-40"
            >
              Вернуть в работу
            </button>
          )}
          {hw.submissionsLoading && hw.openId === item.id && (
            <div className="mt-3">
              <SkeletonList count={1} rows={2} />
            </div>
          )}
        </div>
      )}

      {confirmOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 p-0 sm:items-center sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby={`hw-confirm-${item.id}`}
        >
          <div className="w-full max-w-md rounded-t-2xl bg-[var(--card)] p-5 shadow-2xl sm:rounded-2xl">
            <h2 id={`hw-confirm-${item.id}`} className="text-lg font-bold">
              Задание уже сдано
            </h2>
            <p className="mt-2 text-sm text-[var(--muted)]">
              {latest?.submitted_at ? `Прошлая сдача — ${fmtDate(latest.submitted_at)}. ` : ""}
              Если отправить сейчас, преподаватель увидит новую версию ответа, а не текущую.
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOpen(false)}
                className="rounded-xl border px-3 py-2 text-sm font-semibold"
              >
                Отмена
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmOpen(false);
                  setEditing(false);
                  void hw.submit(item);
                }}
                className="btn-primary text-sm"
              >
                Отправить новую версию
              </button>
            </div>
          </div>
        </div>
      )}
    </li>
  );
}
