"use client";

/**
 * Шапка предмета: возврат к каталогу, название и нагрузка, зачётка и
 * единственный ряд вкладок разделов.
 *
 * B-157: раньше под рядом разделов шла вторая строка «режимов» — вместе с
 * вкладками внутри панелей это давало четыре уровня подряд до первого
 * действия. Режимы переехали внутрь панели (SubjectModeNav), у шапки остался
 * один ряд вкладок.
 */
import Link from "next/link";
import { ChevronLeft } from "lucide-react";

import { semester } from "@/components/subjects/tabs-config";
import { SubjectTabs } from "@/components/subjects/SubjectTabs";
import type { SubjectController } from "@/components/subjects/useSubjectPage";

export function SubjectHeader({ page }: { page: SubjectController }) {
  const { subject, course, sem, gradebook, nav, group, openGroup } = page;

  // Ф9-04: счётчики банка приходят в самом ответе предмета (`outline`) — так
  // страница не тратит лишний запрос из своего бюджета.
  const outline = (subject as { outline?: { total: number; solved: number } | null } | null)?.outline ?? null;

  return (
    <>
      <Link href="/subjects" className="inline-flex min-h-11 items-center gap-1 text-sm text-[var(--on-primary-soft)] hover:underline">
        <ChevronLeft className="h-4 w-4" />К предметам
      </Link>

      <header
        className="rounded-2xl border border-[var(--border)] p-6 shadow-sm"
        style={{ backgroundImage: "linear-gradient(135deg, var(--hero-from), var(--hero-to))" }}
      >
        <p className="text-xs font-bold uppercase tracking-wider text-[var(--on-primary-soft)]">Предмет · Курс · Семестр</p>
        <h1 className="mt-1 text-2xl font-extrabold sm:text-3xl">{subject?.name}</h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          {course} курс · {semester(sem)} · {sem}
          {subject?.control_type
            ? " · " +
              (subject.control_type === "exam" ? "Экзамен" : subject.control_type === "credit" ? "Зачёт" : subject.control_type)
            : ""}
        </p>
      </header>

      <section className="card p-4">
        <div className="flex flex-wrap gap-2 text-sm">
          <b>Учебная нагрузка:</b>
          {subject?.total_hours != null && <span>{subject.total_hours} ч</span>}
          {subject?.credits != null && <span>· {subject.credits} з.е.</span>}
          {outline && outline.total > 0 && (
            <span className="text-[var(--muted)]">
              · {outline.total} заданий{outline.solved > 0 ? ` · решено ${outline.solved}` : ""}
            </span>
          )}
        </div>
        {gradebook.length > 0 && (
          <div className="mt-2 text-sm text-[var(--muted)]">
            <b>Для зачётки:</b>{" "}
            {gradebook.map((g: any, i: number) => (
              <span key={i}>
                {i ? " · " : ""}
                {g.display_name}
                {g.hours != null ? " (" + g.hours + (g.credits != null ? "/" + g.credits : " ч") + ")" : ""}
              </span>
            ))}
          </div>
        )}
      </section>

      <SubjectTabs nav={nav} active={group} onSelect={openGroup} />
    </>
  );
}
