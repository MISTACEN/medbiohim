"use client";

import { BookOpen } from "lucide-react";

import type { TutorSourceChip } from "./knowledge";

/**
 * `KnowledgeCitation` сейчас отдаёт тип материала (`label`), а не название
 * раздела. Как только индекс начнёт отдавать `section`, чип покажет его —
 * без правок в этом компоненте.
 */
type Chip = TutorSourceChip & { section?: string };

/** Раздел источника, иначе — тип материала. */
function metaFor(source: Chip): string {
  return (source.section || source.label || "").trim();
}

/**
 * Чипы «Источники» под ответом: материалы сайта, по которым тьютор отвечал
 * (лекция, эталон коллоквиума, методичка). Клик открывает исходный материал
 * в новой вкладке — студент проверит формулировку сам.
 */
export function TutorSources({
  sources,
  className = "",
}: {
  sources?: Chip[];
  className?: string;
}) {
  const list = Array.isArray(sources) ? sources.filter((source) => source?.url && source.title) : [];
  if (!list.length) return null;

  return (
    <div className={"mt-2 border-t border-dashed border-[var(--border)] pt-2 " + className}>
      <p className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--muted)]">
        <BookOpen className="h-3 w-3" /> Источники
      </p>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {list.map((source) => (
          <a
            key={source.url}
            href={source.url}
            target="_blank"
            rel="noopener noreferrer"
            title={metaFor(source) ? `${metaFor(source)}: ${source.title}` : source.title}
            className="inline-flex max-w-full items-center gap-1 rounded-full border border-[var(--border)] bg-[var(--card)] px-2.5 py-1 text-[11px] font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]/60 hover:bg-[var(--primary-soft)]"
          >
            <BookOpen className="h-3 w-3 shrink-0" />
            <span className="truncate">{source.title}</span>
            {metaFor(source) && <span className="shrink-0 opacity-60">· {metaFor(source)}</span>}
          </a>
        ))}
      </div>
    </div>
  );
}
