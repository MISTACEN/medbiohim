"use client";

/**
 * Экран проверочного прогона: «было / стало» по слабым вопросам попытки.
 *
 * Слабым считается вопрос, который в завершённой попытке не зачтён (ошибка,
 * частичный ответ, пропуск) — список и оба счёта считает сервер
 * (`GET /tests/retest`), клиент их только показывает. Отсюда же запускается
 * сам повтор: `POST /tests/retest` создаёт отдельную попытку только по этим
 * вопросам, а проходится она обычным движком `/tests/attempt/<id>`.
 *
 * После завершения повтора этот же экран открывается по id повтора: сервер
 * строит ответ от исходной попытки (`parent_attempt_id`) и добавляет `after`.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";

import { ChemRichText } from "@/modules/subjects/submodules/chemistry";
import { getRetest, startRetest, type RetestPayload, type RetestQuestion } from "@/lib/api/tests";
import { describeApiError } from "@/lib/errors";
import { pluralRu } from "@/lib/plural";
import { RouteFailure, describeRouteFailure } from "@/components/tests/RouteFailure";

const questionForms = (count: number) => pluralRu(count, ["вопрос", "вопроса", "вопросов"]);

/** Разница «стало» к «было»: словами, а не только числом со знаком. */
function deltaLabel(before: number, after: number): string {
  const delta = after - before;
  if (delta > 0) return `+${delta} ${questionForms(delta)} добрано`;
  if (delta < 0) return `${delta} ${questionForms(Math.abs(delta))}`;
  return "без изменений";
}

export function RetestScreen({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const [data, setData] = useState<RetestPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<{ code: string; message: string } | null>(null);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState("");
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);
    void (async () => {
      const result = await getRetest(attemptId);
      if (!active) return;
      if (result.ok) {
        setData(result.data);
      } else {
        setData(null);
        setError({ code: String(result.error?.code || ""), message: describeApiError(result.error) });
      }
      setLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [attemptId, reloadKey]);

  const start = useCallback(async () => {
    if (starting) return;
    setStarting(true);
    setStartError("");
    const result = await startRetest(attemptId);
    if (!result.ok) {
      setStartError(describeApiError(result.error));
      setStarting(false);
      return;
    }
    // Если повтор уже был начат и не завершён, сервер возвращает ту же попытку —
    // открываем её, а не создаём вторую.
    const nextId = String(result.data?.attempt?.id || result.data?.retest?.attempt_id || "");
    if (!nextId) {
      setStartError("Сервер создал повтор, но не вернул его номер. Повторите запуск из итогов попытки.");
      setStarting(false);
      return;
    }
    router.push(`/tests/attempt/${nextId}`);
  }, [attemptId, router, starting]);

  if (loading && !data) {
    return (
      <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
        <div className="card flex items-center gap-2 p-5 text-sm text-[var(--muted)]">
          <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> Собираем слабые вопросы попытки…
        </div>
      </main>
    );
  }

  if (error && !data) {
    // 409 ATTEMPT_NOT_FINISHED: попытка ещё идёт, разбор откроется после сдачи.
    // Повтор того же запроса даст тот же ответ, поэтому только возврат.
    if (error.code === "ATTEMPT_NOT_FINISHED") {
      return (
        <RouteFailure
          info={{
            title: "Разбор откроется после сдачи",
            message: error.message,
            action: "back",
            backHref: "/tests",
            backLabel: "К тестам",
            status: error.code,
          }}
          scope="tests/retest"
        />
      );
    }
    return (
      <RouteFailure
        info={describeRouteFailure(error, { backHref: "/tests", backLabel: "К тестам" })}
        onRetry={() => setReloadKey((key) => key + 1)}
        scope="tests/retest"
      />
    );
  }

  if (!data) return null;

  const { subject, test, before, after, retest, questions } = data;
  const inProgress = String(retest?.status || "") === "in_progress";
  // Пока повтор идёт, сервер не отдаёт его ответы (RLS), поэтому `after`
  // совпадает с `before` — «стало» показываем только по завершённому повтору.
  const settled = Boolean(retest && retest.status && !inProgress);
  const shownAfter = settled ? after : null;
  const title = `По итогам попытки: было ${before.correct} из ${before.total}`;

  return (
    <main className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <Link
        href="/tests"
        className="inline-flex min-h-11 items-center gap-1 text-sm font-semibold text-[var(--on-primary-soft)] hover:underline"
      >
        <ArrowLeft aria-hidden="true" className="h-4 w-4" /> К тестам
      </Link>

      <section className="card space-y-2 p-5">
        <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Проверочный прогон</p>
        <h1 className="page-title">{questions.length ? title : "Всё сдано, проверять нечего"}</h1>
        <p className="page-subtitle">
          {subject}
          {test?.title ? ` · ${test.title}` : ""}
        </p>
        {questions.length === 0 ? (
          <p className="text-sm text-[var(--muted)]">
            В попытке нет незачтённых вопросов: {before.correct} из {before.total}. Повтор не нужен.
          </p>
        ) : shownAfter ? (
          <p className="text-sm font-semibold text-[var(--text)]">
            Стало {shownAfter.correct} из {shownAfter.total}
            <span className="ml-2 text-[var(--status-ok-fg)]">{deltaLabel(before.correct, shownAfter.correct)}</span>
          </p>
        ) : (
          <p className="text-sm text-[var(--muted)]">
            {inProgress
              ? "Повтор начат и ещё не завершён — итог появится здесь после сдачи."
              : "Повтор ещё не пройден: счёт покажет, удержались ли слабые вопросы."}
          </p>
        )}
      </section>

      {questions.length > 0 ? (
        <>
          <div className="flex flex-wrap gap-2">
            {inProgress && retest ? (
              <button
                type="button"
                onClick={() => router.push(`/tests/attempt/${retest.attempt_id}`)}
                className="btn-primary inline-flex min-h-11 items-center"
              >
                Продолжить повтор
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void start()}
                disabled={starting}
                className="btn-primary inline-flex min-h-11 items-center gap-2 disabled:opacity-60"
              >
                {starting ? <Loader2 aria-hidden="true" className="h-4 w-4 animate-spin" /> : null}
                Пройти проверочный прогон
              </button>
            )}
            <button
              type="button"
              onClick={() => router.push("/tests")}
              className="btn-secondary inline-flex min-h-11 items-center"
            >
              К тестам
            </button>
          </div>
          {startError ? (
            <p role="alert" className="rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] p-3 text-sm text-[var(--status-critical-fg)]">
              {startError}
            </p>
          ) : null}

          <section className="space-y-3">
            <h2 className="text-lg font-bold text-[var(--text)]">
              Слабые вопросы: {questions.length} {questionForms(questions.length)}
            </h2>
            <p className="text-xs text-[var(--muted)]">
              Номера — из исходной попытки, поэтому видно, какие позиции полного теста не зачтены.
            </p>
            {questions.map((question) => (
              <WeakQuestion key={question.id} question={question} />
            ))}
          </section>
        </>
      ) : (
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => router.push("/tests")}
            className="btn-primary inline-flex min-h-11 items-center"
          >
            Назад
          </button>
        </div>
      )}
    </main>
  );
}

/** Один слабый вопрос: номер исходной попытки, текст и зачтённый вариант. */
function WeakQuestion({ question }: { question: RetestQuestion }) {
  const options = Array.isArray(question.options) ? question.options : [];
  const answerText = String(question.answer || "").trim();
  return (
    <article className="rounded-xl border border-[var(--border)] bg-[var(--card)] p-4 text-sm">
      <span className="inline-flex min-h-6 items-center rounded-full bg-[var(--status-neutral-bg)] px-2 text-xs font-bold text-[var(--status-neutral-fg)]">
        Вопрос {question.number}
      </span>
      <ChemRichText text={String(question.text || "")} className="mt-2 font-medium" />
      {options.length ? (
        <ul className="mt-2 space-y-1">
          {options.map((option, index) => (
            <li
              key={`${question.id}-${option.key ?? index}`}
              className={option.correct ? "text-[var(--status-ok-fg)]" : "text-[var(--muted)]"}
            >
              <span className="font-semibold">{String(option.key ?? index + 1)})</span>{" "}
              <ChemRichText text={String(option.label ?? "")} asHtml className="inline" />
              {option.correct ? <span className="ml-1 text-xs font-semibold">· верно</span> : null}
            </li>
          ))}
        </ul>
      ) : answerText ? (
        <p className="mt-2 text-[var(--muted)]">
          Правильно: <span className="font-semibold text-[var(--status-ok-fg)]">{answerText}</span>
        </p>
      ) : null}
    </article>
  );
}
