"use client";

/**
 * Текст вопроса с подсказками по латинским терминам (У-786).
 * Термин из словаря подчёркивается пунктиром, при наведении — значение
 * («лат. hepar, hepatis — печень»). Текст без терминов выводится как есть.
 */
import { Fragment } from "react";
import { findLatinTerms, latinHintText } from "@/lib/latin";

export function LatinText({ text, className }: { text: string; className?: string }) {
  const source = String(text || "");
  const matches = findLatinTerms(source);
  if (!matches.length) return <span className={className}>{source}</span>;
  const parts: React.ReactNode[] = [];
  let cursor = 0;
  matches.forEach((match, index) => {
    if (match.start > cursor) parts.push(<Fragment key={"t-" + index}>{source.slice(cursor, match.start)}</Fragment>);
    parts.push(
      <span
        key={"l-" + index}
        data-latin-hint={match.entry.latin}
        title={latinHintText(match.entry)}
        className="cursor-help underline decoration-dotted underline-offset-2"
      >
        {match.form}
      </span>,
    );
    cursor = match.end;
  });
  if (cursor < source.length) parts.push(<Fragment key="tail">{source.slice(cursor)}</Fragment>);
  return <span className={className}>{parts}</span>;
}
