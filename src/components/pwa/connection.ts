/**
 * Экономия трафика (Save-Data) — один предикат для клиента, воркера и тестов.
 *
 * `navigator.connection` есть в Chrome/Edge/Opera/Android WebView (и в
 * Worker-navigator Chrome), в Safari/Firefox — нет: там `undefined`, и мы
 * считаем сеть быстрой, чтобы не ломать привычное поведение.
 *
 * `saveData` — явное предпочтение пользователя «экономить трафик»;
 * `effectiveType` slow-2g/2g/3g — узкий канал, по которому установка PWA
 * особенно чувствительна к лишним мегабайтам и батарее.
 */
export type NetworkInformationLike = {
  saveData?: boolean;
  effectiveType?: string;
};

/** Идёт ли экономия трафика: явная настройка или канал 2G/3G и медленнее. */
export function isDataSaver(connection: NetworkInformationLike | null | undefined): boolean {
  if (!connection) return false;
  if (connection.saveData) return true;
  const effectiveType = connection.effectiveType;
  return effectiveType === "slow-2g" || effectiveType === "2g" || effectiveType === "3g";
}

/** Текущий Network Information API, если браузер его отдаёт. */
export function readConnection(): NetworkInformationLike | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as unknown as { connection?: NetworkInformationLike }).connection;
}
