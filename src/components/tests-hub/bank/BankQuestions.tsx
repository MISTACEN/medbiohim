"use client";

import { Pencil, X } from "lucide-react";

import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { QuestionMedia } from "@/components/test-prep/QuestionMedia";
import { ExplanationBody } from "@/components/test-prep/ExplanationBlocks";
import { AnswerOption } from "@/components/questions/AnswerOption";
import { QuestionReport } from "@/components/QuestionReport";
import { correctOf, isMatchQuestionType, keyOf, labelOf, type BankQuestion } from "./model";
import { QuestionEditor } from "./QuestionEditor";
import type { TestBankController } from "./useTestBank";

type Props = {
  page: TestBankController;
};

/** Секция «Все вопросы и ответы»: переключатель эталонов, фильтр по темам, список вопросов. */
export function BankQuestions({ page }: Props) {
  const {
    questions, visibleQuestions, isAdmin, topicOptions,
    topicFilter, setTopicFilter, showAnswers, setShowAnswers,
    mistakeFilter, setMistakeFilter, wrongCount,
    editingId, openEditor, closeEditor,
    draft, setDraft, saveMessage, saving,
    updateDraftOption, addDraftOption, removeDraftOption, saveQuestion,
  } = page;

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold">Все вопросы и ответы</h2>
        <button
          type="button"
          onClick={() => setShowAnswers((v) => !v)}
          className="rounded-xl border px-4 py-2 text-sm font-semibold"
        >
          {showAnswers ? "Скрыть ответы" : "Показать ответы"}
        </button>
      </div>

      <div className="mt-4 flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <label className="text-sm font-semibold text-[var(--muted)]">
          Тема занятия
          <select value={topicFilter} onChange={(e) => setTopicFilter(e.target.value)} title={topicFilter === "all" ? "Все темы" : topicFilter} className="mt-1 block w-full max-w-full truncate rounded-xl border border-[var(--border)] bg-white px-3 py-2 text-sm font-normal sm:min-w-[320px] sm:max-w-[22rem]">
            <option value="all">Все темы</option>
            {topicOptions.map((topic) => <option key={topic} value={topic}>{topic}</option>)}
          </select>
        </label>
        <div className="flex flex-wrap items-center gap-2">
          {/* У-767: «только мои ошибки» — те вопросы, где мой последний ответ
              неверен. Список приходит с сервера, поэтому перепроверки и
              повторные ответы учитываются. */}
          {wrongCount > 0 ? (
            <button
              type="button"
              aria-pressed={mistakeFilter === "wrong"}
              onClick={() => setMistakeFilter(mistakeFilter === "wrong" ? "all" : "wrong")}
              className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                mistakeFilter === "wrong"
                  ? "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]"
                  : "border-[var(--border)] text-[var(--muted)]"
              }`}
            >
              Только мои ошибки ({wrongCount})
            </button>
          ) : null}
          <div className="text-xs text-[var(--muted)]">Показывается {visibleQuestions.length} из {questions.length} вопросов</div>
        </div>
      </div>

      <div className="mt-5 space-y-3">
        {visibleQuestions.map((q: BankQuestion, i: number) => {
          const originalIndex = questions.findIndex((item) => item.id === q.id);
          const displayNumber = originalIndex >= 0 ? originalIndex + 1 : i + 1;
          // Соответствие: строки вариантов — левая колонка, правые значения идут
          // отдельным полем. Без него список выглядел обрезанным (только
          // «Бренстеда / Льюиса» без Br₂, H₂, AlCl₃).
          const matchRights = (Array.isArray(q.match_right) ? q.match_right : [])
            .map((value) => String(value ?? "")).filter(Boolean);
          const isMatchType = isMatchQuestionType(q.type);
          const correctOptions = q.options.filter(correctOf).map(labelOf);
          const hasStructuredAnswers = correctOptions.length > 0;
          const reference = String(q.answer_display || q.answer || "").trim();
          return (
            <article key={q.id} className="rounded-2xl border border-[var(--border)] p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-3">
                  <span className="inline-flex h-9 min-w-9 items-center justify-center rounded-xl bg-[var(--primary-solid)] px-2 text-sm font-extrabold text-white">
                    {String(i + 1).padStart(2, "0")}
                  </span>
                  <span className="text-sm font-semibold text-[var(--muted)]">Вопрос {displayNumber} из {questions.length}</span>
                  {q.topicTitle && <span className="rounded-full bg-[var(--background)] px-2.5 py-1 text-xs text-[var(--muted)]">{q.topicTitle}</span>}
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => editingId === q.id ? closeEditor() : openEditor(q)}
                    className="inline-flex items-center gap-2 rounded-xl border border-[var(--primary)] bg-[var(--primary-soft)] px-3 py-2 text-xs font-semibold text-[var(--primary)]"
                  >
                    {editingId === q.id ? <X className="h-4 w-4" /> : <Pencil className="h-4 w-4" />}
                    {editingId === q.id ? "Закрыть редактор" : "Исправить вопрос"}
                  </button>
                )}
              </div>
              <ChemRichText text={q.text} className="mt-3 font-medium" />
              <QuestionMedia media={q.media} className="mt-3 space-y-2" />

              <div className="mt-3 space-y-2">
                {q.options.map((option, oi) => {
                  const label = labelOf(option);
                  const isCorrect = correctOf(option);
                  return (
                    <AnswerOption
                      key={oi}
                      variant="row"
                      badge={keyOf(option, oi)}
                      badgeVariant="square"
                      state={showAnswers && isCorrect ? "correct" : "idle"}
                      trailing={showAnswers && isCorrect ? <span className="text-xs font-bold text-[var(--status-ok-fg)]">✓ эталон</span> : null}
                    >
                      <ChemRichText text={label} className="inline flex-1" />
                    </AnswerOption>
                  );
                })}
              </div>

              {isMatchType && matchRights.length > 0 && (
                <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3">
                  <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Правая колонка</div>
                  <ul className="mt-1 flex flex-wrap gap-1.5 text-sm">
                    {matchRights.map((right, ri) => (
                      <li key={ri} className="rounded-full border border-[var(--border)] bg-white px-2 py-1">
                        <span className="font-semibold">{String.fromCharCode(1040 + ri)}.</span> {right}
                      </li>
                    ))}
                  </ul>
                </div>
              )}

              {q.is_closed && q.options.length === 0 && (
                <div className="mt-3 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
                  Закрытый вопрос без вариантов ответа: их нужно заполнить в редакторе банка.
                </div>
              )}

              {showAnswers && reference && (
                <div className="mt-3 rounded-xl bg-[var(--status-ok-bg)] p-3 text-sm text-[var(--status-ok-fg)]">
                  <span className="font-semibold">Эталон: </span>
                  <ChemRichText text={reference} asHtml={q.is_closed !== true} className="inline" />
                  {/* У соответствий эталон — правая колонка, у последовательностей —
                      порядок вариантов: среди отдельных вариантов его и не должно
                      быть. В обоих случаях предупреждение было ложным (11.12). */}
                  {q.is_closed && !hasStructuredAnswers && !q.requires_order && !isMatchType && (
                    <span className="ml-2 text-xs text-[var(--status-warn-fg)]">эталон не сопоставлен с вариантами</span>
                  )}
                  {q.requires_order && <span className="ml-2 text-xs text-[var(--status-ok-fg)]">порядок вариантов</span>}
                </div>
              )}

              {!q.is_closed && q.options.length === 0 && !reference && (
                <div className="mt-3 text-xs text-[var(--muted)]">Эталон для этого вопроса пока не заполнен.</div>
              )}

              {showAnswers && q.explanation && (
                <div className="mt-3 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm">
                  <div className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Разбор</div>
                  {/* У-080b: разбор может содержать рисунок `![подпись](адрес)` — общий рендер. */}
                  <ExplanationBody text={String(q.explanation)} className="mt-1 space-y-1" />
                </div>
              )}

              {isAdmin && editingId === q.id && draft && (
                <QuestionEditor
                  number={i + 1}
                  draft={draft}
                  setDraft={setDraft}
                  updateOption={updateDraftOption}
                  addOption={addDraftOption}
                  removeOption={removeDraftOption}
                  saveMessage={saveMessage}
                  saving={saving}
                  onSave={() => void saveQuestion()}
                  onClose={closeEditor}
                />
              )}
              <QuestionReport questionId={q.id} />
            </article>
          );
        })}
      </div>
    </section>
  );
}
