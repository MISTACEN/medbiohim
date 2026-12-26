"use client";

/**
 * Модальное чтение материала без ухода со страницы предмета.
 *
 * Как и `MaterialViewerModal`, это оболочка общего `Modal`: диалог получает
 * `role="dialog"`/`aria-modal`/`aria-labelledby`, focus trap, возврат фокуса и
 * блокировку прокрутки страницы (B-210, B-225).
 */
import { ExternalLink, Link2, Loader2, X } from "lucide-react";
import Link from "next/link";
import { materialTypeLabel, originalLinkLabel, sourceFormat } from "@/components/subjects/tabs-config";
import type { SubjectController } from "@/components/subjects/useSubjectPage";
import { Modal } from "@/components/ui/Modal";

const TITLE_ID = "subject-material-reader-title";

/**
 * Адрес темы в учебном плане (Ф7-06).
 *
 * Якорей у тем плана нет — `PlanTab` рисует их без `id`, поэтому `#topic-<id>`
 * вёл бы в никуда. Тема адресуется query-параметром, тем же `?topic=`, которым
 * вкладка «Материалы» фильтрует список: один формат на оба направления связи.
 */
function planTopicHref(subjectId: string | null | undefined, topicId: string): string {
  const key = String(subjectId || "").trim();
  const path = key
    ? `/subjects/${encodeURIComponent(key)}`
    : typeof window === "undefined"
      ? ""
      : window.location.pathname;
  return `${path}?tab=plan&topic=${encodeURIComponent(topicId)}`;
}

/**
 * Тело читалки: сначала ДОКУМЕНТ, и только если файла нет — распознанный текст.
 *
 * Распознавание часто обрывается на первой странице, и прежний порядок
 * (`content_html` вперёд) показывал фрагмент вместо документа (B-209).
 */
function MaterialDocument({ material }: { material: any }) {
  const url = String(material.source?.download_url || "");
  const mime = String(material.source?.mime_type || "").toLowerCase();
  const name = String(material.source?.file_name || material.source?.original_name || material.title || "материал");
  const text = material.content_html ? (
    <article className="prose prose-slate max-w-none" dangerouslySetInnerHTML={{ __html: material.content_html }} />
  ) : null;

  if (url && mime.includes("pdf")) {
    return <iframe src={url} title={name} className="h-[70vh] w-full rounded-xl border" />;
  }
  if (url) {
    return (
      <div className="space-y-3">
        <a href={url} target="_blank" rel="noreferrer" className="btn-pill inline-flex items-center gap-2 text-sm">
          <ExternalLink className="h-4 w-4" aria-hidden /> {originalLinkLabel(material.source)}
        </a>
        <p className="text-xs text-[var(--muted)]">Файл «{name}» открывается отдельно. Ниже — распознанная копия текста.</p>
        {text}
      </div>
    );
  }
  if (text) return text;
  if (material.external_url) {
    return <iframe src={material.external_url} title={material.title} className="h-full min-h-[60vh] w-full rounded-xl border" />;
  }
  return <div className="rounded-2xl bg-[var(--background)] p-8 text-sm text-[var(--muted)]">У этого материала пока нет файла и преобразованного текста.</div>;
}

export function MaterialReader({ page }: { page: SubjectController }) {
  const { activeMaterial, setActiveMaterial, subject, subjectId, materialLoading, materialError } = page;
  if (!activeMaterial) return null;

  const close = () => setActiveMaterial(null);
  // Материал может быть вне плана: тогда строки темы в шапке просто нет.
  const topicId = String(activeMaterial.topic_id || "").trim();
  const topicTitle = String(activeMaterial.topic_title || "").trim();

  return (
    <Modal
      open
      onClose={close}
      level={50}
      size="5xl"
      card={false}
      labelledBy={TITLE_ID}
      className="flex h-[calc(100dvh-2rem)] flex-col overflow-hidden rounded-2xl bg-[var(--card)] shadow-2xl"
    >
      <header className="flex items-start justify-between gap-4 border-b px-5 py-4">
        <div>
          <div className="text-xs font-semibold uppercase tracking-wide text-[var(--on-primary-soft)]">{subject?.name} · {materialTypeLabel(activeMaterial.type)}</div>
          <h2 id={TITLE_ID} className="mt-1 text-xl font-extrabold text-[var(--text)]">{activeMaterial.title}</h2>
          {activeMaterial.source?.name && <div className="mt-1 text-xs text-[var(--muted)]">Исходный файл: {activeMaterial.source.name}</div>}
          {topicId ? (
            <Link
              href={planTopicHref(subjectId, topicId)}
              className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--primary)] hover:underline"
            >
              <Link2 className="h-3.5 w-3.5" aria-hidden /> {topicTitle ? `Тема плана: ${topicTitle}` : "Тема плана"}
            </Link>
          ) : null}
        </div>
        <button type="button" className="rounded-xl p-2 hover:bg-[var(--background)]" onClick={close} aria-label="Закрыть"><X className="h-5 w-5" /></button>
      </header>
      <div className="min-h-0 flex-1 overflow-auto p-5">
        {materialLoading ? (
          <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-2xl bg-[var(--background)] p-8 text-sm text-[var(--muted)]">
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Открываю материал…
          </div>
        ) : materialError ? (
          <p role="alert" className="rounded-2xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] p-4 text-sm text-[var(--status-warn-fg)]">
            {materialError}
          </p>
        ) : (
          <MaterialDocument material={activeMaterial} />
        )}
      </div>
      <footer className="flex flex-wrap items-center justify-between gap-3 border-t bg-[var(--background)] px-5 py-4">
        {/* Внутренний путь файла студенту не показываем: только формат (B-122, B-212). */}
        <span className="text-xs text-[var(--muted)]">
          {sourceFormat(activeMaterial.source) ? `Оригинал: .${sourceFormat(activeMaterial.source)}` : "Оригинал не приложен"}
        </span>
        <div className="flex gap-2">
          {activeMaterial.source?.download_url ? (
            <a
              href={activeMaterial.source.download_url}
              target="_blank"
              rel="noreferrer"
              aria-label={`${originalLinkLabel(activeMaterial.source)} — ${String(activeMaterial.source?.file_name || activeMaterial.title || "материал")}`}
              className="btn-pill inline-flex items-center gap-2 text-sm"
            >
              <ExternalLink className="h-4 w-4" aria-hidden /> {originalLinkLabel(activeMaterial.source)}
            </a>
          ) : null}
          <button type="button" className="btn-primary text-sm" onClick={close}>Закрыть</button>
        </div>
      </footer>
    </Modal>
  );
}
