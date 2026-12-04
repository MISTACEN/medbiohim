/**
 * HTML -> простой текст для портальных JSON (`cheatHtml`, `items[].html`,
 * `criteria.html`). Порталы хранят готовую вёрстку, а индексу нужен только
 * текст: теги, стили и скрипты знанием не являются.
 *
 * Правила: абзацы/заголовки/строки — переводом строки, ячейки таблиц —
 * табуляцией, пункты списков — «- ». Содержимое `<script>/<style>/<svg>`
 * выбрасывается целиком: это не текст документа.
 */

const ENTITIES = {
  amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ",
  mdash: "\u2014", ndash: "\u2013", laquo: "\u00ab", raquo: "\u00bb",
  ldquo: "\u201c", rdquo: "\u201d", lsquo: "\u2018", rsquo: "\u2019",
  hellip: "\u2026", copy: "\u00a9", deg: "\u00b0", plusmn: "\u00b1",
  times: "\u00d7", divide: "\u00f7", frac12: "\u00bd", shy: "", middot: "\u00b7",
  bull: "\u2022", rarr: "\u2192", larr: "\u2190", le: "\u2264", ge: "\u2265",
  ne: "\u2260", mu: "\u00b5", micro: "\u00b5", sub: "\u2082", sup: "\u00b2",
};

function codePoint(value) {
  if (!Number.isFinite(value) || value < 0 || value > 0x10ffff) return "";
  try {
    return String.fromCodePoint(value);
  } catch {
    return "";
  }
}

export function decodeEntities(text) {
  return String(text ?? "")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => codePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => codePoint(parseInt(dec, 10)))
    .replace(/&([a-z][a-z0-9]*);/gi, (whole, name) => {
      const key = name.toLowerCase();
      return Object.prototype.hasOwnProperty.call(ENTITIES, key) ? ENTITIES[key] : whole;
    });
}

/** Схлопывает пробелы и пустые строки, не трогая границы абзацев. */
export function tidyText(text) {
  return String(text ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/^\s+|\s+$/g, "");
}

export function htmlToText(html) {
  let text = String(html ?? "");
  if (!text.trim()) return "";
  text = text.replace(/<!--[\s\S]*?-->/g, " ");
  text = text.replace(/<(script|style|noscript|template|svg)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ");
  text = text.replace(/<\s*br\s*\/?>/gi, "\n");
  text = text.replace(/<\s*hr\s*\/?>/gi, "\n");
  text = text.replace(/<\/\s*(p|div|section|article|header|footer|blockquote|pre|figure|figcaption|h[1-6])\s*>/gi, "\n\n");
  text = text.replace(/<\s*(p|div|section|article|header|footer|blockquote|pre|figure|figcaption|h[1-6])\b[^>]*>/gi, "\n\n");
  text = text.replace(/<\s*li\b[^>]*>/gi, "\n- ");
  text = text.replace(/<\/\s*li\s*>/gi, "\n");
  text = text.replace(/<\/\s*(ul|ol)\s*>/gi, "\n\n");
  text = text.replace(/<\s*tr\b[^>]*>/gi, "\n");
  text = text.replace(/<\s*(td|th)\b[^>]*>/gi, "");
  text = text.replace(/<\/\s*(td|th)\s*>/gi, "\t");
  text = text.replace(/<[^>]+>/g, "");
  return tidyText(decodeEntities(text));
}
