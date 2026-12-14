import Link from "next/link";
import { ListOrdered } from "lucide-react";
import { DiagnosticumSetsAdmin } from "@/components/admin/DiagnosticumSetsAdmin";

export default function AdminDiagnosticumSetsPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <ListOrdered className="h-6 w-6" />
          Наборы диагностикума
        </h1>
        <p className="page-subtitle">
          Состав «Первой диагностики»: порядок позиций, номера из концепции и ключи
          методичек. Раньше это жило в коде (`sets.ts`) и требовало деплоя.
        </p>
      </header>
      <DiagnosticumSetsAdmin />
    </main>
  );
}
