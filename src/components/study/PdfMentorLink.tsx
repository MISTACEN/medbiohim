"use client";

/**
 * У-807: ссылка «Открыть в PdfMentor» с учебным контекстом.
 *
 * Компонент не открывает второй PDF-viewer: он лишь передаёт предмет, тему,
 * документ, страницу/фрагмент и исходную ссылку MEDBIOHIM в PdfMentor.
 * Подключать туда, где студент изучает тему или вопрос (например, страница
 * занятия `/subjects/[id]/lesson/[n]` — см. TopicPage).
 */
import { ExternalLink } from "lucide-react";
import {
  PDFMENTOR_BASE,
  buildPdfMentorUrl,
  describePdfMentorContext,
  type PdfMentorContext,
} from "@/lib/pdfmentor";

export function PdfMentorLink({
  context,
  className = "",
}: {
  context: PdfMentorContext;
  className?: string;
}) {
  const href = buildPdfMentorUrl(PDFMENTOR_BASE, context);
  const summary = describePdfMentorContext(context);

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--card)] p-3 ${className}`.trim()}
      data-testid="pdfmentor-link"
    >
      <p className="text-xs text-[var(--muted)]" data-testid="pdfmentor-context">
        {summary ? `В PdfMentor: ${summary}` : "Передать в PdfMentor без дополнительного контекста"}
      </p>
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-2 rounded-xl border border-[var(--border)] px-3 py-2 text-xs font-semibold text-[var(--primary)] transition hover:border-[var(--primary)]"
      >
        Открыть в PdfMentor
        <ExternalLink className="h-4 w-4" />
      </a>
    </div>
  );
}

export default PdfMentorLink;
