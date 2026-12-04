"use client";

/**
 * Экран прохождения: липкая шапка, вопрос и навигатор.
 *
 * Формат навигации берётся из настроек (`trainer_layout`): сетка сверху,
 * колонка слева или список всех заданий. До этого параметр сохранялся, но
 * нигде не применялся.
 *
 * Раскладка адаптивная: `sidebar` живёт только на ≥lg — на телефоне колонка
 * съела бы четверть ширины, поэтому там автоматически остаётся верхняя сетка.
 * На широком экране контейнер расширяется до max-w-6xl, на узком — max-w-3xl.
 */
import clsx from "clsx";

import { LoadingBar } from "@/components/ui/LoadingBar";
import { QuestionCard } from "@/components/test-prep/QuestionCard";
import { RunHeader } from "@/components/test-prep/RunHeader";
import { TopicNavigator } from "@/components/test-prep/TopicNavigator";
import { TestLayoutNav } from "@/components/test-prep/TestLayoutNav";
import { useTestLayout } from "@/components/test-prep/useTestLayout";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import { questionView } from "@/components/test-prep/view";
import styles from "@/components/test-prep/attempt-safe-area.module.css";

export function PreparationRunner({ page }: { page: PreparationController }) {
  const {
    q, idx, questions, experience, loading, error,
    answers, checked, checking, grading, dialog,
  } = page;

  const view = questionView({ q, questions, idx, answers, grading, checked, checking, experience });
  const layout = useTestLayout();
  const sidebar = layout === "sidebar" && !page.fullPass;

  return (
    // attemptPage: тот же безопасный отступ снизу, что и в контрольном
    // тестировании (B-019): CTA не уходит под нижнее меню AppShell.
    <div
      className={clsx(
        "test-preparation-page mx-auto space-y-3 sm:space-y-4",
        sidebar ? "max-w-6xl lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:items-start lg:gap-4 lg:space-y-0" : "max-w-3xl",
        styles.attemptPage,
      )}
      data-attempt-page="safe"
      data-test-layout={layout}
    >
      <LoadingBar active={loading} />

      {sidebar ? <TestLayoutNav page={page} view={view} layout="sidebar" /> : null}

      <div className="min-w-0 space-y-3 sm:space-y-4">
        <RunHeader page={page} />

        {error && (
          <div className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-4 text-sm text-[var(--status-critical-fg)]">
            {error}
          </div>
        )}

        {view.isChecking && (
          <p className="text-xs font-semibold text-indigo-700">Проверяем ответ…</p>
        )}

        {/* Полный проход (count=all) навигируется темами: 260 номеров в ряд не
            помогают ориентироваться. В остальных режимах — выбранный формат. */}
        {page.fullPass ? (
          <TopicNavigator page={page} />
        ) : sidebar ? (
          <div className="lg:hidden">
            <TestLayoutNav page={page} view={view} layout="top" />
          </div>
        ) : (
          <TestLayoutNav page={page} view={view} layout={layout} />
        )}

        <QuestionCard page={page} view={view} />

        {q && !page.checked[q.id] && (
          <button
            type="button"
            onClick={() => page.next()}
            className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] py-2.5 text-sm font-semibold text-slate-600 transition hover:border-indigo-300 hover:text-indigo-700"
          >
            Пропустить и перейти дальше
          </button>
        )}

        {dialog}
      </div>
    </div>
  );
}
