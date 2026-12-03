"use client";

/**
 * «Сейчас на сайте N» — один агрегат, без имён и списков.
 * Сердцебиение и счётчик загружает useStudyAside одним заходом (B-238),
 * компонент только рисует готовый срез. Redis недоступен — виджета нет.
 */
import { Users } from "lucide-react";
import type { StudyPresence } from "./use-study-aside";

export function PresenceBadge({ presence, loading }: { presence: StudyPresence | null; loading: boolean }) {
  if (loading) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] px-2.5 py-1 text-xs text-[var(--muted)]">
        присутствие…
      </span>
    );
  }

  if (!presence?.available) return null;

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-xs font-semibold"
      title="Активные за последние 2 минуты"
    >
      <Users className="h-3.5 w-3.5 text-[var(--primary)]" />
      Сейчас учатся: {presence.count}
    </span>
  );
}
