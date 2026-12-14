import Link from "next/link";
import { Gavel } from "lucide-react";
import { ModerationHub } from "@/components/admin/ModerationHub";

export default function AdminModerationPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <Gavel className="h-6 w-6" />
          Модерация
        </h1>
        <p className="page-subtitle">
          Один вход для двух очередей: заявки студентов в атлас и материалы Мастерской.
          Счётчики общие, чтобы заявка не потерялась между разделами.
        </p>
      </header>
      <ModerationHub />
    </main>
  );
}
