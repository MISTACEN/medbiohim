"use client";

/**
 * Понятный экран отказа для маршрутов практики и тестов (B-108).
 *
 * Раньше `/tests/bank/[id]` показывал только строку ошибки без действия,
 * `/tests/attempt/[id]` — «Не удалось начать» без повтора, а
 * `/tests/methodical/[id]` при 401/403/404 молча уводил в другой раздел.
 * Здесь один словарь: код ответа → заголовок, объяснение и действие.
 */
import { useEffect } from "react";
import Link from "next/link";
import { AlertTriangle, LogIn, RotateCcw } from "lucide-react";

export type ApiFailure = { code?: string; message?: string } | string | null | undefined;

export type RouteFailureInfo = {
  title: string;
  message: string;
  /** Основное действие: повторить запрос, войти заново или вернуться. */
  action: "retry" | "login" | "back";
  backHref: string;
  backLabel: string;
  /** HTTP-статус или код ответа — только для лога, в интерфейс не идёт. */
  status?: number | string;
};

function codeOf(error: ApiFailure): string {
  if (!error) return "";
  if (typeof error === "string") return error.trim().toUpperCase();
  return String(error.code || "").trim().toUpperCase();
}

function messageOf(error: ApiFailure): string {
  if (!error) return "";
  if (typeof error === "string") return error.trim();
  return String(error.message || "").trim();
}

/**
 * Код/статус ошибки → экран. Русский текст сервера сохраняется, машинные
 * строки заменяются понятным объяснением; 404 не предлагает «Повторить»,
 * потому что повтор того же адреса даст тот же ответ.
 */
export function describeRouteFailure(
  error: ApiFailure,
  options: { status?: number; backHref?: string; backLabel?: string } = {},
): RouteFailureInfo {
  const code = codeOf(error);
  const status = Number(options.status || 0);
  const raw = messageOf(error);
  const technical = !raw || !/[А-Яа-яЁё]/.test(raw);
  const backHref = options.backHref || "/tests";
  const backLabel = options.backLabel || "К тестам";

  if (code === "UNAUTHORIZED" || status === 401) {
    return {
      title: "Нужно войти заново",
      message: "Сессия истекла. Войдите — открытая страница сохранится, и вы продолжите с того же места.",
      action: "login",
      backHref: "/login",
      backLabel: "Войти",
      status: status || code,
    };
  }
  if (code === "FORBIDDEN" || status === 403) {
    return {
      title: "Нет доступа к разделу",
      message: "У вашей учётной записи нет прав на этот материал. Вернитесь назад или войдите под другой учётной записью.",
      action: "retry",
      backHref,
      backLabel,
      status: status || code,
    };
  }
  if (code === "NOT_FOUND" || status === 404) {
    return {
      title: "Материал не найден",
      message: "Возможно, тест удалили или перенесли в другой раздел. Откройте список тестов и выберите банк заново.",
      action: "back",
      backHref,
      backLabel,
      status: status || code,
    };
  }
  return {
    title: "Не удалось загрузить раздел",
    message:
      !technical
        ? raw
        : "Сервер не ответил. Проверьте соединение и нажмите «Повторить» — данные не потеряны.",
    action: "retry",
    backHref,
    backLabel,
    status: status || code || undefined,
  };
}

/** Технический код уходит в консоль, чтобы дефект можно было разобрать. */
export function logRouteFailure(scope: string, info: RouteFailureInfo): void {
  console.error(`[route:${scope}]`, info.status ?? "", info.title);
}

export function RouteFailure({
  info,
  onRetry,
  scope = "tests",
}: {
  info: RouteFailureInfo;
  onRetry?: () => void;
  scope?: string;
}) {
  useEffect(() => {
    logRouteFailure(scope, info);
    // Логируем один раз на смену статуса/заголовка, а не каждый рендер.
  }, [scope, info.status, info.title, info.message]);

  const retryButton = onRetry ? (
    <button type="button" onClick={onRetry} className="btn-primary inline-flex min-h-11 items-center gap-2">
      <RotateCcw aria-hidden="true" className="h-4 w-4" /> Повторить
    </button>
  ) : null;
  const loginLink = (
    <Link href="/login" className="btn-primary inline-flex min-h-11 items-center gap-2">
      <LogIn aria-hidden="true" className="h-4 w-4" /> Войти
    </Link>
  );

  return (
    <div className="mx-auto max-w-2xl py-6">
      <div className="card p-8 text-center" role="alert">
        <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]">
          <AlertTriangle aria-hidden="true" className="h-5 w-5" />
        </div>
        <h1 className="mt-3 text-lg font-bold text-[var(--text)]">{info.title}</h1>
        <p className="mx-auto mt-2 max-w-md text-sm text-[var(--muted)]">{info.message}</p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
          {info.action === "login" ? loginLink : null}
          {info.action === "retry" ? retryButton : null}
          {info.action === "back" ? (
            <Link href={info.backHref} className="btn-primary inline-flex min-h-11 items-center">
              {info.backLabel}
            </Link>
          ) : null}
          {info.action === "retry" ? (
            <Link href={info.backHref} className="btn-secondary inline-flex min-h-11 items-center">
              {info.backLabel}
            </Link>
          ) : null}
        </div>
      </div>
    </div>
  );
}
