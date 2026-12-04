/**
 * Адресная строка как состояние интерфейса: режимы страницы (`scope`, `mode`)
 * живут в query, чтобы ссылку можно было переслать. `history` может быть
 * недоступен (SSR, песочница) — тогда состояние остаётся только в React.
 */
export function setQueryParam(name: string, value: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const url = new URL(window.location.href);
    if (value === null) url.searchParams.delete(name);
    else url.searchParams.set(name, value);
    window.history.replaceState(null, "", url.toString());
  } catch {
    // Адрес вторичен: переключатель уже обновлён в состоянии компонента.
  }
}
