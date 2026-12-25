import type { Metadata } from "next";
import { Zap } from "lucide-react";
import AutomationsDashboard from "@/components/automations/AutomationsDashboard";

export const metadata: Metadata = {
  title: "Автоматизации — MEDBIOHIM OS",
  description:
    "Личные правила автоматизаций MEDBIOHIM: триггер, условие и действие — напоминания в приложении и карточки повторения.",
};

export default function AutomationPage() {
  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header>
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-[var(--primary)]">
          <Zap className="h-4 w-4" /> MEDBIOHIM OS
        </div>
        <h1 className="mt-1 text-2xl font-extrabold tracking-tight">Автоматизации</h1>
        <p className="mt-1 max-w-3xl text-sm leading-6 text-[var(--muted)]">
          Настройте личные правила: когда сработать, при каком условии и что сделать. Правила принадлежат только
          вам, а журнал показывает, что и когда выполнилось.
        </p>
      </header>

      <AutomationsDashboard />
    </div>
  );
}
