import Link from "next/link";

import type { BiologyCaseItem } from "@/lib/biology/cases";
import { questionCountLabel } from "@/lib/biology/cases";

/**
 * Список ситуационных задач: номер, первые ~90 символов анамнеза и число
 * вопросов. Вся карточка — одна ссылка на экран задачи.
 *
 * Данные приходят с сервера (страница читает `data/biology/*.json`
 * статически), поэтому компонент не тянет JSON в клиентский бандл.
 */
export function BiologyCasesList({ cases }: { cases: BiologyCaseItem[] }) {
  return (
    <ol className="grid min-w-0 gap-2 sm:gap-3" data-biology-cases>
      {cases.map((item) => (
        <li key={item.slug} className="min-w-0">
          <Link
            href={`/biology/cases/${item.slug}`}
            data-case-link
            className="card flex min-w-0 flex-col gap-1.5 p-4 transition hover:border-indigo-300 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <span className="flex flex-wrap items-center justify-between gap-2">
              <span className="break-words text-sm font-bold text-[var(--text)]">{item.title}</span>
              <span className="shrink-0 rounded-full bg-[var(--primary-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--primary)]">
                {questionCountLabel(item.questions.length)}
              </span>
            </span>
            <span className="break-words text-sm leading-relaxed text-[var(--muted)]">{item.excerpt}</span>
          </Link>
        </li>
      ))}
    </ol>
  );
}