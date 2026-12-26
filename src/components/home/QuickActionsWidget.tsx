"use client";

/** Плитка «Быстрые действия»: постоянные входы в основные пространства учёбы. */
import Link from "next/link";
import { BookOpen, CalendarCheck, ChevronRight, ClipboardCheck, Library, Wrench, Zap } from "lucide-react";

const QUICK_ACTIONS = [
  { href: "/study", label: "Учёба", hint: "План на сегодня и отработки", Icon: BookOpen },
  { href: "/tests", label: "Тесты", hint: "Доступные тесты и попытки", Icon: ClipboardCheck },
  { href: "/library", label: "Библиотека", hint: "Лекции и материалы", Icon: Library },
  { href: "/workshop", label: "Мастерская", hint: "Конструкторы и инструменты", Icon: Wrench },
  { href: "/today", label: "Сегодня", hint: "Только сегодняшние дела", Icon: CalendarCheck },
] as const;

export function QuickActionsWidget() {
  return (
    <section aria-labelledby="quick-actions-title" className="cl-card flex h-full flex-col p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
        <h3 id="quick-actions-title" className="section-title inline-flex items-center gap-2">
          <Zap className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" /> Быстрые действия
        </h3>
        <span className="text-xs text-[var(--muted)]">Плитку можно скрыть в «Настроить»</span>
      </div>
      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-5">
        {QUICK_ACTIONS.map(({ href, label, hint, Icon }) => (
          <li key={href} className="min-w-0">
            <Link
              href={href}
              className="cl-sunk flex min-h-[44px] items-center gap-3 p-3 transition-colors hover:border-[var(--primary-line)] hover:bg-[var(--primary-soft)]"
            >
              <Icon className="h-5 w-5 shrink-0 text-[var(--muted)]" aria-hidden="true" />
              <span className="min-w-0 flex-1">
                <span className="block break-words text-sm font-semibold text-[var(--text)]">{label}</span>
                <span className="block break-words text-xs leading-snug text-[var(--muted)]">{hint}</span>
              </span>
              <ChevronRight className="h-4 w-4 shrink-0 text-[var(--muted)]" aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
