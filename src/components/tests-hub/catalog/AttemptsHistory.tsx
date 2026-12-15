"use client";

import { History } from "lucide-react";

import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { SkeletonList } from "@/components/ui/Skeleton";
import { attemptStatusText } from "./model";
import type { TestsCatalogController } from "./useTestsCatalog";

/** Вкладка «История попыток»: последние попытки по всем предметам. */
export function AttemptsHistory({ page }: { page: TestsCatalogController }) {
  const {
    attempts, attemptsTotal, attemptsError, attemptsLoading, attemptsMoreLoading,
    attemptsFilters, setAttemptsFilters, reloadAttempts, loadMoreAttempts,
  } = page;

  return (
    <section className="card p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold">История попыток</h2>
          <p className="mt-1 text-sm text-[var(--muted)]">Последние завершённые и незавершённые попытки по всем предметам.</p>
        </div>
        <span className="rounded-full bg-[var(--background)] px-3 py-1 text-xs font-semibold text-[var(--muted)]">
          {attemptsTotal > attempts.length ? `${attempts.length} из ${attemptsTotal}` : attempts.length}
        </span>
      </div>

      {/* P-88: фильтр по периоду — раньше выбирать «только октябрь» было нельзя. */}
      <div className="mt-4 flex flex-wrap items-end gap-3">
        <label className="text-xs font-semibold text-[var(--muted)]">
          С даты
          <input
            type="date"
            value={attemptsFilters.from.slice(0, 10)}
            onChange={(event) => setAttemptsFilters({ ...attemptsFilters, from: event.target.value })}
            className="mt-1 block rounded-xl border border-[var(--border)] px-3 py-1.5 text-sm"
          />
        </label>
        <label className="text-xs font-semibold text-[var(--muted)]">
          По дату
          <input
            type="date"
            value={attemptsFilters.to.slice(0, 10)}
            onChange={(event) => setAttemptsFilters({ ...attemptsFilters, to: event.target.value })}
            className="mt-1 block rounded-xl border border-[var(--border)] px-3 py-1.5 text-sm"
          />
        </label>
        {(attemptsFilters.from || attemptsFilters.to) && (
          <button
            type="button"
            className="rounded-xl bg-[var(--background)] px-3 py-1.5 text-sm font-semibold"
            onClick={() => setAttemptsFilters({ ...attemptsFilters, from: "", to: "" })}
          >
            Сбросить период
          </button>
        )}
      </div>

      {attemptsError && (
        <div className="mt-4">
          <ErrorState
            compact
            title="История попыток не загрузилась"
            message={attemptsError}
            retry={() => reloadAttempts()}
          />
        </div>
      )}

      {attemptsLoading ? (
        <div className="mt-4">
          <SkeletonList count={3} rows={1} />
        </div>
      ) : attempts.length === 0 ? (
        <div className="mt-4">
          <EmptyState
            compact
            icon={History}
            title="Попыток пока нет"
            description="Начните с любого банка во вкладке «Тесты и банки» — результат появится здесь сразу после первой попытки."
          />
        </div>
      ) : (
        <div className="mt-4 space-y-2">
          {attempts.map((attempt: any) => (
            <div key={String(attempt.id)} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-3 text-sm">
              <div className="min-w-0">
                <div className="font-semibold text-[var(--text)]">{String(attempt.test_title || "Тест")}</div>
                <div className="mt-0.5 text-xs text-[var(--muted)]">
                  {attempt.started_at ? String(attempt.started_at).slice(0, 16).replace("T", " ") : "—"} · {attemptStatusText(attempt.status)}
                </div>
              </div>
              {attempt.is_empty ? (
                <div className="text-xs text-[var(--muted)]" data-testid="attempt-empty">закрыта без ответов</div>
              ) : (
                <div className="font-bold text-[var(--primary)]">
                  {attempt.percent != null ? `${Math.round(Number(attempt.percent))}%` : "—"}
                </div>
              )}
            </div>
          ))}
          {attemptsTotal > attempts.length && (
            <button
              type="button"
              disabled={attemptsMoreLoading}
              className="w-full rounded-xl bg-[var(--background)] px-4 py-2 text-sm font-semibold"
              onClick={() => loadMoreAttempts()}
            >
              {attemptsMoreLoading ? "Загружаем…" : `Показать ещё · ${attempts.length} из ${attemptsTotal}`}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
