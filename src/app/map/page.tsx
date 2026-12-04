import Link from "next/link";
import type { Metadata } from "next";

import { MAP } from "@/components/site-map/content";

/**
 * `/map` — карта сайта (блок 09 «Карты»).
 *
 * Все публичные разделы по группам: новичку видно, куда идти, а не только
 * логотип и меню. Ссылки сверяются с файлами страниц отдельным тестом.
 */

export const metadata: Metadata = {
  title: "Карта сайта — MEDBIOHIM",
  description: "Все разделы сайта по группам: учёба, тесты, материалы, помощь, о проекте.",
};

export default function SiteMapPage() {
  return (
    <div className="mx-auto w-full max-w-5xl space-y-6 px-4 py-6">
      <header className="card p-6">
        <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">
          Карта
        </p>
        <h1 className="mt-2 text-2xl font-bold text-slate-900">Карта сайта</h1>
        <p className="mt-3 text-sm leading-relaxed text-slate-600">
          Все разделы в одном месте. Если потерялись — начните с «Учёба» или
          «Тесты», а объяснения про сам проект лежат внизу.
        </p>
      </header>

      {MAP.map((group) => (
        <section key={group.title} aria-labelledby={`g-${group.title}`}>
          <h2 id={`g-${group.title}`} className="text-lg font-bold text-slate-900">
            {group.title}
          </h2>
          <ul className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {group.links.map((link) => (
              <li key={link.href}>
                <Link href={link.href} className="card block h-full p-4 transition hover:border-indigo-200">
                  <span className="font-semibold text-slate-900">{link.title}</span>
                  <span className="mt-1 block text-sm leading-relaxed text-slate-600">{link.text}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
