import Link from "next/link";
import type { Metadata } from "next";

import { FLOW, PRINCIPLES, QUALITY_QUIZ, REPORT } from "@/components/quality/content";
import { InlineQuiz } from "@/components/ui";

/**
 * `/quality` — «Как проверяем вопросы» (блок 05 «Качество»).
 *
 * Студенту важно знать не «мы всё проверили», а как именно: откуда эталон,
 * почему пустое поле честнее догадки и что произойдёт с его жалобой.
 */

export const metadata: Metadata = {
  title: "Как проверяем вопросы — MEDBIOHIM",
  description:
    "Откуда берётся эталон ответа, почему часть вопросов без эталона и что происходит с жалобой на ошибку.",
};

export default function QualityPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Качество
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Как проверяем вопросы</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Банк вопросов собирается руками по методичкам, поэтому ошибки возможны.
          Здесь — как устроена проверка, что значит «нет эталона» и что
          произойдёт, если вы нажмёте «Жалоба на ошибку».
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/sources" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Откуда материал
          </Link>
          <Link href="/help" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Помощь
          </Link>
        </div>
      </header>

      <section aria-labelledby="flow">
        <h2 id="flow" className="text-lg font-bold text-slate-900">
          Путь вопроса
        </h2>
        <ol className="mt-3 space-y-3">
          {FLOW.map((step, index) => (
            <li key={step.title} className="card flex items-start gap-3 p-5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700"
              >
                {index + 1}
              </span>
              <div>
                <h3 className="font-semibold text-slate-900">{step.title}</h3>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="principles">
        <h2 id="principles" className="text-lg font-bold text-slate-900">
          Правила качества
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {PRINCIPLES.map((item) => (
            <div key={item.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <InlineQuiz
        title="Эталон и «нет эталона»"
        intro="Три вопроса по тексту этой страницы: откуда берётся эталон, что значит пустое поле и куда уходит жалоба."
        questions={QUALITY_QUIZ}
      />

      <section aria-labelledby="report" className="card p-5">
        <h2 id="report" className="font-semibold text-slate-900">
          Нашли ошибку — что делать
        </h2>
        <ol className="mt-2 list-decimal space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {REPORT.map((step) => (
            <li key={step.title}>
              <span className="font-medium text-slate-800">{step.title}.</span> {step.text}
            </li>
          ))}
        </ol>
      </section>
    </div>
  );
}
