/**
 * Проверки ключей объектного хранилища. Вынесены из `routes/storage.ts`,
 * чтобы файл маршрутов не выходил за архитектурный лимит строк.
 */
export function safeKey(value: string | null): string | null {
  if (!value || value.length > 500) return null;
  if (value.startsWith("/") || value.includes("\\") || value.split("/").some((part) => part === "." || part === "..")) return null;
  if (/[\u0000-\u001f\u007f]/u.test(value)) return null;
  return value;
}

/** shared/cards — фото карточек видят все авторизованные (обложки паков). */
export function canReadKey(key: string, userId: string): boolean {
  return key.startsWith(`users/${userId}/`) || key.startsWith("histology/") || key.startsWith("shared/cards/");
}

export function canDeleteKey(key: string, userId: string): boolean {
  return key.startsWith(`users/${userId}/`);
}
