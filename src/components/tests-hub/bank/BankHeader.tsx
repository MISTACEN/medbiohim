"use client";

import { FileDown } from "lucide-react";

import type { ApiTest } from "@/lib/api";
import type { BankContext } from "./model";

/**
 * Человекочитаемый источник банка. У химии их две — сборник тестов и архив
 * заданий кафедры; по source_key видно, к какой методичке относится банк.
 */
function sourceLabel(sourceKey: unknown): string | null {
  const key = String(sourceKey || "");
  if (key.startsWith("chem-archive:")) return "Методичка 2 · архив заданий кафедры";
  if (key.startsWith("local:t-orgchem") || key.startsWith("chem-part1") || key.startsWith("dvgmu")) {
    return "Методичка 1 · сборник тестов ДВГМУ";
  }
  return null;
}

type Props = {
  test: ApiTest;
  questionCount: number;
  context: BankContext;
  /** Скачать вариант в Word: задания без ответов + лист ответов. */
  onExport?: () => void;
  exporting?: boolean;
};

/** Шапка банка: название теста и контекст занятия из deep-ссылки. */
export function BankHeader({ test, questionCount, context, onExport, exporting }: Props) {
  const source = sourceLabel((test as { source_key?: unknown }).source_key);
  return (
    <section className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 via-white to-violet-50 p-6 shadow-sm">
      <div className="text-xs font-bold uppercase tracking-wider text-indigo-500">Банк вопросов</div>
      <h1 className="mt-2 text-2xl font-extrabold">{String(test.title || "Тест")}</h1>
      <p className="mt-2 text-sm text-[var(--muted)]">
        {questionCount} вопросов. Здесь можно изучить весь банк с ответами или выбрать режим прохождения.
      </p>
      {onExport && (
        <button
          type="button"
          onClick={onExport}
          disabled={exporting}
          data-testid="bank-export-word"
          className="mt-3 inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border)] bg-white px-3 text-xs font-semibold text-[var(--muted)] disabled:opacity-50"
        >
          <FileDown className="h-3.5 w-3.5" /> {exporting ? "Собираю…" : "Скачать Word (вариант + лист ответов)"}
        </button>
      )}
      {(context.subject || context.module || context.topic || source) && (
        <div className="mt-3 flex flex-wrap gap-2 text-xs">
          {context.subject && (
            <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-[var(--primary)] shadow-sm">{context.subject}</span>
          )}
          {context.module && context.module !== context.subject && (
            <span className="rounded-full bg-white px-2.5 py-1 text-[var(--muted)] shadow-sm">{context.module}</span>
          )}
          {context.topic && (
            <span className="rounded-full bg-white px-2.5 py-1 text-[var(--muted)] shadow-sm">{context.topic}</span>
          )}
          {source && (
            <span className="rounded-full bg-white px-2.5 py-1 font-semibold text-violet-700 shadow-sm">{source}</span>
          )}
        </div>
      )}
    </section>
  );
}
