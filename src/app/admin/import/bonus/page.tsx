import Link from "next/link";
import { Upload } from "lucide-react";
import { BonusImportPreview } from "@/components/admin/BonusImportPreview";

export default function AdminBonusImportPage() {
  return (
    <main className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <Upload className="h-6 w-6" />
          Импорт бонус-набора
        </h1>
        <p className="page-subtitle">
          Манифест набора: 12 препаратов, 42 файла, 30 микрофотографий. Показывает,
          что уже есть в банке, а что нет. Раньше это разбиралось скриптами.
        </p>
      </header>
      <BonusImportPreview />
    </main>
  );
}
