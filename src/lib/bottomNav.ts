/**
 * Геометрия фиксированного нижнего меню (MobileNav) — одна формула на весь
 * проект.
 *
 * B-124/B-227: меню висит `fixed bottom-0` и перекрывает последние ~70 px
 * экрана. Кнопка, попавшая в эту полосу, визуально на месте, но тап уходит в
 * навигацию: `elementFromPoint` возвращает NAV, студент вылетает из теста.
 *
 * Значения обязаны совпадать с CSS (`--bottom-nav-height` в globals.css) и с
 * разметкой MobileNav: 6 px (`pt-1.5`) + 56 px (`min-h-14`) + безопасная зона.
 * Числа вынесены в TS, чтобы тест мог посчитать позиции без браузера:
 * jsdom не считает layout, а `env(safe-area-inset-bottom)` в нём равен нулю.
 */

/** 6 px отступа сверху + 56 px пункта меню. */
export const BOTTOM_NAV_BASE_HEIGHT = 62;
/** Меню не прижимается к краю уже этого зазора даже без «домашней полосы». */
export const BOTTOM_NAV_MIN_SAFE_AREA = 8;
/** Просвет между меню и липким рядом кнопок, чтобы палец не задевал навигацию. */
export const BOTTOM_NAV_GAP = 8;

/** Полная высота меню при заданной безопасной зоне (iPhone: 34 px). */
export function bottomNavHeight(safeAreaInset = 0): number {
  return BOTTOM_NAV_BASE_HEIGHT + Math.max(BOTTOM_NAV_MIN_SAFE_AREA, safeAreaInset);
}

/** Сколько места снизу нужно освободить контенту: меню + просвет. */
export function bottomNavClearance(safeAreaInset = 0): number {
  return bottomNavHeight(safeAreaInset) + BOTTOM_NAV_GAP;
}

/** Верхняя граница меню в координатах viewport. */
export function bottomNavTop(viewportHeight: number, safeAreaInset = 0): number {
  return viewportHeight - bottomNavHeight(safeAreaInset);
}

/** Ниже этой координаты кнопку уже перекрывает меню. */
export function contentBottomLimit(viewportHeight: number, safeAreaInset = 0): number {
  return bottomNavTop(viewportHeight, safeAreaInset) - BOTTOM_NAV_GAP;
}

/** Попадает ли прямоугольник кнопки в полосу меню. */
export function isCoveredByNav(
  rect: { top: number; bottom: number },
  viewportHeight: number,
  safeAreaInset = 0,
): boolean {
  const navTop = bottomNavTop(viewportHeight, safeAreaInset);
  return rect.bottom > navTop && rect.top < viewportHeight;
}

/**
 * Прямоугольник липкого ряда действий (`position: sticky` + `bottom`):
 * низ стоит на `bottomNavClearance` от низа экрана, то есть НАД меню.
 */
export function stickyCtaRect(
  ctaHeight: number,
  viewportHeight: number,
  safeAreaInset = 0,
): { top: number; bottom: number } {
  const bottom = viewportHeight - bottomNavClearance(safeAreaInset);
  return { top: bottom - ctaHeight, bottom };
}
