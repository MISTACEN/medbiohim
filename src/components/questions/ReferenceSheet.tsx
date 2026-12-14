"use client";

/**
 * Справочник рядом с заданием (механика №8 из матрицы «Решу ЕГЭ»).
 *
 * Идея с референсов: не уводить студента со страницы задания за формулой или
 * определением. Поэтому справочник раскрывается в потоке карточки, а не модалкой:
 * модалка перекрыла бы варианты ответа и текст вопроса.
 *
 * Запрос ленивый — один на открытие, с поиском по уже полученному списку.
 * В загрузку страницы ничего не добавляется (у страницы свой бюджет запросов).
 */
import { useState } from "react";
import { BookMarked, ChevronDown, Loader2, Search } from "lucide-react";

import { api } from "@/lib/api";
import { endpoints } from "@/lib/endpoints";

type Entry = {
  id: string;
  term: string;
  definition: string;
  section?: string | null;
  source_title?: string | null;
};

function norm(value: string): string {
  return value.toLowerCase().replace(/ё/g, "е");
}

export function ReferenceSheet({ subjectId }: { subjectId?: string }) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<"idle" | "loading" | "ready" | "empty">("idle");
  const [entries, setEntries] = useState<Entry[]>([]);
  const [query, setQuery] = useState("");
  const [expanded, setExpanded] = useState<string | null>(null);

  async function load() {
    setState("loading");
    try {
      const result: any = await api(endpoints.features.references(subjectId ? `subject_id=${subjectId}&limit=200` : "limit=200"));
      const items = (result?.ok ? result.data?.items ?? [] : []) as Entry[];
      setEntries(items);
      setState(items.length ? "ready" : "empty");
    } catch {
      setEntries([]);
      setState("empty");
    }
  }

  const shown = query.trim()
    ? entries.filter((entry) => norm(`${entry.term} ${entry.definition}`).includes(norm(query.trim())))
    : entries;

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setOpen(true);
          if (state === "idle") void load();
        }}
        data-testid="reference-open"
        className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-xs font-semibold text-[var(--foreground)]"
      >
        <BookMarked className="h-3.5 w-3.5" aria-hidden /> Справочник
      </button>
    );
  }

  return (
    <section
      data-testid="reference-sheet"
      className="mt-3 space-y-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-3"
      aria-label="Справочник терминов"
    >
      <header className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--muted)]">
          <BookMarked className="h-3.5 w-3.5" aria-hidden /> Справочник
        </span>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className="min-h-[44px] px-2 text-xs font-semibold text-[var(--muted)]"
        >
          Свернуть
        </button>
      </header>

      {state === "loading" ? (
        <p className="flex items-center gap-2 py-2 text-sm text-[var(--muted)]">
          <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Загружаю термины…
        </p>
      ) : state === "empty" ? (
        <p className="py-2 text-sm text-[var(--muted)]">
          По этому предмету справочник пока пуст — определения появятся после разбора лекций.
        </p>
      ) : (
        <>
          <label className="flex items-center gap-2 rounded-xl border border-[var(--border)] px-2">
            <Search className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Найти термин или формулу…"
              className="min-h-[44px] w-full bg-transparent text-sm outline-none"
            />
          </label>
          <ul className="max-h-[45vh] space-y-1 overflow-y-auto">
            {shown.map((entry) => {
              const isOpen = expanded === entry.id;
              return (
                <li key={entry.id} className="rounded-xl border border-[var(--border)]">
                  <button
                    type="button"
                    onClick={() => setExpanded(isOpen ? null : entry.id)}
                    aria-expanded={isOpen}
                    className="flex min-h-[44px] w-full items-center gap-2 px-2 text-left text-sm font-semibold text-[var(--foreground)]"
                  >
                    <span className="min-w-0 flex-1 truncate">{entry.term}</span>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--muted)] transition-transform ${isOpen ? "rotate-180" : ""}`}
                      aria-hidden
                    />
                  </button>
                  {isOpen ? (
                    <div className="space-y-1 border-t border-[var(--border)] px-2 py-2 text-sm leading-relaxed text-[var(--foreground)]">
                      <p className="whitespace-pre-line">{entry.definition}</p>
                      {entry.source_title ? (
                        <p className="text-[11px] text-[var(--muted)]">Источник: {entry.source_title}</p>
                      ) : null}
                    </div>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {!shown.length ? <p className="pb-1 text-xs text-[var(--muted)]">Ничего не нашлось — попробуйте другое слово.</p> : null}
        </>
      )}
    </section>
  );
}
