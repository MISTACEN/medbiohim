"use client";

import type { ReactNode } from "react";

import { splitEffectTokens } from "@/lib/chemistry/effects";
import { EffectChip } from "./EffectChips";

/**
 * Текст с разметкой эффектов: `Акцептор {{eff:no2}} обедняет кольцо`.
 * Одна и та же запись работает в описании шага механизма, в разборе задачи и
 * в объяснении к тесту — поэтому формулировки не расходятся.
 *
 * `renderText` — для мест, где обычный текст уже идёт через свой рендер
 * (формулы и ```chem-схемы в `ChemRichText`): чип вставляется между его
 * фрагментами и не рвёт разметку вокруг.
 */
export function RichChemText({
  text,
  className,
  renderText,
}: {
  text: string;
  className?: string;
  renderText?: (chunk: string, key: number) => ReactNode;
}) {
  const chunks = splitEffectTokens(text);
  return (
    <span className={className}>
      {chunks.map((chunk, i) =>
        chunk.kind === "text" ? (
          renderText ? (
            renderText(chunk.value, i)
          ) : (
            <span key={i}>{chunk.value}</span>
          )
        ) : (
          <EffectChip key={i} effectKey={chunk.key} />
        ),
      )}
    </span>
  );
}
