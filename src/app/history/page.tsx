import Link from "next/link";
import type { Metadata } from "next";

import { NOTES, TIMELINE } from "@/components/history/content";

/**
 * `/history` — «История проекта» (блок 10 «Архив»).
 *
 * Хронология вместо файлового архива: что и когда появилось, чтобы новый
 * студент понимал, какие разделы уже зрелые, а какие только начались.
 */

export const metadata: Metadata = {
  title: "История проекта — MEDBIOHIM",
  description: "Как развивался сайт: от первых банков вопросов до устного экзаменатора.",
};

export default function HistoryPage() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          История
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Как развивался сайт</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Короткая хронология: с чего начали, что появилось и когда. Полезна, чтобы
          понимать, какие разделы уже зрелые, а какие только наполняются.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/changelog" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Что нового
          </Link>
          <Link href="/status" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Статус проекта
          </Link>
        </div>
      </header>

      <ol className="space-y-3">
        {TIMELINE.map((item) => (
          <li key={`${item.date}-${item.title}`} className="card p-5">
            <time className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
              {item.date}
            </time>
            <h2 className="mt-1 font-semibold text-slate-900">{item.title}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</p>
          </li>
        ))}
      </ol>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Что значит «архив» здесь</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
