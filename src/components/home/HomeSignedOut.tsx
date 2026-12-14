"use client";

/** Экран главной для незалогиненного посетителя. */
import Link from "next/link";
import { BookOpen } from "lucide-react";

export function HomeSignedOut() {
  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[var(--border)]/80 bg-white p-10 text-center shadow-sm dark:border-slate-700/60 dark:bg-slate-900">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-indigo-500 to-violet-500 text-white shadow-md">
        <BookOpen className="h-7 w-7" />
      </div>
      <h1 className="text-2xl font-extrabold tracking-tight text-[var(--text)] dark:text-slate-100">Медбиохим</h1>
      <p className="mt-2 text-sm text-[var(--muted)] dark:text-[var(--muted)]">
        Войдите, чтобы видеть расписание, задания и прогресс
      </p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <Link
          href="/login"
          className="rounded-xl bg-[var(--primary-solid)] px-5 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 dark:bg-indigo-500 dark:hover:bg-indigo-400"
        >
          Войти
        </Link>
        <Link
          href="/register"
          className="rounded-xl border border-[var(--primary)] bg-white px-5 py-2.5 text-sm font-semibold text-[var(--primary)] hover:bg-[var(--primary-soft)] dark:border-indigo-500/40 dark:bg-slate-800 dark:text-indigo-400 dark:hover:bg-slate-700"
        >
          Регистрация
        </Link>
      </div>
    </div>
  );
}
