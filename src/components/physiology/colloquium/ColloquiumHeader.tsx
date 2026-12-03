"use client";

import { BookOpen, CheckCircle2, CircleHelp, GraduationCap } from "lucide-react";

/** Шапка коллоквиума: контекст и счётчики материалов. */
export default function ColloquiumHeader({ questions, tasks, tests, quiz }: {
  questions: number;
  tasks: number;
  tests: number;
  quiz: number;
}) {
  const stats = [
    { icon: BookOpen, value: questions, label: "вопросов для отработки" },
    { icon: CheckCircle2, value: tasks, label: "ситуационных задач" },
    { icon: GraduationCap, value: tests, label: "тестов в банке" },
    { icon: CircleHelp, value: quiz, label: "вопросов мини-викторины" },
  ];
  return (
    <header className="card p-5 sm:p-7" aria-label="О коллоквиуме">
      <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-[var(--primary)]">
        <GraduationCap className="h-4 w-4" aria-hidden />Физиология · самоподготовка
      </div>
      <h1 className="mt-2 text-3xl font-black tracking-tight text-[var(--text)]">Коллоквиум</h1>
      <p className="mt-2 max-w-3xl text-sm leading-6 text-[var(--muted)]">
        Отработка вопросов по ключевым тезисам: ответьте своими словами или голосом, получите разбор
        «чего не хватило» и только потом сверьтесь с эталоном.
      </p>
      <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4">
            <stat.icon className="h-5 w-5 text-[var(--primary)]" aria-hidden />
            <div className="mt-2 text-2xl font-extrabold text-[var(--text)]">{stat.value}</div>
            <div className="text-xs leading-5 text-[var(--muted)]">{stat.label}</div>
          </div>
        ))}
      </div>
    </header>
  );
}
