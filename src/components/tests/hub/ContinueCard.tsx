"use client";

/**
 * «Продолжить» — незавершённая попытка.
 *
 * Блок стоит первым и содержит одну строку: что за тест, сколько сделано и
 * кнопку возврата. Если незавершённых попыток нет, блок не рендерится и не
 * занимает место перед списком банков.
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { Play, Timer } from "lucide-react";

import { listMyAttempts } from "@/lib/api/tests";
import { hasToken } from "@/lib/api";

type Attempt = {
  id?: string;
  test_id?: string;
  test_title?: string;
  status?: string;
  percent?: number | null;
  started_at?: string | null;
};

const ACTIVE = /^(in_progress|active|started|pending|resumed)$/i;

export function ContinueCard() {
  const [attempt, setAttempt] = useState<Attempt | null>(null);

  useEffect(() => {
    if (!hasToken()) return;
    let cancelled = false;
    void (async () => {
      const result = await listMyAttempts();
      if (cancelled || !result.ok) return;
      const items: Attempt[] = Array.isArray(result.data?.items) ? result.data.items : [];
      const active = items
        .filter((item) => item.test_id && ACTIVE.test(String(item.status || "")))
        .sort((a, b) => String(b.started_at || "").localeCompare(String(a.started_at || "")))[0];
      setAttempt(active || null);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (!attempt?.test_id) return null;

  return (
    <section
      aria-label="Продолжить попытку"
      className="cl-card flex flex-wrap items-center gap-3 px-4 py-3"
    >
      <Timer aria-hidden="true" className="h-5 w-5 shrink-0 text-[var(--muted)]" />
      <div className="min-w-0 flex-1">
        <p className="cl-eyebrow">
          Продолжить
        </p>
        <p className="truncate text-sm font-semibold text-[var(--text)]" title={attempt.test_title || "Незавершённый тест"}>
          {attempt.test_title || "Незавершённый тест"}
        </p>
        <p className="text-xs tabular-nums text-[var(--muted)]">
          {attempt.started_at ? String(attempt.started_at).slice(0, 16).replace("T", " ") : "начат"}
          {attempt.percent != null ? ` · ${Math.round(Number(attempt.percent))}%` : ""}
        </p>
      </div>
      <Link
        href={`/tests/attempt/${encodeURIComponent(attempt.test_id)}`}
        className="cl-btn cl-btn-primary shrink-0"
      >
        <Play aria-hidden="true" className="h-4 w-4" /> Продолжить
      </Link>
    </section>
  );
}
