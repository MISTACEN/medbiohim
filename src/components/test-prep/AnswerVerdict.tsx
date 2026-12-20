"use client";

/** Вердикт по ответу: верно/частично/ошибка, эталон и пояснение кафедры. */
import { Loader2 } from "lucide-react";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { RichChemText } from "@/components/chemistry/RichChemText";
import { ExplainWithAi } from "@/components/tests/ExplainWithAi";
import { answerDisplay, optionLabel } from "@/components/test-prep/answers";
import { ExplanationBody } from "@/components/test-prep/ExplanationBlocks";
import { SelfCheck, type SelfAssessment } from "@/components/test-prep/SelfCheck";
import { MatchBreakdown } from "@/components/test-prep/MatchBreakdown";
import { OralRubricCard } from "@/components/test-prep/OralRubricCard";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import type { QuestionView } from "@/components/test-prep/view";

/**
 * Кусок текста между чипами эффектов. Обычный текст остаётся строкой, чтобы
 * чип не уезжал на отдельную строку; `chem`-схемы — блоком, как раньше.
 */
function chunkClass(chunk: string): string {
  return /```chem|\[chem[: ]/i.test(chunk) ? "space-y-1" : "inline whitespace-pre-wrap";
}

/**
 * Заголовок вердикта. Развёрнутый ответ не получает машинной оценки: пока
 * студент не выбрал «совпало / не совпало», это не «не засчитано», а ожидание
 * его решения. Формулировки ниже намеренно не называют самопроверку проверкой.
 */
function verdictHeadline(view: QuestionView): string {
  if (view.staleAnswer) return "↻ Ответ сохранён до исправления банка: варианты изменились, перепроверьте вопрос";
  if (view.selfCheck) return "◐ Развёрнутый ответ: сверьте его с эталоном";
  if (view.selfAssessed === "matched") return "✓ Вы отметили: ответ совпал по смыслу";
  if (view.selfAssessed === "not_matched") return "✗ Вы отметили: ответ не совпал";
  if (view.unresolved) return "↻ Ответ сохранён; автоматическая проверка по эталону невозможна";
  if (view.correct) return "✓ Ответ засчитан";
  if (view.partial) return "◐ Частично верно: выбрана часть эталонных вариантов";
  if (view.isOrdering) return "✗ Порядок не совпал с эталоном";
  return "✗ Ответ не засчитан";
}

/** Цвет рамки: самопроверка — предупреждение, а не зелёный «зачёт» и не красная ошибка. */
function verdictTone(view: QuestionView): string {
  if (view.staleAnswer || view.unresolved || view.selfCheck || view.partial) {
    return "rounded-xl bg-[var(--status-warn-bg)] p-4 text-[var(--status-warn-fg)]";
  }
  if (view.correct || view.selfAssessed === "matched") {
    return "rounded-xl bg-[var(--status-ok-bg)] p-4 text-[var(--status-ok-fg)]";
  }
  return "rounded-xl bg-[var(--status-critical-bg)] p-4 text-[var(--status-critical-fg)]";
}

export function AnswerVerdict({
  page,
  view,
  explanationOpen = true,
  onToggleExplanation,
}: {
  page: PreparationController;
  view: QuestionView;
  /** Разбор свёрнут клавишей R или кнопкой в заголовке блока. */
  explanationOpen?: boolean;
  onToggleExplanation?: () => void;
}) {
  const { q, answers, checked, experience, loading, meta, subjectSlugForAi, retryGrading, selfAssess, selfBusy } = page;
  const {
    serverGrading,
    unresolved,
    correct,
    isOpen,
    isChecking,
    reference,
    selfAssessed,
  } = view;
  const reveal = checked[q.id] && experience === "prepare";


  return (
    <>
      {isChecking && (
        <div className="rounded-xl border border-[var(--primary)] bg-[var(--primary-soft)] p-4 text-sm font-semibold text-indigo-900">
          <span className="inline-flex items-center gap-2">
            <Loader2 className="h-4 w-4 animate-spin" />
            Проверяем ответ…
          </span>
          <div className="mt-1 text-xs font-normal opacity-70">Ответ сравнивается с эталоном на сервере.</div>
        </div>
      )}

      {reveal && (
        <div className={verdictTone(view)}>
          {verdictHeadline(view)}
          {serverGrading?.grading_source === "ai" ? <div className="mt-1 text-xs">Проверка смысла через ИИ</div> : null}
          {selfAssessed ? (
            <div className="mt-1 text-xs font-semibold">Самопроверка: вердикт поставлен вами, автоматической проверки не было.</div>
          ) : null}
          {serverGrading?.grading_feedback ? <div className="mt-1 text-sm">{String(serverGrading.grading_feedback)}</div> : null}
          {Number.isFinite(Number(serverGrading?.correctPairs ?? serverGrading?.correct_pairs)) &&
          Number.isFinite(Number(serverGrading?.totalPairs ?? serverGrading?.total_pairs)) &&
          Number(serverGrading?.totalPairs ?? serverGrading?.total_pairs) > 0 ? (
            <div className="mt-1 text-sm font-semibold">
              Верно {Number(serverGrading?.correctPairs ?? serverGrading?.correct_pairs)} из {Number(serverGrading?.totalPairs ?? serverGrading?.total_pairs)} пар
            </div>
          ) : null}
          {view.isMatch && reference ? (
            <MatchBreakdown
              reference={reference}
              given={answers[q.id] || ""}
              leftLabels={view.options.map((option) => optionLabel(option))}
            />
          ) : null}
          {reference ? (
            <div className="mt-1 text-sm">
              <span className="font-semibold">Правильный ответ: </span>
              {/* Чипы эффектов `{{eff:…}}` вставляются редактором банка и
                  должны читаться в эталоне, не ломая формулы (ChemRichText). */}
              <RichChemText
                text={reference}
                className="mt-1 block whitespace-pre-wrap"
                renderText={(chunk, key) => (
                  <ChemRichText key={key} text={chunk} asHtml={isOpen} className={chunkClass(chunk)} />
                )}
              />
            </div>
          ) : (
            <div className="mt-1 text-sm">Эталон для этого вопроса не заполнен — ответ не считается ошибкой.</div>
          )}
          {view.selfCheck ? (
            <SelfCheck
              matchedTerms={(serverGrading?.matched_terms as string[] | undefined) || []}
              missingTerms={(serverGrading?.missing_terms as string[] | undefined) || []}
              chosen={selfAssessed}
              busy={Boolean(selfBusy?.[q.id])}
              onChoose={(verdict: SelfAssessment) =>
                void selfAssess(q.id, answers[q.id] || "", verdict === "matched")
              }
            />
          ) : null}
          {/* У-802: разбор устного/развёрнутого ответа по тезисам эталона —
              что прозвучало, что пропущено, связи и уточняющий вопрос. */}
          {view.isOpen && view.openKind === "extended" && reference && String(answers[q.id] || "").trim() ? (
            <OralRubricCard
              answer={String(answers[q.id] || "")}
              reference={reference}
              topic={String(q.text || q.body || "")}
            />
          ) : null}
          {unresolved && !view.selfCheck ? (
            <button type="button" disabled={loading} onClick={() => void retryGrading(q.id)} className="mt-2 rounded-xl border border-[var(--status-warn-border)] bg-white px-3 py-1.5 text-xs font-semibold text-[var(--status-warn-fg)] disabled:opacity-50">
              Повторить проверку
            </button>
          ) : null}
          {isOpen && !view.selfCheck && !selfAssessed && (
            <div className="mt-2 text-xs opacity-70">
              Для развёрнутых задач учитывается смысл ответа; орфографические ошибки не должны снижать результат.
            </div>
          )}
          {q.explanation ? (
            <div className="mt-3 rounded-xl bg-white/70 p-3 text-left">
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wide opacity-70">Пояснение кафедры</div>
                {/* Тот же тумблер, что и клавиша R: разбор длинный, и после
                    чтения его хочется свернуть, не прокручивая весь вопрос. */}
                {onToggleExplanation ? (
                  <button
                    type="button"
                    data-testid="explanation-toggle"
                    aria-expanded={explanationOpen}
                    onClick={onToggleExplanation}
                    className="rounded-full border border-[var(--border)] bg-white/70 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--muted-foreground)] transition hover:text-[var(--foreground)]"
                  >
                    {explanationOpen ? "Свернуть" : "Разбор"}
                  </button>
                ) : null}
              </div>
              {explanationOpen ? (
                <div data-testid="explanation-panel">
                  {/* У-080: в разборе допустим рисунок эталона `![подпись](адрес)`
                      (например, проекции Ньюмена 3.1:48–50); без него рендер прежний. */}
                  <ExplanationBody text={String(q.explanation)} />
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      )}

      {/* Разбор в один клик: и для закрытых, и для открытых заданий.
          У вопросов с рисунками эталон — номер, поэтому ИИ объясняет признаки,
          по которым номер выбирается, а не делает вид, что видит картинку.
          Если ответ верный — кнопки «Объяснить ошибку» нет, но «Полный разбор»
          остаётся: тему разбирают и после правильного ответа. */}
      {reveal && !unresolved && (() => {
        const optionLabels = (view.displayEntries || []).map(({ option }) =>
          optionLabel(option as Parameters<typeof optionLabel>[0]),
        );
        const numericReference = /^\d+$/.test(String(reference || "").trim());
        const picturesInQuestion = /рисун|варианты\s*\d/i.test(String(q.text || q.body || ""));
        const optionsAreImages =
          picturesInQuestion || (optionLabels.length > 0 && optionLabels.every((label) => !label.trim()));
        return (
          <ExplainWithAi
            question={String(q.text || q.body || "")}
            chosen={answerDisplay(q, answers[q.id])}
            correct={reference}
            options={optionLabels.length ? optionLabels : undefined}
            optionsAreImages={optionsAreImages}
            referenceKind={numericReference ? "option" : "text"}
            subjectSlug={subjectSlugForAi || undefined}
            subjectName={meta?.subject || undefined}
            fullOnly={correct}
            ladder
            hintsUsed={page.hintsUsed?.[q.id] || 0}
            onHintUsed={(count) => page.markHintsUsed(q.id, count)}
            questionId={q.id}
          />
        );
      })()}
    </>
  );
}
