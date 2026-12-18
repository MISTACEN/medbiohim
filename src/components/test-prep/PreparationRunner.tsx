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
import { useEffect, useState } from "react";
import clsx from "clsx";

import { LoadingBar } from "@/components/ui/LoadingBar";
import { QuestionCard } from "@/components/test-prep/QuestionCard";
import { KeyboardHints } from "@/components/test-prep/KeyboardHints";
import { RunHeader } from "@/components/test-prep/RunHeader";
import { TopicNavigator } from "@/components/test-prep/TopicNavigator";
import { TestLayoutNav } from "@/components/test-prep/TestLayoutNav";
import { useTestHotkeys } from "@/components/test-prep/useTestHotkeys";
import { useTestLayout } from "@/components/test-prep/useTestLayout";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import { questionView } from "@/components/test-prep/view";
import { useQuestionAnchor } from "@/components/test-prep/question-anchor";
import styles from "@/components/test-prep/attempt-safe-area.module.css";

export function PreparationRunner({ page }: { page: PreparationController }) {
  const {
    q, idx, questions, experience, loading, error,
    answers, checked, checking, grading, dialog,
    toggleOption, answer, next,
  } = page;

  const view = questionView({ q, questions, idx, answers, grading, checked, checking, experience });
  const layout = useTestLayout();
  const sidebar = layout === "sidebar" && !page.fullPass;

  /**
   * Разбор (пояснение кафедры) разворачивается после проверки ответа. Клавиша
   * R и кнопка в вердикте меняют одно состояние; на новом вопросе он снова
   * раскрыт — как и раньше, без скрытого текста по умолчанию.
   */
  const [explanationOpen, setExplanationOpen] = useState(true);
  const currentId = q?.id;
  useEffect(() => {
    setExplanationOpen(true);
  }, [currentId]);
  // Начало нового вопроса — под шапкой, а не середина карточки: замер
  // 390×844 показал scrollY 392 и строку «Вопрос 3 из 10» под шапкой (8–68 px).
  useQuestionAnchor(currentId);
  const canExplain = experience === "prepare" && !!currentId && Boolean(checked[currentId]) && Boolean(q?.explanation);
  // S — та же кнопка «Пропустить и перейти дальше»: только тренировка и только
  // пока ответ не проверен. В экзамене/контроле клавиша молчит, как R.
  const canSkip = experience === "prepare" && !!q && !checked[q.id] && !view.isChecking;

  // Цифры — только у вопроса с выбором варианта: в открытом, cloze и
  // соответствии цифра может быть частью ответа.
  const pickable = !!q && !view.isOpen && !view.isCloze && !view.isMatch;
  const optionKeys = pickable ? view.displayEntries.map((entry) => entry.key) : undefined;

  useTestHotkeys({
    enabled: !!q && !loading,
    optionKeys,
    onPickOption: (index) => {
      if (!q || checked[q.id] || view.isChecking) return;
      const entry = view.displayEntries[index];
      if (!entry) return;
      toggleOption(q, view.isMulti, entry.key);
    },
    onEnter: () => {
      if (!q) return false;
      // Пока ответ не подтверждён, Enter подтверждает выбор — и только в
      // тренировке: в экзамене и решении отправляет кнопка, которую студент
      // видит, а не случайный Enter.
      if (!checked[q.id]) {
        if (experience !== "prepare" || view.isChecking || view.selectedOptionKeys.length === 0) return false;
        void answer(JSON.stringify(view.selectedOptionKeys));
        return true;
      }
      void next();
      return true;
    },
    onSkip: canSkip
      ? () => {
          void next();
        }
      : undefined,
    onToggleExplanation: canExplain
      ? () => {
          setExplanationOpen((open) => !open);
          return true;
        }
      : undefined,
  });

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
          <p className="text-xs font-semibold text-[var(--primary)]">Проверяем ответ…</p>
        )}

        {/* Полный проход (count=all) навигируется темами: 260 номеров в ряд не
            помогают ориентироваться. В остальных режимах — выбранный формат. */}
        {page.navLocked ? (
          <p className="rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-xs font-semibold text-[var(--muted)]">
            Контрольный режим: вопросы идут по одному, вернуться назад нельзя.
          </p>
        ) : page.fullPass ? (
          <TopicNavigator page={page} />
        ) : sidebar ? (
          <div className="lg:hidden">
            <TestLayoutNav page={page} view={view} layout="top" />
          </div>
        ) : (
          <TestLayoutNav page={page} view={view} layout={layout} />
        )}

        <QuestionCard
          page={page}
          view={view}
          explanationOpen={explanationOpen}
          onToggleExplanation={canExplain ? () => setExplanationOpen((open) => !open) : undefined}
        />

        {q && !page.checked[q.id] && (
          <button
            type="button"
            onClick={() => page.next()}
            className="inline-flex min-h-11 w-full items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--card)] py-2.5 text-sm font-semibold text-[var(--muted)] transition hover:border-[var(--primary)] hover:text-[var(--primary)]"
          >
            Пропустить и перейти дальше
          </button>
        )}

        {dialog}

        {/* Подсказка по клавиатуре — в потоке под карточкой, не поверх CTA. */}
        <KeyboardHints explanation={experience === "prepare"} />
      </div>
    </div>
  );
}
