"use client";

import { splitHighlightParts } from "@/lib/search-highlight";

/**
 * Текст с подсветкой совпадений поиска (У-813). Для готового HTML используется
 * `highlightInElement` из `@/lib/search-highlight`.
 */
export function HighlightedText({ text, query }: { text: string; query?: string }) {
  const value = String(text ?? "");
  const parts = splitHighlightParts(value, query || "");
  if (!query || !parts.some((part) => part.hit)) return <>{value}</>;
  return (
    <>
      {parts.map((part, index) =>
        part.hit ? (
          <mark
            key={index}
            data-search-highlight="true"
            className="rounded bg-[var(--status-warn-bg)] px-0.5 text-inherit"
          >
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}
