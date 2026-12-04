import Link from "next/link";
import type { Metadata } from "next";

import { ABOUT_QUIZ, BETA_NOTES, PRINCIPLES, START_STEPS, WHATS_INSIDE } from "@/components/about/content";
import { InlineQuiz } from "@/components/ui";

/**
 * `/about` — «О проекте».
 *
 * Блок 01 документации (Obsidian «Обзор проекта») словами для студента:
 * что внутри, на чём стоит, с чего начать и что значит «бета». Никаких
 * внутренних путей и планов работ — только то, что человеку полезно знать
 * до того, как он начнёт готовиться.
 */

export const metadata: Metadata = {
  title: "О проекте — MEDBIOHIM",
  description:
    "Некоммерческая студенческая платформа: тесты и разборы из методичек, лекции, коллоквиумы и ИИ-тьютор. Не официальный сайт университета.",
};

export default function AboutPage() {
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          О проекте
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">
          MEDBIOHIM — подготовка «от студентов для студентов»
        </h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Учебная платформа для студентов-медиков: методички кафедры превращаются
          в тесты с разборами, лекции, коллоквиумы, атлас и тренажёры. Основной
          фокус — физиология, гистология и химия; есть латынь, английский и другие
          разделы. Это личный некоммерческий проект, а не официальный сайт
          университета.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/subjects" className="btn-primary rounded-xl px-4 py-2 text-sm font-semibold">
            Выбрать предмет
          </Link>
          <Link
            href="/help"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Помощь
          </Link>
          <Link
            href="/changelog"
            className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Что нового
          </Link>
        </div>
      </header>

      <section aria-labelledby="inside">
        <h2 id="inside" className="text-lg font-bold text-slate-900">
          Что внутри
        </h2>
        <ul className="mt-3 grid gap-3 sm:grid-cols-2">
          {WHATS_INSIDE.map((card) => (
            <li key={card.href}>
              <Link
                href={card.href}
                className="card block h-full p-5 transition hover:border-indigo-200"
              >
                <h3 className="font-semibold text-slate-900">{card.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-slate-600">{card.text}</p>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="start">
        <h2 id="start" className="text-lg font-bold text-slate-900">
          С чего начать
        </h2>
        <ol className="mt-3 space-y-3">
          {START_STEPS.map((step, index) => (
            <li key={step.href} className="card flex items-start gap-3 p-5">
              <span
                aria-hidden="true"
                className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-sm font-bold text-indigo-700"
              >
                {index + 1}
              </span>
              <div>
                <Link href={step.href} className="font-semibold text-slate-900 hover:underline">
                  {step.title}
                </Link>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{step.text}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="principles">
        <h2 id="principles" className="text-lg font-bold text-slate-900">
          На чём это стоит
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
        title="Что есть на сайте"
        intro="Три вопроса по тексту этой страницы: что это за проект, на чём он держится и какие материалы можно открыть без входа."
        questions={ABOUT_QUIZ}
      />

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Карта сайта</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Все разделы по группам — учёба, тесты, материалы, помощь и проект.
        </p>
        <Link href="/map" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Открыть карту →
        </Link>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Что готово и что в работе</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Честный снимок беты: готовые разделы, незакрытые эталоны и известные
          ограничения.
        </p>
        <Link href="/status" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Статус проекта →
        </Link>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Доступность и удобство</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Что проверяем на телефоне, с клавиатуры и со скринридером — и что уже
          исправлено.
        </p>
        <Link href="/a11y" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Проверки доступности →
        </Link>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Как проверяем вопросы</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Откуда берётся эталон, почему часть вопросов без него и что произойдёт
          с жалобой на ошибку.
        </p>
        <Link href="/quality" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Правила качества →
        </Link>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Откуда материал</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          По каким методичкам и учебникам собраны тесты, разборы и лекции —
          с названиями и годами.
        </p>
        <Link href="/sources" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Посмотреть источники →
        </Link>
      </section>

      <section className="card p-5">
        <h2 className="font-semibold text-slate-900">Как устроен сайт</h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          Где хранятся данные, как проверяются права и почему ИИ отвечает с
          фолбэком — коротко и без технического жаргона.
        </p>
        <Link href="/tech" className="mt-3 inline-block text-sm font-semibold text-indigo-600 hover:underline">
          Посмотреть устройство сайта →
        </Link>
      </section>

      <section aria-labelledby="beta" className="card border-[var(--border)] bg-[var(--status-warn-bg)] p-5">
        <h2 id="beta" className="font-semibold text-[var(--status-warn-fg)]">
          Что значит «бета»
        </h2>
        <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm leading-relaxed text-[var(--foreground)]">
          {BETA_NOTES.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </section>
    </div>
  );
}
