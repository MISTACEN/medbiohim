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
    // В старой русской нотации йод — это J (CH₃J, J₂), а эффект записывают
    // латинской I. Студент отвечает современным I, поэтому J и I равнозначны.
    .replace(/j/g, "i")
    .replace(/йод/g, "иод")
    // Греческие обозначения: студент пишет «пи-пи», «сигма-связь», эталон — π/σ.
    .replace(/π/g, "pi")
    .replace(/σ/g, "sigma")
    // \b в JS не считает кириллицу словом — границы задаём lookaround'ами.
    .replace(/(?<![а-яё])пи(?![а-яё])/g, "pi")
    .replace(/(?<![а-яё])сигма(?![а-яё])/g, "sigma")
    .replace(/[₀₁₂₃₄₅₆₇₈₉]/g, (ch) => String("₀₁₂₃₄₅₆₇₈₉".indexOf(ch)))
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Формульная запись ответа: без пробелов и знаков, кириллические двойники
 * латиницы (И₂ → I2, СН₃ → CH3) приводятся к латинице — студент может набрать
 * формулу русскими буквами, и это тот же ответ.
 */
const LOOKALIKE: Record<string, string> = {
  а: "a", в: "b", е: "e", к: "k", м: "m", н: "h", о: "o", р: "p",
  с: "c", т: "t", у: "y", х: "x", и: "i",
};

export function canonicalFormula(raw: string): string {
  // Запятая, пробел и дефис — один разделитель: «π,π», «пи-пи» и «пи пи»
  // описывают одно и то же. Знак (+/-) при этом сохраняется: «-I» и «+I»
  // остаются разными.
  const text = normalizeAnswer(raw).replace(/[,\s]+/g, "-").replace(/[^a-zа-я0-9+\-]/g, "");
  // Латинские двойники включаем только в формульной записи: там есть цифры и
  // нет русских слов, которые от такой замены могли бы исказиться.
  const formulaLike = /\d/.test(text) && !/[бгдзжлфцчшщъыьэюя]/.test(text);
  return formulaLike
    ? text.replace(/[а-я]/g, (ch) => LOOKALIKE[ch] ?? ch)
    : text;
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
  const leftText = canonicalFormula(answer);
  const rightText = canonicalFormula(reference);
  // Формулы и уравнения: различие только в J/I или индексах — тот же ответ.
  if (leftText && leftText === rightText) return true;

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
