/**
 * У-788: очередь мнемоник, предложенных ИИ — серверный контур.
 *
 * Модель статусов — src/lib/mnemonic-review (через ../../lib/mnemonic-review):
 *   draft → submit → pending → approve/reject (revise возвращает в draft).
 * Публикация (canPublishMnemonic) — только approved с проверяющим teacher/admin.
 *
 * Хранилище — существующая таблица `site_content` (ключи `mnemonic:proposal:*`),
 * поэтому отдельная миграция не нужна. Запись идёт сервисным клиентом: открытые
 * политики site_content не должны позволять студенту одобрить мнемонику в обход
 * проверки роли. Роль проверяющего читается из user_roles (roles.code) под
 * пользовательским клиентом, как в requireAdmin.
 */
import { Hono } from "hono";
import { ok, requestId } from "../../lib/response";
import { requireAuth } from "../../middleware/auth";
import { roleCodesFromRows } from "../../lib/permissions";
import { createServiceClient } from "../../lib/supabase";
import {
  canPublishMnemonic,
  MNEMONIC_REVIEWER_ROLES,
  nextMnemonicStatus,
  type MnemonicAction,
} from "../../lib/mnemonic-review";
import { error, UUID, type TeacherEnv } from "./_shared";

const KEY_PREFIX = "mnemonic:proposal:";
const LIKE_PATTERN = `${KEY_PREFIX}%`;
const MAX_TEXT = 500;
const MAX_QUESTION = 300;
const ACTIONS = new Set(["submit", "approve", "reject", "revise"]);

type StoredMnemonic = {
  id: string;
  text: string;
  question: string | null;
  status: string;
  source: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
  reviewedBy?: string | null;
  reviewerRole?: string | null;
};

const mnemonics = new Hono<TeacherEnv>();

function storageDb(c: any): any {
  return createServiceClient(c.env) ?? (c.get("supabase") as any);
}

async function userRoles(userDb: any, userId: string): Promise<string[]> {
  try {
    const { data, error: dbError } = await userDb
      .from("user_roles")
      .select("roles(code)")
      .eq("user_id", userId)
      .limit(20);
    if (dbError) return [];
    return roleCodesFromRows(data || []);
  } catch {
    return [];
  }
}

function isReviewer(roles: readonly string[]): boolean {
  return roles.some((r) => MNEMONIC_REVIEWER_ROLES.includes(String(r).toLowerCase()));
}

function toItem(row: StoredMnemonic) {
  return {
    id: row.id,
    text: row.text,
    question: row.question ?? null,
    status: row.status,
    source: row.source ?? null,
    reviewedBy: row.reviewedBy ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    published: canPublishMnemonic({
      status: row.status,
      reviewedBy: row.reviewedBy ?? null,
      role: row.reviewerRole ?? null,
    }),
  };
}

async function loadAll(db: any): Promise<StoredMnemonic[]> {
  const { data, error: dbError } = await db
    .from("site_content")
    .select("key,payload")
    .like("key", LIKE_PATTERN)
    .limit(200);
  if (dbError) throw new Error(String(dbError.message || "DB error"));
  const items: StoredMnemonic[] = [];
  for (const row of data || []) {
    const p = row?.payload as Partial<StoredMnemonic> | undefined;
    if (!p || typeof p.id !== "string" || typeof p.text !== "string" || !p.status) continue;
    items.push(p as StoredMnemonic);
  }
  return items;
}

async function saveItem(db: any, item: StoredMnemonic, isNew: boolean): Promise<boolean> {
  const updated_at = item.updatedAt;
  const query = isNew
    ? db.from("site_content").insert({ key: `${KEY_PREFIX}${item.id}`, payload: item, updated_at })
    : db.from("site_content").update({ payload: item, updated_at }).eq("key", `${KEY_PREFIX}${item.id}`);
  const { error: dbError } = await query;
  return !dbError;
}

/** Опубликованные мнемоники — доступны любому авторизованному студенту. */
mnemonics.get("/mnemonics/published", requireAuth, async (c) => {
  const rid = requestId();
  try {
    const rows = await loadAll(storageDb(c));
    const items = rows.map(toItem).filter((item) => item.published);
    return c.json(ok({ items }, rid));
  } catch {
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось прочитать мнемоники");
  }
});

/** Очередь всех предложений — только teacher/admin. */
mnemonics.get("/mnemonics", requireAuth, async (c) => {
  const rid = requestId();
  const roles = await userRoles(c.get("supabase"), String(c.get("user").id));
  if (!isReviewer(roles)) return error(c, rid, 403, "FORBIDDEN", "Очередь мнемоник доступна преподавателю и администратору");
  try {
    const rank: Record<string, number> = { pending: 0, draft: 1, approved: 2, rejected: 3 };
    const rows = await loadAll(storageDb(c));
    rows.sort((a, b) => (rank[a.status] ?? 9) - (rank[b.status] ?? 9) || String(b.updatedAt).localeCompare(String(a.updatedAt)));
    return c.json(ok({ items: rows.map(toItem) }, rid));
  } catch {
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось загрузить очередь мнемоник");
  }
});

/** Новое предложение мнемоники: создаётся как draft и сразу подаётся на проверку. */
mnemonics.post("/mnemonics", requireAuth, async (c) => {
  const rid = requestId();
  let body: { text?: unknown; question?: unknown; source?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return error(c, rid, 400, "BAD_JSON", "Нужен JSON");
  }
  const text = String(body?.text ?? "").trim();
  const question = String(body?.question ?? "").trim();
  if (text.length < 3 || text.length > MAX_TEXT) {
    return error(c, rid, 422, "VALIDATION_ERROR", `Текст мнемоники: от 3 до ${MAX_TEXT} символов`);
  }
  if (question.length > MAX_QUESTION) {
    return error(c, rid, 422, "VALIDATION_ERROR", `Вопрос/понятие: не больше ${MAX_QUESTION} символов`);
  }

  const now = new Date().toISOString();
  const item: StoredMnemonic = {
    id: crypto.randomUUID(),
    text,
    question: question || null,
    status: nextMnemonicStatus("draft", "submit"),
    source: String(body?.source ?? "user").trim().slice(0, 80) || "user",
    createdBy: String(c.get("user").id),
    createdAt: now,
    updatedAt: now,
  };
  try {
    const saved = await saveItem(storageDb(c), item, true);
    if (!saved) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить предложение");
    return c.json(ok({ item: toItem(item) }, rid), 201 as any);
  } catch {
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить предложение");
  }
});

/** Решение проверяющего (teacher/admin): approve / reject / revise / submit. */
mnemonics.patch("/mnemonics/:id", requireAuth, async (c) => {
  const rid = requestId();
  const id = String(c.req.param("id") || "");
  if (!UUID.test(id)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный id предложения");
  const roles = await userRoles(c.get("supabase"), String(c.get("user").id));
  if (!isReviewer(roles)) return error(c, rid, 403, "FORBIDDEN", "Проверять мнемоники может только преподаватель или администратор");

  let body: { action?: unknown };
  try {
    body = await c.req.json();
  } catch {
    return error(c, rid, 400, "BAD_JSON", "Нужен JSON");
  }
  const action = String(body?.action || "");
  if (!ACTIONS.has(action)) return error(c, rid, 422, "VALIDATION_ERROR", "Действие: submit, approve, reject или revise");

  try {
    const db = storageDb(c);
    const rows = await loadAll(db);
    const current = rows.find((r) => r.id === id);
    if (!current) return error(c, rid, 404, "NOT_FOUND", "Предложение мнемоники не найдено");

    let next: string;
    try {
      next = nextMnemonicStatus(current.status, action as MnemonicAction);
    } catch (e) {
      return error(c, rid, 422, "INVALID_TRANSITION", e instanceof Error ? e.message : "Недопустимый переход");
    }

    const user = c.get("user");
    const updated: StoredMnemonic = {
      ...current,
      status: next,
      reviewedBy: user.id,
      reviewerRole: roles.find((r) => MNEMONIC_REVIEWER_ROLES.includes(String(r).toLowerCase())) || roles[0] || null,
      updatedAt: new Date().toISOString(),
    };
    if (next === "approved" && !canPublishMnemonic({ status: updated.status, reviewedBy: updated.reviewedBy, role: updated.reviewerRole })) {
      return error(c, rid, 403, "FORBIDDEN", "Нельзя опубликовать мнемонику без проверяющего teacher/admin");
    }

    const saved = await saveItem(db, updated, false);
    if (!saved) return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить предложение");
    return c.json(ok({ item: toItem(updated) }, rid));
  } catch {
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось обновить предложение");
  }
});

export default mnemonics;
