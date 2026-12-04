import Link from "next/link";
import type { Metadata } from "next";

import { FORMATS, GAPS, HOLDINGS } from "@/components/archive/content";

/**
 * `/archive` — «Архив кафедральных материалов» (блок 07 «Источники»).
 *
 * Что лежит в библиотеке, в каком виде и чего пока нет. Не дублирует
 * `/sources` (там библиография и правила), здесь — состав и формат архива.
 */

export const metadata: Metadata = {
  title: "Архив материалов — MEDBIOHIM",
  description:
    "Что лежит в библиотеке: методички, лекции, банки и атлас; что доступно текстом, а что только сканом.",
};

export default function ArchivePage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Архив
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Архив кафедральных материалов</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Библиотека собрана из пособий и схем кафедры. Здесь видно, что уже
          оцифровано, в каком виде лежит источник и чего пока не хватает — чтобы
          не искать вслепую.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/materials" className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold">
            Открыть материалы
          </Link>
          <Link href="/sources" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Откуда материал
          </Link>
        </div>
      </header>

      <section aria-labelledby="holdings">
        <h2 id="holdings" className="text-lg font-bold text-slate-900">
          Что в архиве
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {HOLDINGS.map((item) => (
            <div key={item.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="formats">
        <h2 id="formats" className="text-lg font-bold text-slate-900">
          В каком виде
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-3">
          {FORMATS.map((item) => (
            <div key={item.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="gaps" className="card p-5">
        <h2 id="gaps" className="font-semibold text-slate-900">
          Чего пока нет
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {GAPS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
