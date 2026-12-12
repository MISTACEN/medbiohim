"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { Checkpoint, LabSession, LabTemplate } from "@/types/labs";

interface LabsProps {
  sessionId?: string; // If provided, open existing session
  subject?: string; // Subject slug used to filter lab templates
}

type LoadedSession = {
  session: LabSession;
  checkpoints: Checkpoint[];
};

function errorMessage(error?: { code?: string; message?: string } | null) {
  // Ошибка может прийти без тела (сеть, 5xx без JSON): не роняем весь экран
  // на `undefined.code`, а показываем понятный текст.
  if (!error) return "Лабораторные временно недоступны. Попробуйте позже.";
  if (error.code === "ROUTE_NOT_MIGRATED" || error.code === "ROUTE_NOT_IMPLEMENTED") {
    return "Раздел лабораторных пока недоступен: серверная часть ещё не развёрнута.";
  }
  return error.message || "Лабораторные временно недоступны. Попробуйте позже.";
}

export default function Labs({ sessionId, subject }: LabsProps) {
  const { confirm, dialog } = useConfirm();
  const [templates, setTemplates] = useState<LabTemplate[]>([]);
  // `available` отделяет «каталог ещё не опубликован» от «каталог пуст»:
  // студенту важно понимать, чего именно не хватает, а не видеть вечное
  // «доступных работ пока нет».
  const [available, setAvailable] = useState<boolean | null>(null);
  const [active, setActive] = useState<LoadedSession | null>(null);
  // Ответ у каждого шага свой: общий стейт заливал текст во все карточки сразу.
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);

  const loadTemplates = useCallback(async () => {
    setLoading(true);
    setError(null);
    const query = subject ? `?subject=${encodeURIComponent(subject)}` : "";
    const result = await api<{ items: LabTemplate[]; available?: boolean; note?: string }>(`/labs/templates${query}`);
    setLoading(false);
    if (result.ok) {
      setTemplates(result.data.items || []);
      setAvailable(result.data.available !== false);
      setNote(result.data.available === false ? result.data.note || null : null);
    } else setError(errorMessage(result.error));
  }, [subject]);

  const loadSession = useCallback(async (id: string) => {
    setLoading(true);
    setError(null);
    const result = await api<LoadedSession>(`/labs/${encodeURIComponent(id)}`);
    setLoading(false);
    if (result.ok) {
      setActive({
        session: result.data.session,
        checkpoints: result.data.checkpoints || [],
      });
    } else {
      setError(errorMessage(result.error));
    }
  }, []);

  useEffect(() => {
    if (sessionId) void loadSession(sessionId);
    else void loadTemplates();
  }, [sessionId, loadSession, loadTemplates]);

  async function handleStartLab(templateId: string) {
    setSubmitting(true);
    setError(null);
    const result = await api<{ session: LabSession }>("/labs/start", {
      method: "POST",
      body: JSON.stringify({ template_id: templateId }),
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(errorMessage(result.error));
      return;
    }
    await loadSession(result.data.session.id);
  }

  async function handleSubmitAnswer(checkpointId: string, answerText: string, kind: "value" | "text") {
    if (!answerText.trim()) return;
    setSubmitting(true);
    setError(null);
    const result = await api("/labs/checkpoints/submit", {
      method: "POST",
      body: JSON.stringify({
        checkpoint_id: checkpointId,
        // quiz/calculation проверяются по value (эталон — вариант или число),
        // открытые ответы уходят как text и оцениваются по смыслу.
        answers: [{ [kind]: answerText.trim() }],
      }),
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(errorMessage(result.error));
      return;
    }
    setAnswers((prev) => ({ ...prev, [checkpointId]: "" }));
    if (active) await loadSession(active.session.id);
  }

  async function handleFinishSession() {
    if (!active) return;
    if (!(await confirm({
      title: "Завершить эту лабораторную работу?",
      confirmLabel: "Завершить",
    }))) return;
    setSubmitting(true);
    setError(null);
    const result = await api(`/labs/${encodeURIComponent(active.session.id)}/finish`, {
      method: "POST",
    });
    setSubmitting(false);
    if (!result.ok) {
      setError(errorMessage(result.error));
      return;
    }
    setActive(null);
    setAnswers({});
    await loadTemplates();
  }

  if (error) {
    return (
      <div className="labs-container">
        <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-fg)]">
          <p>{error}</p>
          <Link href="/login" className="mt-2 inline-flex font-semibold text-[var(--status-critical-fg)] underline">
            Войти
          </Link>
        </div>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="labs-container">
        <p className="text-sm text-slate-500">Загрузка лабораторных…</p>
      </div>
    );
  }

  if (active) {
    return (
      <div className="labs-container">
        <header className="labs-header">
          <h1>{active.session.lab_name}</h1>
          <div className="progress-indicator">
            Прогресс: <strong>{active.session.progress_pct}%</strong> ({active.session.status})
          </div>
        </header>

        <main className="labs-content">
          <div className="checkpoint-list">
            {active.checkpoints.map((checkpoint) => (
              <CheckpointCard
                key={checkpoint.id}
                checkpoint={checkpoint}
                currentAnswer={answers[checkpoint.id] || ""}
                onAnswerChange={(value) => setAnswers((prev) => ({ ...prev, [checkpoint.id]: value }))}
                onSubmit={(kind) => void handleSubmitAnswer(checkpoint.id, answers[checkpoint.id] || "", kind)}
                disabled={Boolean(checkpoint.has_result) || submitting}
              />
            ))}
          </div>

          <footer className="labs-footer">
            <button
              onClick={() => void handleFinishSession()}
              className="btn btn-primary"
              disabled={submitting || active.session.progress_pct < 100}
            >
              Завершить лабораторную
            </button>
          </footer>
        </main>
        {dialog}
      </div>
    );
  }

  return (
    <div className="labs-container">
      <header className="labs-header">
        <h1>Интерактивные лабораторные работы</h1>
      </header>

      <main className="labs-content">
        <div className="lab-cards">
          {available === false ? (
            <div className="rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-4 text-sm leading-6 text-[var(--status-warn-fg)]">
              <p className="font-semibold">Раздел лабораторных ещё не наполнен</p>
              <p className="mt-1">
                {note || "Каталог шаблонов лабораторных работ не опубликован."} Пока здесь нет ни одной работы, поэтому
                раздел не обещает заданий: пошаговые работы появятся после публикации каталога кафедрой.
              </p>
            </div>
          ) : note ? (
            <div className="rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-fg)]">{note}</div>
          ) : null}
          {available !== false && templates.length === 0 ? (
            <p>Опубликованных лабораторных работ пока нет — каталог готовится.</p>
          ) : null}
          {available !== false && templates.length > 0 ? (
            templates.map((template) => (
              <LabCard
                key={template.id}
                template={template}
                busy={submitting}
                onStart={() => void handleStartLab(template.id)}
              />
            ))
          ) : null}
        </div>
      </main>
    </div>
  );
}

function LabCard({
  template,
  busy,
  onStart,
}: {
  template: LabTemplate;
  busy: boolean;
  onStart: () => void;
}) {
  return (
    <div className="lab-card">
      <h3>{template.title}</h3>
      <div className="lab-meta">
        <span>{template.subject_area}</span>
        <span>{template.difficulty_level}</span>
        {template.estimated_duration_min ? <span>{template.estimated_duration_min} мин</span> : null}
      </div>
      <div className="lab-actions">
        <button onClick={onStart} className="btn btn-primary" disabled={busy}>
          Начать
        </button>
      </div>
    </div>
  );
}

function CheckpointCard({
  checkpoint,
  currentAnswer,
  onAnswerChange,
  onSubmit,
  disabled,
}: {
  checkpoint: Checkpoint;
  currentAnswer: string;
  onAnswerChange: (text: string) => void;
  onSubmit: (kind: "value" | "text") => void;
  disabled: boolean;
}) {
  // Вид ответа берём из шага: варианты — кнопки, расчёт — число, остальное — текст.
  const snapshot = (checkpoint.question_snapshot || {}) as {
    prompt?: string | null;
    options?: unknown;
    explain?: string | null;
  };
  const options = Array.isArray(snapshot.options) ? snapshot.options.map((option) => String(option)) : [];
  const isCalculation = checkpoint.checkpoint_type === "calculation";
  const isChoice = checkpoint.checkpoint_type === "quiz" && options.length > 0;
  const kind: "value" | "text" = isChoice || isCalculation ? "value" : "text";
  const verdict = checkpoint.has_result
    ? checkpoint.is_correct === true
      ? { label: "Верно", className: "correct" }
      : checkpoint.is_correct === false
        ? { label: "Неверно", className: "wrong" }
        : { label: "На проверке", className: "pending" }
    : null;

  return (
    <div className={`checkpoint-card ${checkpoint.has_result ? "answered" : ""}`}>
      <div className="checkpoint-header">
        <h4>
          {checkpoint.checkpoint_order}. {checkpoint.title}
        </h4>
        <span className={`status-badge ${verdict?.className || checkpoint.grading_status || ""}`}>
          {verdict?.label || checkpoint.grading_status || "Новый"}
        </span>
      </div>

      {checkpoint.description && <p className="checkpoint-description">{checkpoint.description}</p>}

      {!checkpoint.has_result && !disabled && (
        <div className="answer-form">
          {isChoice ? (
            <div className="answer-options" role="radiogroup" aria-label={checkpoint.title}>
              {options.map((option) => (
                <button
                  key={option}
                  type="button"
                  role="radio"
                  aria-checked={currentAnswer === option}
                  onClick={() => onAnswerChange(option)}
                  className={`answer-option ${currentAnswer === option ? "selected" : ""}`}
                >
                  {option}
                </button>
              ))}
            </div>
          ) : isCalculation ? (
            <input
              // type="number" в браузере обнуляет «0,098»: запятая — валидный
              // десятичный разделитель в русской раскладке, поэтому поле
              // текстовое с цифровой клавиатурой, а запятую нормализует сервер.
              type="text"
              inputMode="decimal"
              autoComplete="off"
              value={currentAnswer}
              onChange={(event) => onAnswerChange(event.target.value)}
              placeholder="Число: 25 или 25,4"
              className="answer-input"
              aria-label={checkpoint.title}
            />
          ) : (
            <textarea
              value={currentAnswer}
              onChange={(event) => onAnswerChange(event.target.value)}
              placeholder="Введите ваш ответ здесь..."
              rows={4}
              className="answer-textarea"
            />
          )}
          <button onClick={() => onSubmit(kind)} disabled={!currentAnswer.trim()} className="btn btn-primary">
            Отправить ответ
          </button>
        </div>
      )}

      {checkpoint.has_result && (
        <div className="checkpoint-result">
          {checkpoint.feedback && (
            <div className="feedback">
              <strong>Обратная связь:</strong>
              <p>{checkpoint.feedback}</p>
            </div>
          )}
          {snapshot.explain && (
            <div className="feedback">
              <strong>Почему так:</strong>
              <p>{snapshot.explain}</p>
            </div>
          )}
          <div className="score">
            Баллы:{" "}
            <strong>
              {checkpoint.score ?? "—"} / {checkpoint.max_score ?? checkpoint.max_points}
            </strong>
          </div>
        </div>
      )}
    </div>
  );
}
