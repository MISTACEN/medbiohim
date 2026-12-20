import Link from "next/link";
import { Clock } from "lucide-react";
import { JobsPanel } from "@/components/jobs/JobsPanel";

/**
 * OS-WORKFLOW-JOBS (инкремент 1): экран «Фоновые задачи» админ-панели.
 * Список задач, расписание cron и наблюдаемый статус — из GET /api/v1/jobs.
 */
export default function AdminJobsPage() {
  return (
    <main className="mx-auto max-w-[1200px] space-y-5 p-4 sm:p-6">
      <header>
        <Link
          href="/admin"
          className="inline-flex min-h-[44px] items-center gap-2 text-sm font-semibold text-[var(--primary)]"
        >
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <Clock className="h-6 w-6" />
          Фоновые задачи
        </h1>
        <p className="page-subtitle">
          Cron-задачи воркера: расписание из wrangler.toml, префикс в логах и то, что реально
          видно в БД. Журнала прогонов пока нет — ручной запуск только там, где он есть.
        </p>
      </header>
      <JobsPanel />
    </main>
  );
}
