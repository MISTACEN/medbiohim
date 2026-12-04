import Link from "next/link";
import type { Metadata } from "next";

import { CHAIN, COMPONENTS, CONTRIBUTION, TECH_QUIZ } from "@/components/tech/content";
import { InlineQuiz } from "@/components/ui";

/**
 * `/tech` — «Как устроен сайт» (блок 02 «Архитектура»).
 *
 * Публичная техническая страница: где живут данные, почему права проверяет
 * сервер и что делать, если нашёл ошибку. Без ключей, приватных адресов и
 * внутренних имён файлов — только то, что полезно студенту и будущему
 * участнику проекта.
 */

export const metadata: Metadata = {
  title: "Как устроен сайт — MEDBIOHIM",
  description:
    "Цепочка запроса, где хранятся данные, как проверяются права и почему ИИ отвечает с фолбэком.",
};

export default function TechPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Устройство сайта
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Как устроен MEDBIOHIM</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Короткая версия архитектуры: один запрос от экрана до базы, что где
          хранится и какие правила не нарушаются ради скорости. Полезно, если
          нашёл ошибку и хочешь понять, где она может быть.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/about" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            О проекте
          </Link>
          <Link href="/help" className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Помощь
          </Link>
        </div>
      </header>

      <section aria-labelledby="chain">
        <h2 id="chain" className="text-lg font-bold text-slate-900">
          Путь одного запроса
        </h2>
        <ol className="mt-3 space-y-3">
          {CHAIN.map((step, index) => (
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

      <section aria-labelledby="rules">
        <h2 id="rules" className="text-lg font-bold text-slate-900">
          Правила, которые держат систему
        </h2>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {COMPONENTS.map((item) => (
            <div key={item.title} className="card p-5">
              <dt className="font-semibold text-slate-900">{item.title}</dt>
              <dd className="mt-1.5 text-sm leading-relaxed text-slate-600">{item.text}</dd>
            </div>
          ))}
        </dl>
      </section>

      <InlineQuiz
        title="Где живёт база и кто проверяет права"
        intro="Три вопроса по тексту этой страницы: что где хранится и почему скрытая кнопка не считается защитой."
        questions={TECH_QUIZ}
      />

      <section aria-labelledby="help" className="card p-5">
        <h2 id="help" className="font-semibold text-slate-900">
          Как помочь проекту
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-slate-600">
          {CONTRIBUTION.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
