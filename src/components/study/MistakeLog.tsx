"use client";

/**
 * У-752: дневник ошибок на /study.
 *
 * Журнал всех неверных ответов студента из пройденных тестов: вопрос, ваш
 * ответ, тест/предмет и дата. Данные — GET /tests/mistakes (сервер уже
 * отфильтровал только свои строки и только неверные ответы). Фильтры по
 * предмету и датам уходят в запрос, поэтому пагинация и итог считаются на
 * сервере. «Повторить всё» ведёт на существующий проверочный прогон
 * (`/tests/retest/:attemptId`) по попытке, где ошибок больше всего.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { History, Loader2, Play, RotateCcw } from "lucide-react";
import { api } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

export type MistakeItem = {
  id: string;
  attempt_id: string;
  question_id: string;
  question_text: string;
  question_type: string | null;
  answer_text: string;
  score: number | null;
  grading_status: string | null;
  graded_at: string | null;
  test_id: string;
  test_title: string;
  subject_id: string | null;
  subject_name: string;
  attempt_started_at: string | null;
  attempt_finished_at: string | null;
};

export type MistakeSubject = { id: string; name: string };

export type MistakePayload = {
  items: MistakeItem[];
  total: number;
  limit: number;
  offset: number;
  has_more: boolean;
  subjects: MistakeSubject[];
};

const PAGE_SIZE = 20;

function formatWhen(value: string | null): string {
  if (!value) return "без даты";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "без даты";
  return date.toLocaleDateString("ru-RU", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function buildQuery(filters: { subject: string; fromDate: string; toDate: string }, offset: number): string {
  const params = new URLSearchParams();
  params.set("limit", String(PAGE_SIZE));
  params.set("offset", String(offset));
  if (filters.subject) params.set("subject_id", filters.subject);
  if (filters.fromDate) params.set("from", filters.fromDate);
  if (filters.toDate) params.set("to", filters.toDate);
  return params.toString();
}

/** Попытка с наибольшим числом ошибок среди показанных (при равенстве — свежая). */
export function repeatAttemptId(items: MistakeItem[]): string | null {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (!item.attempt_id) continue;
    counts.set(item.attempt_id, (counts.get(item.attempt_id) || 0) + 1);
  }
  let best: string | null = null;
  let bestCount = 0;
  for (const [attemptId, count] of counts) {
    if (count > bestCount) {
      best = attemptId;
      bestCount = count;
    }
  }
  return best;
}

export function MistakeLog() {
  const [subject, setSubject] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [items, setItems] = useState<MistakeItem[]>([]);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [subjects, setSubjects] = useState<MistakeSubject[]>([]);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const mergeSubjects = useCallback((incoming: MistakeSubject[] | undefined) => {
    if (!Array.isArray(incoming) || !incoming.length) return;
    setSubjects((current) => {
      const map = new Map(current.map((item) => [item.id, item.name]));
      for (const entry of incoming) {
        if (entry?.id) map.set(String(entry.id), String(entry.name || "Предмет"));
      }
      return Array.from(map, ([id, name]) => ({ id, name }));
    });
  }, []);

  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setError(null);
    void (async () => {
      const query = buildQuery({ subject, fromDate, toDate }, 0);
      const result = await api<MistakePayload>(`/tests/mistakes?${query}`);
      if (cancelled) return;
      if (!result.ok) {
        setStatus("error");
        setError(describeApiError(result.error) || "Дневник ошибок временно недоступен");
        return;
      }
      const data = result.data;
      setItems(Array.isArray(data.items) ? data.items : []);
      setTotal(Number(data.total) || 0);
      setHasMore(Boolean(data.has_more));
      mergeSubjects(data.subjects);
      setStatus("ready");
    })();
    return () => {
      cancelled = true;
    };
  }, [subject, fromDate, toDate, reloadKey, mergeSubjects]);

  const loadMore = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    const query = buildQuery({ subject, fromDate, toDate }, items.length);
    const result = await api<MistakePayload>(`/tests/mistakes?${query}`);
    setLoadingMore(false);
    if (!result.ok) {
      setError(describeApiError(result.error) || "Не удалось загрузить следующую страницу");
      return;
    }
    const next = Array.isArray(result.data.items) ? result.data.items : [];
    setItems((current) => {
      const seen = new Set(current.map((item) => item.id));
      return [...current, ...next.filter((item) => !seen.has(item.id))];
    });
    setTotal(Number(result.data.total) || 0);
    setHasMore(Boolean(result.data.has_more));
    mergeSubjects(result.data.subjects);
  }, [fromDate, hasMore, items.length, loadingMore, mergeSubjects, subject, toDate]);

  const repeatId = useMemo(() => repeatAttemptId(items), [items]);
  const hasFilters = Boolean(subject || fromDate || toDate);

  function resetFilters() {
    setSubject("");
    setFromDate("");
    setToDate("");
  }

  return (
    <section className="card p-4" aria-labelledby="mistake-log-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="mistake-log-title" className="inline-flex items-center gap-1.5 text-base font-bold tracking-tight">
            <History className="h-4 w-4 text-[var(--primary)]" /> Дневник ошибок
          </h2>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {total > 0
              ? `Неверных ответов: ${total}${hasFilters ? " по фильтру" : ""}`
              : "Журнал неверных ответов из пройденных тестов"}
          </p>
        </div>
        {repeatId ? (
          <Link
            href={`/tests/retest/${encodeURIComponent(repeatId)}`}
            className="btn btn-primary inline-flex shrink-0 items-center gap-1.5 text-sm"
          >
            <Play className="h-4 w-4" /> Повторить всё
          </Link>
        ) : null}
      </div>

      <div className="mt-3 flex flex-wrap items-end gap-2 text-sm">
        <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
          Предмет
          <select
            aria-label="Предмет"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            className="input min-w-[160px] text-sm"
          >
            <option value="">Все предметы</option>
            {subjects.map((entry) => (
              <option key={entry.id} value={entry.id}>{entry.name}</option>
            ))}
          </select>
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
          С даты
          <input
            aria-label="Дата с"
            type="date"
            value={fromDate}
            onChange={(event) => setFromDate(event.target.value)}
            className="input text-sm"
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-[var(--muted)]">
          По дату
          <input
            aria-label="Дата по"
            type="date"
            value={toDate}
            onChange={(event) => setToDate(event.target.value)}
            className="input text-sm"
          />
        </label>
        {hasFilters ? (
          <button
            type="button"
            onClick={resetFilters}
            className="inline-flex h-9 items-center rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--muted)] hover:text-[var(--foreground)]"
          >
            Сбросить
          </button>
        ) : null}
      </div>

      {status === "loading" ? (
        <p className="mt-4 inline-flex items-center gap-2 text-sm text-[var(--muted)]" role="status" aria-live="polite">
          <Loader2 className="h-4 w-4 animate-spin" /> Загружаем дневник ошибок…
        </p>
      ) : status === "error" ? (
        <div className="mt-4 rounded-xl border border-[var(--status-critical-bg)] bg-[var(--status-critical-bg)]/20 px-3 py-2.5 text-sm text-[var(--status-critical-fg)]" role="alert">
          <p>{error || "Дневник ошибок временно недоступен"}</p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-3 py-1 text-xs font-semibold"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Повторить
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="mt-4 text-sm text-[var(--muted)]">
          {hasFilters
            ? "За выбранный период ошибок нет. Сбросьте фильтры или измените даты."
            : "Ошибок пока нет — неверные ответы из тестов появятся здесь."}
        </p>
      ) : (
        <>
          <ul className="mt-3 space-y-2">
            {items.map((item) => (
              <li key={item.id} className="rounded-xl border border-[var(--border)] px-3 py-2 text-sm">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="line-clamp-2 font-semibold leading-snug">{item.question_text || "Вопрос"}</div>
                    <div className="mt-0.5 text-xs text-[var(--muted)]">
                      {[item.test_title, item.subject_name].filter(Boolean).join(" · ") || "Тест"}
                    </div>
                  </div>
                  <span className="shrink-0 text-xs text-[var(--muted)]">{formatWhen(item.graded_at)}</span>
                </div>
                {item.answer_text ? (
                  <div className="mt-1 line-clamp-2 text-xs text-[var(--status-critical-fg)]">
                    Ваш ответ: {item.answer_text}
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
          {hasMore ? (
            <div className="mt-3 flex justify-center">
              <button
                type="button"
                onClick={() => void loadMore()}
                disabled={loadingMore}
                className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-4 py-1.5 text-xs font-semibold text-[var(--primary)] disabled:opacity-60"
              >
                {loadingMore ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
                Показать ещё
              </button>
            </div>
          ) : null}
          {error ? <p className="mt-2 text-xs text-[var(--status-critical-fg)]" role="alert">{error}</p> : null}
        </>
      )}
    </section>
  );
}
