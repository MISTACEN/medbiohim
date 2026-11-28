import Link from "next/link";
import { BookOpen } from "lucide-react";

const TOPICS: Array<{ slug: string; title: string; note: string }> = [
  { slug: "cns", title: "ЦНС", note: "нейрон, синапс, рефлекс, спинной и головной мозг, ВНС" },
  { slug: "dyhanie-vydelenie", title: "Дыхание и выделение", note: "внешнее дыхание, газообмен, почка, мочеобразование" },
  { slug: "krov-endokrin", title: "Кровь и эндокринная система", note: "форменные элементы, гемостаз, гормоны и железы" },
  { slug: "pishchevarenie-obmen", title: "Пищеварение и обмен", note: "ЖКТ, секреция, всасывание, обмен веществ и энергии" },
  { slug: "sensornye-vnd", title: "Сенсорные системы и ВНД", note: "зрение, слух, вкус, обоняние, высшая нервная деятельность" },
  { slug: "serdce-sosudistaya", title: "Сердце и сосуды", note: "гемодинамика, сердечный цикл, регуляция давления" },
  { slug: "vozbudimye-sistemy", title: "Возбудимые системы", note: "мембранный потенциал, мышцы, нервно-мышечная передача" },
];

export default function PhysiologyDigestsIndex() {
  return (
    <main className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="page-title flex items-center gap-2">
          <BookOpen className="h-6 w-6" />
          Методички физиологии
        </h1>
        <p className="page-subtitle">
          Семь тем курса: занятия с контрольными вопросами, задачами, практикумом,
          ситуационными задачами и тестовыми блоками. Данные — из архива методичек,
          а не отдельные документы.
        </p>
      </header>
      <ul className="grid gap-2 sm:grid-cols-2">
        {TOPICS.map((topic) => (
          <li key={topic.slug}>
            <Link
              href={`/physiology/digests/${topic.slug}`}
              className="block rounded-2xl border border-[var(--border)] bg-white p-4 transition hover:border-indigo-300"
            >
              <span className="block text-sm font-bold text-slate-900">{topic.title}</span>
              <span className="mt-0.5 block text-xs text-slate-500">{topic.note}</span>
            </Link>
          </li>
        ))}
      </ul>
    </main>
  );
}
