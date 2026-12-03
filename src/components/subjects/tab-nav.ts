/**
 * Арифметика ряда вкладок без React: клавиатура (B-165) и края прокрутки
 * (B-158). Вынесено отдельно, чтобы проверяться тестом без браузера.
 */

/** Клавиши, которыми управляется горизонтальный tablist по WAI-ARIA Tabs. */
export const TAB_KEYS = ["ArrowRight", "ArrowLeft", "Home", "End"] as const;

/**
 * Какой индекс вкладки станет активным после нажатия клавиши.
 * `null` — клавиша не наша, обработчик не должен её перехватывать.
 * Переход по кругу: на последней вкладке ArrowRight ведёт на первую.
 */
export function nextTabIndex(current: number, key: string, total: number): number | null {
  if (!Number.isFinite(total) || total <= 0) return null;
  const from = Number.isFinite(current) ? Math.min(Math.max(current, 0), total - 1) : 0;
  switch (key) {
    case "ArrowRight":
      return (from + 1) % total;
    case "ArrowLeft":
      return (from - 1 + total) % total;
    case "Home":
      return 0;
    case "End":
      return total - 1;
    default:
      return null;
  }
}

export type ScrollEdges = { left: boolean; right: boolean };

/**
 * Какие края ряда прокручены — по ним рисуются градиенты-подсказки.
 * `tolerance` гасит дрожание субпиксельной прокрутки на мобильных.
 */
export function tabScrollEdges(
  metrics: { scrollLeft: number; scrollWidth: number; clientWidth: number },
  tolerance = 2,
): ScrollEdges {
  const { scrollLeft, scrollWidth, clientWidth } = metrics;
  if (!Number.isFinite(scrollLeft) || !Number.isFinite(scrollWidth) || !Number.isFinite(clientWidth)) {
    return { left: false, right: false };
  }
  const max = Math.max(0, scrollWidth - clientWidth);
  return {
    left: scrollLeft > tolerance,
    right: max > tolerance && scrollLeft < max - tolerance,
  };
}

/** Есть ли вообще что прокручивать: одна строка без переполнения — молчим. */
export function tabScrollOverflows(metrics: { scrollWidth: number; clientWidth: number }, tolerance = 2): boolean {
  if (!Number.isFinite(metrics.scrollWidth) || !Number.isFinite(metrics.clientWidth)) return false;
  return metrics.scrollWidth - metrics.clientWidth > tolerance;
}
