/**
 * У-316: словарь названий для «сырых» технических ключей.
 *
 * Студент не должен видеть внутренние слаги и имена провайдеров
 * (`preparation`, `unclassified`, `supabase`, `histology`) — они встречались в
 * крошках, метаданных поиска и шапке расписания и подрывали доверие к экрану.
 *
 * Здесь один чистый словарь без побочных эффектов: UI-модули спрашивают
 * `displayName(ключ)` и получают русское название (или пустую строку, если
 * ключ служебный и показывать его нельзя вовсе).
 */

/** Русские названия служебных ключей. Пустая строка — «не показывать». */
export const SERVICE_TOKEN_NAMES: Record<string, string> = {
  preparation: "Подготовка",
  "preparation-card": "Подготовка",
  unclassified: "Без раздела",
  // B-010: имя провайдера (Supabase) в интерфейсе не выводим.
  supabase: "",
  db: "",
  histology: "Гистология",
};

/** Ключи, которые нельзя показывать «как есть» — их всегда заменяет словарь. */
export const RAW_TOKENS: readonly string[] = ["preparation", "unclassified", "supabase", "histology"];

/** Нормализация ключа: нижний регистр, пробелы → подчёркивание. */
export function normalizeToken(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, "_");
}

/**
 * Человеческое название ключа.
 * - известный ключ → русское название (или "" для служебного);
 * - неизвестный → исходная строка без изменений (обрезаны пробелы).
 */
export function displayName(raw: unknown): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  const key = normalizeToken(value);
  if (key in SERVICE_TOKEN_NAMES) return SERVICE_TOKEN_NAMES[key];
  return value;
}

/** Служебный ключ, который не выводят вовсе (например, `supabase`). */
export function isHiddenToken(raw: unknown): boolean {
  return normalizeToken(raw) in SERVICE_TOKEN_NAMES && displayName(raw) === "";
}

/** Известный служебный ключ (иначе false) — для тестов и аудита. */
export function isRawToken(raw: unknown): boolean {
  return RAW_TOKENS.includes(normalizeToken(raw));
}
