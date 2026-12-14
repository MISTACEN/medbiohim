import Link from "next/link";
import { Image as ImageIcon } from "lucide-react";
import { SrsImagesPanel } from "@/components/admin/SrsImagesPanel";

export default function AdminSrsImagesPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header>
        <Link href="/admin" className="inline-flex min-h-[44px] items-center text-sm text-indigo-600">
          ← Админ
        </Link>
        <h1 className="page-title mt-1 flex items-center gap-2">
          <ImageIcon className="h-6 w-6" />
          Карточки SRS без фото
        </h1>
        <p className="page-subtitle">
          Привязка изображений препаратов из каталога к карточкам повторения без фото. Выберите правильное фото одним кликом.
        </p>
      </header>
      <SrsImagesPanel />
    </main>
  );
}
