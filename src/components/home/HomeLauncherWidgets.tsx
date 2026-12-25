"use client";

/**
 * OS-HOME-LAUNCHER (пак 1): зоны главной «Недавнее» и «Состояние платформы».
 *
 * - «Недавнее» — лента учебных событий студента: тот же GET /activity, что и в
 *   «Учёбе» (getRecentActivity), только запрашивается при показе виджета.
 * - «Состояние платформы» — без новых запросов: состояние синхронизации
 *   (OS-STORAGE-SYNC), частичная недоступность данных главной (degraded /
 *   degraded_sources) и транспорт API. Никаких выдуманных «всё хорошо».
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Activity, AlertTriangle, ChevronRight, CloudOff, RefreshCw } from "lucide-react";
import { getRecentActivity, type ActivityEvent } from "@/lib/api/misc";
import { useSyncStatus } from "@/lib/offline/use-sync-status";
import { SYNC_STATE_LABELS } from "@/lib/offline/status";
import { RecentActivity } from "@/components/study/RecentActivity";
import type { HomeDashboardState } from "@/components/home/useHomeDashboard";

/** «Недавнее»: последние 5 событий студента, ошибка показывается честно. */
export function RecentWidget() {
  const [items, setItems] = useState<ActivityEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getRecentActivity(5)
      .then((result) => {
        if (!alive) return;
        if (result.ok) {
          setItems(Array.isArray(result.data?.items) ? result.data.items : []);
          setError(null);
        } else {
          setError(result.error?.code || "error");
        }
        setLoading(false);
      })
      .catch(() => {
        if (!alive) return;
        setError("error");
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  return <RecentActivity items={items} loading={loading} error={error} />;
}

type PlatformPage = Pick<HomeDashboardState, "data" | "apiTransport" | "homeSync">;

/** «Состояние платформы»: синхронизация, данные главной и транспорт API. */
export function PlatformStateWidget({ page }: { page: PlatformPage }) {
  const sync = useSyncStatus();
  const degraded = Boolean(page.data?.degraded);
  const sources = Array.isArray(page.data?.degraded_sources) ? page.data!.degraded_sources : [];
  const transport = page.apiTransport;
  const syncLabel = SYNC_STATE_LABELS[sync.state];

  return (
    <section className="card h-full p-5" aria-label="Состояние платформы">
      <div className="mb-3 flex items-center gap-2 text-sm font-semibold text-[var(--primary)]">
        <Activity className="h-4 w-4" aria-hidden /> Состояние платформы
      </div>
      <dl className="space-y-2 text-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-[var(--muted)]">Данные главной</dt>
          <dd
            className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${
              degraded
                ? "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
                : "bg-[var(--primary-soft)] text-[var(--primary)]"
            }`}
          >
            {degraded ? <AlertTriangle className="h-3.5 w-3.5" aria-hidden /> : null}
            {degraded ? "частично недоступны" : "полные"}
          </dd>
        </div>
        {degraded && sources.length > 0 ? (
          <div className="text-xs leading-5 text-[var(--muted)]">Недоступно: {sources.join(", ")}</div>
        ) : null}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-[var(--muted)]">Синхронизация</dt>
          <dd className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--text)]">
            {!sync.online ? <CloudOff className="h-3.5 w-3.5 text-[var(--status-warn-fg)]" aria-hidden /> : null}
            {sync.state === "sending" ? <RefreshCw className="h-3.5 w-3.5" aria-hidden /> : null}
            {syncLabel}
            {sync.pending > 0 ? ` · не отправлено: ${sync.pending}` : ""}
          </dd>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <dt className="text-[var(--muted)]">Транспорт API</dt>
          <dd className="text-xs font-semibold text-[var(--text)]">
            {transport
              ? `${transport.source}${transport.fallback ? " · резервный" : " · основной"}`
              : "нет данных"}
          </dd>
        </div>
      </dl>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link
          href="/status"
          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--background)]"
        >
          Состояние сервисов <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
        <Link
          href="/automation"
          className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-[var(--border)] px-3 text-xs font-semibold text-[var(--muted)] hover:bg-[var(--background)]"
        >
          Автоматизации <ChevronRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}
