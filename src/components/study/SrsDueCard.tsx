"use client";

/**
 * Блок «Повторить карточки» — очередь SRS (SM-2) из /srs/summary.
 * Ведёт в деку /cards (с подсказкой scope по умолчанию) и подсказывает
 * сформировать колоду из банка, если карточек ещё нет.
 * Сводку грузит useStudyAside вместе с остальной правой колонкой (B-238).
 */
import Link from "next/link";
import { Layers } from "lucide-react";
import type { SrsSummary } from "@/lib/features-api";

export function SrsDueCard({ summary, loading }: { summary: SrsSummary | null; loading: boolean }) {
  const due = Number(summary?.due ?? 0);
  const total = Number(summary?.total ?? 0);
  const fresh = Number(summary?.new_available ?? 0);

  return (
    <section className="card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <Layers className="h-4 w-4 text-[var(--primary)]" /> Карточки к повторению
        </h2>
        <Link href="/cards" className="inline-flex min-h-[44px] items-center text-xs font-semibold text-[var(--primary)]">Открыть деку →</Link>
      </div>
      {loading ? (
        <div className="mt-3 grid grid-cols-3 gap-2" aria-hidden>
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-[58px] animate-pulse rounded-xl bg-[var(--border)]/40" />
          ))}
        </div>
      ) : !summary ? (
        <p className="mt-3 text-sm text-[var(--muted)]">Дека недоступна — войдите, чтобы собирать и повторять карточки.</p>
      ) : (
        <div className="mt-3 grid grid-cols-3 gap-2">
          {[
            { label: "К повторению", value: due, tone: due ? "text-[var(--status-warn-fg)]" : "text-[var(--status-ok-fg)]" },
            { label: "В колоде", value: total, tone: "" },
            { label: "Новых", value: fresh, tone: "" },
          ].map((card) => (
            <div key={card.label} className="rounded-xl border border-[var(--border)] px-2.5 py-2">
              <div className={"text-xl font-extrabold leading-none tabular-nums " + card.tone}>{card.value}</div>
              <div className="mt-1 text-[10px] font-semibold uppercase leading-tight tracking-wide text-[var(--muted)]">{card.label}</div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
