"use client";

import { AlertTriangle } from "lucide-react";
import { checkAnswerContent } from "@/lib/colloquium-content-check";
import { checkColloquiumOralAnswer } from "@/lib/colloquium-oral-check";
import { explainMissedElements } from "@/lib/colloquium-error-explain";
import type { GradeResult, Question } from "./types";

/**
 * Пак 9, задачи 63–65: углублённый разбор ответа после вердикта.
 *
 *   - блоки эталона, которые прозвучали в устном ответе, и уточняющий вопрос;
 *   - смысловые ошибки, которые не видны по ключевым словам: отрицание,
 *     расхождение чисел с единицами, порядок шагов механизма;
 *   - разбор каждого пропущенного тезиса: где в эталоне, какая фраза объясняет,
 *     какая ловушка связана и что сделать.
 *
 * Всё считается локально и детерминированно — без сети и без ИИ.
 */
export default function AnswerAnalysis({
  question,
  transcript,
  result,
}: {
  question: Question;
  transcript: string;
  result: GradeResult;
}) {
  const oral = checkColloquiumOralAnswer({
    reference: question.answer,
    answer: transcript,
    topic: question.title,
  });
  const content = checkAnswerContent({
    reference: question.answer,
    keyPoints: question.keyPoints,
    answer: transcript,
  });
  const breakdown = explainMissedElements({
    reference: question.answer,
    missed: result.missed,
    hit: result.keyPoints.filter((point) => point.hit).map((point) => point.text),
    traps: question.traps,
    source: question.source,
  });

  return (
    <section className="space-y-3" aria-label="Разбор ответа по содержанию" data-testid="answer-analysis">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">
          Блоки эталона в ответе
        </h4>
        <ul className="mt-2 flex flex-wrap gap-1.5" data-testid="oral-blocks">
          {oral.blocks.map((block) => (
            <li
              key={block.title}
              data-testid={block.covered ? "oral-block-hit" : "oral-block-miss"}
              className={
                "rounded-full border px-2.5 py-1 text-xs font-bold " +
                (block.covered
                  ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                  : "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]")
              }
            >
              {block.title}
            </li>
          ))}
        </ul>
        {oral.steps.total > 0 && (
          <p className="mt-2 text-xs leading-5 text-[var(--muted)]" data-testid="oral-steps">
            Шаги механизма: {oral.steps.named} из {oral.steps.total}
            {oral.steps.inOrder ? " · порядок верный." : " · порядок нарушен."}
          </p>
        )}
        {oral.followUp && (
          <p
            className="mt-2 rounded-xl bg-[var(--surface)] p-2 text-xs leading-5 text-[var(--on-surface)]"
            data-testid="oral-follow-up"
          >
            Вопрос к себе: {oral.followUp}
          </p>
        )}
      </div>

      <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
        <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">
          Проверка по содержанию
        </h4>
        {content.errors.length === 0 ? (
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]" data-testid="content-ok">
            Противоречий, расхождений в числах и нарушений порядка механизма не найдено.
          </p>
        ) : (
          <ul className="mt-2 space-y-2" data-testid="content-errors">
            {content.errors.map((error, index) => (
              <li
                key={error.kind + ":" + index}
                className="flex items-start gap-2 text-xs leading-5 text-[var(--text)]"
              >
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-warn-fg)]" aria-hidden />
                <span>{error.detail}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {breakdown.missing.length > 0 && (
        <div
          className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-3"
          data-testid="missing-breakdown"
        >
          <h4 className="text-xs font-extrabold uppercase tracking-wide text-[var(--status-warn-fg)]">
            Что разобрать в пропусках
          </h4>
          <ul className="mt-2 space-y-2">
            {breakdown.missing.map((item) => (
              <li key={item.point} className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-3">
                <p className="text-sm font-bold leading-5 text-[var(--text)]">{item.point}</p>
                {item.block && (
                  <p className="mt-1 text-xs leading-5 text-[var(--muted)]">Блок эталона: «{item.block}»</p>
                )}
                <p className="mt-1 text-xs leading-5 text-[var(--text)]">В эталоне: «{item.explanation}»</p>
                {item.trap && (
                  <p className="mt-1 text-xs leading-5 text-[var(--status-warn-fg)]">Ловушка: {item.trap}</p>
                )}
                <p className="mt-1 text-xs leading-5 text-[var(--muted)]">{item.advice}</p>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs font-bold leading-5 text-[var(--text)]" data-testid="missing-next-step">
            {breakdown.nextStep}
          </p>
        </div>
      )}
    </section>
  );
}
