"use client";

/**
 * «План к экзамену» (У-799): дата экзамена или коллоквиума — и очередь
 * повторов подтягивается к ней. Карточки, назначенные после экзамена,
 * переносятся на дни до него, не больше 25 в день; история не удаляется.
 */
import { useCallback, useEffect, useState } from "react";
import { CalendarClock } from "lucide-react";
import { srsExamPlanApply, srsExamPlanPreview, type SrsExamPlan } from "@/lib/api/srs-exam";
import { describeApiError } from "@/lib/errors";

function fmt(date: string): string {
  const parts = date.split("-");
  return parts.length === 3 ? `${parts[2]}.${parts[1]}.${parts[0]}` : date;
}

export function SrsExamPlanner({ subjectSlug, onApplied }: { subjectSlug?: string; onApplied?: () => void }) {
  const [date, setDate] = useState("");
  const [plan, setPlan] = useState<SrsExamPlan | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState("");

  const preview = useCallback(async (value: string) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) { setPlan(null); return; }
    const res = await srsExamPlanPreview(value, subjectSlug);
    if (res.ok) { setPlan(res.data); setError(""); } else { setPlan(null); setError(describeApiError(res.error)); }
  }, [subjectSlug]);

  useEffect(() => { void preview(date); }, [date, preview]);

  async function apply() {
    if (!date || busy) return;
    setBusy(true); setError(""); setNote("");
    const res = await srsExamPlanApply(date, subjectSlug);
    setBusy(false);
    if (!res.ok) { setError(describeApiError(res.error)); return; }
    const moved = res.data.moved ?? 0;
    setNote(moved > 0
      ? `Перенесено ${moved} карточк${moved === 1 ? "а" : moved < 5 ? "и" : "ек"}: по ${res.data.per_day} в день до ${fmt(date)}.`
      : `До ${fmt(date)} всё уже стоит в очереди — переносить нечего.`);
    await preview(date);
    onApplied?.();
  }

  return (
    <section data-testid="srs-exam-planner" aria-label="План повторения к экзамену" className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
      <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
        <CalendarClock className="h-4 w-4 text-[var(--primary)]" /> План к экзамену
      </h2>
      <p className="mt-1 text-xs text-[var(--muted)]">
        Карточки, назначенные после экзамена, встанут на дни до него — не больше {plan?.max_per_day ?? 25} в день. История повторов не удаляется.
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <input
          type="date"
          value={date}
          onChange={(e) => { setDate(e.target.value); setNote(""); }}
          aria-label="Дата экзамена"
          data-testid="srs-exam-date"
          className="min-h-11 rounded-xl border border-[var(--border)] px-3 text-sm"
        />
        <button type="button" disabled={!date || busy || !plan || plan.to_move === 0} onClick={() => void apply()} className="btn-primary min-h-11 text-sm" data-testid="srs-exam-apply">
          {busy ? "Пересчитываем…" : "Пересчитать очередь"}
        </button>
        {plan && (
          <span className="text-xs text-[var(--muted)]" data-testid="srs-exam-preview">
            после экзамена: {plan.to_move} из {plan.total} · в день: {plan.per_day || "—"}
          </span>
        )}
      </div>
      {note && <p role="status" className="mt-2 text-xs font-semibold text-[var(--status-ok-fg)]">{note}</p>}
      {error && <p role="alert" className="mt-2 text-xs text-[var(--status-critical-fg)]">{error}</p>}
    </section>
  );
}
