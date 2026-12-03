import { ImageDown } from "lucide-react";

import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { EmCaptionsBulk } from "@/components/admin/EmCaptionsBulk";

export default function AdminEmCaptionsPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="space-y-2">
        <AdminBreadcrumbs items={[{ label: "Подписи электронограмм" }]} />
        <h1 className="page-title flex items-center gap-2">
          <ImageDown className="h-6 w-6" aria-hidden="true" />
          Подписи электронограмм
        </h1>
        <p className="page-subtitle">
          Подписи из архива методичек: 28 docx, сверенные с карточками банка 1:1.
          «Загрузить текущие» показывает снимок и то, что уже стоит в карточке;
          «Применить» пишет только изменённые подписи.
        </p>
      </header>
      <EmCaptionsBulk />
    </main>
  );
}
