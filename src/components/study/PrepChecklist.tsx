"use client";

/**
 * «Акценты ИИ» к подготовке к событию (КР / коллоквиум / зачёт / экзамен).
 *
 * Детерминированный план по дням живёт в PrepPlan.tsx и сохраняется в
 * study_plans; здесь — только подсказки поверх него. Тело (PrepChecklistBody)
 * встраивается в PrepPlan, а PrepChecklist остаётся модальной обёрткой для
 * старых вызовов.
 */
import { useEffect, useState } from "react";
import { Loader2, X, CheckSquare } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { aiChat } from "@/lib/features-api";
import { describeApiError } from "@/lib/errors";
import { EVENT_LABEL, type AgendaItem } from "@/lib/study/agenda";

export function PrepChecklistBody({ item }: { item: AgendaItem }) {
  const [items, setItems] = useState<string[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Set<number>>(new Set());

  const kindLabel = EVENT_LABEL[item.kind] || "занятие";
  const key = `${item.scheduleEntryId ?? ""}|${item.title}|${item.date ?? ""}`;

  useEffect(() => {
    let cancelled = false;
    setBusy(true);
    setError(null);
    setItems([]);
    setDone(new Set());
    void (async () => {
      const when = item.date ? item.date.split("-").reverse().join(".") : "дата неизвестна";
      // Темы события приходят из /academic/state (prep_topics по curriculum_items)
      // — это конкретика вместо общих советов.
      const topics = Array.isArray(item.prepTopics) ? item.prepTopics : [];
      const topicsText = topics.length
        ? "\n\nТемы, которые входят в это событие (готовиться по ним):\n" + topics.slice(0, 8).map((t) => `- ${t.title}${typeof t.mastery_pct === "number" ? ` (готовность ${t.mastery_pct}%)` : ""}`).join("\n")
        : "";
      const response = await aiChat(
        [
          {
            role: "user",
            content:
              `Составь короткий список акцентов подготовки к событию «${item.title}» (${kindLabel}, ${when}). `
              + "5–7 пунктов: какие темы/лекции разобрать, какие тесты и карточки прогнать на сайте, что повторить в первую очередь. "
              + "Опирайся только на темы события и учебный контекст ниже — не придумывай темы и даты. "
              + "Не советуй сторонние сервисы (Anki, Quizlet и т. п.) — только инструменты этого сайта. "
              + "Не пиши про «что взять с собой» и «посетить/присутствовать». "
              + "Формат: нумерованный список, без вступлений." + topicsText,
          },
        ],
        "auto",
        { contextScope: "study" },
      );
      if (cancelled) return;
      if (!response.ok) {
        setError(describeApiError(response.error));
        setBusy(false);
        return;
      }
      const parsed = response.data.message.content
        .split("\n")
        .map((line) => line.replace(/^\s*(?:\d+[.)]|[-•*])\s*/, "").trim())
        .filter((line) => line.length > 3)
        .slice(0, 8);
      setItems(parsed);
      setBusy(false);
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  function toggle(index: number) {
    setDone((current) => {
      const next = new Set(current);
      if (next.has(index)) next.delete(index);
      else next.add(index);
      return next;
    });
  }

  if (busy) {
    return (
      <p className="mt-3 inline-flex items-center gap-2 text-sm text-[var(--muted)]">
        <Loader2 className="h-4 w-4 animate-spin" /> ИИ собирает акценты по вашему плану…
      </p>
    );
  }
  if (error) {
    return <p className="mt-3 text-sm text-[var(--status-critical-fg)]">{error}</p>;
  }
  return (
    <>
      <ul className="mt-3 space-y-1.5">
        {items.map((line, index) => (
          <li key={index}>
            <button
              type="button"
              onClick={() => toggle(index)}
              className={
                "flex w-full items-start gap-2 rounded-xl border px-3 py-2 text-left text-sm transition " +
                (done.has(index)
                  ? "border-transparent bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)] line-through"
                  : "border-[var(--border)] hover:border-[var(--primary)]/40")
              }
            >
              <span className={"mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border " + (done.has(index) ? "border-transparent bg-[var(--status-ok-fg)] text-[var(--status-solid-ink)]" : "border-[var(--border)]")}>
                {done.has(index) ? "✓" : ""}
              </span>
              <span>{line}</span>
            </button>
          </li>
        ))}
      </ul>
      {items.length ? (
        <p className="mt-2 text-xs text-[var(--muted)]">
          Подсказки ИИ к плану выше: отметки по шагам сохраняются в самом плане.
        </p>
      ) : null}
    </>
  );
}

export function PrepChecklist({ item, onClose }: { item: AgendaItem; onClose: () => void }) {
  return (
    <Modal
      open
      onClose={onClose}
      labelledBy="prep-checklist-title"
      sheet
      size="none"
      card={false}
      className="max-h-[85dvh] max-w-lg overflow-y-auto rounded-t-2xl bg-[var(--card)] p-5 shadow-2xl sm:rounded-2xl"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="prep-checklist-title" className="flex items-center gap-2 text-lg font-bold">
            <CheckSquare className="h-5 w-5 text-[var(--primary)]" /> Подготовка
          </h2>
          <p className="mt-1 text-sm text-[var(--muted)]">{item.title}{item.date ? ` · ${item.date.split("-").reverse().join(".")}` : ""}</p>
        </div>
        <button type="button" onClick={onClose} className="rounded-xl p-1 hover:bg-slate-100" aria-label="Закрыть">
          <X className="h-5 w-5" />
        </button>
      </div>
      <PrepChecklistBody item={item} />
    </Modal>
  );
}
