import Link from "next/link";
import type { Metadata } from "next";

import { HELP_LINES, RULES, SOURCES } from "@/components/sources/content";

/**
 * `/sources` — «Откуда материал» (блок 03 «Контент»).
 *
 * Библиография и правила: по каким пособиям собраны вопросы и разборы, почему
 * часть вопросов без эталона и что делать, если источника не хватает.
 */

export const metadata: Metadata = {
  title: "Откуда материал — MEDBIOHIM",
  description:
    "По каким методичкам и учебникам собраны тесты, разборы и лекции: физиология, гистология, органическая и неорганическая химия.",
};

export default function SourcesPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Источники
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Откуда берётся материал</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Вопросы, разборы и лекции собраны по методичкам и учебникам кафедры.
          Здесь видно, по каким именно — чтобы можно было проверить формулировку
          в первоисточнике и понять, почему у части вопросов пока нет эталона.
        </p>
        <Link href="/archive" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Что лежит в архиве материалов →
        </Link>
      </header>

      <section aria-labelledby="subjects">
        <h2 id="subjects" className="text-lg font-bold text-slate-900">
          По предметам
        </h2>
        <ul className="mt-3 space-y-3">
          {SOURCES.map((group) => (
            <li key={group.subject} className="card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="font-semibold text-slate-900">{group.subject}</h3>
                <Link
                  href={group.href}
                  className="text-sm font-semibold text-indigo-600 hover:underline"
                >
                  Открыть предмет →
                </Link>
              </div>
              <ul className="mt-3 space-y-2">
                {group.items.map((item) => (
                  <li key={item.title} className="text-sm leading-relaxed text-slate-600">
                    <span className="font-medium text-slate-800">{item.title}.</span>{" "}
                    {item.note}
                  </li>
                ))}
              </ul>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="rules">
        <h2 id="rules" className="text-lg font-bold text-slate-900">
          Как мы работаем с источником
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          {RULES.map((rule) => (
            <div key={rule.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{rule.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{rule.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="help" className="card p-5">
        <h2 id="help" className="font-semibold text-slate-900">
          Если материала не хватает или он неверен
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {HELP_LINES.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
