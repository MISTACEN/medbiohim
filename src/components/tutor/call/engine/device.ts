/**
 * Признак «телефон/планшет» для мобильных ограничений звонка:
 * на Android микрофон эксклюзивен, поэтому на время чтения ответа
 * распознавание останавливается (`docs/VOICE-CALL-MOBILE.md`, п. 1).
 */

export const MOBILE_POINTER_QUERY = "(pointer: coarse)";

/** Грубый указатель (палец) — значит микрофон и динамик делят одно устройство. */
export function isMobilePointer(): boolean {
  if (typeof window === "undefined") return false;
  if (typeof window.matchMedia !== "function") return false;
  try {
    return Boolean(window.matchMedia(MOBILE_POINTER_QUERY)?.matches);
  } catch {
    return false;
  }
}
