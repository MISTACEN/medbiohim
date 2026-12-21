/**
 * OS-CAT-06: версии и сообщения об ошибках для пользовательского контента
 * (/my-lectures, /my-questions, /card-packs).
 *
 * Версии пишутся в уже существующий журнал public.content_versions
 * (database/migrations/20260922063000_content_archive_versions.sql):
 * table_name, row_key, version_no, data, source, actor_user_id, note.
 * Вторую таблицу content_versions не создаём — она в проде, на неё смотрит
 * админский аудит (/admin/db/audit), уникальность (table_name,row_key,version_no)
 * уже есть.
 *
 * Сообщения об ошибках — в public.content_reports: таблицы в проде ещё нет
 * (черновик database/migrations/20261221draft_user_content_versions.sql).
 * Пока миграция не применена, эндпоинты отвечают 503 с кодом
 * REPORTS_UNAVAILABLE (и VERSIONS_UNAVAILABLE, если пропал журнал), а не 500.
 *
 * Запись в content_versions/content_reports идёт сервисным клиентом: RLS
 * журнала пускает только admin на чтение, политик на insert у authenticated нет.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { requireAuth } from "../middleware/auth";
import { fail, ok, requestId } from "./response";
import { createServiceClient } from "./supabase";
import { bodyJson } from "./request-body";
import { callerRoles } from "./permissions";

export type VersionedEntity = "lecture" | "question" | "card_pack";

export const VERSION_SOURCES = ["create", "update", "publish", "restore", "import"] as const;
export type VersionSource = (typeof VERSION_SOURCES)[number];

/** table_name в журнале public.content_versions. */
export const VERSION_TABLE: Record<VersionedEntity, string> = {
  lecture: "site_content:lectures",
  question: "site_content:user_questions",
  card_pack: "card_packs",
};

/** Что хранит снимок версии (идентификаторы и updated_at — служебные, не храним). */
export const VERSION_FIELDS: Record<VersionedEntity, readonly string[]> = {
  lecture: [
    "title",
    "subject",
    "subject_id",
    "subject_slug",
    "topic",
    "lesson_type",
    "body_md",
    "body_html",
    "summary",
    "media",
    "attachments",
    "related_learning",
    "status",
    "published_at",
  ],
  question: ["subject_slug", "subject_id", "topic", "kind", "text", "options", "answer", "explanation"],
  card_pack: ["title", "description", "subject_slug", "subject_id", "is_published"],
};

/**
 * Что возвращает откат версии. Публикация (status/published_at/is_published) —
 * состояние видимости, а не текст: откат правки не снимает лекцию с публикации
 * и не публикует пак.
 */
export const RESTORE_FIELDS: Record<VersionedEntity, readonly string[]> = {
  lecture: [
    "title",
    "subject",
    "subject_id",
    "subject_slug",
    "topic",
    "lesson_type",
    "body_md",
    "body_html",
    "summary",
    "media",
    "attachments",
    "related_learning",
  ],
  question: ["subject_slug", "subject_id", "topic", "kind", "text", "options", "answer", "explanation"],
  card_pack: ["title", "description", "subject_slug", "subject_id"],
};

export const NOTE_MAX = 300;
export const VERSION_LIST_LIMIT = 20;

/** Коды PostgREST/Postgres «таблицы нет» — как в diagnosticum/colloquium. */
export function isMissingTable(error: unknown): boolean {
  if (!error) return false;
  const code = String((error as { code?: unknown })?.code || "");
  const message = String((error as { message?: unknown })?.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("could not find the table")
  );
}

export function isDuplicate(error: unknown): boolean {
  return String((error as { code?: unknown })?.code || "") === "23505";
}

export function rowKeyOf(entityId: string): { id: string } {
  return { id: String(entityId) };
}

/** Снимок только из известных полей сущности. */
export function snapshotOf(entity: VersionedEntity, source: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!source || typeof source !== "object") return out;
  for (const key of VERSION_FIELDS[entity]) {
    if (Object.prototype.hasOwnProperty.call(source, key) && (source as Record<string, unknown>)[key] !== undefined) {
      out[key] = (source as Record<string, unknown>)[key];
    }
  }
  return out;
}

/** Поля снимка, которые откат действительно применяет. */
export function restorePatch(entity: VersionedEntity, snapshot: unknown): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (!snapshot || typeof snapshot !== "object") return out;
  for (const key of RESTORE_FIELDS[entity]) {
    if (Object.prototype.hasOwnProperty.call(snapshot, key) && (snapshot as Record<string, unknown>)[key] !== undefined) {
      out[key] = (snapshot as Record<string, unknown>)[key];
    }
  }
  return out;
}

export function normalizeNote(value: unknown): string | null {
  const text = String(value ?? "").trim();
  return text ? text.slice(0, NOTE_MAX) : null;
}

export function normalizeVersionNo(value: unknown): number | null {
  const num = Number(value);
  return Number.isInteger(num) && num >= 1 && num <= 100000 ? num : null;
}

export type RecordVersionResult =
  | { ok: true; version_no: number }
  | { ok: false; missing: boolean; message?: string };

/**
 * Записать снимок версии: version_no = max(version_no) + 1 в рамках
 * (table_name, row_key). Гонку двух правок закрывает повтор на 23505.
 */
export async function recordVersion(db: any, params: {
  entity: VersionedEntity;
  entityId: string;
  snapshot: Record<string, unknown>;
  actorId: string;
  source?: VersionSource;
  note?: unknown;
  versionNo?: number;
}): Promise<RecordVersionResult> {
  const tableName = VERSION_TABLE[params.entity];
  const rowKey = rowKeyOf(params.entityId);
  let error: any = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    const { data, error: readError } = await db
      .from("content_versions")
      .select("version_no")
      .eq("table_name", tableName)
      .eq("row_key", JSON.stringify(rowKey))
      .order("version_no", { ascending: false })
      .limit(1);
    if (readError) return { ok: false, missing: isMissingTable(readError), message: String(readError.message || "") };
    const versionNo = params.versionNo ?? Number(data?.[0]?.version_no || 0) + 1;
    const { error: insertError } = await db.from("content_versions").insert({
      table_name: tableName,
      row_key: rowKey,
      version_no: versionNo,
      data: params.snapshot,
      source: params.source || "update",
      actor_user_id: params.actorId || null,
      note: normalizeNote(params.note),
    });
    if (!insertError) return { ok: true, version_no: versionNo };
    error = insertError;
    if (!isDuplicate(insertError)) break;
  }
  return { ok: false, missing: isMissingTable(error), message: String(error?.message || "insert_failed") };
}

/** Сервисный клиент для журнала/репортов; без него запись невозможна (RLS). */
export function auditService(c: any): SupabaseClient | null {
  try {
    return createServiceClient(c.env);
  } catch {
    return null;
  }
}

/** Чтение журнала: сервисный клиент, а если его нет — клиент пользователя (RLS). */
export function auditReadDb(c: any): any {
  return auditService(c) || c.get("supabase");
}

/**
 * Записать версию, не ломая основную операцию: контент уже сохранён, и отказ
 * журнала не должен превращать ответ в 500. Возвращает version_no или null.
 */
export async function recordVersionBestEffort(c: any, entity: VersionedEntity, entityId: string, snapshot: Record<string, unknown>, source: VersionSource, note?: unknown): Promise<number | null> {
  const service = auditService(c);
  if (!service) {
    console.warn("[content-versions] нет service client — версия не записана", entity, entityId);
    return null;
  }
  try {
    const result = await recordVersion(service, {
      entity,
      entityId,
      snapshot,
      actorId: String(c.get("user")?.id || ""),
      source,
      note,
    });
    if (!result.ok) {
      console.error("[content-versions]", entity, result.missing ? "журнал content_versions недоступен" : result.message);
      return null;
    }
    return result.version_no;
  } catch (failure: any) {
    console.error("[content-versions]", failure?.message);
    return null;
  }
}

function summarize(entity: VersionedEntity, data: unknown): { title: string | null; detail: string | null } {
  const snapshot = data && typeof data === "object" ? (data as Record<string, any>) : {};
  if (entity === "lecture") {
    const body = String(snapshot.body_md || snapshot.body_html || "");
    return { title: snapshot.title ? String(snapshot.title) : null, detail: body ? `${body.length} символов` : null };
  }
  if (entity === "question") {
    const text = String(snapshot.text || "");
    return { title: text ? text.slice(0, 120) : null, detail: snapshot.kind ? String(snapshot.kind) : null };
  }
  const cards = Array.isArray(snapshot.items) ? snapshot.items.length : 0;
  return { title: snapshot.title ? String(snapshot.title) : null, detail: cards ? `${cards} карточек` : null };
}

export type VersionListItem = {
  id: string;
  version_no: number;
  source: string | null;
  actor_user_id: string | null;
  created_at: string | null;
  note: string | null;
  title: string | null;
  detail: string | null;
  data?: unknown;
};

export async function listVersions(db: any, entity: VersionedEntity, entityId: string, options: { limit?: unknown; full?: boolean } = {}): Promise<
  { ok: true; items: VersionListItem[] } | { ok: false; missing: boolean; message?: string }
> {
  const rawLimit = Number(options.limit || VERSION_LIST_LIMIT);
  const limit = Math.max(1, Math.min(50, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : VERSION_LIST_LIMIT));
  const { data, error } = await db
    .from("content_versions")
    .select("id,version_no,source,actor_user_id,created_at,note,data")
    .eq("table_name", VERSION_TABLE[entity])
    .eq("row_key", JSON.stringify(rowKeyOf(entityId)))
    .order("version_no", { ascending: false })
    .limit(limit);
  if (error) return { ok: false, missing: isMissingTable(error), message: String(error.message || "") };
  const items = (data || []).map((row: any): VersionListItem => {
    const summary = summarize(entity, row.data);
    const item: VersionListItem = {
      id: String(row.id),
      version_no: Number(row.version_no),
      source: row.source || null,
      actor_user_id: row.actor_user_id || null,
      created_at: row.created_at || null,
      note: row.note || null,
      title: summary.title,
      detail: summary.detail,
    };
    if (options.full) item.data = row.data ?? null;
    return item;
  });
  return { ok: true, items };
}

export async function getVersion(db: any, entity: VersionedEntity, entityId: string, versionNo: number): Promise<
  | { ok: true; version: { id: string; version_no: number; source: string | null; created_at: string | null; note: string | null; data: Record<string, unknown> } }
  | { ok: false; notFound: true }
  | { ok: false; notFound?: false; missing: boolean; message?: string }
> {
  const { data, error } = await db
    .from("content_versions")
    .select("id,version_no,source,created_at,note,data")
    .eq("table_name", VERSION_TABLE[entity])
    .eq("row_key", JSON.stringify(rowKeyOf(entityId)))
    .eq("version_no", versionNo)
    .limit(1);
  if (error) return { ok: false, notFound: false, missing: isMissingTable(error), message: String(error.message || "") };
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) return { ok: false, notFound: true };
  const snapshot = row.data && typeof row.data === "object" ? (row.data as Record<string, unknown>) : null;
  if (!snapshot) return { ok: false, notFound: true };
  return {
    ok: true,
    version: {
      id: String(row.id),
      version_no: Number(row.version_no),
      source: row.source || null,
      created_at: row.created_at || null,
      note: row.note || null,
      data: snapshot,
    },
  };
}

// ── Сообщения об ошибках (content_reports) ──────────────────────────────────

export type ReportEntity = VersionedEntity;

export const REPORT_KINDS = ["error", "outdated", "duplicate", "abuse", "other"] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const REPORT_STATUSES = ["open", "resolved", "dismissed"] as const;
export const REPORT_MESSAGE_MIN = 3;
export const REPORT_MESSAGE_MAX = 2000;
/** Кто видит чужие сообщения: администратор и модератор (как в админ-паритете). */
export const REPORT_STAFF_ROLES = ["admin", "moderator"] as const;
export const REPORT_COLUMNS = "id,entity,entity_id,reporter_id,kind,message,status,created_at,resolved_by,resolved_at";

export const REPORTS_UNAVAILABLE_MESSAGE =
  "Приём сообщений об ошибках ещё не включён: таблица content_reports не создана. Нужна миграция database/migrations/20261221draft_user_content_versions.sql";
export const VERSIONS_UNAVAILABLE_MESSAGE = "Журнал версий недоступен: таблица content_versions не найдена";

export function normalizeReportInput(input: any): { ok: true; kind: ReportKind; message: string } | { ok: false; message: string } {
  const rawKind = String(input?.kind ?? "error").trim().toLowerCase() || "error";
  if (!(REPORT_KINDS as readonly string[]).includes(rawKind)) {
    return { ok: false, message: "Тип сообщения: " + REPORT_KINDS.join(", ") };
  }
  const message = String(input?.message ?? "").trim();
  if (message.length < REPORT_MESSAGE_MIN) {
    return { ok: false, message: "Опишите ошибку (минимум " + REPORT_MESSAGE_MIN + " символа)" };
  }
  if (message.length > REPORT_MESSAGE_MAX) {
    return { ok: false, message: "Сообщение длиннее " + REPORT_MESSAGE_MAX + " символов" };
  }
  return { ok: true, kind: rawKind as ReportKind, message };
}

/** staff для очереди сообщений: admin или moderator; при сбое БД — false (fail-closed). */
export async function isReportStaff(c: any): Promise<boolean> {
  try {
    const roles = await callerRoles(c.get("supabase"), c.get("user").id);
    return roles.some((role) => (REPORT_STAFF_ROLES as readonly string[]).includes(role));
  } catch {
    return false;
  }
}

export type InsertReportResult =
  | { ok: true; report: Record<string, unknown> }
  | { ok: false; status: number; code: string; message: string };

export async function insertReport(db: any, params: {
  entity: ReportEntity;
  entityId: string;
  reporterId: string;
  kind: ReportKind;
  message: string;
}): Promise<InsertReportResult> {
  const { data, error } = await db
    .from("content_reports")
    .insert({
      entity: params.entity,
      entity_id: params.entityId,
      reporter_id: params.reporterId,
      kind: params.kind,
      message: params.message,
      status: "open",
    })
    .select(REPORT_COLUMNS)
    .single();
  if (error) {
    if (isDuplicate(error)) {
      return { ok: false, status: 409, code: "ALREADY_REPORTED", message: "Вы уже сообщали об этом объекте" };
    }
    if (isMissingTable(error)) {
      return { ok: false, status: 503, code: "REPORTS_UNAVAILABLE", message: REPORTS_UNAVAILABLE_MESSAGE };
    }
    console.error("[content-reports:insert]", error?.message);
    return { ok: false, status: 503, code: "DB_UNAVAILABLE", message: "Не удалось сохранить сообщение об ошибке" };
  }
  if (!data) {
    return { ok: false, status: 503, code: "DB_UNAVAILABLE", message: "Не удалось сохранить сообщение об ошибке" };
  }
  return { ok: true, report: data as Record<string, unknown> };
}

// ── Общие маршруты версий и репортов для трёх роутеров ─────────────────────

export type AuditResolve =
  | { ok: true; ownerId: string; reportableForOthers?: boolean }
  | { ok: false; status: number; code: string; message: string };

export type AuditRestore =
  | { ok: true; item?: unknown }
  | { ok: false; status: number; code: string; message: string };

export type AuditAdapter = {
  entity: VersionedEntity;
  /** Найти объект и вернуть его владельца; чужие/отсутствующие — ошибка с кодом. */
  resolve: (c: any, id: string, userId: string) => Promise<AuditResolve>;
  /** Применить снимок версии к хранилищу (только владелец). */
  restore: (c: any, id: string, snapshot: Record<string, unknown>, userId: string) => Promise<AuditRestore>;
  /** Снимок текущего состояния объекта (для записи версии после отката). */
  snapshot: (c: any, id: string) => Promise<Record<string, unknown> | null>;
  /** id объектов, принадлежащих пользователю (для GET /reports). */
  ownedIds: (c: any, userId: string) => Promise<string[]>;
};

const ENTITY_LABEL: Record<VersionedEntity, string> = {
  lecture: "занятие",
  question: "вопрос",
  card_pack: "пак",
};

function replyError(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

/**
 * Регистрирует на роутере:
 *   GET  /reports                 — очередь сообщений (staff — все, остальные — свои и о своём)
 *   GET  /:id/versions            — история версий (автор или staff)
 *   POST /:id/versions/restore    — откат к версии { version_no } (только автор)
 *   POST /:id/reports             — сообщить об ошибке { kind?, message }
 *
 * ВАЖНО: GET /reports должен быть зарегистрирован раньше любых GET /:id —
 * иначе Hono отдаст "/reports" параметрическому маршруту.
 */
export function registerAuditRoutes(router: any, adapter: AuditAdapter) {
  const entity = adapter.entity;
  const label = ENTITY_LABEL[entity];

  router.get("/reports", requireAuth, async (c: any) => {
    const rid = requestId();
    const user = c.get("user");
    const status = String(c.req.query("status") || "").trim().toLowerCase();
    if (status && !(REPORT_STATUSES as readonly string[]).includes(status)) {
      return replyError(c, rid, 422, "VALIDATION_ERROR", "Некорректный status");
    }
    const rawLimit = Number(c.req.query("limit") || 50);
    const limit = Math.max(1, Math.min(100, Number.isFinite(rawLimit) ? Math.floor(rawLimit) : 50));
    const db = auditReadDb(c);
    const staff = await isReportStaff(c);
    const collected: any[] = [];
    const merge = (rows: any[] | null) => {
      for (const row of rows || []) {
        if (!collected.some((existing) => String(existing.id) === String(row?.id))) collected.push(row);
      }
    };
    const read = async (apply: (query: any) => any) => {
      let query = db.from("content_reports").select(REPORT_COLUMNS).eq("entity", entity);
      if (status) query = query.eq("status", status);
      const { data, error } = await apply(query).order("created_at", { ascending: false }).limit(limit);
      if (error) throw error;
      return data || [];
    };
    try {
      if (staff) {
        merge(await read((query) => query));
      } else {
        merge(await read((query) => query.eq("reporter_id", user.id)));
        const mine = await adapter.ownedIds(c, String(user.id));
        const ids = (mine || []).map(String).filter(Boolean).slice(0, 200);
        for (let i = 0; i < ids.length; i += 50) {
          merge(await read((query) => query.in("entity_id", ids.slice(i, i + 50))));
        }
      }
    } catch (readError) {
      if (isMissingTable(readError)) return replyError(c, rid, 503, "REPORTS_UNAVAILABLE", REPORTS_UNAVAILABLE_MESSAGE);
      console.error("[content-reports:list]", (readError as any)?.message);
      return replyError(c, rid, 503, "DB_UNAVAILABLE", "Сообщения об ошибках сейчас недоступны");
    }
    const items = collected
      .slice()
      .sort((a, b) => String(b?.created_at || "").localeCompare(String(a?.created_at || "")))
      .slice(0, limit);
    return c.json(ok({ items, total: items.length, scope: staff ? "staff" : "mine" }, rid));
  });

  router.get("/:id/versions", requireAuth, async (c: any) => {
    const rid = requestId();
    const id = String(c.req.param("id") || "").trim();
    if (!id) return replyError(c, rid, 404, "NOT_FOUND", `Некорректный идентификатор ${label}`);
    const user = c.get("user");
    let target: AuditResolve;
    try {
      target = await adapter.resolve(c, id, String(user.id));
    } catch (resolveError: any) {
      console.error(`[${entity}:versions:resolve]`, resolveError?.message);
      return replyError(c, rid, 503, "DB_UNAVAILABLE", `Не удалось найти ${label}`);
    }
    if (!target.ok) return replyError(c, rid, target.status, target.code, target.message);
    if (target.ownerId !== String(user.id) && !(await isReportStaff(c))) {
      return replyError(c, rid, 403, "FORBIDDEN", "История версий доступна только автору");
    }
    const listed = await listVersions(auditReadDb(c), entity, id, {
      limit: c.req.query("limit"),
      full: c.req.query("full") === "1",
    });
    if (!listed.ok) {
      return replyError(c, rid, 503, "VERSIONS_UNAVAILABLE", listed.missing ? VERSIONS_UNAVAILABLE_MESSAGE : "История версий сейчас недоступна");
    }
    return c.json(ok({ items: listed.items, total: listed.items.length, current_version: listed.items[0]?.version_no ?? 0 }, rid));
  });

  router.post("/:id/versions/restore", requireAuth, async (c: any) => {
    const rid = requestId();
    const id = String(c.req.param("id") || "").trim();
    if (!id) return replyError(c, rid, 404, "NOT_FOUND", `Некорректный идентификатор ${label}`);
    const input = await bodyJson(c);
    if (!input) return replyError(c, rid, 422, "VALIDATION_ERROR", "Некорректное тело запроса");
    const versionNo = normalizeVersionNo(input.version_no ?? input.versionNo);
    if (versionNo == null) return replyError(c, rid, 422, "VALIDATION_ERROR", "Укажите version_no — целое число от 1");
    const user = c.get("user");
    let target: AuditResolve;
    try {
      target = await adapter.resolve(c, id, String(user.id));
    } catch (resolveError: any) {
      console.error(`[${entity}:restore:resolve]`, resolveError?.message);
      return replyError(c, rid, 503, "DB_UNAVAILABLE", `Не удалось найти ${label}`);
    }
    if (!target.ok) return replyError(c, rid, target.status, target.code, target.message);
    if (target.ownerId !== String(user.id)) {
      return replyError(c, rid, 403, "FORBIDDEN", `Восстановить версию может только автор ${label}`);
    }
    const version = await getVersion(auditReadDb(c), entity, id, versionNo);
    if (!version.ok) {
      if (version.notFound) {
        return replyError(c, rid, 404, "VERSION_NOT_FOUND", "Версия не найдена");
      }
      return replyError(c, rid, 503, "VERSIONS_UNAVAILABLE", version.missing ? VERSIONS_UNAVAILABLE_MESSAGE : "История версий сейчас недоступна");
    }
    let applied: AuditRestore;
    try {
      applied = await adapter.restore(c, id, version.version.data, String(user.id));
    } catch (restoreError: any) {
      console.error(`[${entity}:restore]`, restoreError?.message);
      return replyError(c, rid, 503, "DB_UNAVAILABLE", `Не удалось восстановить версию ${label}`);
    }
    if (!applied.ok) return replyError(c, rid, applied.status, applied.code, applied.message);
    let current: Record<string, unknown> | null = null;
    try {
      current = await adapter.snapshot(c, id);
    } catch (snapshotError: any) {
      console.error(`[${entity}:restore:snapshot]`, snapshotError?.message);
    }
    const recorded = await recordVersionBestEffort(
      c,
      entity,
      id,
      current || version.version.data,
      "restore",
      `Восстановление версии ${versionNo}`,
    );
    return c.json(ok({
      restored: true,
      version_no: versionNo,
      recorded_version: recorded,
      ...(applied.item !== undefined ? { item: applied.item } : {}),
    }, rid));
  });

  router.post("/:id/reports", requireAuth, async (c: any) => {
    const rid = requestId();
    const id = String(c.req.param("id") || "").trim();
    if (!id) return replyError(c, rid, 404, "NOT_FOUND", `Некорректный идентификатор ${label}`);
    const input = await bodyJson(c);
    if (!input) return replyError(c, rid, 422, "VALIDATION_ERROR", "Некорректное тело запроса");
    const normalized = normalizeReportInput(input);
    if (!normalized.ok) return replyError(c, rid, 422, "VALIDATION_ERROR", normalized.message);
    const user = c.get("user");
    let target: AuditResolve;
    try {
      target = await adapter.resolve(c, id, String(user.id));
    } catch (resolveError: any) {
      console.error(`[${entity}:report:resolve]`, resolveError?.message);
      return replyError(c, rid, 503, "DB_UNAVAILABLE", `Не удалось найти ${label}`);
    }
    if (!target.ok) return replyError(c, rid, target.status, target.code, target.message);
    const owner = target.ownerId === String(user.id);
    if (!owner && !target.reportableForOthers && !(await isReportStaff(c))) {
      return replyError(c, rid, 403, "FORBIDDEN", `Сообщить об ошибке можно только в своём ${label === "занятие" ? "занятии" : label === "вопрос" ? "вопросе" : "паке"}`);
    }
    const inserted = await insertReport(auditReadDb(c), {
      entity,
      entityId: id,
      reporterId: String(user.id),
      kind: normalized.kind,
      message: normalized.message,
    });
    if (!inserted.ok) return replyError(c, rid, inserted.status, inserted.code, inserted.message);
    return c.json(ok({ report: inserted.report }, rid), 201);
  });
}
