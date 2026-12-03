"use client";

import { Fragment, type ReactNode } from "react";

/**
 * Эталонный ответ раздела — структурированный текст, а не простыня.
 *
 * Разметка минимальная и предсказуемая: `## Заголовок` — блок ответа,
 * `**текст**` — жирный акцент, строки `- ` и `1) ` — список. Всё остальное —
 * обычный абзац с сохранением переносов. Полноценный Markdown здесь не нужен:
 * ответы пишутся по одному шаблону, а лишний парсер только добавит сюрпризов.
 */

function inline(text: string, keyPrefix: string): ReactNode[] {
  const parts = text.split(/\*\*(.+?)\*\*/g);
  return parts.map((part, index) =>
    index % 2 === 1 ? <strong key={`${keyPrefix}-b${index}`} className="font-semibold text-[var(--text)]">{part}</strong> : <Fragment key={`${keyPrefix}-t${index}`}>{part}</Fragment>,
  );
}

type Block = { kind: "heading" | "paragraph" | "item"; text: string };

export function parseAnswer(raw: string): Block[] {
  const blocks: Block[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) {
      blocks.push({ kind: "paragraph", text: "" });
      continue;
    }
    const heading = /^#{2,3}\s+(.+)$/.exec(trimmed);
    if (heading) {
      blocks.push({ kind: "heading", text: heading[1] });
      continue;
    }
    if (/^(-|•|\d+\))\s+/.test(trimmed)) {
      blocks.push({ kind: "item", text: trimmed.replace(/^(-|•|\d+\))\s+/, "") });
      continue;
    }
    blocks.push({ kind: "paragraph", text: trimmed });
  }
  return blocks;
}

export default function AnswerBody({ text }: { text: string }) {
  const blocks = parseAnswer(text);
  return (
    <div className="mt-2 space-y-2 text-sm leading-6 text-[var(--text)]">
      {blocks.map((block, index) => {
        if (block.kind === "heading") {
          return (
            <h5 key={index} className="pt-1 text-xs font-extrabold uppercase tracking-wide text-[var(--primary)]">
              {block.text}
            </h5>
          );
        }
        if (block.kind === "item") {
          return (
            <div key={index} className="flex gap-2 pl-1">
              <span aria-hidden className="mt-[2px] text-[var(--muted)]">•</span>
              <p className="flex-1">{inline(block.text, `i${index}`)}</p>
            </div>
          );
        }
        if (!block.text) return <div key={index} className="h-1" />;
        return <p key={index}>{inline(block.text, `p${index}`)}</p>;
      })}
    </div>
  );
}
