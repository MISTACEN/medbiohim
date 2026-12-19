"use client";

/**
 * У-769: клиентские ошибки → Sentry (free), без установки `@sentry/nextjs`.
 *
 * Зачем без SDK: бесплатный тариф Sentry покрывает 5 000 событий в месяц, а
 * полный SDK добавляет ~30–40 kB к клиентскому бандлу и требует обёртки
 * `withSentryConfig` вокруг `next.config.ts`. Здесь тот же результат дешевле:
 * событие уходит напрямую в Envelope API Sentry (`/api/<project>/envelope/`)
 * обычным `fetch` с `keepalive` — один небольшой файл, ноль новых зависимостей.
 *
 * Что перехватывается:
 *  - `window` error — необработанные исключения (в т.ч. в обработчиках);
 *  - `unhandledrejection` — отклонённые промисы без catch;
 *  - ручные вызовы `reportClientError(err, { source: "react-boundary" })` из
 *    `src/app/error.tsx` / `global-error.tsx` и других мест.
 *
 * Включение: переменная окружения `NEXT_PUBLIC_SENTRY_DSN` (DSN проекта Sentry,
 * вида `https://<key>@o<org>.ingest.sentry.io/<project>`). Без неё всё молчит —
 * ни сети, ни ошибок. CSP `connect-src` для ingest-хоста добавляет `next.config.ts`
 * автоматически из той же переменной.
 *
 * Приватность: не отправляем query-строку (в ней бывают токены из писем и
 * редиректов), cookies (`credentials: "omit"`), тело запросов и данные
 * пользователя. В событии — только путь, User-Agent, build-id, тип/сообщение
 * ошибки и разобранный стек. В локальной разработке (localhost/127.0.0.1)
 * события не уходят совсем.
 *
 * Защита от шторма: одно и то же сообщение — не чаще раза в 30 секунд, всего
 * не больше 20 событий на загрузку страницы; шумовые ошибки браузера
 * (ResizeObserver loop, «Script error.», обрывы сети/офлайн, ошибки расширений)
 * отбрасываются до отправки.
 */

import { useEffect } from "react";
import { BUILD_VERSION } from "@/lib/build-version";

const MAX_EVENTS_PER_PAGE = 20;
const DEDUPE_WINDOW_MS = 30_000;
const MAX_STACK_LINES = 50;
const MAX_VALUE_LENGTH = 2000;

type ParsedDsn = {
  protocol: string;
  host: string;
  publicKey: string;
  projectId: string;
};

type NormalizedError = {
  type: string;
  value: string;
  stack?: string;
};

type StackFrame = {
  filename: string;
  abs_path: string;
  function: string;
  lineno: number;
  colno: number;
};

/** Контекст вызова из места перехвата. Всё необязательно. */
export type ClientErrorContext = {
  /** Откуда пришла ошибка: window.onerror, unhandledrejection, react-boundary, manual. */
  source?: string;
  /** Дополнительные теги Sentry (индексируются и ищутся в интерфейсе). */
  tags?: Record<string, string>;
  /** Доп. данные события (не индексируются). */
  extra?: Record<string, unknown>;
  level?: "fatal" | "error" | "warning" | "info";
};

function readDsn(): string {
  try {
    return (process.env.NEXT_PUBLIC_SENTRY_DSN || "").trim();
  } catch {
    return "";
  }
}

function parseDsn(raw: string): ParsedDsn | null {
  if (!raw) return null;
  try {
    const url = new URL(raw);
    const publicKey = url.username;
    const projectId = url.pathname.replace(/^\/+/, "").split("/")[0];
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
    if (!publicKey || !projectId || !url.hostname) return null;
    return {
      protocol: url.protocol,
      host: url.port ? `${url.hostname}:${url.port}` : url.hostname,
      publicKey,
      projectId,
    };
  } catch {
    return null;
  }
}

/** Envelope API: один запрос = один конверт с одним событием. */
function envelopeUrl(dsn: ParsedDsn): string {
  return `${dsn.protocol}//${dsn.host}/api/${dsn.projectId}/envelope/?sentry_key=${encodeURIComponent(dsn.publicKey)}&sentry_version=7`;
}

function newEventId(): string {
  const bytes = new Uint8Array(16);
  if (typeof crypto !== "undefined" && typeof crypto.getRandomValues === "function") {
    crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < bytes.length; i++) bytes[i] = Math.floor(Math.random() * 256);
  }
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function normalizeError(input: unknown): NormalizedError {
  if (input instanceof Error) {
    return {
      type: input.name || "Error",
      value: String(input.message || input.name || "Error").slice(0, MAX_VALUE_LENGTH),
      stack: input.stack,
    };
  }
  if (typeof input === "string") {
    return { type: "Message", value: input.slice(0, MAX_VALUE_LENGTH) };
  }
  if (input && typeof input === "object") {
    const withFields = input as { name?: unknown; message?: unknown; stack?: unknown };
    if (typeof withFields.message === "string" && withFields.message) {
      return {
        type: typeof withFields.name === "string" && withFields.name ? withFields.name : "Error",
        value: withFields.message.slice(0, MAX_VALUE_LENGTH),
        stack: typeof withFields.stack === "string" ? withFields.stack : undefined,
      };
    }
    try {
      return { type: "Object", value: JSON.stringify(input).slice(0, MAX_VALUE_LENGTH) };
    } catch {
      return { type: "Object", value: "[unserializable]" };
    }
  }
  return { type: "Message", value: String(input).slice(0, MAX_VALUE_LENGTH) };
}

/**
 * Строки стека V8/Gecko → кадры Sentry в порядке от старого вызова к новому.
 * Формат: `at fn (url:line:col)` или `at url:line:col`.
 */
function parseStack(stack?: string): StackFrame[] {
  if (!stack) return [];
  const frames: StackFrame[] = [];
  for (const line of stack.split("\n").slice(0, MAX_STACK_LINES)) {
    const match = line.match(/^\s*at\s+(?:(.+?)\s+\()?([^()\s]+):(\d+):(\d+)\)?\s*$/);
    if (!match) continue;
    const filename = match[2];
    const fnName = (match[1] || "<anonymous>").replace(/^async\s+/, "").trim();
    frames.push({
      filename,
      abs_path: filename,
      function: fnName || "<anonymous>",
      lineno: Number(match[3]),
      colno: Number(match[4]),
    });
  }
  return frames.reverse();
}

function environmentName(): string {
  const host = location.hostname;
  if (host === "localhost" || host === "127.0.0.1" || host === "::1" || host === "[::1]") return "development";
  const siteHost = (process.env.NEXT_PUBLIC_SITE_URL || process.env.NEXT_PUBLIC_APP_URL || "").replace(/^https?:\/\//, "").replace(/\/.*$/, "");
  if (siteHost && host === siteHost) return "production";
  // Vercel/Layero-превью и остальные хосты: не прод, но и не локальная машина.
  return "preview";
}

/** Шум, который не относится к нашему коду: до Sentry не доходит. */
function isIgnorableError(error: NormalizedError, source?: string): boolean {
  const message = error.value || "";
  if (!message && !error.stack) return true;
  const noise = [
    /^Script error\.?$/i,
    /ResizeObserver loop/i,
    /Hydration failed because/i, // дублируется React-границей и шумит на превью
    /^Failed to fetch$/i,
    /^Load failed$/i,
    /^NetworkError/i,
    /^Network request failed$/i,
    /^The operation was aborted/i,
    /^AbortError/i,
    /^Timeout/i,
    /^Importing a module script failed/i,
    /^error loading dynamically imported module/i,
    /^ChunkLoadError/i,
    /Loading chunk [\w-]+ failed/i,
    /^Non-Error promise rejection captured with value: (undefined|null)$/i,
  ];
  if (noise.some((re) => re.test(message))) return true;
  // Офлайн: сетевые фоллбеки — ожидаемое поведение PWA, не баг.
  if (typeof navigator !== "undefined" && navigator.onLine === false && /fetch|network|networkerror/i.test(message)) return true;
  // Ошибка из расширения браузера или из самого Sentry-трафика.
  const stackHead = (error.stack || "").split("\n").slice(1, 3).join("\n");
  if (/^(chrome|moz|safari|safari-web)-extension:/.test(stackHead) || /chrome-extension:\/\//.test(stackHead)) return true;
  if (source === "window.onerror" && /ingest\.[a-z0-9.-]*sentry\.io/i.test(stackHead)) return true;
  return false;
}

const recentSignatures = new Map<string, number>();
let sentOnThisPage = 0;

function signatureOf(error: NormalizedError): string {
  const firstFrame = (error.stack || "").split("\n")[1] || "";
  return `${error.type}|${error.value}|${firstFrame.trim().slice(0, 120)}`;
}

/** Дедупликация по сигнатуре + лимит событий на страницу. */
function allowSend(error: NormalizedError): boolean {
  if (sentOnThisPage >= MAX_EVENTS_PER_PAGE) return false;
  const now = Date.now();
  const signature = signatureOf(error);
  const last = recentSignatures.get(signature);
  if (last !== undefined && now - last < DEDUPE_WINDOW_MS) return false;
  // Не даём карте расти бесконечно на долгоживущей вкладке.
  if (recentSignatures.size > 200) {
    for (const [key, at] of recentSignatures) {
      if (now - at > DEDUPE_WINDOW_MS) recentSignatures.delete(key);
    }
  }
  recentSignatures.set(signature, now);
  sentOnThisPage++;
  return true;
}

function safeTags(tags?: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  if (!tags) return out;
  for (const [key, value] of Object.entries(tags).slice(0, 20)) {
    const text = String(value ?? "").slice(0, 200);
    if (/^[A-Za-z0-9_.:-]{1,32}$/.test(key) && text) out[key] = text;
  }
  return out;
}

function safeExtra(extra?: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!extra) return out;
  for (const [key, value] of Object.entries(extra).slice(0, 20)) {
    if (value === undefined || typeof value === "function") continue;
    if (typeof value === "string") out[key] = value.slice(0, 500);
    else if (typeof value === "number" || typeof value === "boolean" || value === null) out[key] = value;
  }
  return out;
}

function buildEvent(error: NormalizedError, context: ClientErrorContext): Record<string, unknown> {
  const frames = parseStack(error.stack);
  const handled = context.source !== "window.onerror" && context.source !== "unhandledrejection";
  const mechanismType =
    context.source === "window.onerror"
      ? "onerror"
      : context.source === "unhandledrejection"
        ? "onunhandledrejection"
        : "generic";
  const tags: Record<string, string> = {
    source: String(context.source || "manual").slice(0, 64),
    ...safeTags(context.tags),
  };
  if (BUILD_VERSION) tags.build = BUILD_VERSION.slice(0, 64);

  return {
    event_id: newEventId(),
    timestamp: Date.now() / 1000,
    platform: "javascript",
    logger: "medbiohim.web",
    level: context.level || "error",
    environment: environmentName(),
    release: BUILD_VERSION || undefined,
    transaction: location.pathname,
    request: {
      url: location.origin + location.pathname,
      headers: { "User-Agent": navigator.userAgent },
    },
    tags,
    extra: {
      ...safeExtra(context.extra),
      online: typeof navigator.onLine === "boolean" ? navigator.onLine : null,
      visibility: typeof document !== "undefined" ? document.visibilityState : null,
      viewport: `${window.innerWidth}x${window.innerHeight}`,
    },
    exception: {
      values: [
        {
          type: error.type,
          value: error.value,
          stacktrace: frames.length ? { frames } : undefined,
          mechanism: { type: mechanismType, handled },
        },
      ],
    },
  };
}

/** Один конверт Sentry: заголовок конверта, заголовок элемента, событие. */
function buildEnvelope(event: Record<string, unknown>): string {
  return (
    JSON.stringify({ event_id: event.event_id, sent_at: new Date().toISOString() }) +
    "\n" +
    JSON.stringify({ type: "event" }) +
    "\n" +
    JSON.stringify(event) +
    "\n"
  );
}

async function sendEnvelope(url: string, envelope: string): Promise<void> {
  try {
    // text/plain — CORS-безопасный тип: без preflight, конверт не читаем.
    await fetch(url, {
      method: "POST",
      body: envelope,
      headers: { "Content-Type": "text/plain;charset=UTF-8" },
      credentials: "omit",
      mode: "cors",
      keepalive: envelope.length < 60_000,
    });
  } catch {
    // CSP, офлайн, блокировщик — молчим: отчёт об ошибке не должен сам
    // порождать ошибку и цикл.
  }
}

/**
 * Отправить клиентскую ошибку в Sentry. Никогда не бросает и не ждёт ответа:
 * вызывается из обработчиков ошибок, где падение отчёта недопустимо.
 * Без `NEXT_PUBLIC_SENTRY_DSN` и на localhost — no-op.
 */
export function reportClientError(error: unknown, context: ClientErrorContext = {}): void {
  if (typeof window === "undefined") return;
  const dsn = parseDsn(readDsn());
  if (!dsn) return;
  const environment = environmentName();
  if (environment === "development") return;
  try {
    const normalized = normalizeError(error);
    if (isIgnorableError(normalized, context.source)) return;
    if (!allowSend(normalized)) return;
    const event = buildEvent(normalized, context);
    void sendEnvelope(envelopeUrl(dsn), buildEnvelope(event));
  } catch {
    // Любой сбой журналирования не должен ломать страницу.
  }
}

type ReportingWindow = Window & { __medbiohimErrorReportingInstalled?: boolean };

/**
 * Вешает глобальные обработчики `error` и `unhandledrejection`.
 * Идемпотентно: повторный вызов на той же странице ничего не добавляет.
 * Возвращает функцию отключения (для cleanup в React).
 */
export function installClientErrorReporting(): () => void {
  if (typeof window === "undefined") return () => {};
  const w = window as ReportingWindow;
  if (w.__medbiohimErrorReportingInstalled) return () => {};

  const onError = (event: ErrorEvent) => {
    // Ресурсные ошибки (img/script/link) приходят с event.target = элемент и без
    // event.error: у них нет стека, а 404 картинки — не клиентская ошибка кода.
    const target = event.target as (EventTarget & { tagName?: string }) | null;
    if (target && target !== window && typeof target.tagName === "string") return;
    if (!event.error && !event.message) return;
    const error = event.error instanceof Error
      ? event.error
      : { name: "Error", message: String(event.message || "Unknown error"), stack: undefined };
    reportClientError(error, {
      source: "window.onerror",
      extra: { filename: event.filename, lineno: event.lineno, colno: event.colno },
    });
  };

  const onRejection = (event: PromiseRejectionEvent) => {
    if (event.reason === undefined || event.reason === null) return;
    reportClientError(event.reason, { source: "unhandledrejection" });
  };

  window.addEventListener("error", onError);
  window.addEventListener("unhandledrejection", onRejection);
  w.__medbiohimErrorReportingInstalled = true;

  return () => {
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onRejection);
    w.__medbiohimErrorReportingInstalled = false;
  };
}

/**
 * Клиентский компонент-«пробка»: монтируется в корневом layout и один раз
 * включает перехват ошибок. Ничего не рисует.
 */
export function SentryClientInit(): null {
  useEffect(() => installClientErrorReporting(), []);
  return null;
}
