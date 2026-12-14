"use client";

/**
 * Экран «Отработки ошибок»: слабые вопросы полного прохода по кругу.
 *
 * Вопрос возвращается, пока не наберётся серия верных подряд (по умолчанию 3);
 * ошибка сбрасывает серию. Логика очереди — в `error-drill.ts`, здесь только
 * показ, ввод ответа и переходы.
 *
 * После закрытия всех вопросов предлагается проверочный прогон «пройти тест по
 * слабым местам»: те же вопросы один раз, без подсказок серии — он показывает,
 * удержалось ли знание. Итог обоих прогонов уходит в существующий прогресс
 * (`user_topic_progress` через `recordTopicMastery`), новых таблиц нет.
 */
import { useMemo, useState } from "react";
import clsx from "clsx";

import { ChemRichText } from "@/modules/subjects/submodules/chem-text";
import { AnswerOption } from "@/components/questions/AnswerOption";
import { displayOptionEntries } from "@/components/questions/optionOrder";
import { pluralRu } from "@/lib/plural";
import {
  optionKey,
  optionLabel,
  selectedKeys,
  toggleSelection,
  etalonDisplay,
  type QuestionOption,
} from "@/components/test-prep/answers";
import {
  answerErrorDrill,
  createErrorDrill,
  drillAnswerCorrect,
  drillCurrentId,
  drillStreak,
  errorDrillSummary,
  ERROR_DRILL_STREAK,
  type ErrorDrillState,
} from "@/components/test-prep/error-drill";
import { QuestionMedia } from "@/components/test-prep/QuestionMedia";

export type ErrorDrillProgress = { closed: number; total: number };

type Phase = "drill" | "drill-done" | "verify" | "verify-done";

export type ErrorDrillProps = {
  /** Только слабые вопросы: порядок исходной попытки. */
  questions: any[];
  requiredStreak?: number;
  /** Уйти обратно к итогам, не закрывая отработку. */
  onExit: () => void;
  /** Сохранение итога в существующий прогресс (вызывает родитель). */
  onProgress?: (progress: ErrorDrillProgress) => void;
};

const wordForms = (count: number) => pluralRu(count, ["вопрос", "вопроса", "вопросов"]);
const roundForms = (count: number) => pluralRu(count, ["круг", "круга", "кругов"]);

export function ErrorDrill({ questions, requiredStreak = ERROR_DRILL_STREAK, onExit, onProgress }: ErrorDrillProps) {
  const byId = useMemo(() => {
    const map = new Map<string, any>();
    for (const question of questions) map.set(String(question?.id), question);
    return map;
  }, [questions]);
  const ids = useMemo(() => Array.from(byId.keys()), [byId]);
  const ordinal = (id: string | null) => (id ? ids.indexOf(id) + 1 : 0);

  const [drill, setDrill] = useState<ErrorDrillState>(() => createErrorDrill(ids, { requiredStreak }));
  const [phase, setPhase] = useState<Phase>("drill");
  const [value, setValue] = useState("");
  const [pending, setPending] = useState<{ correct: boolean; next: ErrorDrillState } | null>(null);

  const [verifyIds, setVerifyIds] = useState<string[]>([]);
  const [verifyAt, setVerifyAt] = useState(0);
  const [verifyCorrect, setVerifyCorrect] = useState(0);
  const [verifyPending, setVerifyPending] = useState<{ correct: boolean } | null>(null);

  const currentId = drillCurrentId(drill);
  const current = currentId ? byId.get(currentId) : null;

  function resetQuestionState() {
    setValue("");
    setPending(null);
  }

  function submitDrill() {
    if (!current || pending) return;
    const correct = drillAnswerCorrect(current, value);
    setPending({ correct, next: answerErrorDrill(drill, correct) });
  }

  function advanceDrill() {
    if (!pending) return;
    const next = pending.next;
    setDrill(next);
    resetQuestionState();
    if (next.queue.length === 0) {
      setPhase("drill-done");
      onProgress?.({ closed: next.total, total: next.total });
    }
  }

  function startVerify() {
    setVerifyIds(ids.slice());
    setVerifyAt(0);
    setVerifyCorrect(0);
    setValue("");
    setVerifyPending(null);
    setPhase("verify");
  }

  function submitVerify() {
    const question = byId.get(verifyIds[verifyAt]);
    if (!question || verifyPending) return;
    setVerifyPending({ correct: drillAnswerCorrect(question, value) });
  }

  function advanceVerify() {
    if (!verifyPending) return;
    const correct = verifyPending.correct;
    const correctTotal = verifyCorrect + (correct ? 1 : 0);
    const nextAt = verifyAt + 1;
    setVerifyCorrect(correctTotal);
    setVerifyPending(null);
    setValue("");
    if (nextAt >= verifyIds.length) {
      setPhase("verify-done");
      onProgress?.({ closed: correctTotal, total: verifyIds.length });
      return;
    }
    setVerifyAt(nextAt);
  }

  function restartDrill() {
    setDrill(createErrorDrill(ids, { requiredStreak }));
    setPhase("drill");
    resetQuestionState();
  }

  if (!ids.length) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
          В этой попытке нет вопросов с ошибками — отрабатывать нечего.
        </div>
        <button type="button" onClick={onExit} className="btn-primary">К итогам</button>
      </div>
    );
  }

  if (phase === "drill-done") {
    const summary = errorDrillSummary(drill);
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="card space-y-2 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Отработка ошибок</p>
          <h1 className="page-title">
            Отработка завершена: {summary.total} {wordForms(summary.total)}, {summary.rounds} {roundForms(summary.rounds)}
          </h1>
          <p className="text-sm text-[var(--muted)]">
            Каждый вопрос закрыт серией {drill.requiredStreak} верных подряд. Ошибки по ходу работы сбрасывали серию —
            поэтому счётчик кругов больше единицы.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={startVerify} className="btn-primary">
            Проверить: пройти тест по слабым местам
          </button>
          <button type="button" onClick={onExit} className="rounded-xl border px-4 py-2 font-semibold">
            Вернуться к итогам
          </button>
        </div>
      </div>
    );
  }

  if (phase === "verify-done") {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="card space-y-2 p-5">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Проверка по слабым местам</p>
          <h1 className="page-title">
            Проверка: {verifyCorrect} из {verifyIds.length} верно
          </h1>
          <p className="text-sm text-[var(--muted)]">
            {verifyCorrect === verifyIds.length
              ? "Все слабые вопросы держатся — можно возвращаться к итогам."
              : "Часть вопросов снова не вспомнилась: вернитесь в отработку и доберите серию по ним."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {verifyCorrect < verifyIds.length ? (
            <button type="button" onClick={restartDrill} className="btn-primary">Ещё раз отработать ошибки</button>
          ) : null}
          <button
            type="button"
            onClick={onExit}
            className={verifyCorrect < verifyIds.length ? "rounded-xl border px-4 py-2 font-semibold" : "btn-primary"}
          >
            Вернуться к итогам
          </button>
        </div>
      </div>
    );
  }

  const verifying = phase === "verify";
  const question = verifying ? byId.get(verifyIds[verifyAt]) : current;
  const outcome = verifying ? verifyPending : pending;
  const streak = verifying ? null : drillStreak(drill, currentId);
  const position = verifying ? verifyAt + 1 : ordinal(currentId);

  if (!question) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <div className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
          Вопрос отработки не найден в попытке.
        </div>
        <button type="button" onClick={onExit} className="btn-primary">К итогам</button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="card space-y-1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">
            {verifying ? "Проверка по слабым местам" : "Отработка ошибок"}
          </p>
          <p className="text-xs font-semibold text-[var(--muted)]">
            закрыто {verifying ? verifyCorrect : drill.closed.length} из {verifying ? verifyIds.length : drill.total}
          </p>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-[var(--background)]">
          <div
            className="h-full rounded-full bg-[var(--primary)] transition-[width]"
            style={{ width: `${Math.round(((verifying ? verifyCorrect : drill.closed.length) / Math.max(1, verifying ? verifyIds.length : drill.total)) * 100)}%` }}
          />
        </div>
        <p className="text-sm font-bold">
          Вопрос {position}
          {streak != null ? ` · серия ${streak}/${drill.requiredStreak}` : ""}
          {!verifying && drill.rounds > 0 ? ` · круг ${drill.rounds + 1}` : ""}
        </p>
      </div>

      <div className="test-question-card card space-y-4">
        <ChemRichText text={String(question.text || question.body || "")} className="text-lg font-semibold" />
        <QuestionMedia media={question.media} />

        <AnswerArea question={question} value={value} onChange={setValue} disabled={!!outcome} />

        {outcome ? (
          <div
            className={clsx(
              "rounded-xl border p-3 text-sm",
              outcome.correct
                ? "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
                : "border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]",
            )}
          >
            <p className="font-bold">{outcome.correct ? "Верно" : "Ошибка — серия сброшена"}</p>
            {!verifying ? (
              <p className="mt-1">
                {outcome.correct
                  ? `Серия ${Math.min((streak ?? 0) + 1, drill.requiredStreak)}/${drill.requiredStreak}.`
                  : `Вопрос вернётся в конец очереди — серия ${drill.requiredStreak}/${drill.requiredStreak} начнётся заново.`}
              </p>
            ) : null}
            {!outcome.correct ? (
              <p className="mt-1">
                <span className="opacity-80">Эталон: </span>
                {etalonDisplay(question) || "—"}
              </p>
            ) : null}
          </div>
        ) : null}

        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" onClick={onExit} className="rounded-xl border px-4 py-2 text-sm">К итогам</button>
          {outcome ? (
            <button type="button" onClick={verifying ? advanceVerify : advanceDrill} className="btn-primary">
              Дальше
            </button>
          ) : (
            <button
              type="button"
              onClick={verifying ? submitVerify : submitDrill}
              disabled={!String(value).trim()}
              className="btn-primary"
            >
              Проверить
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/** Поле ответа: варианты для закрытого вопроса, текст — для открытого. */
function AnswerArea({
  question,
  value,
  onChange,
  disabled,
}: {
  question: any;
  value: string;
  onChange: (next: string) => void;
  disabled: boolean;
}) {
  const options: QuestionOption[] = Array.isArray(question?.options) ? question.options : [];
  const closed = question?.is_closed !== false && options.length > 0;
  if (!closed) {
    return (
      <textarea
        aria-label="Ответ"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        rows={2}
        placeholder="Ответ по эталону"
        className="w-full rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-sm"
      />
    );
  }
  const entries = displayOptionEntries(question, options, optionKey);
  const selected = selectedKeys(question, value);
  const multi = question.allow_multiple === true || entries.filter((entry) => (entry.option as any)?.correct === true).length > 1;
  return (
    <div className="space-y-2">
      {entries.map(({ option, key, displayLetter }) => {
        const active = selected.includes(key);
        return (
          <AnswerOption
            key={key}
            as="label"
            variant="choice"
            state={active ? "selected" : "idle"}
            badge={displayLetter ?? key}
            badgeVariant="square"
            leading={
              <input
                type={multi ? "checkbox" : "radio"}
                name={`drill-${question.id}`}
                checked={active}
                disabled={disabled}
                onChange={() => onChange(toggleSelection(question, value, key, multi))}
                className="mt-1"
              />
            }
          >
            <ChemRichText text={optionLabel(option)} className="flex-1 space-y-1" />
          </AnswerOption>
        );
      })}
    </div>
  );
}
