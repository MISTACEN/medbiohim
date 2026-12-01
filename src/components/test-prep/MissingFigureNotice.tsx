"use client";

/**
 * Вопросы сборника часто ссылаются на рисунок: «(см. рисунок в сборнике)»,
 * «[структуры на стр. 11]». Если нарезка к вопросу не загружена, студент видит
 * текст без картинки и решает наугад. Компонент делает это явным: показывает,
 * что рисунок нужен и какой он страницы, вместо молчаливого пропуска.
 */

const FIGURE_HINT = /(рисун|структур[аыи]\s+на\s+стр|см\.\s*рисун|см\.\s*рис)/i;
const PAGE_REF = /(?:стр\.?|страниц[аы]?)\s*(\d{1,3})/i;

export function figurePageOf(text: string): number | null {
  const match = PAGE_REF.exec(String(text || ""));
  return match ? Number(match[1]) : null;
}

export function needsFigure(text: string): boolean {
  return FIGURE_HINT.test(String(text || ""));
}

export function MissingFigureNotice({ text, hasMedia }: { text: string; hasMedia: boolean }) {
  if (hasMedia || !needsFigure(text)) return null;
  const page = figurePageOf(text);
  return (
    <div className="rounded-xl border border-[var(--status-warn-border)] bg-[var(--status-warn-bg)] px-3 py-2 text-xs leading-snug text-[var(--status-warn-fg)]">
      <span className="font-semibold">К этому вопросу нужен рисунок из сборника{page ? `, стр. ${page}` : ""}.</span>{" "}
      Нарезка ещё не загружена — без неё варианты не сопоставить. Нажмите «Сообщить об ошибке» и укажите «Нет рисунка».
    </div>
  );
}
