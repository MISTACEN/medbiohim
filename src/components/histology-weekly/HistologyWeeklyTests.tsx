"use client";

/**
 * Секция «Тесты по занятиям» гистологии (У-042b).
 *
 * 18 занятий плана семестра 3; у каждого — свой тест из вопросов банков
 * гистологии с эталоном (`public/content/histology/tests-by-week.json`).
 * Список отвечает за выбор занятия, прохождение — `HistologyWeeklyRunner`,
 * отдельных маршрутов не заводим.
 */
import { useCallback, useEffect, useState } from "react";
import {
  loadHistologyWeekly,
  weeklyPlural,
  type HistologyWeeklySet,
  type HistologyWeeklyWeek,
} from "@/lib/histology-weekly";
import { HistologyWeeklyRunner } from "./HistologyWeeklyRunner";

export function HistologyWeeklyTests() {
  const [set, setSet] = useState<HistologyWeeklySet | null>(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [activeNum, setActiveNum] = useState<number | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    let cancelled = false;
    setError("");
    void loadHistologyWeekly({ signal: controller.signal })
      .then((loaded) => {
        if (!cancelled) setSet(loaded);
      })
      .catch((cause) => {
        if (cancelled) return;
        setSet(null);
        setError(
          cause instanceof Error && cause.message
            ? cause.message
            : "Тесты по занятиям не загрузились. Проверьте соединение и попробуйте ещё раз.",
        );
      });
    return () => {
      cancelled = true;
      controller.abort();
    };
  }, [attempt]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);

  const weeks = set?.weeks ?? [];
  const active: HistologyWeeklyWeek | undefined =
    activeNum == null ? undefined : weeks.find((week) => week.num === activeNum);
  const totalQuestions = weeks.reduce((sum, week) => sum + week.count, 0);

  return (
    <section className="card p-5" data-testid="histology-weekly" aria-label="Тесты по занятиям">
      <h2 className="text-lg font-bold">Тесты по занятиям</h2>
      <p className="mt-1 text-sm text-[var(--muted)]">
        Вопросы банков гистологии с эталоном, разложенные по занятиям плана: закрытые проверяются сразу,
        открытые сверяются с эталоном.
      </p>

      {error && (
        <div className="mt-3 rounded-xl border border-[var(--status-critical-border)] bg-[var(--status-critical-bg)] px-4 py-3 text-sm text-[var(--status-critical-fg)]">
          <p>{error}</p>
          <button
            type="button"
            onClick={retry}
            data-testid="weekly-retry"
            className="mt-2 min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
          >
            Повторить
          </button>
        </div>
      )}

      {!error && !set && (
        <p className="mt-4 text-sm text-[var(--muted)]" data-testid="weekly-loading" aria-busy="true">
          Загружаем тесты по занятиям…
        </p>
      )}

      {!error && set && !weeks.length && (
        <p className="mt-4 text-sm text-[var(--muted)]">В наборе пока нет занятий с вопросами.</p>
      )}

      {!error && set && weeks.length > 0 && (
        <>
          {!active && (
            <p className="mt-2 text-xs text-[var(--muted)]" data-testid="weekly-summary">
              {weeks.length} {weeklyPlural(weeks.length, "занятие", "занятия", "занятий")} · {totalQuestions}{" "}
              {weeklyPlural(totalQuestions, "вопрос", "вопроса", "вопросов")} с эталоном
            </p>
          )}

          {active ? (
            <div className="mt-4">
              <HistologyWeeklyRunner week={active} onExit={() => setActiveNum(null)} />
            </div>
          ) : (
            <ol className="mt-4 space-y-2" data-testid="histology-weekly-list">
              {weeks.map((week) => (
                <li key={week.num} className="rounded-xl border p-3" data-testid={`weekly-week-${week.num}`}>
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold">
                        Занятие {week.num}
                        {week.date_label ? ` · ${week.date_label}` : ""}
                      </p>
                      <p className="text-xs text-[var(--muted)]">{week.lecture_title}</p>
                      <p className="mt-0.5 text-xs text-[var(--muted)]">
                        {week.count} {weeklyPlural(week.count, "вопрос", "вопроса", "вопросов")} · закрытых{" "}
                        {week.choice_count} · открытых {week.open_count}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActiveNum(week.num)}
                      data-testid={`weekly-start-${week.num}`}
                      className="min-h-[44px] rounded-xl border px-3 text-xs font-semibold"
                    >
                      Пройти тест
                    </button>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </>
      )}
    </section>
  );
}
