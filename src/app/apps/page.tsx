import type { Metadata } from "next";
import { Blocks } from "lucide-react";
import AppsDashboard from "@/components/apps/AppsDashboard";

export const metadata: Metadata = {
  title: "Мини-приложения — MEDBIOHIM OS",
  description:
    "Конструктор мини-приложений MEDBIOHIM: тест-драйв по своим вопросам, тренажёр пар, карточки SRS, конспект-план, виджет прогресса, хаб ресурсов и ИИ-ассистент.",
};

export default function AppsPage() {
  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          <Blocks className="h-4 w-4" /> MEDBIOHIM OS
        </div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Мини-приложения</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--muted)]">
          Собирайте свои рабочие экраны из готовых блоков: тест по личным вопросам, подбор пар, карточки SRS,
          конспект-план, прогресс темы, ресурсы и ИИ-ассистент. Прогресс сохраняется в аккаунте.
        </p>
      </header>

      <AppsDashboard />
    </div>
  );
}
