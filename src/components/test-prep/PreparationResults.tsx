"use client";

/**
 * Итоги попытки: счёт, AI-разбор и разбор каждого вопроса.
 *
 * Из полного прохода отсюда начинается «Отработка ошибок»: тест один раз выявил
 * слабые вопросы, дальше студент крутит только их. Кнопка показывает их число,
 * поэтому видно, что отрабатывать, ещё до входа в режим.
 */
import { useState } from "react";

import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { ExplanationBody } from "@/components/test-prep/ExplanationBlocks";
import { recordDrillProgress } from "@/lib/api";
import { answerCorrect, answerDisplay, etalonDisplay } from "@/components/test-prep/answers";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import { QuestionNavigator } from "@/components/test-prep/QuestionNavigator";
import { ErrorDrill } from "@/components/test-prep/ErrorDrill";
import { weakQuestionIds } from "@/components/test-prep/error-drill";

export function PreparationResults({ page }: { page: PreparationController }) {
  const { id, meta, stats, ai, questions, answers, checked, grading, returnHref, router, fullPass, attemptId } = page;
  const [drillActive, setDrillActive] = useState(false);
  const weakIds = weakQuestionIds(questions, answers, grading);

  if (drillActive) {
    const weak = questions.filter((question) => weakIds.includes(question.id));
    return (
      <ErrorDrill
        questions={weak}
        onExit={() => setDrillActive(false)}
        // Итог уходит в существующий прогресс темы; сбой сохранения не мешает
        // отработке — экран уже показал результат.
        onProgress={(progress) => {
          void recordDrillProgress(id, progress).catch(() => undefined);
        }}
      />
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <div className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-4">
        {meta?.subject && <p className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">{meta.subject}</p>}
        <h1 className="page-title">Тест завершён — ответы зафиксированы</h1>
        {meta?.title && <p className="mt-1 text-sm font-semibold text-[var(--muted)]">{meta.title}</p>}
        <p className="page-subtitle">
          Верно {stats.stats?.correct ?? 0} из {stats.stats?.total ?? 0} · {stats.stats?.percent ?? 0}%.
          {stats.stats?.self_assessed ? ` Из них самопроверка: ${stats.stats.self_assessed}.` : ""}
          {stats.stats?.unresolved ? ` Проверка не завершена: ${stats.stats.unresolved}.` : ""}
          Изменить ответы больше нельзя, ниже — разбор.
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {weakIds.length > 0 ? (
          <button
            type="button"
            onClick={() => setDrillActive(true)}
            className={fullPass ? "btn-primary" : "rounded-xl border px-4 py-2 font-semibold"}
          >
            Отработать ошибки ({weakIds.length})
          </button>
        ) : null}
        {/* Проверочный прогон — отдельная попытка по тем же слабым вопросам:
            доступен, только когда экран знает id исходной попытки. */}
        {weakIds.length > 0 && attemptId ? (
          <button
            type="button"
            onClick={() => router.push(`/tests/retest/${attemptId}`)}
            className="btn-secondary inline-flex min-h-11 items-center"
          >
            Проверить: прогон по слабым
          </button>
        ) : null}
        {returnHref ? (
          <button onClick={() => router.push(returnHref)} className="btn-primary">
            Вернуться в предмет
          </button>
        ) : null}
        <button
          onClick={() => router.push("/tests")}
          className={returnHref ? "rounded-xl border px-4 py-2 font-semibold" : "btn-primary"}
        >
          К списку тестов
        </button>
      </div>
      {weakIds.length > 0 && !fullPass ? (
        <p className="text-xs text-[var(--muted)]">
          Отработка рассчитана на полный проход: короткий срез даёт меньше слабых вопросов,
          и серия из трёх верных подряд по ним набирается быстрее.
        </p>
      ) : null}
      {ai && (
        <div className="card space-y-2 p-5 text-sm">
          <b>AI-разбор</b>
          <p>{String(ai.summary || "")}</p>
        </div>
      )}
      <QuestionNavigator page={page} view={{ hideNumbers: false }} readOnly />

      <div className="space-y-3">
        <h2 className="text-lg font-bold">Разбор вопросов</h2>
        {questions.map((qq, i) => {
          const user = answerDisplay(qq, answers[qq.id]);
          const etalon = etalonDisplay(qq, grading[qq.id]);
          const verdict = grading[qq.id];
          // Самопроверка: вердикт поставил студент. Ждущий вопрос нельзя
          // красить как ошибку и нельзя считать проверенным автоматически.
          const selfCheck = verdict?.grading_source === "self_check";
          const selfPending = selfCheck && verdict?.is_correct == null;
          const ok = checked[qq.id] && answerCorrect(qq, answers[qq.id], verdict);
          const missed = user === "";
          return (
            <div
              key={qq.id}
              id={`q-${i}`}
              className={
                "rounded-xl border p-4 text-sm " +
                (selfPending
                  ? "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)]/40"
                  : ok
                    ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)]/50"
                    : missed
                      ? "border-[var(--border)] bg-white"
                      : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)]/40")
              }
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--muted)]">
                <span>Вопрос {i + 1}</span>
                {selfCheck ? (
                  <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide text-[var(--primary)]">
                    самопроверка
                  </span>
                ) : null}
              </div>
              <ChemRichText text={String(qq.text || qq.body || "")} className="mt-1 font-medium" />
              <div className="mt-3 space-y-1">
                <div>
                  <span className="text-[var(--muted)]">Ваш ответ: </span>
                  {user || <span className="italic text-[var(--muted)]">нет ответа</span>}
                </div>
                <div>
                  <span className="text-[var(--muted)]">Правильный ответ: </span>
                  <div className="font-semibold text-[var(--status-ok-fg)]"><ChemRichText text={etalon || "—"} asHtml={qq.is_closed !== true} className="inline" /></div>
                </div>
                {selfPending ? (
                  <div className="text-[var(--status-warn-fg)]">
                    Автоматически не проверено: развёрнутый ответ сверяет студент.
                  </div>
                ) : null}
                {selfCheck && verdict?.is_correct != null ? (
                  <div className="text-[var(--muted)]">
                    Ваш выбор: {verdict.is_correct ? "совпало по смыслу" : "не совпало"} (самопроверка).
                  </div>
                ) : null}
                {qq.explanation ? (
                  <div className="mt-2 rounded-xl bg-white/70 p-3">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-[var(--muted)]">Пояснение кафедры</div>
                    {/* У-080: разбор может содержать рисунок `![подпись](адрес)`. */}
                    <ExplanationBody text={String(qq.explanation)} className="mt-1 block space-y-1" />
                  </div>
                ) : null}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
