"use client";

/**
 * «Справочник» в карточке задания (Ф9-17).
 *
 * Термины подтягиваются из `reference_entries` (определения — дословные
 * фрагменты лекций кафедры). Если в условии есть термин из справочника, он
 * раскрывается сразу: студент не ищет вручную. Панель разворачивается под
 * заданием, поэтому решение остаётся видимым.
 */
import { useMemo, useState } from "react";
import { BookOpen } from "lucide-react";
import { listReferences, type ReferenceEntry } from "@/lib/api/references";
import { normalize } from "@/lib/calc-match";

/** Термины, которые реально встречаются в условии — от длинных к коротким. */
function matchedTerms(text: string, entries: ReferenceEntry[]): string[] {
  const hay = normalize(text);
  return entries
    .filter((entry) => entry.term && entry.term.length >= 4 && hay.includes(normalize(entry.term)))
    .map((entry) => entry.id);
}

export default function QuestionReference({ text }: { text: string }) {
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<ReferenceEntry[] | null>(null);
  const [query, setQuery] = useState("");
  const [active, setActive] = useState<string>("");

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next) return;
    if (items) return;
    const response: any = await listReferences();
    const list = (response?.data?.items || []) as ReferenceEntry[];
    setItems(list);
    const hits = matchedTerms(text, list);
    if (hits.length) setActive(hits[0]);
  }

  const visible = useMemo(() => {
    const list = items || [];
    const needle = normalize(query);
    if (!needle) return list.slice(0, 20);
    return list.filter((entry) => normalize(`${entry.term} ${entry.definition}`).includes(needle)).slice(0, 20);
  }, [items, query]);

  const current = (items || []).find((entry) => entry.id === active) || null;

  return (
    <>
      <button
        type="button"
        onClick={() => void toggle()}
        className="mt-3 ml-1.5 inline-flex items-center gap-1.5 rounded-xl border border-[var(--border)] px-3 py-1.5 text-xs font-bold text-[var(--muted)] hover:border-[var(--primary)] hover:bg-[var(--primary-soft)]"
        data-testid="question-reference"
      >
        <BookOpen className="h-3.5 w-3.5" />
        {open ? "Скрыть справочник" : "Справочник"}
      </button>

      {open && (
        <div className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--background)] p-3" data-testid="question-reference-panel">
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Найти термин…"
            className="min-h-[40px] w-full rounded-xl border border-[var(--border)] bg-white px-3 text-sm"
          />
          <div className="mt-2 flex flex-wrap gap-1.5" data-testid="question-reference-terms">
            {visible.map((entry) => (
              <button
                key={entry.id}
                type="button"
                onClick={() => setActive(entry.id)}
                className={
                  "rounded-full px-2.5 py-1 text-xs font-semibold " +
                  (entry.id === active ? "bg-slate-900 text-white" : "bg-white text-[var(--muted)] border border-[var(--border)]")
                }
              >
                {entry.term}
              </button>
            ))}
            {!visible.length && <p className="text-xs text-[var(--muted)]">Ничего не нашлось — попробуйте другое слово.</p>}
          </div>
          {current && (
            <div className="mt-2 rounded-xl bg-white p-3" data-testid="question-reference-entry">
              <p className="text-sm font-bold">{current.term}</p>
              <p className="mt-1 text-sm leading-6 text-[var(--muted)]">{current.definition}</p>
              {current.source_title && (
                <p className="mt-2 text-[11px] text-[var(--muted)]">
                  Источник: {current.source_title}
                  {current.section ? ` · ${current.section}` : ""}
                </p>
              )}
            </div>
          )}
        </div>
      )}
    </>
  );
}
