import Link from "next/link";
import { ImageDown } from "lucide-react";
import { EmCaptionsBulk } from "@/components/admin/EmCaptionsBulk";

export default function AdminEmCaptionsPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <ImageDown className="h-6 w-6" />
          Подписи электронограмм
        </h1>
        <p className="page-subtitle">
          Подписи из архива методичек: 28 docx, сверенные с карточками банка 1:1.
          «Загрузить текущие» показывает, что уже стоит в карточке; «Применить» пишет
          только изменённые. До этого то же самое делал скрипт из терминала.
        </p>
      </header>
      <EmCaptionsBulk />
    </main>
  );
}
