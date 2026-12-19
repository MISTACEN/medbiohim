/**
 * Медиа-контракт (MIGRATE-8, шаг 1).
 *
 * Значение медиа — ключ объекта в публичном бакете: без хоста и без ведущего
 * «/» (`content/chem/images/q-17.webp`, `library/physiology/cns.doc`).
 * URL собирается из `NEXT_PUBLIC_MEDIA_BASE_URL`; при пустом env поведение
 * прежнее — `"/" + key`, то есть байт-в-байт старые пути `/content/...`,
 * `/library/...`, `/study/img/...`.
 */
export const MEDIA_BASE_URL = (process.env.NEXT_PUBLIC_MEDIA_BASE_URL || "").replace(/\/+$/, "");

/** Уже полный адрес: http(s), data: или blob: — не трогаем. */
const ABSOLUTE_MEDIA = /^(?:https?:|data:|blob:)/i;

/**
 * Значение медиа → URL: http(s)/data/blob — как есть; иначе ключ без ведущих
 * «/» → `${MEDIA_BASE_URL}/${key}` или `/${key}` при пустом env.
 * Пустое/нулевое значение → `""` (чтобы не появилось `<img src="">`).
 * Сегменты ключа не кодируются: ключи ASCII, кириллица в Storage даёт InvalidKey.
 */
export function mediaUrl(value: string | null | undefined): string {
  const raw = value == null ? "" : String(value);
  if (!raw.trim()) return "";
  if (ABSOLUTE_MEDIA.test(raw)) return raw;
  const key = raw.replace(/^\/+/, "");
  if (!key) return "";
  return MEDIA_BASE_URL ? `${MEDIA_BASE_URL}/${key}` : `/${key}`;
}

/**
 * Готовый HTML (старые импорты лекций, портал): локальные `src="/…"` и
 * `src='/…'` переводятся на базу медиа. Пустой env — строка не меняется.
 */
export function mediaHtml(html: string): string {
  const source = html == null ? "" : String(html);
  if (!MEDIA_BASE_URL) return source;
  return source.replace(/(\bsrc=)(["'])\/(?!\/)([^"']*)\2/g, (match, attr: string, quote: string, key: string) => {
    if (!key) return match;
    return `${attr}${quote}${MEDIA_BASE_URL}/${key}${quote}`;
  });
}

/**
 * Markdown: картинки с локальным путём `![alt](/…)` переводятся на базу медиа.
 * Пустой env — строка не меняется.
 */
export function mediaMarkdown(md: string): string {
  const source = md == null ? "" : String(md);
  if (!MEDIA_BASE_URL) return source;
  return source.replace(/(!\[[^\]]*\]\()\/(?!\/)([^)\s]+)/g, (_match, head: string, key: string) => `${head}${MEDIA_BASE_URL}/${key}`);
}
