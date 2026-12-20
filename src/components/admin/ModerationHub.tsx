"use client";

/**
 * Единая модерация: Мастерская и заявки в атлас в одном входе.
 *
 * Раньше это были два разных раздела админки (`/admin/workshop` и
 * `/admin/preparation-submissions`), и заявку в атлас легко было не заметить.
 * Здесь общий счётчик и вкладки; вкладка Мастерской ведёт в существующую
 * панель, заявки открываются на месте.
 */
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/lib/api";
import { endpoints } from "@/lib/endpoints";
import { PreparationSubmissions } from "@/components/admin/PreparationSubmissions";
import { ModerationPanel } from "@/components/admin/panels/ModerationPanel";

type Tab = "atlas" | "workshop" | "fixes";

export function ModerationHub() {
  const [tab, setTab] = useState<Tab>("atlas");
  const [atlasPending, setAtlasPending] = useState<number | null>(null);
  const [workshopPending, setWorkshopPending] = useState<number | null>(null);

  const loadCounts = useCallback(async () => {
    const atlas = await api<{ items?: unknown[] }>(endpoints.admin.preparationSubmissions("status=pending")).catch(
      () => null,
    );
    if (atlas?.ok) setAtlasPending(atlas.data?.items?.length ?? 0);

    try {
      const mod = await import("@/lib/api/workshop");
      const workshop = (await mod.workshopModerationQueue()) as {
        ok?: boolean;
        data?: { items?: unknown[] };
        items?: unknown[];
      } | null;
      const items = workshop?.data?.items ?? workshop?.items;
      if (Array.isArray(items)) setWorkshopPending(items.length);
    } catch {
      /* панель Мастерской может быть недоступна роли — счётчик просто не показываем */
    }
  }, []);

  useEffect(() => {
    void loadCounts();
  }, [loadCounts]);

  const total = (atlasPending ?? 0) + (workshopPending ?? 0);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-center justify-between gap-2 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setTab("atlas")}
            aria-pressed={tab === "atlas"}
            className={
              "rounded-xl border px-3 py-1.5 text-sm font-semibold " +
              (tab === "atlas" ? "border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary)]" : "border-[var(--border)] bg-white text-[var(--muted)]")
            }
          >
            Заявки в атлас{atlasPending !== null ? ` · ${atlasPending}` : ""}
          </button>
          <button
            type="button"
            onClick={() => setTab("workshop")}
            aria-pressed={tab === "workshop"}
            className={
              "rounded-xl border px-3 py-1.5 text-sm font-semibold " +
              (tab === "workshop" ? "border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary)]" : "border-[var(--border)] bg-white text-[var(--muted)]")
            }
          >
            Мастерская{workshopPending !== null ? ` · ${workshopPending}` : ""}
          </button>
          <button
            type="button"
            onClick={() => setTab("fixes")}
            aria-pressed={tab === "fixes"}
            className={
              "rounded-xl border px-3 py-1.5 text-sm font-semibold " +
              (tab === "fixes" ? "border-[var(--primary-border)] bg-[var(--primary-soft)] text-[var(--primary)]" : "border-[var(--border)] bg-white text-[var(--muted)]")
            }
          >
            Запросы старост и фиксы
          </button>
        </div>
        <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
          <span>всего в очереди: {total}</span>
          <button type="button" onClick={() => void loadCounts()} className="rounded-xl border px-2 py-1">
            обновить
          </button>
        </div>
      </div>

      {tab === "fixes" ? <ModerationPanel /> : null}

      {tab === "atlas" ? <PreparationSubmissions /> : null}

      {tab === "workshop" ? (
        <div className="card space-y-2 p-4 text-sm">
          <p className="font-semibold text-[var(--text)]">Мастерская: очередь публикаций</p>
          <p className="text-[var(--muted)]">
            Очередь, жалобы и режим модерации живут в отдельной панели — она уже умеет
            версии и скрытие. Открываем её из общего входа, чтобы не дублировать код.
          </p>
          <Link href="/admin/workshop" className="inline-flex rounded-xl bg-[var(--primary-solid)] px-3 py-1.5 font-semibold text-[var(--on-primary)]">
            Открыть панель Мастерской
          </Link>
          <p className="text-xs text-[var(--muted)]">
            Если счётчик не показан — у роли нет доступа к панели модерации.
          </p>
        </div>
      ) : null}
    </div>
  );
}
