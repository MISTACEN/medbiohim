"use client";

/**
 * «Чек-лист перед зачётом» (У-755): что подтянуть перед ближайшей аттестацией.
 *
 * Пункты собирает сервер (GET /study-prep/checklist) по правилам, без ИИ:
 * темы ближайшей аттестации с готовностью ниже 70 %, пробный тест по предмету
 * и слабые темы вне события. Компонент только показывает список и даёт
 * отмечать сделанное; отметки живут до перезагрузки — чек-лист разовый, как
 * модалка подготовки (PrepChecklist.tsx).
 */
import { useEffect, useState } from "react";
import Link from "next/link";
import { CheckSquare, Loader2 } from "lucide-react";
import { api } from "@/lib/api";
import { describeApiError } from "@/lib/errors";
import { pluralRu } from "@/lib/plural";

/** Ручка чек-листа (чужой файл endpoints.ts не правим — путь один и тот же). */
export const EXAM_CHECKLIST_API = "/study-prep/checklist";

export type ExamChecklistWeakTopic = {
  topic_id: string;
  topic_name: string;
  subject_id: string | null;
  subject_name: string;
  subject_slug: string | null;
  percent: number;
};

export type ExamChecklistEventTopic = {
  topic_id: string | null;
  title: string;
  mastery_pct: number;
};

export type ExamChecklistEvent = {
  id: string;
  date: string;
  start_time: string | null;
  event_kind: string;
  kind_label: string;
  subject_id: string | null;
  subject_name: string;
  subject_slug: string | null;
  days_left: number;
  mastery_pct: number | null;
  topics: ExamChecklistEventTopic[];
};

export type ExamChecklistItem = {
  id: string;
  kind: "event_topic" | "event_test" | "weak_topic";
  text: string;
  priority: "high" | "normal";
  topic_id: string | null;
  subject_id: string | null;
  subject_name: string | null;
  href: string | null;
};

export type ExamChecklistData = {
  date: string;
  generated_by: "rules";
  weak_topics: ExamChecklistWeakTopic[];
  nearest_event: ExamChecklistEvent | null;
  items: ExamChecklistItem[];
  total: number;
};

/** «2026-12-22» → «22.12.2026». Неизвестный формат возвращаем как есть. */
export function formatDay(iso: string | null | undefined): string {
  const value = String(iso || "");
  return /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10).split("-").reverse().join(".") : value;
}

function daysPhrase(count: number): string {
  if (count <= 0) return "сегодня";
  if (count === 1) return "завтра";
  return `через ${count} ${pluralRu(count, ["день", "дня", "дней"])}`;
}

function eventLine(event: ExamChecklistEvent): string {
  const subject = event.subject_name ? ` по предмету «${event.subject_name}»` : "";
  const mastery = typeof event.mastery_pct === "number" ? ` · готовность ${event.mastery_pct}%` : "";
  return `Ближайшая аттестация: ${event.kind_label}${subject} — ${formatDay(event.date)} (${daysPhrase(event.days_left)})${mastery}`;
}

export function ExamChecklist({ enabled = true }: { enabled?: boolean }) {
  const [data, setData] = useState<ExamChecklistData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<string>>(new Set());
  const [reloadToken, setReloadToken] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    setLoading(true);
    void (async () => {
      const response = await api<ExamChecklistData>(EXAM_CHECKLIST_API);
      if (!alive) return;
      if (response.ok) {
        setData(response.data);
        setError(null);
      } else {
        setError(describeApiError(response.error));
      }
      setLoading(false);
    })();
    return () => {
      alive = false;
    };
  }, [enabled, reloadToken]);

  function toggle(id: string) {
    setDone((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  if (!enabled) return null;

  if (loading) {
    return (
      <section className="card p-4" aria-label="Чек-лист перед зачётом">
        <div className="h-5 w-48 animate-pulse rounded bg-[var(--border)]/40" aria-hidden />
        <div className="mt-3 space-y-2" aria-hidden>
          {[0, 1, 2].map((index) => (
            <div key={index} className="h-10 animate-pulse rounded-xl bg-[var(--border)]/30" />
          ))}
        </div>
      </section>
    );
  }

  if (!data) {
    return (
      <section className="card p-4" aria-label="Чек-лист перед зачётом">
        <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold">
          <CheckSquare className="h-4 w-4 text-[var(--primary)]" /> Чек-лист перед зачётом
        </h2>
        <p className="mt-2 text-xs text-[var(--status-critical-fg)]" role="alert">
          {error || "Чек-лист временно недоступен"}
        </p>
        <button
          type="button"
          onClick={() => setReloadToken((value) => value + 1)}
          className="mt-2 inline-flex min-h-[44px] items-center rounded-full bg-[var(--primary-soft)] px-3 text-xs font-semibold text-[var(--primary)]"
        >
          Повторить
        </button>
      </section>
    );
  }

  const event = data.nearest_event;
  const items = Array.isArray(data.items) ? data.items : [];
  const completed = items.filter((item) => done.has(item.id)).length;

  return (
    <section className="card p-4" aria-label="Чек-лист перед зачётом">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="inline-flex items-center gap-1.5 text-sm font-semibold">
            <CheckSquare className="h-4 w-4 text-[var(--primary)]" /> Чек-лист перед зачётом
          </h2>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {event ? eventLine(event) : "Аттестаций впереди нет — собрано по слабым темам."}
          </p>
        </div>
        {items.length ? (
          <span className="shrink-0 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--primary)]">
            {completed} из {items.length}
          </span>
        ) : null}
      </div>

      {event && event.topics.length ? (
        <p className="mt-1.5 text-xs text-[var(--muted)]">
          Тем в аттестации: {event.topics.length}
          {event.topics.filter((topic) => topic.mastery_pct < 70).length
            ? ` · ниже 70 %: ${event.topics.filter((topic) => topic.mastery_pct < 70).length}`
            : ""}
        </p>
      ) : null}

      {items.length ? (
        <ul className="mt-3 space-y-1.5">
          {items.map((item) => {
            const checked = done.has(item.id);
            return (
              <li key={item.id} className="flex items-start gap-1.5">
                <button
                  type="button"
                  onClick={() => toggle(item.id)}
                  aria-pressed={checked}
                  className={
                    "flex min-w-0 flex-1 items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " +
                    (checked
                      ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)] line-through"
                      : "border-[var(--border)] hover:border-[var(--primary)]/40")
                  }
                >
                  <span
                    aria-hidden
                    className={
                      "mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border text-[10px] " +
                      (checked
                        ? "border-transparent bg-[var(--status-ok-fg)] text-[var(--status-solid-ink)]"
                        : "border-[var(--border)]")
                    }
                  >
                    {checked ? "✓" : ""}
                  </span>
                  <span className="min-w-0">
                    <span className="block">{item.text}</span>
                    {item.priority === "high" && !checked ? (
                      <span className="mt-0.5 inline-block rounded-full bg-[var(--status-warn-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-warn-fg)]">
                        важно
                      </span>
                    ) : null}
                  </span>
                </button>
                {item.href ? (
                  <Link
                    href={item.href}
                    aria-label={`Открыть: ${item.text}`}
                    className="mt-1 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)]"
                  >
                    →
                  </Link>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-[var(--muted)]">
          Слабых тем и аттестаций впереди нет — чек-лист пуст.
        </p>
      )}

      {items.length ? (
        <p className="mt-3 text-xs text-[var(--muted)]">
          Готово: {completed} из {items.length}. Отметки не сохраняются — чек-лист разовый.
        </p>
      ) : null}
    </section>
  );
}
