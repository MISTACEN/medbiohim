"use client";

/** Карточка текущего вопроса: текст, ввод по типу, вердикт и переходы. */
import { ListChecks } from "lucide-react";

import { useSwipeNav } from "@/lib/useSwipeNav";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { QuestionReport } from "@/components/QuestionReport";
import { ExplainWithAi } from "@/components/tests/ExplainWithAi";
import { optionLabel } from "@/components/test-prep/useAttemptRunner";
import { AnswerVerdict } from "@/components/test-prep/AnswerVerdict";
import { ChoiceAnswer } from "@/components/test-prep/ChoiceAnswer";
import { MatchingAnswer } from "@/components/test-prep/MatchingAnswer";
import { ClozeAnswer, OpenAnswer } from "@/components/test-prep/OtherAnswers";
import { QuestionMedia } from "@/components/test-prep/QuestionMedia";
import { CaseStem, type CaseStemData } from "@/components/questions/CaseStem";
import { ReferenceSheet } from "@/components/questions/ReferenceSheet";
import { SafeCtaBar } from "@/components/test-prep/SafeCtaBar";
import { MissingFigureNotice } from "@/components/test-prep/MissingFigureNotice";
import { InlineStructures } from "@/components/chemistry/InlineStructures";
import type { PreparationController } from "@/components/test-prep/usePreparation";
import { canClarifyWithAi, type QuestionView } from "@/components/test-prep/view";

export function QuestionCard({
  page,
  view,
  explanationOpen = true,
  onToggleExplanation,
}: {
  page: PreparationController;
  view: QuestionView;
  /** Разбор «Пояснение кафедры»: свёрнут/развёрнут клавишей R. */
  explanationOpen?: boolean;
  onToggleExplanation?: () => void;
}) {
  const { q, idx, questions, mode, experience, next, finish, setIdx, fullPass, topicAt } = page;

  // Названия веществ из вопроса и вариантов — одной строкой для поиска структур.
  // Строится здесь, а не в InlineStructures: компонент получает уже готовый текст
  // и остаётся переиспользуемым (разбор, объяснение, теория).
  const structureText = [
    String(q.text || q.body || ""),
    ...view.displayEntries.map(({ option }) => optionLabel(option as Parameters<typeof optionLabel>[0])),
  ]
    .filter(Boolean)
    .join("\n");

  // Свайп по карточке: влево — следующий вопрос, вправо — предыдущий (У-111).
  // Жест не мешает ни прокрутке, ни тапам по вариантам — см. useSwipeNav.
  const swipe = useSwipeNav({
    onNext: next,
    onPrev: () => setIdx((i) => i - 1),
    canNext: () => idx + 1 < questions.length,
    canPrev: () => idx > 0,
  });

  return (
    <div
      className="test-question-card card space-y-4 sm:space-y-5"
      data-question-anchor=""
      onTouchStart={swipe.onTouchStart}
      onTouchEnd={swipe.onTouchEnd}
    >
      <div className="flex flex-wrap items-center gap-3">
        <span className="inline-flex h-10 min-w-10 items-center justify-center rounded-xl bg-[var(--primary-solid)] px-2 text-sm font-extrabold text-white">
          {view.hideNumbers ? "—" : String(idx + 1).padStart(2, "0")}
        </span>
        <div>
          <div className="text-sm font-bold text-[var(--muted)]">
            {view.hideNumbers ? "Вопрос" : `Вопрос ${idx + 1} из ${questions.length}`}
          </div>
          <div className="text-xs text-[var(--muted)]">
            {fullPass
              ? "Полный проход: все вопросы темы"
              : mode === "sequential"
                ? "Последовательный проход по всему банку"
                : "Текущий режим прохождения"}
          </div>
        </div>
      </div>
      {/* Заголовок темы над вопросом: в полном проходе видно, где вы внутри
          темы, а не только номер вопроса в общем списке. */}
      {fullPass && topicAt?.group && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-[var(--primary)]">
          <span>{topicAt.group.title}</span>
          {topicAt.index >= 0 && (
            <span className="rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-[var(--primary)]">
              тема {topicAt.index + 1} из {topicAt.total}
            </span>
          )}
        </div>
      )}
      <CaseStem data={(q as unknown as { case?: CaseStemData }).case} />
      <ChemRichText text={String(q.text || q.body || "")} className="text-lg font-semibold" />
      <QuestionMedia media={q.media} />
      <div className="mt-2">
        <ReferenceSheet subjectId={(q as { subject_id?: string }).subject_id} />
      </div>
      <MissingFigureNotice text={String(q.text || q.body || "")} hasMedia={Array.isArray(q.media) && q.media.length > 0} />

      {/* Структуры по названиям — только в тренировке. Раскрытие идёт в потоке
          карточки, под текстом вопроса: ни модалки, ни оверлея, ни автопрокрутки,
          поэтому варианты остаются на экране и кликабельными. */}
      {experience === "prepare" ? <InlineStructures text={structureText} /> : null}

      {/* Пометка о нескольких верных: иначе выбор идёт наугад и теряется
          второй правильный вариант. */}
      {view.isMulti && !view.isOrdering && !view.isOpen && !page.checked[q.id] ? (
        <div className="flex items-start gap-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-warn-fg)]">
          <ListChecks className="mt-0.5 h-4 w-4 shrink-0" />
          В этом вопросе несколько верных ответов — отметьте все подходящие.
        </div>
      ) : null}

      {view.isCloze ? (
        <ClozeAnswer page={page} view={view} />
      ) : view.isMatch ? (
        <MatchingAnswer page={page} view={view} />
      ) : view.isOpen ? (
        <OpenAnswer page={page} view={view} />
      ) : (
        <ChoiceAnswer page={page} view={view} />
      )}

      {/* Непонятный вопрос — сразу спросить ИИ на странице, до ответа: он
          объясняет смысл и термины, но не называет правильный вариант.
          В экзамене подсказки нет вовсе (B-112). */}
      {!view.isOpen && canClarifyWithAi(experience, !!page.checked[q.id]) ? (
        <ExplainWithAi
          clarify
          question={String(q.text || q.body || "")}
          options={view.displayEntries.map(({ option }) => optionLabel(option as Parameters<typeof optionLabel>[0]))}
          subjectSlug={page.subjectSlugForAi}
          subjectName={page.meta?.subject}
        />
      ) : null}

      <QuestionReport questionId={q.id} />

      <AnswerVerdict page={page} view={view} explanationOpen={explanationOpen} onToggleExplanation={onToggleExplanation} />

      {/* После проверки липким становится именно этот ряд: «Следующий» —
          главное действие, и оно не должно оказаться под меню (B-019). */}
      <SafeCtaBar active={!!page.checked[q.id]} className="justify-between gap-2">
        {/* min-h-11 = 44 px: замер 390×844 дал 42 px у «Назад» и 40 px у
            «Следующий» — ниже пальцевой нормы, промах уводил в соседнюю
            кнопку/меню. */}
        <button
          disabled={idx === 0 || page.navLocked}
          title={page.navLocked ? "В контрольном режиме назад нельзя" : undefined}
          onClick={() => setIdx((i) => i - 1)}
          className="inline-flex min-h-11 items-center rounded-xl border px-4 py-2 disabled:opacity-50"
        >
          Назад
        </button>
        <div className="flex gap-2">
          {!view.isLast && (
            <button
              disabled={experience === "prepare" && !page.checked[q.id]}
              onClick={() => void next()}
              className="btn-primary inline-flex min-h-11 items-center justify-center"
            >
              Следующий
            </button>
          )}
          {view.isLast && (
            <button onClick={() => void finish(false)} className="btn-primary inline-flex min-h-11 items-center justify-center">
              Завершить тест
            </button>
          )}
        </div>
      </SafeCtaBar>
    </div>
  );
}
