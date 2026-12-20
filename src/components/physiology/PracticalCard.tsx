"use client";

import PracticeBodyBlock from "./PracticeBodyBlock";
import type { PhysiologyPractical } from "@/lib/physiologyContent";

/**
 * Карточка практической работы: протокол и вывод из методички плюс ход работы.
 * Используется и на странице занятия, и на итоговом занятии — поэтому вынесена
 * из PhysiologyPractice, чтобы тот не разрастался.
 */
export default function PracticalCard({
  work,
  level = "h4",
}: {
  work: PhysiologyPractical;
  level?: "h3" | "h4";
}) {
  const Heading = level;
  return (
    <article className="rounded-xl border bg-white p-4">
      <Heading className="text-sm font-bold text-[var(--text)]">
        Работа {work.number}. {work.title}
      </Heading>
      {work.protocol && (
        <details className="mt-2 rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] p-3">
          <summary className="cursor-pointer text-xs font-bold text-[var(--primary)]">Протокол и вывод</summary>
          {work.short && (
            <p className="mt-2 text-xs font-semibold text-[var(--status-ok-fg)]">{work.short}</p>
          )}
          <p className="mt-1 text-sm leading-6 text-[var(--text)]">{work.protocol}</p>
        </details>
      )}
      <div className="mt-2 space-y-2 text-sm leading-6 text-[var(--text)]">
        {work.body.map((paragraph, position) => (
          <PracticeBodyBlock key={position} text={paragraph} />
        ))}
      </div>
    </article>
  );
}
