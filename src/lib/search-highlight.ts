/**
 * Подсветка совпадения в глубоких ссылках поиска (У-813).
 *
 * Поиск ведёт на конкретный результат (`/lectures/<id>`, `/practice?question=<id>`,
 * `/atlas?card=<id>`), поэтому запрос передаётся дальше параметром `highlight`
 * (старые ссылки с `?q=` тоже понимаются). Здесь — чистые функции разбора и
 * DOM-подсветка уже отрендеренного текста; React-обёртка — в
 * `@/components/search/HighlightedText`.
 */

export const HIGHLIGHT_MARK_ATTR = "data-search-highlight";
export const HIGHLIGHT_MARK_SELECTOR = `mark[${HIGHLIGHT_MARK_ATTR}]`;

/** Максимальная длина подсвечиваемого запроса: не тащим в DOM простыню. */
const MAX_QUERY_LENGTH = 120;

type ParamsLike = { get(key: string): string | null } | null | undefined;

/** Достаёт запрос для подсветки из `highlight` (приоритет) или `q`. */
export function readHighlightQuery(params: ParamsLike): string {
  if (!params) return "";
  const raw = String(params.get("highlight") ?? params.get("q") ?? "");
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, MAX_QUERY_LENGTH).trim();
}

/** То же, но из `window.location.search` (для страниц без useSearchParams). */
export function readHighlightFromLocation(): string {
  if (typeof window === "undefined") return "";
  try {
    return readHighlightQuery(new URLSearchParams(window.location.search));
  } catch {
    return "";
  }
}

/**
 * Слова запроса для подсветки: по словам, а не одной фразой — поиск «кровь
 * мазок» находит страницу, где эти слова стоят в разных местах.
 */
export function highlightTerms(query: string): string[] {
  const seen = new Set<string>();
  const text = String(query || "").toLowerCase().replace(/ё/g, "е");
  for (const token of text.split(/[^\p{L}\p{N}]+/u)) {
    if (token.length >= 2 && !seen.has(token)) seen.add(token);
  }
  // Запрос без «слов» (односимвольные, спецсимволы: «c++ (a) [b]») не должен
  // пропадать совсем — ищем его как обычную подстроку, без regex-магии.
  if (!seen.size) {
    const literal = text.replace(/\s+/g, " ").trim();
    if (literal.length >= 2) seen.add(literal);
  }
  return [...seen].sort((a, b) => b.length - a.length || a.localeCompare(b, "ru"));
}

/** Диапазоны совпадений в исходной строке (индексы не смещаются). */
function findRanges(text: string, terms: string[]): Array<[number, number]> {
  if (!text || !terms.length) return [];
  const lower = text.toLowerCase().replace(/ё/g, "е");
  // Регистр в редких юникод-случаях может менять длину строки — такие узлы
  // пропускаем, чтобы не порезать текст по неверным индексам.
  if (lower.length !== text.length) return [];
  const raw: Array<[number, number]> = [];
  for (const term of terms) {
    let from = 0;
    while (from <= lower.length - term.length) {
      const index = lower.indexOf(term, from);
      if (index < 0) break;
      raw.push([index, index + term.length]);
      from = index + term.length;
    }
  }
  raw.sort((a, b) => a[0] - b[0] || b[1] - a[1]);
  const merged: Array<[number, number]> = [];
  for (const [start, end] of raw) {
    const last = merged[merged.length - 1];
    if (last && start <= last[1]) last[1] = Math.max(last[1], end);
    else merged.push([start, end]);
  }
  return merged;
}

export type HighlightPart = { text: string; hit: boolean };

/** Режет строку на куски «совпадение / не совпадение» для React-рендера. */
export function splitHighlightParts(text: string, query: string): HighlightPart[] {
  const value = String(text ?? "");
  const terms = highlightTerms(query);
  if (!value || !terms.length) return value ? [{ text: value, hit: false }] : [];
  const ranges = findRanges(value, terms);
  if (!ranges.length) return [{ text: value, hit: false }];
  const parts: HighlightPart[] = [];
  let cursor = 0;
  for (const [start, end] of ranges) {
    if (start > cursor) parts.push({ text: value.slice(cursor, start), hit: false });
    parts.push({ text: value.slice(start, end), hit: true });
    cursor = end;
  }
  if (cursor < value.length) parts.push({ text: value.slice(cursor), hit: false });
  return parts;
}

/** Добавляет `highlight=<query>` к ссылке результата, сохраняя её параметры и якорь. */
export function appendHighlightParam(href: string, query: string): string {
  const clean = String(query ?? "").trim();
  if (!clean || !href) return href;
  const hashIndex = href.indexOf("#");
  const base = hashIndex >= 0 ? href.slice(0, hashIndex) : href;
  const hash = hashIndex >= 0 ? href.slice(hashIndex) : "";
  if (/([?&])highlight=/.test(base)) return href;
  const separator = base.includes("?") ? "&" : "?";
  return `${base}${separator}highlight=${encodeURIComponent(clean)}${hash}`;
}

const SKIP_TAGS = new Set([
  "SCRIPT", "STYLE", "NOSCRIPT", "TEMPLATE", "TEXTAREA", "INPUT", "SELECT",
  "OPTION", "MARK", "CODE", "PRE", "SVG", "CANVAS",
]);

function isHighlightableText(node: Text, root: HTMLElement): boolean {
  const parent = node.parentElement;
  if (!parent) return false;
  let element: HTMLElement | null = parent;
  while (element && element !== root.parentElement) {
    if (SKIP_TAGS.has(element.tagName)) return false;
    if (element.hasAttribute("data-no-highlight")) return false;
    if (element.hasAttribute(HIGHLIGHT_MARK_ATTR)) return false;
    element = element.parentElement;
  }
  return true;
}

/** Снимает ранее поставленные mark и сливает обратно текстовые узлы. */
export function clearHighlightInElement(root: HTMLElement | null | undefined): void {
  if (!root) return;
  root.querySelectorAll(HIGHLIGHT_MARK_SELECTOR).forEach((mark) => {
    const parent = mark.parentNode;
    if (!parent) return;
    while (mark.firstChild) parent.insertBefore(mark.firstChild, mark);
    parent.removeChild(mark);
  });
  root.normalize();
}

/**
 * Подсвечивает совпадения внутри уже отрендеренного HTML (markdown лекции,
 * формулы, ответы). Возвращает число подсвеченных фрагментов.
 */
export function highlightInElement(root: HTMLElement | null | undefined, query: string): number {
  if (!root || typeof document === "undefined") return 0;
  clearHighlightInElement(root);
  const terms = highlightTerms(query);
  if (!terms.length) return 0;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  let current = walker.nextNode();
  while (current) {
    if (current.nodeType === Node.TEXT_NODE) nodes.push(current as Text);
    current = walker.nextNode();
  }
  let count = 0;
  for (const node of nodes) {
    const value = node.nodeValue || "";
    if (!value.trim() || !isHighlightableText(node, root)) continue;
    const ranges = findRanges(value, terms);
    if (!ranges.length) continue;
    const fragment = document.createDocumentFragment();
    let cursor = 0;
    for (const [start, end] of ranges) {
      if (start > cursor) fragment.appendChild(document.createTextNode(value.slice(cursor, start)));
      const mark = document.createElement("mark");
      mark.setAttribute(HIGHLIGHT_MARK_ATTR, "true");
      mark.className = "search-highlight";
      mark.style.backgroundColor = "var(--status-warn-bg)";
      mark.style.color = "inherit";
      mark.style.borderRadius = "0.25rem";
      mark.style.padding = "0 0.1em";
      mark.textContent = value.slice(start, end);
      fragment.appendChild(mark);
      cursor = end;
      count += 1;
    }
    if (cursor < value.length) fragment.appendChild(document.createTextNode(value.slice(cursor)));
    node.parentNode?.replaceChild(fragment, node);
  }
  return count;
}

/** Раскрывает свёрнутые блоки (details) вокруг первого совпадения и прокручивает к нему. */
export function revealFirstHighlight(root: HTMLElement | null | undefined): HTMLElement | null {
  if (!root) return null;
  const mark = root.querySelector(HIGHLIGHT_MARK_SELECTOR) as HTMLElement | null;
  if (!mark) return null;
  let element: HTMLElement | null = mark.parentElement;
  while (element && element !== root.parentElement) {
    if (element.tagName === "DETAILS") (element as HTMLDetailsElement).open = true;
    element = element.parentElement;
  }
  if (typeof mark.scrollIntoView === "function") {
    try {
      mark.scrollIntoView({ block: "center" });
    } catch {
      /* в jsdom и старых движках — не критично */
    }
  }
  return mark;
}
