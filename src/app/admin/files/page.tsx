import Link from "next/link";
import { FolderX } from "lucide-react";

import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";

/**
 * B-041: пункт «ДЗ / файлы» вёл на /admin/files, а такого маршрута не было —
 * пользователь получал 404. Отдельного экрана файлов в админке нет: ДЗ,
 * материалы и Storage живут в общем разделе /admin/tools. Страница остаётся,
 * чтобы старые ссылки и закладки объясняли, куда идти, а не отдавали 404.
 */
export default function AdminFilesPage() {
  return (
    <main className="mx-auto max-w-2xl space-y-4 p-4 sm:p-6">
      <AdminBreadcrumbs items={[{ label: "ДЗ / файлы" }]} />

      <div className="card space-y-3 p-6 text-center">
        <FolderX className="mx-auto h-8 w-8 text-slate-400" aria-hidden="true" />
        <h1 className="page-title">Отдельной страницы файлов нет</h1>
        <p className="text-sm leading-relaxed text-slate-600">
          Домашние задания, материалы, сообщество и Storage — вкладки одного
          раздела «ДЗ, файлы и диагностика». Аудит метаданных и media capabilities
          открываются на вкладке «Файлы / Storage».
        </p>
        <Link href="/admin/tools" className="btn-primary inline-flex">
          Перейти в «ДЗ, файлы и диагностика»
        </Link>
      </div>
    </main>
  );
}
