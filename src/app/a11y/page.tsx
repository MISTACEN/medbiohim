import Link from "next/link";
import type { Metadata } from "next";

import { CHECKS, FIXED, REPORT } from "@/components/a11y/content";

/**
 * `/a11y` — «Доступность и удобство» (блок 06 «Аудиты»).
 *
 * Публичный итог проверок: что меряем, что уже исправлено и как сообщить,
 * если экран неудобен или недоступен.
 */

export const metadata: Metadata = {
  title: "Доступность и удобство — MEDBIOHIM",
  description:
    "Что проверяем: контраст, тап-цели 44 px, клавиатура, скринридер, мобильные экраны. Что исправлено и как сообщить о проблеме.",
};

export default function A11yPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Доступность
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Доступность и удобство</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Сайт проверяется не только на «открывается ли», но и на то, можно ли им
          пользоваться с телефона одной рукой, с клавиатуры и со скринридером.
          Ниже — что именно меряем и что уже поправлено.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/quality" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Как проверяем вопросы
          </Link>
          <Link href="/help" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Помощь
          </Link>
        </div>
      </header>

      <section aria-labelledby="checks">
        <h2 id="checks" className="text-lg font-bold text-slate-900">
          Что проверяем
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {CHECKS.map((item) => (
            <div key={item.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="fixed" className="card p-5">
        <h2 id="fixed" className="font-semibold text-slate-900">
          Что уже исправлено
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {FIXED.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="report" className="card p-5">
        <h2 id="report" className="font-semibold text-slate-900">
          Если что-то мешает
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {REPORT.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
