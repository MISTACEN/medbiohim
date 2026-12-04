import Link from "next/link";
import type { Metadata } from "next";

import { DONE, IN_PROGRESS, LIMITS } from "@/components/status/content";

/**
 * `/status` — «Что готово и что в работе» (блок 08 «Черновики»).
 *
 * Публичный снимок работ: вместо «у нас всё есть» — разделённые списки
 * готового, незакрытого и известных ограничений.
 */

export const metadata: Metadata = {
  title: "Статус проекта — MEDBIOHIM",
  description:
    "Что уже работает, что доделывается и какие ограничения известны: эталоны, рисунки, режимы звонка.",
};

function Card({ item }: { item: { title: string; text: string } }) {
  return (
    <div className="card p-5">
      <h3 className="font-semibold text-slate-900">{item.title}</h3>
      <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</p>
    </div>
  );
}

export default function StatusPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Статус
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Что готово и что в работе</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Бета: часть разделов доведена до эталона, часть ещё наполняется. Здесь —
          честный список, чтобы не искать вслепую и не ждать того, чего пока нет.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/changelog" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Что нового
          </Link>
          <Link href="/history" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            История проекта
          </Link>
          <Link href="/quality" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Как проверяем вопросы
          </Link>
        </div>
      </header>

      <section aria-labelledby="done">
        <h2 id="done" className="text-lg font-bold text-slate-900">
          Работает
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {DONE.map((item) => (
            <Card key={item.title} item={item} />
          ))}
        </div>
      </section>

      <section aria-labelledby="progress">
        <h2 id="progress" className="text-lg font-bold text-slate-900">
          В работе
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {IN_PROGRESS.map((item) => (
            <Card key={item.title} item={item} />
          ))}
        </div>
      </section>

      <section aria-labelledby="limits" className="card p-5">
        <h2 id="limits" className="font-semibold text-slate-900">
          Известные ограничения
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {LIMITS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
