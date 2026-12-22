/**
 * Разрешение конфликта версий офлайн-очереди (OS-STORAGE-SYNC-2, §20.1, OS-114).
 *
 * Чистые функции без IndexedDB и сети: на вход — запись очереди и версия,
 * которую сервер прислал в 409 (`error.details.current`), на выход — новая
 * запись очереди. Контракт сервера — `workers/api/src/lib/version-conflict.ts`.
 *
 * Три решения пользователя:
 *  - «оставить серверную» — локальная запись снимается с очереди (это делает
 *    `resolveConflictKeepServer` в `index.ts`), серверная версия остаётся;
 *  - «сохранить локальную» — повтор с новым `client_id` и версией сервера как
 *    базой (`base_updated_at`/`expected_version` + `If-Match`): PATCH проходит
 *    проверку версии и заменяет серверную версию локальной;
 *  - «сохранить обе версии» — локальная версия уходит как НОВАЯ запись (POST в
 *    коллекцию, без `id` и без ожидания версии, новый `client_id`): сервер
 *    создаёт вторую запись, серверная остаётся нетронутой.
 */
import { newClientId, type ConflictCurrent, type OutboxItem } from "./queue";

export const VERSION_CONFLICT_CODE = "VERSION_CONFLICT";

/** Коды, которыми сервер (или прокси) может назвать конфликт версий. */
const CONFLICT_CODES = new Set([VERSION_CONFLICT_CODE, "CONFLICT", "VERSION_MISMATCH"]);

export function isConflictCode(code: string | null | undefined): boolean {
  return CONFLICT_CODES.has(String(code ?? "").trim().toUpperCase());
}

/** Поля тела, которыми клиент сообщает ожидаемую версию; при разрешении их заменяем. */
export const VERSION_BODY_FIELDS = ["expected_version", "base_updated_at", "expected_updated_at"] as const;

/** Подписи выбора для UI: конфликт не решается молча (§20.1). */
export const CONFLICT_CHOICES = [
  { id: "keep_local", label: "Сохранить мою версию" },
  { id: "keep_server", label: "Оставить серверную" },
  { id: "keep_both", label: "Сохранить обе версии" },
] as const;

export type ConflictChoice = (typeof CONFLICT_CHOICES)[number]["id"];

/** `error.details` ответа 409 → текущая версия сервера (null — сервер её не прислал). */
export function conflictCurrentFrom(details: unknown): ConflictCurrent {
  if (!details || typeof details !== "object") return null;
  const source = (details as { current?: unknown }).current;
  if (!source || typeof source !== "object") return null;
  const row = source as Record<string, unknown>;
  const id = row.id != null ? String(row.id) : null;
  const updatedAt = row.updated_at != null ? String(row.updated_at) : null;
  const versionRaw = row.version_no != null ? Number(row.version_no) : null;
  const versionNo = versionRaw != null && Number.isFinite(versionRaw) ? versionRaw : null;
  if (id === null && updatedAt === null && versionNo === null) return null;
  return { id, updated_at: updatedAt, version_no: versionNo };
}

/** Версия сервера, с которой можно продолжать: `updated_at` важнее номера версии. */
export function serverBase(current: ConflictCurrent): string | number | null {
  if (!current) return null;
  if (current.updated_at) return current.updated_at;
  if (current.version_no != null) return current.version_no;
  return null;
}

function parseBody(item: OutboxItem): Record<string, unknown> {
  try {
    const parsed = JSON.parse(item.body);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

/** Новая запись очереди без признаков конфликта: id сохраняем только по просьбе (тот же слот). */
function freshItem(
  item: OutboxItem,
  body: Record<string, unknown>,
  now: number,
  keepId: boolean,
): OutboxItem {
  const next: OutboxItem = {
    path: item.path,
    method: item.method,
    body: JSON.stringify(body),
    created_at: new Date(now).toISOString(),
    attempts: 0,
  };
  if (keepId && item.id != null) next.id = item.id;
  return next;
}

/**
 * «Сохранить локальную»: тот же путь и метод, новый `client_id`,
 * ожидание версии = версия сервера из 409 (`base_updated_at` и `If-Match`).
 * Если сервер версию не прислал — повтор без ожидания (`If-Match` пустой).
 */
export function buildKeepLocalRetry(
  item: OutboxItem,
  current: ConflictCurrent,
  now: number = Date.now(),
): OutboxItem {
  const body = parseBody(item);
  for (const field of VERSION_BODY_FIELDS) delete body[field];
  const base = serverBase(current);
  if (base != null) {
    if (current?.updated_at) body.base_updated_at = current.updated_at;
    else body.expected_version = base;
  }
  body.client_id = newClientId();
  const next = freshItem(item, body, now, true);
  if (base != null) next.if_match = `W/"${base}"`;
  return next;
}

const ID_SEGMENT = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)$/i;

/** Путь коллекции новой записи: `/my-lectures/<id>` → `/my-lectures`; остальное не трогаем. */
export function collectionPath(path: string): string {
  const [withoutQuery, query] = path.split("?");
  const segments = withoutQuery.split("/");
  if (segments.length > 2 && ID_SEGMENT.test(segments[segments.length - 1])) segments.pop();
  const base = segments.join("/") || "/";
  return query ? `${base}?${query}` : base;
}

/**
 * «Сохранить обе версии»: локальная версия становится новой записью —
 * POST в коллекцию, без `id` и без ожидания версии, с новым `client_id`.
 * Серверная версия при этом не трогается: сервер создаёт вторую запись.
 */
export function buildKeepBothRecord(item: OutboxItem, now: number = Date.now()): OutboxItem {
  const body = parseBody(item);
  for (const field of ["id", ...VERSION_BODY_FIELDS]) delete body[field];
  body.client_id = newClientId();
  const next = freshItem(item, body, now, false);
  next.path = collectionPath(item.path);
  next.method = "POST";
  return next;
}
