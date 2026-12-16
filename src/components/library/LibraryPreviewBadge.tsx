"use client";

/**
 * Бейдж предпросмотра на карточке файла библиотеки (стр. 88).
 *
 * Не рендерит документ — это делает File Engine на экране чтения. Бейдж
 * заранее говорит, что будет при открытии: «откроется здесь», «после
 * конвертации» или «только скачивание». Решение — из чистого модуля
 * `libraryPreview`, оформление — только токены темы.
 */
import { Download, FileQuestion, Presentation, SquareArrowOutUpRight } from "lucide-react";
import { previewDecision, previewFormatLabel, type PreviewKind } from "@/lib/libraryPreview";

const KIND_ICON: Record<PreviewKind, typeof SquareArrowOutUpRight> = {
  inline: SquareArrowOutUpRight,
  conversion: Presentation,
  download_only: Download,
};

const KIND_TONE: Record<PreviewKind, string> = {
  inline: "border-[var(--status-ok-border)] bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]",
  conversion: "border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]",
  download_only: "border-[var(--border)] bg-[var(--card)] text-[var(--muted)]",
};

export function LibraryPreviewBadge({
  name,
  mime,
  size,
}: {
  name: string;
  mime?: string | null;
  size?: number | null;
}) {
  const decision = previewDecision(name, mime, size);
  const Icon = KIND_ICON[decision.kind];
  const aria = `Предпросмотр: ${previewFormatLabel(name, mime)}. ${decision.label}`;
  return (
    <span
      data-testid="library-preview-badge"
      data-preview-kind={decision.kind}
      title={decision.label}
      aria-label={aria}
      className={`inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${KIND_TONE[decision.kind]}`}
    >
      <Icon className="h-3 w-3" aria-hidden="true" />
      {decision.kind === "inline" ? "откроется здесь" : decision.kind === "conversion" ? "после конвертации" : "только скачивание"}
    </span>
  );
}

/** Нераспознанный файл: тот же бейдж, но с явным вопросительным знаком. */
export function LibraryPreviewUnknown({ name }: { name: string }) {
  const decision = previewDecision(name);
  if (decision.kind !== "download_only") return null;
  return (
    <span
      data-testid="library-preview-unknown"
      className="inline-flex items-center gap-1 text-[11px] text-[var(--muted)]"
    >
      <FileQuestion className="h-3 w-3" aria-hidden="true" /> {decision.label}
    </span>
  );
}
