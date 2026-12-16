"use client";

/**
 * У-783: карточка «Подготовка к занятию <тема>» — список до 20 вопросов по
 * теме ближайшего занятия и ссылка на подготовку.
 *
 * Компонент чисто презентационный: данные приходят пропсами, своих запросов
 * не делает (страница расписания уже на потолке бюджета запросов).
 */
import Link from "next/link";
import { useMemo } from "react";
import { CalendarClock } from "lucide-react";
import {
  buildPreClassPack,
  type PreClassLesson,
  type PreClassQuestion,
} from "@/lib/pre-class-pack";

export type PreClassPackCardProps = {
  lesson: PreClassLesson;
  questions: readonly PreClassQuestion[];
  /** Текущий момент; по умолчанию — сейчас. */
  now?: Date | string;
  /** Куда ведёт «Открыть подготовку»; по умолчанию — хаб тестов. */
  prepHref?: string;
  className?: string;
};

export function PreClassPackCard({
  lesson,
  questions,
  now,
  prepHref = "/tests",
  className,
}: PreClassPackCardProps) {
  const pack = useMemo(() => buildPreClassPack({ lesson, questions, now }), [lesson, questions, now]);
  if (!pack.due) return null;

  const byId = useMemo(() => new Map(questions.map((q) => [String(q.id), q])), [questions]);

  return (
    <section
      data-testid="pre-class-pack"
      aria-label={pack.title}
      className={`rounded-2xl border border-[var(--border)] bg-[var(--card)] p-4 ${className ?? ""}`}
    >
      <h2 className="flex items-center gap-2 text-sm font-extrabold text-[var(--text)]">
        <CalendarClock className="h-4 w-4 text-[var(--primary)]" />
        {pack.title}
      </h2>

      {pack.picks.length === 0 ? (
        <p className="mt-2 text-xs text-[var(--muted)]" data-testid="pre-class-empty">
          {pack.emptyReason || "По теме занятия вопросов пока нет."}
        </p>
      ) : (
        <>
          <p className="mt-1 text-xs text-[var(--muted)]">
            {lesson.date} · {pack.picks.length} вопрос{pack.picks.length === 1 ? "" : pack.picks.length < 5 ? "а" : "ов"} по теме занятия
          </p>
          <ol className="mt-2 list-decimal space-y-1 pl-5 text-sm text-[var(--text)]" data-testid="pre-class-list">
            {pack.picks.map((id) => (
              <li key={id}>{String(byId.get(id)?.text || id)}</li>
            ))}
          </ol>
          <div className="mt-3">
            <Link href={prepHref} className="btn-primary inline-flex min-h-11 items-center text-sm" data-testid="pre-class-link">
              Открыть подготовку
            </Link>
          </div>
        </>
      )}
    </section>
  );
}
