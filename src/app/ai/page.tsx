import Link from "next/link";
import type { Metadata } from "next";

import { CHECKS, DOES_NOT, SEES, VOICE } from "@/components/ai-guide/content";

/**
 * `/ai` — «ИИ-тьютор: что он умеет» (блок 04 «ИИ»).
 *
 * Честный контракт помощника: что видит, чего не делает, как устроен голос и
 * какие лимиты стоят. Студент должен понимать, что тьютор — тренировка, а не
 * зачёт.
 */

export const metadata: Metadata = {
  title: "ИИ-тьютор — MEDBIOHIM",
  description:
    "Что видит тьютор, откуда берёт ответ, чего не делает, как работает звонок и какие лимиты стоят.",
};

function Section({ title, items }: { title: string; items: Array<{ title: string; text: string }> }) {
  return (
    <section className="mt-6">
      <h2 className="text-lg font-bold text-slate-900">{title}</h2>
      <dl className="mt-3 grid gap-3 sm:grid-cols-3">
        {items.map((item) => (
          <div key={item.title} className="card p-5">
            <dt className="font-semibold text-slate-900">{item.title}</dt>
            <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export default function AiPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          ИИ-тьютор
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          Что умеет тьютор и чего он не делает
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Помощник отвечает по материалам сайта — лекциям, методичкам и разборам.
          Он не заменяет преподавателя и не ставит итоговых оценок: это тренировка
          понимания, а не зачёт.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/tools?tab=tutor" className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold">
            Открыть тьютора
          </Link>
          <Link href="/sources" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Откуда материал
          </Link>
        </div>
      </header>

      <Section title="Что видит" items={SEES} />
      <Section title="Чего не делает" items={DOES_NOT} />
      <Section title="Звонок голосом" items={VOICE} />

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Как проверить качество ответа</h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {CHECKS.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
