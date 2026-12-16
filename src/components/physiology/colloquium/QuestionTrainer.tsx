"use client";

import { useEffect, useState } from "react";
import { ArrowRight, Loader2 } from "lucide-react";
import { gradeColloquium } from "./api";
import { readDraft, writeDraft } from "./storage";
import { topicTitle } from "./data";
import type { GradeResult, Question, Verdict } from "./types";
import DrawTrainer from "./draw/DrawTrainer";
import AnswerAnalysis from "./AnswerAnalysis";
import ExplainPanel from "./ExplainPanel";
import GradeResultView from "./GradeResultView";
import ReferencePanel, { type ReferenceMode } from "./ReferencePanel";
import VoiceInput from "./VoiceInput";

type Props = {
  question: Question;
  attempts: number;
  onGraded: (verdict: Verdict) => void;
  onNext?: () => void;
};

/**
 * Отработка одного вопроса: пишем/говорим ответ, проверяем по ключевым тезисам,
 * разбираем «чего не хватило» и только потом открываем эталон.
 */
export default function QuestionTrainer({ question, attempts, onGraded, onNext }: Props) {
  const [draft, setDraft] = useState("");
  // Черновик читаем после монтирования: SSR не знает localStorage, иначе — рассинхрон гидрации.
  useEffect(() => {
    setDraft(readDraft(question.kind, question.id));
  }, [question.kind, question.id]);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<GradeResult | null>(null);
  const [error, setError] = useState("");
  const [referenceMode, setReferenceMode] = useState<ReferenceMode | null>(null);
  const [confirmMode, setConfirmMode] = useState<ReferenceMode | null>(null);
  const attempted = result !== null || attempts > 0;
  const answerId = `answer-${question.kind}-${question.id}`;

  function updateDraft(value: string) {
    setDraft(value);
    writeDraft(question.kind, question.id, value);
  }

  function appendVoice(text: string) {
    const chunk = text.trim();
    if (!chunk) return;
    updateDraft((draft.trim() ? draft.trim() + " " : "") + chunk);
  }

  async function check() {
    const transcript = draft.trim();
    if (busy || transcript.length < 5) return;
    setBusy(true);
    setError("");
    const response = await gradeColloquium({ question, transcript });
    setResult(response.result);
    setBusy(false);
    onGraded(response.result.verdict);
  }

  function requestReference(mode: ReferenceMode) {
    if (!attempted) {
      setConfirmMode(mode);
      return;
    }
    setReferenceMode(mode);
  }

  return (
    <article className="card space-y-4 p-4 sm:p-5" aria-label={"Отработка: " + question.title}>
      <header>
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="rounded-xl bg-[var(--primary-soft)] px-2 py-1 font-extrabold text-[var(--text)]">
            {question.kind === "task" ? "Задача" : "Вопрос"} {question.id}
          </span>
          <span className="text-[var(--muted)]">{topicTitle(question.topic)}</span>
          <span className="text-[var(--muted)]">· попыток: {attempts}</span>
        </div>
        <h3 className="mt-2 text-base font-bold leading-6 text-[var(--text)]">
          {question.kind === "task" ? question.title : question.question}
        </h3>
        {question.kind === "task" && (
          <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{question.question}</p>
        )}
      </header>

      <DrawTrainer questionId={question.id} title={question.title} />

      <div>
        <label htmlFor={answerId} className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">
          Ответ своими словами
        </label>
        <textarea
          id={answerId}
          value={draft}
          onChange={(event) => updateDraft(event.target.value)}
          rows={5}
          placeholder="Сформулируйте ответ по смыслу — дословно повторять не нужно"
          className="mt-1 w-full resize-y rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm leading-6 text-[var(--text)] outline-none focus:border-[var(--primary)]"
        />
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void check()}
            disabled={busy || draft.trim().length < 5}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white transition disabled:opacity-50"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : null}
            {busy ? "Проверяем" : "Проверить"}
          </button>
          <VoiceInput onText={appendVoice} />
          <span className="text-xs text-[var(--muted)]">{draft.trim().length} симв.</span>
        </div>
        {error && <p className="mt-2 text-sm text-[var(--status-critical-fg)]" role="alert">{error}</p>}
      </div>

      <ExplainPanel question={question} />

      {result && <GradeResultView result={result} />}
      {result && <AnswerAnalysis question={question} transcript={draft.trim()} result={result} />}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          aria-expanded={referenceMode === "answer"}
          onClick={() => (referenceMode === "answer" ? setReferenceMode(null) : requestReference("answer"))}
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-bold text-[var(--text)] hover:border-[var(--primary)]"
        >
          {referenceMode === "answer" ? "Скрыть эталон" : "Показать эталон"}
        </button>
        <button
          type="button"
          aria-expanded={referenceMode === "cheatsheet"}
          onClick={() => (referenceMode === "cheatsheet" ? setReferenceMode(null) : requestReference("cheatsheet"))}
          className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-bold text-[var(--muted)] hover:text-[var(--text)]"
        >
          {referenceMode === "cheatsheet" ? "Скрыть эталон и шпаргалку" : "Эталон + шпаргалка"}
        </button>
        {result && onNext && (
          <button
            type="button"
            onClick={onNext}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--primary)] px-4 text-sm font-bold text-white"
          >
            Дальше <ArrowRight className="h-4 w-4" aria-hidden />
          </button>
        )}
      </div>

      {confirmMode && (
        <div
          role="alertdialog"
          aria-label="Подтверждение открытия эталона"
          className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3"
        >
          <p className="text-sm leading-6 text-[var(--text)]">Сначала попробуйте ответить сами — открыть ответ?</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setReferenceMode(confirmMode);
                setConfirmMode(null);
              }}
              className="min-h-11 rounded-xl border border-[var(--status-warn-border)] px-4 text-sm font-bold text-[var(--status-warn-fg)]"
            >
              Открыть ответ
            </button>
            <button
              type="button"
              onClick={() => setConfirmMode(null)}
              className="min-h-11 rounded-xl border border-[var(--border)] bg-[var(--card)] px-4 text-sm font-bold text-[var(--text)]"
            >
              Вернусь к ответу
            </button>
          </div>
        </div>
      )}

      {referenceMode && <ReferencePanel question={question} mode={referenceMode} />}
    </article>
  );
}
