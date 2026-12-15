"use client";

/**
 * Индекс готовности к зачёту (У-782): три составляющие и итог.
 *
 * Карточка отвечает не «сколько процентов», а «готов ли я»: покрытие тем,
 * точность по начатым и повторение. Слабая часть подсвечена — студент видит,
 * что именно подтянуть, а не просто число.
 */
import { useEffect, useState } from "react";

import { getReadiness, type Readiness } from "@/lib/readiness-api";

const WEIGHT_HINT: Record<string, string> = {
  coverage: "Не хватает покрытия: часть тем ещё не начата.",
  accuracy: "Точность проседает: темы пройдены, но результат низкий.",
  repetition: "Мало повторений: ошибки пока не разобраны повторно.",
};

function Bar({ label, value, hint }: { label: string; value: number; hint?: string | null }) {
  const percent = Math.round(Math.max(0, Math.min(1, value)) * 100);
  return (
    <div>
      <div className="flex items-center justify-between text-xs font-semibold text-[var(--muted)]">
        <span>{label}</span>
        <span className="text-[var(--text)]">{percent}%</span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--surface-muted)]">
        <div className="h-full rounded-full bg-[var(--primary-solid)]" style={{ width: `${percent}%` }} />
      </div>
      {hint ? <p className="mt-1 text-[11px] text-[var(--muted)]">{hint}</p> : null}
    </div>
  );
}

export function ReadinessCard({ enabled = true }: { enabled?: boolean }) {
  const [data, setData] = useState<Readiness | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void getReadiness()
      .then((result) => {
        if (!alive) return;
        if (result.ok) setData(result.data);
        else setError("Готовность временно недоступна");
      })
      .catch(() => {
        if (alive) setError("Готовность временно недоступна");
      });
    return () => {
      alive = false;
    };
  }, [enabled]);

  if (!enabled) return null;
  if (error) {
    return <section className="card p-5 text-sm text-[var(--muted)]">{error}</section>;
  }
  if (!data) {
    return <section className="card p-5 text-sm text-[var(--muted)]">Считаю готовность к зачёту…</section>;
  }

  return (
    <section className="card space-y-3 p-5" aria-label="Готовность к зачёту">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold">Готовность к зачёту</h2>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            {data.label} · тем в программе {data.topics}, начато {data.started}
          </p>
        </div>
        <p className="text-3xl font-extrabold tabular-nums text-[var(--primary)]">{data.index}<span className="text-base font-semibold text-[var(--muted)]">/100</span></p>
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        <Bar label="Покрытие тем" value={data.coverage} hint={data.weakest === "coverage" ? WEIGHT_HINT.coverage : null} />
        <Bar label="Точность" value={data.accuracy} hint={data.weakest === "accuracy" ? WEIGHT_HINT.accuracy : null} />
        <Bar label="Повторение" value={data.repetition} hint={data.weakest === "repetition" ? WEIGHT_HINT.repetition : null} />
      </div>

      {data.weakest ? (
        <p className="rounded-xl bg-[var(--status-warn-bg)] p-3 text-sm text-[var(--status-warn-fg)]">
          {WEIGHT_HINT[data.weakest]}
        </p>
      ) : null}
    </section>
  );
}
