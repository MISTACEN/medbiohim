"use client";

/**
 * Три состояния главной (Том V): «первый вход» и «пустая неделя» вместо
 * одинаковой стены виджетов для всех. Обычное состояние баннер не рисует.
 *
 * Сигналы берутся из уже загруженных данных главной — новых запросов нет:
 * первый вход = нет активности и нет предметов; пустая неделя = активность есть,
 * но занятий в расписании нет.
 */
import Link from "next/link";
import { CalendarOff, Rocket } from "lucide-react";

export function HomeStateBanner({ firstVisit, emptyWeek }: { firstVisit: boolean; emptyWeek: boolean }) {
  if (!firstVisit && !emptyWeek) return null;

  if (firstVisit) {
    return (
      <section
        data-testid="home-first-visit"
        className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
      >
        <h2 className="section-title flex items-center gap-2">
          <Rocket className="h-5 w-5 text-[var(--primary)]" aria-hidden /> С чего начать
        </h2>
        <p className="section-hint mt-1">Три шага, и главная станет вашей: в ней появятся ваши предметы, слабые темы и ближайшие пары.</p>
        <ol className="mt-3 grid gap-2 sm:grid-cols-3">
          {[
            { href: "/subjects", title: "1. Выберите предмет", hint: "18 предметов кафедры" },
            { href: "/tests?view=questions", title: "2. Пройдите тренировку", hint: "10 вопросов по теме" },
            { href: "/tests", title: "3. Пройдите тест", hint: "с таймером и разбором" },
          ].map((step) => (
            <li key={step.href}>
              <Link
                href={step.href}
                className="flex min-h-[44px] flex-col justify-center rounded-xl border border-[var(--border)] bg-[var(--background)] px-3 py-2 transition hover:border-[var(--primary)]"
              >
                <span className="text-sm font-semibold text-[var(--text)]">{step.title}</span>
                <span className="mt-0.5 text-xs text-[var(--muted)]">{step.hint}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section
      data-testid="home-empty-week"
      className="rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4"
    >
      <h2 className="section-title flex items-center gap-2">
        <CalendarOff className="h-5 w-5 text-[var(--status-warn-fg)]" aria-hidden /> На этой неделе пар нет
      </h2>
      <p className="section-hint mt-1">Свободная неделя — лучшее время закрыть слабые темы, а не начинать новое.</p>
      <div className="mt-3 flex flex-wrap gap-2">
        <Link
          href="/tests?view=questions"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--primary)]"
        >
          Повторить слабые темы
        </Link>
        <Link
          href="/tests"
          className="inline-flex min-h-[44px] items-center rounded-xl border border-[var(--border)] px-3 text-sm font-semibold text-[var(--text)] transition hover:border-[var(--primary)]"
        >
          Открыть тесты
        </Link>
      </div>
    </section>
  );
}
