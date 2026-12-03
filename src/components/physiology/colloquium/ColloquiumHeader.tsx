"use client";

import { BookOpen, CheckCircle2, GraduationCap, ListChecks } from "lucide-react";

/**
 * Шапка коллоквиума. Счётчики приходят из данных предмета, а не из констант:
 * у другого коллоквиума будут свои числа.
 */
export default function ColloquiumHeader({
  subjectLabel,
  title,
  description,
  questions,
  tasks,
  tests,
  mixQuestions,
}: {
  subjectLabel: string;
  title: string;
  description: string;
  questions: number;
  tasks: number;
  tests: number;
  mixQuestions: number;
}) {
  const stats = [
    { icon: BookOpen, value: questions, label: "вопросов для отработки" },
    { icon: ListChecks, value: tasks, label: "ситуационных задач" },
    { icon: GraduationCap, value: tests, label: "тестов банка по темам" },
    { icon: CheckCircle2, value: mixQuestions, label: "вопросов в миксе" },
  ].filter((stat) => stat.value > 0);

  return (
    <header className="card p-5 sm:p-7" aria-label="О коллоквиуме">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
        <GraduationCap className="h-4 w-4" aria-hidden />
        {subjectLabel} · самоподготовка
      </div>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[var(--text)]">{title}</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">
        {description ||
          "Отработка вопросов по ключевым тезисам: ответьте своими словами или голосом, получите разбор «чего не хватило» и только потом сверьтесь с эталоном."}
      </p>
      {stats.length > 0 && (
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
              <stat.icon className="h-5 w-5 text-[var(--primary)]" aria-hidden />
              <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{stat.value}</div>
              <div className="text-xs leading-5 text-[var(--muted)]">{stat.label}</div>
            </div>
          ))}
        </div>
      )}
    </header>
  );
}
