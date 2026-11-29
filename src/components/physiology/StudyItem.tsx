"use client";

import { itemAnswer, itemText, type PhysiologyItem } from "@/lib/physiologyContent";

/**
 * Позиция для самоподготовки: контрольный вопрос, учебная или ситуационная
 * задача. Если в контенте есть разбор из методички, он спрятан за
 * раскрывающимся блоком — сначала пробуем ответить сами, потом сверяемся.
 */
export default function StudyItem({ item }: { item: PhysiologyItem }) {
  const text = itemText(item);
  const answer = itemAnswer(item);
  return (
    <div>
      <span>{text}</span>
      {answer && (
        <details className="mt-2 rounded-xl border border-slate-200 bg-white p-3">
          <summary className="cursor-pointer text-xs font-bold text-indigo-700">Показать разбор</summary>
          {answer.short && (
            <div className="mt-3 rounded-lg bg-[var(--status-ok-bg)]/60 p-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-[var(--status-ok-fg)]">Кратко</div>
              <p className="mt-1 text-sm leading-6 text-slate-800">{answer.short}</p>
            </div>
          )}
          {answer.answer && (
            <div className="mt-3">
              <div className="text-[11px] font-extrabold uppercase tracking-wide text-indigo-700">Разбор</div>
              <p className="mt-1 whitespace-pre-line text-sm leading-6 text-slate-800">{answer.answer}</p>
            </div>
          )}
        </details>
      )}
    </div>
  );
}
