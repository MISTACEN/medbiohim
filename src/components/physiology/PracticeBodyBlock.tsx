"use client";

import Image from "next/image";
import type { ReactNode } from "react";

const FIGURE_PATTERN = /!\[([^\]]*)\]\(([^)]+)\)/;

/**
 * Абзац практикума. Схемы в методичках — картинки, в тексте они хранятся
 * разметкой ![…] (/content/physiology/images/…), потому что набрать их строкой нельзя.
 */
export default function PracticeBodyBlock({ text }: { text: string }) {
  const only = text.trim().match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
  if (only) {
    return (
      <figure className="overflow-hidden rounded-xl border bg-white">
        <Image
          src={only[2]}
          alt={only[1] || "Схема из методички"}
          width={0}
          height={0}
          sizes="(max-width: 768px) 100vw, 720px"
          className="h-auto w-full"
        />
      </figure>
    );
  }
  if (!FIGURE_PATTERN.test(text)) return <p>{text}</p>;
  const parts = text.split(/!\[([^\]]*)\]\(([^)]+)\)/);
  const nodes: ReactNode[] = [];
  for (let index = 0; index < parts.length; index += 3) {
    if (parts[index]) nodes.push(<span key={`text-${index}`}>{parts[index]}</span>);
    if (parts[index + 2]) {
      nodes.push(
        <Image
          key={`image-${index}`}
          src={parts[index + 2]}
          alt={parts[index + 1] || "Схема из методички"}
          width={0}
          height={0}
          sizes="(max-width: 768px) 100vw, 720px"
          className="my-2 h-auto w-full rounded-xl border bg-white"
        />,
      );
    }
  }
  return <p>{nodes}</p>;
}
