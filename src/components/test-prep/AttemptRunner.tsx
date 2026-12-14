"use client";

import clsx from "clsx";
import Link from "next/link";
import { ListChecks, Loader2 } from "lucide-react";

import { AnswerOption } from "@/components/questions/AnswerOption";
import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { ExplainWithAi } from "@/components/tests/ExplainWithAi";
import { VoiceAnswerButton } from "@/components/site-focus/VoiceAnswerButton";
import { AttemptFinished } from "./AttemptFinished";
import { AttemptMetaBar } from "./AttemptMetaBar";
import { useQuestionAnchor } from "./question-anchor";
import { QuestionMedia } from "./QuestionMedia";
import { SafeCtaBar } from "./SafeCtaBar";
import styles from "./attempt-safe-area.module.css";
import { optionLabel } from "./useAttemptRunner";
import type { AttemptRunnerController } from "./useAttemptRunner";

/** Экран контролируемого тестирования: вопрос, проверка ответа, навигация. */
export function AttemptRunner({ page }: { page: AttemptRunnerController }) {
  const {
    loading, error, finished,
    questions, q, idx, setIdx,
    answers, setAnswers, checked,
    entries, isClosed, isMulti, ordering,
    selectedKeys, gradingRow, answeredCount,
    chosenText, correctText, subjectSlug,
    busy, toggle, answer, finish, testMeta,
  } = page;

  // Новый вопрос — его начало под липкой шапкой, а не середина карточки
  // (замер 390×844: после «Следующий» страница оставалась на scrollY 392).
  useQuestionAnchor(q?.id);

  if (loading) return <div className="p-8 text-center text-sm text-[var(--muted)]"><Loader2 className="inline h-4 w-4 animate-spin" /> Запуск тестирования…</div>;
  if (error) return <div className="mx-auto max-w-md p-8"><div className="card p-6 text-center"><h1 className="page-title">Не удалось начать</h1><p className="mt-2 text-sm text-[var(--status-critical-fg)]">{error}</p><Link href="/tests" className="btn-secondary mt-4 inline-flex">К тестам</Link></div></div>;

  if (finished) return <AttemptFinished page={page} />;

  if (!q) return null;

  // Пропущенные ДРУГИЕ вопросы: текущий неотвечен по определению, и переход
  // на него же был бы кнопкой-обманкой. Ищем первый неотвеченный после
  // текущего, иначе — самый ранний до него.
  const unanswered = questions
    .map((item, i) => (checked[item.id] ? -1 : i))
    .filter((i) => i >= 0 && i !== idx);
  const nextUnanswered = unanswered.find((i) => i > idx) ?? unanswered[0] ?? -1;

  return (
    // attemptPage: безопасный отступ снизу под меню AppShell (B-019) —
    // считается от той же формулы высоты меню, что и в MobileNav.
    <section
      className={clsx("mx-auto max-w-3xl space-y-4 p-4 sm:p-6", styles.attemptPage)}
      data-attempt-page="safe"
    >
      <header>
        <h1 className="page-title">Контролируемое тестирование</h1>
        <p className="page-subtitle">Вопрос {idx + 1} из {questions.length} · отвечено {answeredCount} · результат уйдёт преподавателю</p>
        <AttemptMetaBar meta={testMeta} onExpire={finish} />
        <div className="mt-2 h-2 rounded bg-[var(--background)]"><div className="h-2 rounded bg-indigo-500" style={{ width: ((idx + 1) / questions.length) * 100 + "%" }} /></div>
      </header>
      <div className="card space-y-4 p-5" data-question-anchor="">
        <ChemRichText text={q.text} className="text-lg font-semibold" />
        <QuestionMedia media={(q as { media?: Parameters<typeof QuestionMedia>[0]["media"] }).media} />
        {/* Пометка о нескольких верных: без неё студент выбирает наугад и
            теряет балл на втором правильном варианте. */}
        {isClosed && isMulti && !checked[q.id] ? (
          <div className="flex items-start gap-2 rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs font-semibold text-[var(--status-warn-fg)]">
            <ListChecks className="mt-0.5 h-4 w-4 shrink-0" />
            {ordering
              ? "Расставьте варианты по порядку — нажимайте их в нужной последовательности."
              : "В этом вопросе несколько верных ответов — отметьте все подходящие."}
          </div>
        ) : null}
        {ordering && !checked[q.id] && selectedKeys.length > 0 ? (
          <p className="text-xs text-[var(--muted-foreground)]">
            Ваш ряд: {selectedKeys.map((key) => {
              const entry = entries.find((item) => item.key === key);
              return entry ? optionLabel(entry.option) : key;
            }).join(" → ")}
          </p>
        ) : null}
        {isClosed ? (
          <div className="space-y-2">
            {entries.map(({ option, key, index, displayLetter }) => {
              const selected = selectedKeys.includes(key);
              // Несколько верных вариантов: подсвечиваем ВСЕ ключи, а не первый,
              // иначе студент видит одну «галочку» и решает, что ответил частично.
              const isCorrect = checked[q.id] && gradingRow?.is_correct === true
                && (gradingRow?.correct_keys || []).includes(key);
              // Сервер в контрольном режиме намеренно не отдаёт вердикт по
              // вопросу (B-005: иначе эталон утекает до конца попытки). Без
              // вердикта нельзя красить выбор красным — это выглядело как
              // «всё неверно», даже когда ответ верный.
              const hasVerdict = !!gradingRow && gradingRow.is_correct != null;
              const label = optionLabel(option);
              return (
                <AnswerOption key={key + "-" + index} as="label" variant="choice"
                  state={
                    !checked[q.id]
                      ? selected ? "selected" : "idle"
                      : hasVerdict
                        ? (isCorrect ? "correct" : selected ? "wrong" : "idle")
                        : selected ? "selected" : "idle"
                  }
                  badge={ordering && selected ? selectedKeys.indexOf(key) + 1 : (displayLetter ?? key)} badgeVariant="square"
                  leading={<input type={isMulti ? "checkbox" : "radio"} name={"a-" + q.id} checked={selected} disabled={checked[q.id]} onChange={() => toggle(key)} className="mt-1" />}>
                  <ChemRichText text={label} className="flex-1 space-y-1" />
                </AnswerOption>
              );
            })}
          </div>
        ) : (
          <textarea
            value={answers[q.id] || ""}
            onChange={(e) => setAnswers((a) => ({ ...a, [q.id]: e.target.value }))}
            className="min-h-32 w-full rounded-xl border p-3 text-sm"
            placeholder="Письменный ответ — уйдёт на проверку преподавателю"
            disabled={checked[q.id]}
          />
        )}
        <SafeCtaBar>
          {!checked[q.id] ? (
            <button type="button" disabled={busy || !(answers[q.id] || "").trim()} onClick={() => void answer()} className="btn-primary inline-flex min-h-11 items-center justify-center gap-1.5">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null} Проверить ответ
            </button>
          ) : (
            <>
              {gradingRow?.is_correct === true && <span className="rounded-xl bg-[var(--status-ok-bg)] px-4 py-2 text-sm font-bold text-[var(--status-ok-fg)]">✓ Верно</span>}
              {gradingRow?.is_correct === false && <span className="rounded-xl bg-[var(--status-critical-bg)] px-4 py-2 text-sm font-bold text-[var(--status-critical-fg)]">✗ Неверно</span>}
              {!gradingRow || gradingRow.is_correct == null ? (
                <span className="rounded-xl border border-[var(--border)] px-4 py-2 text-sm font-semibold text-[var(--muted-foreground)]">
                  Ответ сохранён · результат после завершения
                </span>
              ) : null}
              <button type="button" onClick={() => { if (idx < questions.length - 1) setIdx(idx + 1); else void finish(); }} className="btn-secondary inline-flex min-h-11 items-center justify-center">
                {idx < questions.length - 1 ? "Следующий" : "Завершить тестирование"}
              </button>
            </>
          )}
          {/* Пропущенные вопросы: в тесте на 187 вопросов «отвечено 180» без
              перехода к пропущенным означает ручной перебор десятков карточек.
              Ведём к первому неотвеченному после текущего, иначе к первому. */}
          {unanswered.length > 0 && nextUnanswered !== idx && (
            <button
              type="button"
              onClick={() => setIdx(nextUnanswered)}
              className="inline-flex min-h-11 items-center rounded-xl border border-[var(--status-warn-border)] px-4 py-2 text-sm font-semibold text-[var(--status-warn-fg)]"
              data-testid="attempt-jump-unanswered"
            >
              К пропущенному ({unanswered.length})
            </button>
          )}
          <button type="button" disabled={idx === 0} onClick={() => setIdx(idx - 1)} className="inline-flex min-h-11 items-center rounded-xl border px-4 py-2 text-sm disabled:opacity-50">Назад</button>
        </SafeCtaBar>
        {/* Голосом — с этого же вопроса банка. В попытке эталон скрыт до сдачи,
            поэтому в звонок уходят только тексты вопросов: поле answer не
            заполняем — иначе эталон можно услышать до завершения. */}
        {subjectSlug ? (
          <VoiceAnswerButton
            focus={{
              subjectSlug,
              kind: "test",
              questionId: q.id,
              questionIndex: idx,
              total: questions.length,
            }}
            questions={questions.map((item) => ({ id: item.id, text: item.text }))}
          />
        ) : null}
        {/* Пока не проверил ответ — можно спросить ИИ, что вообще спрашивают:
            он объясняет термины и варианты, но не выдаёт правильный. */}
        {!checked[q.id] && (
          <ExplainWithAi
            clarify
            question={q.text}
            options={isClosed ? entries.map(({ option }) => optionLabel(option)) : undefined}
            subjectSlug={subjectSlug || undefined}
          />
        )}
        {checked[q.id] && gradingRow?.is_correct === false && (
          <ExplainWithAi
            question={q.text}
            chosen={chosenText}
            correct={correctText}
            subjectSlug={subjectSlug || undefined}
          />
        )}
        {error && <div className="rounded-xl bg-[var(--status-critical-bg)] px-4 py-2 text-sm text-[var(--status-critical-fg)]">{error}</div>}
      </div>
    </section>
  );
}
