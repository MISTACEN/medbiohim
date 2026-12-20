"use client";

/**
 * Разбор завершённой попытки (идея У-747).
 *
 * После сдачи экран показывает не только процент, но и каждый вопрос: что
 * требовалось, что выбрал студент, где правильный вариант, и — по нажатию —
 * полный ИИ-разбор с визуализацией (формулы, структуры, «почему не ваш
 * вариант»). Визуальная часть берётся из общего кэша `site_content`: один
 * разбор на вопрос, а не на студента.
 *
 * Почему отдельный экран, а не вкладка попытки: во время контрольной эталон
 * отдавать нельзя (см. `answer-reveal.ts`), а после сдачи попытка уже
 * зафиксирована в ведомости — смешивать два режима в одном компоненте опасно.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { FileDown, Loader2, RefreshCw, RotateCcw } from "lucide-react";

import { api } from "@/lib/api/client";
import { endpoints } from "@/lib/endpoints";
import { describeApiError } from "@/lib/errors";
import { createCardsFromAttempt } from "@/lib/api/tests";
import { ExplainWithAi } from "@/components/tests/ExplainWithAi";
import { QuestionTraps } from "@/components/test-prep/QuestionTraps";
import { ExplanationBody } from "@/components/test-prep/ExplanationBlocks";
import { MistakeTutorButton } from "@/components/tests/MistakeTutorButton";
import { printAttemptPdf } from "@/lib/tests/exportAttempt";
import { PrintButton } from "@/components/ui/PrintButton";
import { LatinText } from "@/components/latin/LatinText";

type ReviewOption = { key: string; label: string; correct?: boolean };
type ReviewQuestion = {
  id: string;
  type: string;
  text: string;
  options: ReviewOption[];
  answer: string | null;
  answer_display?: string;
  explanation: string | null;
  user_answer: string | null;
  is_correct: boolean | null;
  answered: boolean;
  match_right?: string[] | null;
  /** Уровень уверенности по этому вопросу (Том II): узнаю / воспроизвожу / применяю. */
  confidence?: "new" | "recognize" | "reproduce" | "apply";
  confidence_label?: string;
};
type ReviewPayload = {
  attempt: {
    id: string;
    test_id: string;
    percent: number | null;
    score: number | null;
    max_score: number | null;
    finished_at: string | null;
  };
  questions: ReviewQuestion[];
  total: number;
  wrong: number;
};

function optionTone(option: ReviewOption, q: ReviewQuestion): string {
  const chosen = q.user_answer != null && String(q.user_answer).trim() !== "";
  if (option.correct) return "border-[var(--status-ok-fg)] bg-[color-mix(in_srgb,var(--status-ok-fg)_10%,transparent)]";
  if (chosen && String(q.user_answer).split(",").map((s) => s.trim()).includes(option.label)) {
    return "border-[var(--status-err-fg)] bg-[color-mix(in_srgb,var(--status-err-fg)_8%,transparent)]";
  }
  return "border-[var(--border)]";
}

export function AttemptReview({ attemptId }: { attemptId: string }) {
  const [data, setData] = useState<ReviewPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [onlyWrong, setOnlyWrong] = useState(true);
  // У-748: поштучное «В повтор» у неверного вопроса. Отдельный busy на вопрос,
  // чтобы клик по одному не блокировал остальные и не дублировал запрос.
  const [cardBusyId, setCardBusyId] = useState<string | null>(null);
  const [cardNotes, setCardNotes] = useState<Record<string, string>>({});

  const makeCardForQuestion = useCallback(
    async (questionId: string) => {
      if (cardBusyId) return;
      setCardBusyId(questionId);
      // Тот же путь, что и «Карточки по ошибкам» на экране завершённой попытки.
      const response = await createCardsFromAttempt(attemptId, [questionId]);
      setCardBusyId(null);
      const note = response.ok
        ? `Готово: ${response.data.card_count} карточек в паке «Из ошибок» — открыть в /cards`
        : describeApiError(response.error);
      setCardNotes((prev) => ({ ...prev, [questionId]: note }));
    },
    [attemptId, cardBusyId],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await api<ReviewPayload>(endpoints.tests.attemptReview(attemptId), { timeoutMs: 30000 });
    if (result.ok) setData(result.data);
    else setError(describeApiError(result.error));
    setLoading(false);
  }, [attemptId]);

  useEffect(() => { void load(); }, [load]);

  const questions = useMemo(() => {
    if (!data) return [];
    return onlyWrong ? data.questions.filter((q) => q.is_correct === false) : data.questions;
  }, [data, onlyWrong]);

  if (loading) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <p className="inline-flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Собираю разбор…
        </p>
      </main>
    );
  }

  if (error || !data) {
    return (
      <main className="mx-auto max-w-3xl p-6">
        <h1 className="page-title">Разбор недоступен</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">{error || "Нет данных"}</p>
        <div className="mt-4 flex gap-2">
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => void load()}>
            <RefreshCw className="h-4 w-4" /> Повторить
          </button>
          <Link className="btn-secondary" href="/tests">К тестам</Link>
        </div>
      </main>
    );
  }

  const percent = data.attempt.percent ?? 0;
  return (
    <main className="mx-auto max-w-3xl space-y-4 p-6">
      <header className="card p-5">
        <h1 className="page-title">Разбор попытки</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          {percent}% · верно {data.attempt.score ?? 0} из {data.attempt.max_score ?? data.total} ·
          ошибок {data.wrong} из {data.total}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            className={onlyWrong ? "btn-primary" : "btn-secondary"}
            onClick={() => setOnlyWrong(true)}
          >
            Только ошибки ({data.wrong})
          </button>
          <button
            type="button"
            className={onlyWrong ? "btn-secondary" : "btn-primary"}
            onClick={() => setOnlyWrong(false)}
          >
            Все вопросы ({data.total})
          </button>
          {/* У-818: из разбора — сразу в повтор только этих ошибок, без выбора
              банка и объёма. Список считает сервер (`only=wrong`). */}
          {data.wrong > 0 ? (
            <Link
              className="btn-primary"
              href={`/tests/preparation/${data.attempt.test_id}?only=wrong`}
            >
              Повторить мои ошибки
            </Link>
          ) : null}
          <Link className="btn-secondary" href="/tests">К тестам</Link>
          {/* У-794: весь разбор — в PDF системной печатью; фильтр экрана («только
              ошибки») на файл не влияет, преподавателю уходит вся попытка. */}
          <button type="button" className="btn-secondary inline-flex items-center gap-2" onClick={() => printAttemptPdf(data)}>
            <FileDown className="h-4 w-4" /> Экспорт в PDF
          </button>
          <PrintButton />
        </div>
      </header>

      {questions.length === 0 ? (
        <p className="card p-5 text-sm text-[var(--muted)]">Здесь ошибок нет — можно открыть «Все вопросы».</p>
      ) : null}

      {questions.map((q, index) => (
        <article key={q.id} className="card space-y-3 p-5">
          <div className="flex items-start justify-between gap-3">
            <h2 className="text-base font-semibold">
              {index + 1}. <LatinText text={q.text} />
            </h2>
            <div className="flex shrink-0 flex-col items-end gap-1">
              <span
                className="rounded px-2 py-0.5 text-xs font-semibold"
                style={{
                  color: q.is_correct === false ? "var(--status-err-fg)" : q.is_correct ? "var(--status-ok-fg)" : "var(--muted)",
                }}
              >
                {q.is_correct === false ? "ошибка" : q.is_correct ? "верно" : "не оценено"}
              </span>
              {/* У-748: точечно в повтор только этот неверный вопрос — карточки
                  собираются тем же запросом, что и пак по всем ошибкам. */}
              {q.is_correct === false ? (
                <button
                  type="button"
                  className="btn-secondary inline-flex items-center gap-1 px-2 py-1 text-xs"
                  disabled={cardBusyId !== null}
                  title="Создать карточки для повтора этого вопроса"
                  onClick={() => void makeCardForQuestion(q.id)}
                >
                  {cardBusyId === q.id ? (
                    <Loader2 className="h-3 w-3 animate-spin" />
                  ) : (
                    <RotateCcw className="h-3 w-3" />
                  )}
                  В повтор
                </button>
              ) : null}
              {cardNotes[q.id] ? (
                <p className="text-right text-xs text-[var(--muted)]" role="status">
                  {cardNotes[q.id]}
                </p>
              ) : null}
            </div>
          </div>

          {q.options?.length ? (
            <ul className="space-y-1">
              {q.options.map((option) => (
                <li key={option.key} className={`rounded border px-3 py-2 text-sm ${optionTone(option, q)}`}>
                  {option.label}
                  {option.correct ? " — верный вариант" : null}
                </li>
              ))}
            </ul>
          ) : null}

          {q.confidence && q.confidence !== "new" ? (
            <p className="text-xs text-[var(--muted)]">
              Уверенность: <span className="font-semibold text-[var(--text)]">{q.confidence_label ?? q.confidence}</span>
              {q.confidence === "apply"
                ? " — ошибку разобрали и ответили верно повторно"
                : q.confidence === "reproduce"
                  ? " — ответили верно, повторения пока не было"
                  : " — пока только узнаёте вопрос"}
            </p>
          ) : null}

          {q.match_right?.length ? (
            <p className="text-sm">
              <span className="text-[var(--muted)]">Правая колонка: </span>
              {q.match_right.join(" · ")}
            </p>
          ) : null}

          {q.user_answer ? (
            <p className="text-sm">
              <span className="text-[var(--muted)]">Ваш ответ: </span>
              {q.user_answer}
            </p>
          ) : (
            <p className="text-sm text-[var(--muted)]">Ответа нет — вопрос пропущен.</p>
          )}

          {q.explanation ? (
            /* У-080: разбор может содержать рисунок `![подпись](адрес)` — общий рендер. */
            <div className="text-sm text-[var(--muted)]">
              <ExplanationBody text={String(q.explanation)} className="block whitespace-pre-wrap" />
            </div>
          ) : null}

          {/* У-781: «Ловушки» — частые неверные ответы по этому вопросу.
              Только для ошибок: это подсказка «как не надо», и заодно не
              тянем отдельный запрос на каждый верный вопрос попытки. */}
          {q.is_correct === false ? <QuestionTraps questionId={q.id} /> : null}

          {/* У-779: разбор ошибки с ИИ рядом с «Ловушками» — запрос уходит
              только по клику, при рендере списка кнопка ничего не дёргает. */}
          {q.is_correct === false ? (
            <MistakeTutorButton
              questionId={q.id}
              question={q.text}
              myAnswer={q.user_answer}
              correctAnswer={q.answer_display || q.answer || ""}
              explanation={q.explanation}
              options={q.options?.map((option) => option.label)}
            />
          ) : null}

          <ExplainWithAi
            question={q.text}
            chosen={q.user_answer ?? undefined}
            correct={q.answer_display || q.answer || undefined}
            options={q.options?.map((option) => option.label)}
            review
            fullOnly
            questionId={q.id}
          />
        </article>
      ))}
    </main>
  );
}
