/**
 * Конфликт версий для PATCH-эндпоинтов, куда пишет офлайн-очередь
 * (OS-STORAGE-SYNC-2, OS-114, §20.1: «конфликты не перезаписываются молча»).
 *
 * Контракт:
 *  - клиент присылает версию, которую правил, одним из способов:
 *      тело:    `expected_version` (номер версии) или `base_updated_at` (ISO-время);
 *      заголовок: `If-Match: W/"<версия>"` / `"<версия>"` / `<версия>`.
 *    Нет ожидания, пустая строка или `*` — запись без проверки (старые клиенты).
 *  - сервер сравнивает ожидание с текущей версией записи (`updated_at`, иначе
 *    `version_no`); строки сравниваются после снятия кавычек и `W/`, ISO-время —
 *    по моменту, числа — как числа (`"3"` ≡ `3`).
 *  - не совпало → `409`, `error.code = "VERSION_CONFLICT"`,
 *    `error.details.current = { id, updated_at, version_no }`; тело записи НЕ
 *    меняется — конфликт не применяется.
 *
 * Подключение в маршруте — одна строка после чтения текущей записи:
 *
 *   const conflict = guardVersion({ headers: c.req.raw.headers, body: input }, currentRow, rid);
 *   if (conflict) return c.json(conflict.body, conflict.status as 409);
 *
 * Тест: `node --test workers/api/test/version-conflict.test.js`.
 */
import { fail, type ApiErrorBody } from "./response.ts";

export const VERSION_CONFLICT_STATUS = 409;
export const VERSION_CONFLICT_CODE = "VERSION_CONFLICT";

export const VERSION_CONFLICT_MESSAGE =
  "Запись на сервере уже изменилась — сохранение не применено. Оставьте серверную версию или сохраните обе.";

/** Откуда взялось ожидание версии. */
export type VersionExpectationSource = "if-match" | "expected_version" | "base_updated_at";

export type VersionExpectation = {
  source: VersionExpectationSource;
  value: string | number;
};

/** Версия записи на сервере (то, что уходит клиенту в `details.current`). */
export type VersionStamp = {
  id?: string | null;
  updated_at?: string | null;
  version_no?: number | null;
} | null;

export type VersionConflict = {
  status: typeof VERSION_CONFLICT_STATUS;
  code: typeof VERSION_CONFLICT_CODE;
  current: unknown;
};

/** Запрос: заголовки (Headers или обычный объект) и уже разобранное тело. */
export type VersionSource = {
  headers?: { get?: (name: string) => string | null } | Record<string, string | undefined> | null;
  body?: Record<string, unknown> | null;
};

const ISO_DATETIME =
  /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,9})?)?(?:Z|[+-]\d{2}:?\d{2})?$/i;

/**
 * Ожидание версии к сравнимому виду: `W/"x"` и `"x"` → `x`, числовая строка → число.
 * Пусто, `*`, `null`, `undefined` и нечисловой мусор без версии → null (нет ожидания).
 */
export function normalizeVersion(raw: unknown): string | number | null {
  if (raw == null || typeof raw === "boolean") return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;
  if (typeof raw !== "string") return null;
  const text = raw.trim().replace(/^W\//i, "").trim();
  const unquoted = text.startsWith('"') && text.endsWith('"') && text.length >= 2 ? text.slice(1, -1) : text;
  const value = unquoted.trim();
  if (!value || value === "*") return null;
  if (/^-?\d+(?:\.\d+)?$/.test(value)) return Number(value);
  return value;
}

/** Равны ли две версии: числа — как числа, ISO-время — по моменту, остальное — как строки. */
export function sameVersion(expected: unknown, current: unknown): boolean {
  const left = normalizeVersion(expected);
  const right = normalizeVersion(current);
  if (left === null || right === null) return false;
  if (typeof left === "number" && typeof right === "number") return left === right;
  const leftText = String(left);
  const rightText = String(right);
  if (leftText === rightText) return true;
  if (ISO_DATETIME.test(leftText) && ISO_DATETIME.test(rightText)) {
    const leftTime = Date.parse(leftText.replace(" ", "T"));
    const rightTime = Date.parse(rightText.replace(" ", "T"));
    return Number.isFinite(leftTime) && leftTime === rightTime;
  }
  return false;
}

/**
 * Главная проверка: `null` — можно писать; иначе конфликт версий с тем, что
 * сейчас на сервере (`current` отдаётся клиенту как есть).
 */
export function detectVersionConflict(expected: unknown, current: unknown): VersionConflict | null {
  const expects = normalizeVersion(expected);
  // Ожидания нет (старый клиент, `*`, пусто) — проверять нечего.
  if (expects === null) return null;
  if (sameVersion(expects, current)) return null;
  // Записи на сервере нет или версия пустая — ожидание клиента всё равно не совпало.
  const actual = normalizeVersion(current);
  return { status: VERSION_CONFLICT_STATUS, code: VERSION_CONFLICT_CODE, current: actual ?? null };
}

function readHeader(headers: VersionSource["headers"], name: string): string | null {
  if (!headers) return null;
  const getter = (headers as { get?: unknown }).get;
  if (typeof getter === "function") {
    return (getter as (this: unknown, key: string) => string | null).call(headers, name) ?? null;
  }
  const record = headers as Record<string, string | undefined>;
  for (const key of Object.keys(record)) {
    if (key.toLowerCase() === name) return record[key] ?? null;
  }
  return null;
}

/**
 * Ожидание версии из запроса. Порядок: `If-Match` (если не `*`) →
 * `expected_version` → `base_updated_at`. Пустые значения пропускаются.
 */
export function parseVersionExpectation(source: VersionSource | null | undefined): VersionExpectation | null {
  if (!source) return null;
  const header = normalizeVersion(readHeader(source?.headers, "if-match"));
  if (header !== null) return { source: "if-match", value: header };
  const body = source.body;
  if (!body || typeof body !== "object") return null;
  const expected = normalizeVersion(body.expected_version);
  if (expected !== null) return { source: "expected_version", value: expected };
  const base = normalizeVersion(body.base_updated_at);
  if (base !== null) return { source: "base_updated_at", value: base };
  return null;
}

/** Текущая версия строки БД для `details.current` (null — у строки нет ни id, ни версии). */
export function versionStamp(row: Record<string, unknown> | null | undefined): VersionStamp {
  if (!row || typeof row !== "object") return null;
  const id = row.id != null ? String(row.id) : null;
  const updatedAt = row.updated_at != null ? String(row.updated_at) : null;
  const versionRaw = row.version_no != null ? Number(row.version_no) : null;
  const versionNo = versionRaw != null && Number.isFinite(versionRaw) ? versionRaw : null;
  if (id === null && updatedAt === null && versionNo === null) return null;
  return { id, updated_at: updatedAt, version_no: versionNo };
}

/** Единый ответ 409: `fail("VERSION_CONFLICT", …, 409)` с `details.current`. */
export function versionConflictResult(conflict: VersionConflict, rid?: string): { body: ApiErrorBody; status: number } {
  return fail(VERSION_CONFLICT_CODE, VERSION_CONFLICT_MESSAGE, VERSION_CONFLICT_STATUS, rid, {
    current: conflict.current ?? null,
  });
}

/** Версия строки, с которой сравниваем: `updated_at`, иначе `version_no`. */
function currentValue(current: VersionStamp): string | number | null {
  if (!current) return null;
  if (current.updated_at) return current.updated_at;
  if (current.version_no != null) return current.version_no;
  return null;
}

/**
 * Проверка для PATCH-маршрута: `null` — пишем; иначе готовый ответ 409
 * (`return c.json(conflict.body, conflict.status as 409)`).
 */
export function guardVersion(
  source: VersionSource | null | undefined,
  currentRow: Record<string, unknown> | null | undefined,
  rid?: string,
): { body: ApiErrorBody; status: number } | null {
  const expectation = parseVersionExpectation(source);
  if (!expectation) return null;
  const stamp = versionStamp(currentRow);
  const conflict = detectVersionConflict(expectation.value, currentValue(stamp));
  if (!conflict) return null;
  // В details.current — полная версия строки (id, updated_at, version_no), а не одно поле.
  return versionConflictResult({ ...conflict, current: stamp }, rid);
}
