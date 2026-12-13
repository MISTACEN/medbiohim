import Link from "next/link";
import { ArrowRight } from "lucide-react";

/**
 * Короткие переходы со страницы «Учёба»: прогресс и тест по своему конспекту.
 * Вынесено из page.tsx, чтобы страница держалась в бюджете 200 строк.
 */
export function StudyShortcuts() {
  return (
    <div className="mt-3 grid gap-3">
      <Link
        href="/progress"
        className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm transition hover:border-[var(--primary)]/50 sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="min-w-0">
          <span className="block font-bold">Прогресс по предметам и темам</span>
          <span className="mt-0.5 block text-sm text-[var(--muted)]">
            Точность тестов и тренажёра, посещаемость, темы к повторению — на отдельной странице
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--primary)]">
          Открыть прогресс <ArrowRight className="h-4 w-4" />
        </span>
      </Link>
      <Link
        href="/own-quiz"
        className="flex flex-col gap-2 rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 shadow-sm transition hover:border-[var(--primary)]/50 sm:flex-row sm:items-center sm:justify-between"
      >
        <span className="min-w-0">
          <span className="block font-bold">Тест по своему конспекту</span>
          <span className="mt-0.5 block text-sm text-[var(--muted)]">
            Вставьте текст или .txt/.md — вопросы с эталоном только по вашему материалу
          </span>
        </span>
        <span className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--primary)]">
          Открыть <ArrowRight className="h-4 w-4" />
        </span>
      </Link>
    </div>
  );
}
