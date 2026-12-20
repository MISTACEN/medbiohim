/** Вспомогательные функции библиотеки группы: разбор ID и дата загрузки. */

/** Разбирает строку с ID (через пробел, запятую или `;`) без дублей. */
export function parseIds(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(/[\s,;]+/)) {
    const id = part.trim();
    if (id && !out.includes(id)) out.push(id);
  }
  return out;
}

/** Форматирует дату загрузки материала для карточки. */
export function formatUploadedAt(value: string): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleDateString("ru-RU", { day: "numeric", month: "long", year: "numeric" });
}
