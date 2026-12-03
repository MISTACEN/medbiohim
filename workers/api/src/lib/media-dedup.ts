/**
 * Рисунки к вопросу без повторов.
 *
 * В банках архива одна и та же картинка встречается дважды: импортёр вырезал
 * и фрагмент, и всю страницу, но оба элемента указывают на один файл. Студент
 * видел картинку два раза, второй раз — обрезанную страницу. Повтор по url
 * схлопываем, сохраняя первый элемент вместе с его подписью.
 */
export type MediaLike = { url?: string | null } & Record<string, unknown>;

export function uniqueMedia<T extends MediaLike>(media: T[] | null | undefined): T[] {
  if (!Array.isArray(media) || !media.length) return [];
  const seen = new Set<string>();
  const out: T[] = [];
  for (const entry of media) {
    if (!entry || typeof entry !== "object") continue;
    const url = typeof entry.url === "string" ? entry.url.trim() : "";
    if (!url) {
      // Элемент без url нечего дедуплицировать — но и показывать нечего.
      continue;
    }
    if (seen.has(url)) continue;
    seen.add(url);
    out.push(entry);
  }
  return out;
}
