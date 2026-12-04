"use client";

/**
 * «План на сегодня» — трек исправления после последнего полного теста.
 *
 * Строка плана — конкретное слабое место: вопрос с числом ошибок и действием.
 * Причина считает сервер (`GET /progress/mastery` по вопросам последнего полного
 * прогона): сколько раз ошибался, набрана ли серия верных, что ещё открыто.
 * Здесь — порядок (по числу ошибок и давности, а не по темам плана) и текст.
 *
 * Закрытые места (серия верных набрана) уходят в свёрнутый блок «Закрыто ✓».
 * Если полного теста ещё не было, показывается одна честная строка «Пройди
 * полный тест по предмету» — придумывать слабые места нельзя.
 */
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardCheck, ListChecks, Loader2 } from "lucide-react";
import { getProgressMastery } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import {
  buildStudyPlanRows,
  ruDate,
  type StudyMastery,
  type StudyPlanRow,
} from "@/lib/study/mastery-plan";

function ActionButton({ row }: { row: StudyPlanRow }) {
  if (!row.actionLabel) return null;
  return (
    <Link
      href={row.href}
      aria-label={`${row.actionLabel}: ${row.title}`}
      className="inline-flex shrink-0 items-center gap-1 rounded-full border border-[var(--border)] px-3 py-1.5 text-xs font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]/50"
    >
      {row.actionLabel}
      <ArrowRight className="h-3.5 w-3.5" />
    </Link>
  );
}

export function TodayPlan({
  mastery,
  subjectSlug = null,
}: {
  /** Готовые данные (тесты/страница) — тогда сеть не трогаем. */
  mastery?: StudyMastery | null;
  subjectSlug?: string | null;
}) {
  const [fetched, setFetched] = useState<StudyMastery | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(mastery === undefined);

  useEffect(() => {
    if (mastery !== undefined) {
      setLoading(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    void getProgressMastery(subjectSlug ? { subject: subjectSlug } : {}).then((result) => {
      if (cancelled) return;
      if (result.ok) setFetched(result.data as StudyMastery);
      else setError(describeApiError(result.error) || "План отработки временно недоступен");
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [mastery, subjectSlug]);

  const data = mastery !== undefined ? mastery : fetched;
  const rows = useMemo(
    () => buildStudyPlanRows(data, { subjectSlug: subjectSlug ?? data?.subject?.slug ?? null }),
    [data, subjectSlug],
  );

  const source = data?.source_test;
  const when = ruDate(data?.since);
  const percent = typeof source?.percent === "number" ? Math.round(source.percent) : null;
  const subtitle = data?.source_kind === "none"
    ? "полного теста ещё не было"
    : [
        source?.title
          ? `${data?.source_kind === "full_test" ? "полный тест" : "последняя попытка"} «${source.title}»`
          : "после полного теста",
        when ? `· ${when}` : "",
        percent != null ? `· ${percent}%` : "",
      ]
        .filter(Boolean)
        .join(" ");

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="inline-flex items-center gap-1.5 text-base font-bold tracking-tight">
            <ListChecks className="h-4 w-4 text-[var(--primary)]" /> План отработки
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">{subtitle}</p>
        </div>
        {rows.open.some((row) => row.kind === "repair") ? (
          <p className="text-xs text-[var(--muted)]">{rows.open.length} слабых мест · сначала с большим числом ошибок</p>
        ) : null}
      </div>

      {error ? <p className="mt-2 text-sm text-[var(--status-critical-fg)]">{error}</p> : null}

      {loading ? (
        <p className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" /> Считаем слабые места по последнему тесту…
        </p>
      ) : (
        <>
          <ol className="mt-3 grid gap-2">
            {rows.open.map((row, index) => (
              <li
                key={row.key}
                className="flex flex-wrap items-start gap-2.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 py-2.5 text-sm transition hover:border-[var(--primary)]/40"
              >
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-lg bg-[var(--primary-soft)] text-[11px] font-bold tabular-nums text-[var(--primary)]">
                  {row.kind === "fallback" ? <ClipboardCheck className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{row.title}</span>
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    {row.reason}
                    {row.meta ? ` · ${row.meta}` : ""}
                  </span>
                </span>
                <ActionButton row={row} />
              </li>
            ))}
          </ol>

          {rows.closed.length ? (
            <details className="mt-3 rounded-xl border border-[var(--border)] px-3 py-2">
              <summary className="cursor-pointer text-xs font-semibold text-[var(--muted)]">
                Закрыто ✓ · {rows.closed.length}
              </summary>
              <ul className="mt-2 space-y-1.5">
                {rows.closed.map((row) => (
                  <li key={row.key} className="flex items-start gap-2 text-sm text-[var(--muted)]">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[var(--status-ok-fg)]" />
                    <span className="min-w-0">
                      <span className="block font-medium leading-snug">{row.title}</span>
                      <span className="block text-xs">{row.reason}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </>
      )}
    </section>
  );
}
