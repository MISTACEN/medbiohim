"use client";

import Link from "next/link";
import { CheckCircle2 } from "lucide-react";
import type { ColloquiumTestLink, ColloquiumTopicTests } from "./registry";

/**
 * «Тест по коллоквиуму»: какие опубликованные тесты банка закрывают каждую из
 * пяти тем и что пройти, чтобы проверить себя целиком.
 *
 * Карта собирается `tools/physiology/link_colloquium_tests.mjs` по базе:
 * в ней только id существующих тестов, поэтому здесь нет выдуманных ссылок.
 */
export default function ColloquiumTestPlan({
  topicTests,
  mixQuestions,
}: {
  topicTests: ColloquiumTopicTests[];
  mixQuestions: number;
}) {
  if (topicTests.length === 0) return null;

  // Микс — все тесты тем без повторов (порядок тем сохраняем).
  const megaTests: ColloquiumTestLink[] = [];
  for (const block of topicTests) {
    for (const item of block.items) {
      if (!megaTests.some((test) => test.id === item.id)) megaTests.push(item);
    }
  }

  return (
    <section className="card space-y-4 p-4 sm:p-5" aria-label="Тест по коллоквиуму">
      <div>
        <h2 className="font-bold text-[var(--text)]">Тест по коллоквиуму</h2>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--muted)]">
          Коллоквиум — это не только вопросы: к нему спрашивают тест по всем прошлым темам. Здесь собраны
          опубликованные тесты банка, которые закрывают эти пять тем
          {mixQuestions > 0 ? ` — вместе ${mixQuestions} вопросов без повторов` : ""}.
        </p>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {topicTests.map((topic) => (
          <article key={topic.topicId} className="rounded-2xl border border-[var(--border)] p-3">
            <h3 className="text-sm font-bold text-[var(--text)]">{topic.title}</h3>
            {topic.range && (
              <p className="mt-0.5 text-xs text-[var(--muted)]">Вопросы коллоквиума {topic.range}</p>
            )}
            <ul className="mt-2 space-y-1.5">
              {topic.items.map((test) => (
                <li key={test.id}>
                  <Link
                    href={`/tests/preparation/${encodeURIComponent(test.id)}?mode=prepare&count=all&scope=bank`}
                    className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[var(--primary)] underline-offset-2 hover:underline"
                  >
                    <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden />
                    <span>
                      {test.title}
                      <span className="ml-1 font-normal text-[var(--muted)]">· {test.questions} вопросов</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
            {topic.note && <p className="mt-2 text-xs leading-5 text-[var(--muted)]">{topic.note}</p>}
          </article>
        ))}
      </div>

      {megaTests.length > 0 && (
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--primary-soft)] p-3">
          <p className="text-sm font-bold text-[var(--text)]">Проверка целиком</p>
          <p className="mt-1 text-xs leading-5 text-[var(--muted)]">
            Пройдите тесты по порядку — это и есть микс по коллоквиуму. Начинайте с той темы, где прогресс ниже.
          </p>
          <div className="mt-2 flex flex-wrap gap-2">
            {megaTests.map((test, index) => (
              <Link
                key={test.id}
                href={`/tests/preparation/${encodeURIComponent(test.id)}?mode=prepare&count=all&scope=bank`}
                className="inline-flex min-h-11 items-center rounded-xl border border-[var(--border)] bg-[var(--card)] px-3 text-sm font-semibold text-[var(--text)] hover:border-[var(--primary)]"
              >
                {index + 1}. {test.questions} вопросов
              </Link>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
