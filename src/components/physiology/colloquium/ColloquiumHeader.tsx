"use client";

import { GraduationCap } from "lucide-react";

/**
 * Шапка коллоквиума. Счётчики приходят из данных предмета, а не из констант:
 * у другого коллоквиума будут свои числа.
 *
 * Одна строка «Вопросов · Задач · Тестов» читается быстрее сетки карточек, а
 * подпись под ней отделяет вопросы коллоквиума от вопросов к экзамену: студенты
 * путают эти два списка, потому что выглядят они одинаково.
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
  const legend = [
    { label: "Вопросов", value: questions },
    { label: "Задач", value: tasks },
    { label: "Тестов", value: tests },
    ...(mixQuestions > 0 ? [{ label: "Вопросов в миксе", value: mixQuestions }] : []),
  ];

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
      <p
        role="group"
        aria-label="Состав раздела"
        className="mt-4 flex flex-wrap items-baseline gap-x-2 gap-y-1 text-sm font-bold text-[var(--text)]"
      >
        {legend.map((item, index) => (
          <span key={item.label} className="flex items-baseline gap-2">
            {index > 0 && (
              <span aria-hidden className="text-[var(--muted)]">
                ·
              </span>
            )}
            <span>
              {item.label} <span className="tabular-nums">{item.value}</span>
            </span>
          </span>
        ))}
      </p>
      <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
        Это вопросы коллоквиума, не экзамена: вопросы к экзамену — в разделе «Экзамен».
      </p>
    </header>
  );
}
