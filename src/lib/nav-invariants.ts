/**
 * У-317: инвариант «пункт меню = существующий маршрут».
 *
 * Меню сайта, палитра Ctrl+K, якоря настроек и админка — это списки ссылок,
 * которые живут в коде отдельно от `src/app/**\/page.tsx`. Раньше пункт
 * добавляли в меню раньше страницы, и он отдавал 404 (B-175). Здесь чистые
 * функции без файловой системы: их вызывает инвариант-тест, читающий исходники
 * и проверяющий, что за каждой ссылкой стоит страница.
 */

/** Путь ссылки без query и якоря: `/tests?view=questions#top` → `/tests`. */
export function routePathFor(href: string): string {
  const raw = String(href ?? "").trim();
  if (!raw.startsWith("/")) return "";
  const path = raw.split("#")[0].split("?")[0];
  return path.replace(/\/+$/, "") || "/";
}

/** Файл страницы относительно `src/app` для ссылки: `/tests` → `tests/page.tsx`. */
export function routeFileFor(href: string): string {
  const path = routePathFor(href);
  if (!path) return "";
  return path === "/" ? "page.tsx" : `${path.slice(1)}/page.tsx`;
}

/** Литералы `href: "/…"` / `href="/…"` из исходника — все ссылки навигации файла. */
export function collectHrefLiterals(source: string): string[] {
  const out: string[] = [];
  const re = /\bhref\s*[:=]\s*\{?\s*["'`](\/[^"'`\s]*)["'`]/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(String(source ?? "")))) out.push(match[1]);
  return out;
}

/** Ссылки, для которых нет страницы (`exists` получает путь файла от `src/app`). */
export function missingNavRoutes(hrefs: readonly string[], exists: (routeFile: string) => boolean): string[] {
  const seen = new Set<string>();
  const missing: string[] = [];
  for (const href of hrefs) {
    const file = routeFileFor(href);
    if (!file || seen.has(file)) continue;
    seen.add(file);
    if (!exists(file)) missing.push(href);
  }
  return missing;
}

/**
 * Один маршрут — один пункт меню. Сравниваем ссылку целиком (с query):
 * `/tests` и `/tests?view=questions` — два разных экрана, а не дубль.
 */
export function duplicateHrefs(hrefs: readonly string[]): string[] {
  const seen = new Set<string>();
  const duplicates: string[] = [];
  for (const href of hrefs) {
    const value = String(href ?? "").trim();
    if (!value) continue;
    if (seen.has(value)) duplicates.push(value);
    else seen.add(value);
  }
  return duplicates;
}

/** Идентификаторы секций из списка якорей (`{ id: "section-x", label: "…" }`). */
export function collectAnchorIds(source: string): string[] {
  const out: string[] = [];
  const re = /\{\s*id:\s*["']([^"']+)["']\s*,\s*label:/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(String(source ?? "")))) out.push(match[1]);
  return out;
}

/** Якоря, на которые нет `id="…"` на странице — клик по чипу некуда прокрутить. */
export function missingAnchorTargets(ids: readonly string[], pageSource: string): string[] {
  const page = String(pageSource ?? "");
  return ids.filter((id) => !page.includes(`id="${id}"`) && !page.includes(`id='${id}'`));
}
