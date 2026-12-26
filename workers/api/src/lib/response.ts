/** Frontend contract from src/lib/api.ts */
export type ApiSuccess<T> = {
  ok: true;
  data: T;
  requestId: string;
  stale?: boolean;
};

export type ApiErrorBody = {
  ok: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
};

export type ApiResult<T> = ApiSuccess<T> | ApiErrorBody;

export function requestId(): string {
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

/**
 * REL-001: единый request id на весь путь браузер → прокси → Worker.
 * Входящий x-request-id принимаем только безопасного вида (1..64 символов
 * [A-Za-z0-9._-]), иначе генерируем свой: клиент не может прислать мусор,
 * перевод строки или огромную строку в логи и заголовок ответа.
 */
export function normalizeRequestId(raw: string | null | undefined): string {
  const incoming = String(raw || "").trim();
  return /^[A-Za-z0-9._-]{1,64}$/.test(incoming) ? incoming : requestId();
}

export function ok<T>(data: T, rid?: string): ApiSuccess<T> {
  return { ok: true, data, requestId: rid ?? requestId() };
}

export function fail(
  code: string,
  message: string,
  status: number,
  rid?: string,
  details?: unknown
): { body: ApiErrorBody; status: number } {
  return {
    status,
    body: {
      ok: false,
      error: { code, message, ...(details !== undefined ? { details } : {}) },
      requestId: rid ?? requestId(),
    },
  };
}
