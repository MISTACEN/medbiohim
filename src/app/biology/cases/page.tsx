import type { Metadata } from "next";

import { BiologyCasesList } from "@/components/biology/cases/BiologyCasesList";
import { biologyCases, biologyCasesCount } from "@/lib/biology/cases";

export const metadata: Metadata = {
  title: "Ситуационные задачи по биологии",
  description: `${biologyCasesCount} ситуационных задач по биологии и паразитологии с анамнезом, анализами, вопросами и эталонным разбором.`,
};

/** Список ситуационных задач; данные читаются статически на сервере. */
export default function BiologyCasesPage() {
  return (
    <div className="mx-auto w-full max-w-3xl min-w-0 space-y-4">
      <header className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          Биология · Паразитология
        </p>
        <h1 className="page-title">Ситуационные задачи</h1>
        <p className="page-subtitle">
          {biologyCasesCount} задач с анамнезом, анализами и вопросами. Сформулируйте ответ сами,
          затем откройте эталонный разбор и сверьтесь.
        </p>
      </header>

      <BiologyCasesList cases={biologyCases} />
    </div>
  );
}