/**
 * Слаги предметов: алиасы старых коротких адресов и транслитерация кириллицы.
 * Вынесено из routes/subjects.ts (архитектурный лимит 400 строк).
 */
// Клиент канонизирует слаги (src/lib/subjectSlug.ts), а в БД могут лежать
// исходные слаги методички. Без алиасов на сервере GET /subjects/organic_chemistry
// отдавал 404, хотя предмет существовал под слагом chemistry_organic_physical.
const SLUG_ALIASES: Record<string, string> = {
  organic_chemistry: "chemistry_organic_physical",
  // QA54-SUBJ-CHEMISTRY-404: старый короткий адрес /subjects/chemistry и
  // /api/v1/subjects/chemistry давали 404 — ведём его к актуальному предмету.
  chemistry: "chemistry_organic_physical",
  histology: "histology_cytology",
};
// Кириллица раньше просто вырезалась, и все русские названия получали слаг
// "-" — дальше такие предметы не различить ни в адресе, ни при удалении.
const TRANSLIT: Record<string, string> = {
  а: "a", б: "b", в: "v", г: "g", д: "d", е: "e", ё: "e", ж: "zh", з: "z", и: "i", й: "y",
  к: "k", л: "l", м: "m", н: "n", о: "o", п: "p", р: "r", с: "s", т: "t", у: "u", ф: "f",
  х: "h", ц: "c", ч: "ch", ш: "sh", щ: "sch", ъ: "", ы: "y", ь: "", э: "e", ю: "yu", я: "ya",
};
export function slugify(raw: string): string {
  const transliterated = raw.trim().toLowerCase().split("").map((ch) => TRANSLIT[ch] ?? ch).join("");
  const slug = transliterated.replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 100);
  return slug || `subject-${Date.now().toString(36)}`;
}
export function slugVariants(raw: string): string[] {
  const variants = [raw];
  const alias = SLUG_ALIASES[raw];
  if (alias) variants.push(alias);
  for (const [short, long] of Object.entries(SLUG_ALIASES)) if (long === raw) variants.push(short);
  return variants;
}
