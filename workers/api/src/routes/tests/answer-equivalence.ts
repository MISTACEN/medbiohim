/**
 * Эквивалентность коротких химических обозначений.
 *
 * Эталон кафедры часто записан символом («-I», «+M», «E»), а студент отвечает
 * названием («индуктивный», «мезомерный», «транс»). Это один и тот же ответ:
 * проверять его моделью избыточно и опасно — модель требует дословного символа
 * и засчитывает верный ответ как ошибку. Здесь сравнение детерминированное:
 * если обозначения совпали, дальше ИИ не спрашиваем.
 */

const DASHES = /[\u2010\u2011\u2012\u2013\u2014\u2212]/g;

export function normalizeAnswer(raw: string): string {
  return String(raw ?? "")
    .toLowerCase()
    .replace(/ё/g, "е")
    .replace(DASHES, "-")
    .replace(/\s+/g, " ")
    .trim();
}

export type EffectTag = { kind: "inductive" | "mesomeric"; sign: "+" | "-" | null };

/** Метка «какой эффект и с каким знаком» из символа или названия. */
export function effectTags(raw: string): EffectTag[] {
  const text = normalizeAnswer(raw);
  if (!text) return [];
  const tags: EffectTag[] = [];
  const sign = (symbol: "i" | "m"): "+" | "-" | null => {
    if (new RegExp(`(^|[^a-zа-я])[-+]\\s*${symbol}([^a-zа-я]|$)`).test(text)) {
      return new RegExp(`(^|[^a-zа-я])-\\s*${symbol}([^a-zа-я]|$)`).test(text) ? "-" : "+";
    }
    if (/отрицательн/.test(text)) return "-";
    if (/положительн/.test(text)) return "+";
    return null;
  };
  if (/индуктив/.test(text) || /(^|[^a-zа-я])[-+]?\s*i([^a-zа-я]|$)/.test(text)) {
    tags.push({ kind: "inductive", sign: sign("i") });
  }
  if (/мезомер|сопряж/.test(text) || /(^|[^a-zа-я])[-+]?\s*m([^a-zа-я]|$)/.test(text)) {
    tags.push({ kind: "mesomeric", sign: sign("m") });
  }
  return tags;
}

/**
 * Совпадают ли ответ и эталон по обозначению эффекта.
 * Знак сравнивается только когда он назван в обоих ответах: «индуктивный» и
 * «-I» — одно и то же, а «+I» и «-I» — нет.
 */
export function answersEquivalent(answer: string, reference: string): boolean {
  const left = effectTags(answer);
  const right = effectTags(reference);
  if (!left.length || !right.length) return false;
  return left.some((a) =>
    right.some((b) => a.kind === b.kind && (a.sign === null || b.sign === null || a.sign === b.sign)),
  );
}

/** Пояснение студенту, когда ответ засчитан по эквивалентности. */
export function equivalenceReason(answer: string, reference: string): string {
  return `«${String(answer).trim()}» — то же обозначение, что «${String(reference).trim()}» в эталоне`;
}
