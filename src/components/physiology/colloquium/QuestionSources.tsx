"use client";

import Link from "next/link";
import { BookOpen } from "lucide-react";
import { questionLinks, shortLectureTitle } from "@/lib/colloquium-links";
import type { Question } from "./types";

/**
 * Пак 9, задача 62: под эталоном вопроса — ссылки на методичку раздела,
 * разбор в методичке и лекции, где эта тема объясняется. Раньше источник
 * показывался одной строкой текста, а привязка к лекциям не показывалась вовсе.
 */
export default function QuestionSources({
  question,
  sectionId,
}: {
  question: Question;
  /** id раздела коллоквиума — по нему выбирается методичка. */
  sectionId?: string | null;
}) {
  const links = questionLinks(question, sectionId);
  if (!links.manual && !links.source && links.lectures.length === 0) return null;

  return (
    <section
      aria-label="Методичка, разбор и лекции"
      data-testid="question-sources"
      className="space-y-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 text-xs leading-5"
    >
      {links.manual && (
        <p className="flex items-start gap-2">
          <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--primary)]" aria-hidden />
          <span>
            <span className="font-extrabold text-[var(--muted)]">Методичка: </span>
            <a
              href={links.manual.href}
              data-testid="question-manual"
              className="font-bold text-[var(--primary)] underline-offset-2 hover:underline"
            >
              {links.manual.title}
            </a>
          </span>
        </p>
      )}

      {links.source && (
        <p data-testid="question-source-ref" className="text-[var(--muted)]">
          <span className="font-extrabold">Разбор: </span>
          <span className="text-[var(--text)]">{links.source.label}</span>
        </p>
      )}

      {links.lectures.length > 0 && (
        <div data-testid="question-lectures">
          <span className="font-extrabold text-[var(--muted)]">Лекции: </span>
          <ul className="mt-1 space-y-1">
            {links.lectures.map((lecture) => (
              <li key={lecture.id}>
                <Link
                  href={lecture.href}
                  className="font-bold text-[var(--primary)] underline-offset-2 hover:underline"
                >
                  {shortLectureTitle(lecture.title)}
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
