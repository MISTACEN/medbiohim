/**
 * Возврат после входа должен оставаться внутри сайта: `next` приходит из адресной
 * строки, поэтому `https://…`, `//host` и `javascript:` недопустимы.
 */
export function safeNextPath(raw: string | null | undefined, fallback = "/"): string {
  const value = String(raw || "").trim();
  if (!value) return fallback;
  if (!value.startsWith("/")) return fallback;
  if (value.startsWith("//") || value.startsWith("/\\")) return fallback;
  if (/[\u0000-\u001f]/.test(value)) return fallback;
  return value;
}

/** Страницы, на которые возвращать бессмысленно (петля входа) или опасно. */
const NON_RETURNABLE = /^\/(?:login|register|auth)(?:[/?#]|$)/;

/**
 * Последний адрес, на котором пользователь был до перехода на вход (B-250).
 * Часть гейтов ведёт на `/login` простой ссылкой без `?next=`, поэтому возврат
 * не должен зависеть только от query-параметра.
 */
const LAST_PATH_KEY = "mb_last_path";

/** Запомнить текущий адрес (pathname + search) для возврата после входа. */
export function rememberLastPath(path: string | null | undefined): void {
  if (typeof window === "undefined") return;
  const value = String(path || "").trim();
  if (!value.startsWith("/") || NON_RETURNABLE.test(value)) return;
  try {
    window.sessionStorage.setItem(LAST_PATH_KEY, value);
  } catch {
    // Приватный режим: возврат возьмёт явный ?next= или "/".
  }
}

/** Последний запомненный адрес; пустая строка — его нет. */
export function lastVisitedPath(): string {
  if (typeof window === "undefined") return "";
  try {
    return safeNextPath(window.sessionStorage.getItem(LAST_PATH_KEY), "");
  } catch {
    return "";
  }
}

/**
 * Куда вернуть после входа: явный same-origin `?next=`, иначе последняя
 * страница, иначе `fallback`. На сам вход и auth-callback не возвращаем —
 * это петля.
 */
export function resolveLoginNext(rawNext: string | null | undefined, fallback = "/"): string {
  const explicit = safeNextPath(rawNext, "");
  if (explicit && !NON_RETURNABLE.test(explicit)) return explicit;
  const visited = lastVisitedPath();
  if (visited && !NON_RETURNABLE.test(visited)) return visited;
  return safeNextPath(fallback, "/");
}
