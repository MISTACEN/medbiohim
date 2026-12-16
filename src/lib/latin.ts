/**
 * Поиск латинских терминов в тексте вопроса для подсказок (У-786).
 *
 * Слово — только латинские буквы (A–Z); русский текст и цифры не трогаем.
 * Регистр не важен: «Hepar» и «hepar» находятся одинаково.
 */
import { LATIN_GLOSSARY, type LatinEntry } from "@/data/latin-glossary";

export type LatinMatch = {
  start: number;
  end: number;
  /** Как слово написано в тексте. */
  form: string;
  entry: LatinEntry;
};

const BY_FORM: Map<string, LatinEntry> = (() => {
  const map = new Map<string, LatinEntry>();
  for (const entry of LATIN_GLOSSARY) {
    const forms = entry.forms && entry.forms.length ? entry.forms : [entry.latin];
    for (const form of forms) {
      const key = form.trim().toLowerCase();
      if (key && !map.has(key)) map.set(key, entry);
    }
  }
  return map;
})();

export function findLatinTerms(text: string): LatinMatch[] {
  const source = String(text || "");
  if (!source) return [];
  const out: LatinMatch[] = [];
  const re = /[A-Za-z]+/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(source)) !== null) {
    const entry = BY_FORM.get(match[0].toLowerCase());
    if (!entry) continue;
    out.push({ start: match.index, end: match.index + match[0].length, form: match[0], entry });
  }
  return out;
}

/** Подпись подсказки: «лат. hepar, hepatis — печень». */
export function latinHintText(entry: LatinEntry): string {
  return `лат. ${entry.latin} — ${entry.meaning}`;
}
