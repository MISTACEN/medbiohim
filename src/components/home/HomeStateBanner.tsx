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
import { ArrowRight, CalendarOff, Rocket } from "lucide-react";

const STEP_CLASS =
  "cl-sunk flex min-h-[44px] flex-col justify-center gap-1 px-4 py-3 transition-colors hover:border-[var(--primary-line)] hover:bg-[var(--primary-soft)]";

export function HomeStateBanner({ firstVisit, emptyWeek }: { firstVisit: boolean; emptyWeek: boolean }) {
  if (!firstVisit && !emptyWeek) return null;

  if (firstVisit) {
    return (
      <section data-testid="home-first-visit" className="cl-card p-5">
        <h2 className="section-title flex items-center gap-2">
          <Rocket className="h-5 w-5 text-[var(--muted)]" aria-hidden="true" /> С чего начать
        </h2>
        <p className="section-hint mt-1">Три шага, и главная станет вашей: в ней появятся ваши предметы, слабые темы и ближайшие пары.</p>
        <ol className="mt-4 grid gap-3 sm:grid-cols-3">
          {[
            { href: "/subjects", title: "1. Выберите предмет", hint: "18 предметов кафедры" },
            { href: "/tests?view=questions", title: "2. Пройдите тренировку", hint: "10 вопросов по теме" },
            { href: "/tests", title: "3. Пройдите тест", hint: "с таймером и разбором" },
          ].map((step) => (
            <li key={step.href} className="min-w-0">
              <Link href={step.href} className={STEP_CLASS}>
                <span className="text-sm font-semibold text-[var(--text)]">{step.title}</span>
                <span className="text-xs leading-snug text-[var(--muted)]">{step.hint}</span>
              </Link>
            </li>
          ))}
        </ol>
      </section>
    );
  }

  return (
    <section data-testid="home-empty-week" className="cl-card p-5">
      <h2 className="section-title flex items-center gap-2">
        <CalendarOff className="h-5 w-5 text-[var(--status-warn-fg)]" aria-hidden="true" /> На этой неделе пар нет
      </h2>
      <p className="section-hint mt-1">Свободная неделя — лучшее время закрыть слабые темы, а не начинать новое.</p>
      <div className="mt-4 flex flex-wrap gap-2">
        <Link href="/tests?view=questions" className="cl-btn cl-btn-primary">
          Повторить слабые темы
        </Link>
        <Link href="/tests" className="cl-btn cl-btn-quiet">
          Открыть тесты <ArrowRight className="h-4 w-4 text-[var(--muted)]" aria-hidden="true" />
        </Link>
      </div>
    </section>
  );
}
