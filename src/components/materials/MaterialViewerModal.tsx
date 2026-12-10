"use client";

/**
 * Модальное окно просмотра материала.
 *
 * Раньше это была самописная копия модалки: без `role="dialog"`/`aria-modal`,
 * без Escape и без управления фокусом, плюс склонная к B-223 (B-225). Теперь
 * оболочка — общий `Modal`, поэтому фокус-ловушка, возврат фокуса, Escape,
 * блокировка прокрутки страницы и `aria-labelledby` приходят из общего слоя.
 */
import { ExternalLink, X } from "lucide-react";
import { type ApiMaterial } from "@/lib/api";
import { typeLabel } from "@/components/materials/model";
import { sourceFormat } from "@/components/subjects/tabs-config";
import { MaterialBody } from "@/components/materials/MaterialBody";
import { Modal } from "@/components/ui/Modal";

const TITLE_ID = "material-viewer-title";

export function MaterialViewerModal({ material, onClose }: { material: ApiMaterial; onClose: () => void }) {
  const active = material;
  return (
    <Modal
      open
      onClose={onClose}
      level={50}
      size="5xl"
      card={false}
      labelledBy={TITLE_ID}
      className="flex h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
    >
      <header className="flex items-start justify-between gap-4 border-b px-5 py-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-indigo-500">{active.subject_name} · {typeLabel(active.type)}</div>
          <h2 id={TITLE_ID} className="mt-1 text-xl font-extrabold text-slate-900">{active.title}</h2>
          {active.source?.name && <div className="mt-1 text-xs text-slate-500">Исходный файл: {active.source.name}</div>}
        </div>
        <button type="button" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-xl p-2 hover:bg-slate-100" onClick={onClose} aria-label="Закрыть просмотр документа"><X className="h-5 w-5" aria-hidden="true" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-5">
        <MaterialBody material={active} />
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-slate-50 px-5 py-4">
        {/* Внутренний путь не печатаем: только формат оригинала (B-122, B-212). */}
        <span className="text-xs text-slate-500">{sourceFormat(active.source) ? `Оригинал: .${sourceFormat(active.source)}` : "Оригинал не приложен"}</span>
        <div className="flex gap-2">
          {active.source?.download_url ? <a href={active.source.download_url} target="_blank" rel="noreferrer" className="btn-pill inline-flex items-center gap-2 text-sm"><ExternalLink className="h-4 w-4" /> Открыть оригинал</a> : null}
          <button type="button" className="btn-primary text-sm" onClick={onClose}>Закрыть</button>
        </div>
      </footer>
    </Modal>
  );
}
