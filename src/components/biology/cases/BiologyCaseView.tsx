"use client";

import Link from "next/link";
import { useState } from "react";

import type { BiologyCaseItem } from "@/lib/biology/cases";

/**
 * Экран одной ситуационной задачи: анамнез, анализы, вопросы и раскрываемый
 * эталонный разбор.
 *
 * Кнопка «Показать решение» живёт в ряду `data-cta-bar="sticky"` с классом
 * `.cta-above-nav` из globals.css: на телефоне (390×844) ряд липнет к низу
 * ВЫШЕ фиксированного нижнего меню (bottom: var(--bottom-nav-safe)) и не уезжает
 * под навигацию AppShell. На десктопе это обычный поток под вопросами.
 *
 * Длинные слова (латинские названия паразитов) переносятся (`break-words`),
 * контейнеры держат `min-w-0`/`max-w-full`, поэтому горизонтальной прокрутки нет.
 */
export function BiologyCaseView({ item }: { item: BiologyCaseItem }) {
  const [showSolution, setShowSolution] = useState(false);
  // Прочерк «-» в источнике значит «анализов в условии нет»; проверяем на
  // месте, чтобы не тянуть модуль данных в клиентский бандл.
  const analysesPresent = Boolean(item.analyses) && item.analyses !== "-";

  return (
    <article
      className="mx-auto w-full max-w-3xl min-w-0 space-y-4"
      data-case-page
      data-case-slug={item.slug}
    >
      <div>
        <Link href="/biology/cases" className="inline-flex min-h-11 items-center text-sm text-indigo-600 hover:underline">
          ← Все ситуационные задачи
        </Link>
      </div>

      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          Биология · Ситуационные задачи
        </p>
        <h1 className="page-title break-words">{item.title}</h1>
      </header>

      <section className="card min-w-0 space-y-2 p-4 sm:p-5" data-case-section="anamnesis">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Анамнез</h2>
        <p className="break-words whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
          {item.anamnesis}
        </p>
      </section>

      <section className="card min-w-0 space-y-2 p-4 sm:p-5" data-case-section="analyses">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Анализы</h2>
        {analysesPresent ? (
          <p className="break-words whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
            {item.analyses}
          </p>
        ) : (
          <p className="text-sm text-[var(--muted)]">Дополнительные анализы не указаны.</p>
        )}
      </section>

      <section className="card min-w-0 space-y-3 p-4 sm:p-5" data-case-section="questions">
        <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--muted)]">Вопросы</h2>
        <ol className="list-decimal space-y-2 pl-5">
          {item.questions.map((question, index) => (
            <li key={index} className="break-words text-[15px] leading-relaxed text-[var(--text)]">
              {question}
            </li>
          ))}
        </ol>
      </section>

      <div className="cta-above-nav flex flex-wrap items-center gap-2" data-cta-bar="sticky">
        <button
          type="button"
          onClick={() => setShowSolution((value) => !value)}
          aria-expanded={showSolution}
          aria-controls="case-solution"
          className="btn-primary inline-flex min-h-11 w-full items-center justify-center text-sm sm:w-auto"
        >
          {showSolution ? "Скрыть решение" : "Показать решение"}
        </button>
      </div>

      {showSolution && (
        <section
          id="case-solution"
          className="card min-w-0 space-y-2 border-[var(--primary)]/30 bg-[var(--primary-soft)]/40 p-4 sm:p-5"
          data-case-section="solution"
        >
          <h2 className="text-sm font-bold uppercase tracking-wide text-[var(--primary)]">Решение</h2>
          <div className="space-y-2">
            {item.solutionParagraphs.map((paragraph, index) => (
              <p key={index} className="break-words whitespace-pre-line text-[15px] leading-relaxed text-[var(--text)]">
                {paragraph}
              </p>
            ))}
          </div>
        </section>
      )}
    </article>
  );
}