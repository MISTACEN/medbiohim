import { MapPinned } from "lucide-react";

import { AdminBreadcrumbs } from "@/components/admin/AdminBreadcrumbs";
import { CaptionPointsEditor } from "@/components/admin/CaptionPointsEditor";

/**
 * Ф3-02: админский инструмент «Подписи на снимке» (/admin/hotspots).
 *
 * Страница остаётся тонкой точкой входа: вся работа со снимком, маркерами и
 * сохранением — в `CaptionPointsEditor`, чтобы `page.tsx` укладывался в
 * архитектурный бюджет (≤ 200 строк).
 */
export const metadata = { title: "Подписи на снимке — MEDBIOHIM" };

export default function AdminHotspotsPage() {
  return (
    <main className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <header className="space-y-2">
        <AdminBreadcrumbs items={[{ label: "Подписи на снимке" }]} />
        <h1 className="page-title flex items-center gap-2">
          <MapPinned className="h-6 w-6" aria-hidden="true" />
          Подписи на снимке
        </h1>
        <p className="page-subtitle">
          Текст подписи уже стоит у карточки, но место структуры на изображении
          автоматически взять неоткуда. Выберите карточку, кликните по снимку и
          перетащите маркер — координаты сохранятся долями 0–1 и переживут любой
          масштаб экрана. Записывать могут администратор и преподаватель.
        </p>
      </header>
      <CaptionPointsEditor />
    </main>
  );
}
