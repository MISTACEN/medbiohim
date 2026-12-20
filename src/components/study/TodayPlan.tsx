"use client";

/**
 * «План на сегодня» — трек исправления после последнего полного теста.
 *
 * Строка плана — конкретное слабое место: вопрос с числом ошибок и действием.
 * Причина считает сервер (`GET /progress/mastery` по вопросам последнего полного
 * прогона): сколько раз ошибался, набрана ли серия верных, что ещё открыто.
 * Здесь — порядок (по числу ошибок и давности, а не по темам плана) и текст.
 *
 * Ф6-02: план кэшируется на `PLAN_TTL_MS` (60 с). На экране видно время сборки,
 * после TTL появляется «данные старше минуты», а «Обновить» перечитывает план
 * вручную. Бейдж «данные изменились» появляется, только когда сервер вернул
 * другой снимок (`generated_at`/`since`) — это факт, а не догадка.
 *
 * Закрытые места (серия верных набрана) уходят в свёрнутый блок «Закрыто ✓».
 * Если полного теста ещё не было, показывается одна честная строка «Пройди
 * полный тест по предмету» — придумывать слабые места нельзя.
 */
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, ClipboardCheck, ListChecks, Loader2, RefreshCw } from "lucide-react";
import { getProgressMastery } from "@/lib/api";
import { LevelPill } from "@/components/progress/LevelPill";
import { useVisibleInterval } from "@/hooks/use-visible-interval";
import { describeApiError } from "@/lib/errors";
import { pluralRu } from "@/lib/plural";
import {
  fmtBuildTime,
  isStale,
  planFingerprint,
  resetTodayPlanCache,
  todayPlanCache,
  type CacheEntry,
} from "@/lib/study/plan-cache";
import { isoTodayLocal } from "./study-hub-model";
import {
  buildStudyPlanRows,
  ruDate,
  type StudyMastery,
  type StudyPlanRow,
} from "@/lib/study/mastery-plan";

/** Кэш плана живёт в lib: его сбрасывает и хаб, когда обновил свои источники. */
const planCache = todayPlanCache;

export { resetTodayPlanCache };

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
  refreshToken = 0,
}: {
  /** Готовые данные (тесты/страница) — тогда сеть не трогаем. */
  mastery?: StudyMastery | null;
  subjectSlug?: string | null;
  /** Счётчик из хаба: инвалидация кэша при «Обновить» и смене ДЗ/отработок. */
  refreshToken?: number;
}) {
  const fromProps = mastery !== undefined;
  // T-04: ключ кэша привязан к локальной дате — снимок, собранный вчера,
  // сегодня не подхватывается. После полуночи ключ другой: при следующем
  // рендере (таймер давности) план перечитается, вчерашний не зависнет.
  const cacheKey = `${subjectSlug || "default"}|${isoTodayLocal()}`;
  const [entry, setEntry] = useState<CacheEntry<StudyMastery> | null>(() => (fromProps ? null : planCache.get(cacheKey)));
  const [loading, setLoading] = useState(() => (fromProps ? false : planCache.get(cacheKey) === null));
  const [error, setError] = useState<string | null>(null);
  const [changed, setChanged] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const builtFingerprint = useRef<string | null>(null);

  const load = useCallback(
    async (force = false) => {
      if (fromProps) return;
      if (!force) {
        const cached = planCache.get(cacheKey);
        if (cached) {
          builtFingerprint.current = planFingerprint(cached.data);
          setEntry(cached);
          setLoading(false);
          return;
        }
      }
      setLoading(true);
      setError(null);
      const result = await getProgressMastery(subjectSlug ? { subject: subjectSlug } : {});
      if (result.ok) {
        const data = result.data as StudyMastery;
        const fingerprint = planFingerprint(data);
        if (builtFingerprint.current !== null && builtFingerprint.current !== fingerprint) setChanged(true);
        builtFingerprint.current = fingerprint;
        setEntry(planCache.set(cacheKey, data));
        setNow(Date.now());
      } else {
        setError(describeApiError(result.error) || "План отработки временно недоступен");
      }
      setLoading(false);
    },
    [cacheKey, fromProps, subjectSlug],
  );

  useEffect(() => {
    void load();
  }, [load]);

  // «Обновить» в шапке сбрасывает кэш плана — здесь только перечитываем,
  // чтобы бейдж «данные изменились» появился по факту нового снимка.
  const tokenRef = useRef(refreshToken);
  useEffect(() => {
    if (tokenRef.current === refreshToken) return;
    tokenRef.current = refreshToken;
    void load(true);
  }, [refreshToken, load]);

  // Раз в полминуты пересчитываем давность: «данные старше минуты» появляется
  // само, без перезагрузки страницы.
  useVisibleInterval(() => setNow(Date.now()), 30_000);

  const data = fromProps ? (mastery as StudyMastery | null) : entry?.data ?? null;
  const rows = useMemo(
    () => buildStudyPlanRows(data, { subjectSlug: subjectSlug ?? data?.subject?.slug ?? null }),
    [data, subjectSlug],
  );

  const stale = !fromProps && entry ? isStale(entry.at, now) : false;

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
        <div className="flex flex-col items-end gap-1">
          {rows.open.some((row) => row.kind === "repair") ? (
            <p className="text-xs text-[var(--muted)]">
              {rows.open.length} {pluralRu(rows.open.length, ["слабое место", "слабых места", "слабых мест"])} · сначала с
              большим числом ошибок
            </p>
          ) : null}
          {entry && !fromProps ? (
            <div className="flex flex-wrap items-center justify-end gap-2 text-[11px] text-[var(--muted)]">
              <span data-testid="today-plan-built">собрано в {fmtBuildTime(entry.at)}</span>
              {changed ? (
                <span
                  data-testid="today-plan-changed"
                  className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 font-semibold text-[var(--status-warn-fg)]"
                >
                  данные изменились
                </span>
              ) : stale ? (
                <span
                  data-testid="today-plan-stale"
                  className="rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 font-semibold text-[var(--status-warn-fg)]"
                >
                  данные старше минуты
                </span>
              ) : null}
              <button
                type="button"
                data-testid="today-plan-refresh"
                onClick={() => void load(true)}
                disabled={loading}
                className="inline-flex items-center gap-1 rounded-full border border-[var(--border)] px-2 py-0.5 font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]/50 disabled:opacity-50"
              >
                <RefreshCw className={"h-3 w-3" + (loading ? " animate-spin" : "")} aria-hidden="true" /> обновить
              </button>
            </div>
          ) : null}
        </div>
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
                <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-xl bg-[var(--primary-soft)] text-[11px] font-bold tabular-nums text-[var(--primary)]">
                  {row.kind === "fallback" ? <ClipboardCheck className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold leading-snug">{row.title}</span>
                  <span className="mt-0.5 block text-xs text-[var(--muted)]">
                    {row.reason}
                    {row.meta ? ` · ${row.meta}` : ""}
                  </span>
                </span>
                {/* У-800: уровень освоения вопроса — из статистики очереди сервера. */}
                {row.stats ? <LevelPill stats={row.stats} className="shrink-0" /> : null}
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
