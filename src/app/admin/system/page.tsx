import Link from "next/link";
import { Activity } from "lucide-react";
import { SystemHealth } from "@/components/admin/SystemHealth";

export default function AdminSystemPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <Activity className="h-6 w-6" />
          Здоровье системы
        </h1>
        <p className="page-subtitle">
          Один экран вместо трёх вкладок: отвечает ли API и откуда, подключён ли
          диагностикум, доступны ли карточки, история серий, статистика с legacy,
          манифест подписей и каталог атласа.
        </p>
      </header>
      <SystemHealth />
    </main>
  );
}
