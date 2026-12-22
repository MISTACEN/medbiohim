import { Hono } from "hono";
import type { Env } from "../env";
import { fail, ok, requestId } from "../lib/response";
import { requireAuth, type AuthVariables } from "../middleware/auth";
import { createServiceClient } from "../lib/supabase";
import { bodyJson } from "../lib/request-body";
import { guardVersion } from "../lib/version-conflict";
import {
  auditReadDb,
  recordVersionBestEffort,
  registerAuditRoutes,
  restorePatch,
  snapshotOf,
} from "../lib/content-audit";

/**
 * Личный банк вопросов автора.
 *
 * Хранится в site_content:user_questions (payload.items) — как лекции, без
 * миграций. Каждый видит и правит только свои вопросы; в общий банк тестов
 * вопрос автоматически не уходит (это отдельная модерация).
 *
 * Чтение и запись идут сервисным клиентом: ключ `user_questions` один на
 * платформу, и RLS-политика на запись к нему открыла бы любому студенту
 * перезапись чужих вопросов. Поэтому авторизация живёт здесь — `requireAuth`
 * плюс фильтр `author_id` на сервере, а клиент вообще не выбирает данные.
 */
const myQuestions = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

const KINDS = new Set(["single", "multiple", "open"]);
const MAX_TEXT = 4000;
const MAX_OPTIONS = 10;
/** OS-CAT-04: предмет (позиция плана) у личного вопроса. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
/** Правка вопроса: только эти поля (id/author_id/created_at не перезаписываются). */
const EDITABLE = ["subject_slug", "subject_id", "topic", "kind", "text", "options", "answer", "explanation"];

/** subject_id: undefined — не трогать; пусто/null — снять предмет; не UUID — 422. */
function normalizeSubjectId(input: any): { ok: boolean; value?: string | null } {
  const raw = input?.subject_id;
  if (raw === undefined) return { ok: true };
  if (raw === null || String(raw).trim() === "") return { ok: true, value: null };
  const value = String(raw).trim();
  return UUID.test(value) ? { ok: true, value } : { ok: false };
}

function pick(input: any, fields: string[]) {
  const out: Record<string, unknown> = {};
  for (const key of fields) if (Object.prototype.hasOwnProperty.call(input || {}, key)) out[key] = input[key];
  return out;
}

function error(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

async function readStore(db: any) {
  const { data: rows, error: dbError } = await db
    .from("site_content")
    .select("key,payload")
    .eq("key", "user_questions")
    .order("updated_at", { ascending: false })
    .limit(1);
  if (dbError) throw dbError;
  const payload = rows?.[0]?.payload;
  return { exists: !!rows?.length, items: Array.isArray(payload?.items) ? payload.items : [] };
}

async function writeStore(db: any, old: any, items: any[]) {
  const payload = { items };
  if (old.exists) {
    const { error: dbError } = await db
      .from("site_content")
      .update({ payload, updated_at: new Date().toISOString() })
      .eq("key", "user_questions");
    if (dbError) throw dbError;
    return;
  }
  const { error: dbError } = await db
    .from("site_content")
    .insert({ key: "user_questions", payload, updated_at: new Date().toISOString() });
  if (dbError) throw dbError;
}

function normalizeOptions(value: unknown): string[] {
  const list = Array.isArray(value) ? value : [];
  return list
    .map((option) => String(option ?? "").trim())
    .filter(Boolean)
    .slice(0, MAX_OPTIONS);
}

function validate(input: any): string {
  if (!String(input?.text || "").trim()) return "Текст вопроса обязателен";
  if (String(input.text).length > MAX_TEXT) return "Вопрос длиннее " + MAX_TEXT + " символов";
  const kind = String(input?.kind || "single");
  if (!KINDS.has(kind)) return "Тип вопроса: single, multiple или open";
  const options = normalizeOptions(input?.options);
  if (kind !== "open" && options.length < 2) return "Для теста нужно минимум два варианта ответа";
  if (kind !== "open" && !String(input?.answer || "").trim()) return "Укажите правильный ответ";
  return "";
}

function own(item: any, userId: string) {
  return String(item?.author_id || "") === String(userId);
}

myQuestions.get("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = createServiceClient(c.env);
  const user = c.get("user");
  if (!db) return error(c, rid, 503, "SERVICE_UNAVAILABLE", "Банк вопросов сейчас недоступен");
  const subjectQuery = String(c.req.query("subject_id") || "").trim();
  if (subjectQuery && !UUID.test(subjectQuery)) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
  try {
    const store = await readStore(db);
    const items = store.items
      .filter((item: any) => own(item, user.id))
      .filter((item: any) => !subjectQuery || String(item.subject_id || "") === subjectQuery)
      .sort((a: any, b: any) => String(b.updated_at || "").localeCompare(String(a.updated_at || "")))
      .slice(0, 500);
    return c.json(ok({ items, count: items.length }, rid));
  } catch (failure: any) {
    console.error("[my-questions:list]", failure?.message);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Банк вопросов сейчас недоступен");
  }
});

myQuestions.post("/", requireAuth, async (c) => {
  const rid = requestId();
  const db = createServiceClient(c.env);
  const user = c.get("user");
  if (!db) return error(c, rid, 503, "SERVICE_UNAVAILABLE", "Не удалось сохранить вопрос");
  const input = await bodyJson(c);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректное тело запроса");
  const problem = validate(input);
  if (problem) return error(c, rid, 422, "VALIDATION_ERROR", problem);
  const subject = normalizeSubjectId(input);
  if (!subject.ok) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
  const now = new Date().toISOString();
  const question = {
    id: "uq-" + crypto.randomUUID().replace(/-/g, "").slice(0, 16),
    author_id: user.id,
    subject_slug: String(input.subject_slug || "histology").slice(0, 100),
    subject_id: subject.value ?? null,
    topic: String(input.topic || "").slice(0, 200),
    kind: String(input.kind || "single"),
    text: String(input.text).slice(0, MAX_TEXT),
    options: normalizeOptions(input.options),
    answer: String(input.answer || "").slice(0, 500),
    explanation: String(input.explanation || "").slice(0, 2000),
    created_at: now,
    updated_at: now,
  };
  try {
    const store = await readStore(db);
    await writeStore(db, store, [question, ...store.items]);
    // OS-CAT-06: первая версия — при создании; отказ журнала не отменяет сохранение.
    await recordVersionBestEffort(c, "question", question.id, snapshotOf("question", question), "create");
    return c.json(ok({ question }, rid), 201);
  } catch (failure: any) {
    console.error("[my-questions:create]", failure?.message);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить вопрос");
  }
});

myQuestions.patch("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const db = createServiceClient(c.env);
  const user = c.get("user");
  if (!db) return error(c, rid, 503, "SERVICE_UNAVAILABLE", "Не удалось сохранить вопрос");
  const id = c.req.param("id") || "";
  const input = await bodyJson(c);
  if (!input) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректное тело запроса");
  try {
    const store = await readStore(db);
    const index = store.items.findIndex((item: any) => String(item.id) === id);
    if (index < 0) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
    if (!own(store.items[index], user.id)) return error(c, rid, 403, "FORBIDDEN", "Можно править только свои вопросы");
    // OS-STORAGE-SYNC-2-GUARD: правка поверх изменившейся версии — 409 VERSION_CONFLICT.
    const conflict = guardVersion({ headers: c.req.raw.headers, body: input }, store.items[index], rid);
    if (conflict) return c.json(conflict.body, conflict.status as 409);
    const subject = normalizeSubjectId(input);
    if (!subject.ok) return error(c, rid, 422, "VALIDATION_ERROR", "Некорректный subject_id");
    const patch = pick(input, EDITABLE);
    if (subject.value !== undefined) patch.subject_id = subject.value;
    const merged = { ...store.items[index], ...patch, updated_at: new Date().toISOString() };
    merged.options = normalizeOptions(merged.options);
    const problem = validate(merged);
    if (problem) return error(c, rid, 422, "VALIDATION_ERROR", problem);
    store.items[index] = merged;
    await writeStore(db, store, store.items);
    const versionNo = await recordVersionBestEffort(
      c,
      "question",
      id,
      snapshotOf("question", merged),
      "update",
      (input as any).change_note ?? (input as any).note,
    );
    return c.json(ok({ question: merged, version_no: versionNo }, rid));
  } catch (failure: any) {
    console.error("[my-questions:update]", failure?.message);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось сохранить вопрос");
  }
});

myQuestions.delete("/:id", requireAuth, async (c) => {
  const rid = requestId();
  const db = createServiceClient(c.env);
  const user = c.get("user");
  if (!db) return error(c, rid, 503, "SERVICE_UNAVAILABLE", "Не удалось удалить вопрос");
  const id = c.req.param("id") || "";
  try {
    const store = await readStore(db);
    const index = store.items.findIndex((item: any) => String(item.id) === id);
    if (index < 0) return error(c, rid, 404, "NOT_FOUND", "Вопрос не найден");
    if (!own(store.items[index], user.id)) return error(c, rid, 403, "FORBIDDEN", "Можно удалять только свои вопросы");
    const items = store.items.filter((item: any) => String(item.id) !== id);
    await writeStore(db, store, items);
    return c.json(ok({ deleted: true }, rid));
  } catch (failure: any) {
    console.error("[my-questions:delete]", failure?.message);
    return error(c, rid, 503, "DB_UNAVAILABLE", "Не удалось удалить вопрос");
  }
});

/**
 * OS-CAT-06: версии и сообщения об ошибках для личных вопросов.
 *   GET  /my-questions/:id/versions            — история (автор; staff — тоже)
 *   POST /my-questions/:id/versions/restore    — откат { version_no } (только автор)
 *   POST /my-questions/:id/reports             — сообщить об ошибке { kind?, message }
 *   GET  /my-questions/reports                 — свои сообщения (staff — все)
 */
registerAuditRoutes(myQuestions, {
  entity: "question",
  resolve: async (c, id) => {
    const store = await readStore(auditReadDb(c));
    const item = store.items.find((entry: any) => String(entry?.id || "") === id);
    if (!item) return { ok: false, status: 404, code: "NOT_FOUND", message: "Вопрос не найден" };
    return { ok: true, ownerId: String(item.author_id || "") };
  },
  restore: async (c, id, snapshot) => {
    const db = auditReadDb(c);
    const store = await readStore(db);
    const index = store.items.findIndex((entry: any) => String(entry?.id || "") === id);
    if (index < 0) return { ok: false, status: 404, code: "NOT_FOUND", message: "Вопрос не найден" };
    const patch = restorePatch("question", snapshot);
    if (!Object.keys(patch).length) {
      return { ok: false, status: 422, code: "INVALID_VERSION", message: "В снимке версии нет полей вопроса" };
    }
    const merged = { ...store.items[index], ...patch, updated_at: new Date().toISOString() };
    merged.options = normalizeOptions(merged.options);
    const problem = validate(merged);
    if (problem) return { ok: false, status: 422, code: "INVALID_VERSION", message: "Снимок версии не проходит проверку: " + problem };
    store.items[index] = merged;
    await writeStore(db, store, store.items);
    return { ok: true, item: merged };
  },
  snapshot: async (c, id) => {
    const store = await readStore(auditReadDb(c));
    const item = store.items.find((entry: any) => String(entry?.id || "") === id);
    return item ? snapshotOf("question", item) : null;
  },
  ownedIds: async (c, userId) => {
    const store = await readStore(auditReadDb(c));
    return store.items
      .filter((entry: any) => own(entry, userId))
      .map((entry: any) => String(entry?.id || ""))
      .filter(Boolean);
  },
});

export default myQuestions;
