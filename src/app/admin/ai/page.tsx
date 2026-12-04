import Link from "next/link";
import { ArrowLeft, Bot } from "lucide-react";

import { AiProvidersPanel } from "@/components/admin/AiProvidersPanel";

/**
 * «ИИ-провайдеры» — матрица доступности внешних LLM для админа и преподавателя:
 * что настроено, что отвечает и почему нет. Данные — `GET /ai/providers`
 * (+ `GET /ai/diagnostics` по кнопке), значения ключей не показываются.
 */
export default function AdminAiProvidersPage() {
  return (
    <main className="mx-auto max-w-[1200px] space-y-5 p-4 sm:p-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link
            href="/admin"
            className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--primary)]"
          >
            <ArrowLeft className="h-4 w-4" /> В админ-панель
          </Link>
          <h1 className="mt-2 inline-flex items-center gap-2 text-2xl font-extrabold">
            <Bot className="h-6 w-6 text-[var(--primary)]" /> ИИ-провайдеры
          </h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Какие модели включены, какие отвечают сейчас и почему остальные молчат. Ключи показываются только фактом
            «есть/нет» — значения не запрашиваются и не отображаются.
          </p>
        </div>
        <nav aria-label="Разделы ИИ" className="flex items-center gap-2">
          <span
            aria-current="page"
            className="badge-primary inline-flex min-h-[44px] items-center px-4 text-sm font-semibold"
          >
            Провайдеры
          </span>
          <Link
            href="/admin/ai-usage"
            className="btn-secondary inline-flex min-h-[44px] items-center px-4 text-sm font-semibold"
          >
            ИИ-расход
          </Link>
        </nav>
      </header>

      <AiProvidersPanel />
    </main>
  );
}
