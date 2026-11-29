import type { DiagnosticumSession } from "@/lib/diagnosticum-api";

/**
 * Честное сообщение о неполной серии (P-137).
 *
 * Выбранные карточки могли не подойти (электронограмма, снимок без методички),
 * а в разделе могло не хватить препаратов. В обоих случаях студент видит, что
 * серия короче запроса, а не считает её полной.
 */
export function sessionNotice(session: DiagnosticumSession, requestedLength: number): string | null {
  if (session.missing?.length) {
    return `В серию не вошли ${session.missing.length} выбранных карточек: нужны снимок и методичка.`;
  }
  if (!session.truncated) return null;
  return `В серии ${session.items.length} из ${session.requested_length ?? requestedLength} вопросов: в разделе не хватило препаратов с методичкой.`;
}
