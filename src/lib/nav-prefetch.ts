/**
 * У-378: сайдбар не должен prefetch-ить тяжёлые разделы.
 *
 * `next/link` по умолчанию тянет маршрут, как только ссылка попала в
 * viewport. Для «Учёбы» (/study) и «Вуза и ЕИОС» (/university) это лишняя
 * работа: обе страницы собирают много данных, а кликают по ним реже, чем по
 * «Расписанию». Список — единый с мобильной навигацией (nav-config.ts),
 * поэтому правило одно для десктопа и телефона.
 *
 * Для остальных ссылок возвращаем `undefined` — Next работает как раньше
 * (prefetch по умолчанию), поведение не меняется.
 */

/** Разделы, которые из меню не прогреваются. */
export const NO_PREFETCH_HREFS: readonly string[] = ["/study", "/university"];

const noPrefetch = new Set<string>(NO_PREFETCH_HREFS);

/**
 * Значение пропа `prefetch` для ссылки меню:
 * `false` — не прогревать тяжёлый раздел, `undefined` — поведение Next по умолчанию.
 */
export function navPrefetch(href: string): false | undefined {
  return noPrefetch.has(href) ? false : undefined;
}
