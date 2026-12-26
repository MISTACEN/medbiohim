/**
 * Схемы коллоквиума на сервере (Ф5-05).
 *
 * Раньше рисунок лежал только в localStorage (`physiology-colloquium:draw:*`),
 * поэтому после перезагрузки на другом устройстве студент не видел свою схему.
 * Теперь черновик синхронизируется в `colloquium_drawings`; локальная копия
 * остаётся мгновенным черновиком и страховкой офлайна.
 *
 * Владение проверяется сервером: запись — сервисной ролью, чтение — своя
 * строка (RLS `user_id = auth.uid()`), чужой `questionId` ничего не отдаёт.
 * Data URL ограничен тем же лимитом 1,5 МБ, что и `draw-check`.
 */
import { Hono } from "hono";
import type { Env } from "../../env.ts";
import { ok, fail, normalizeRequestId } from "../../lib/response.ts";
import { createServiceClient } from "../../lib/supabase.ts";
import type { AuthVariables } from "../../middleware/auth.ts";
import { imagePayloadError } from "./draw.ts";

export type DrawingKind = "question" | "task";

export type DrawingInput = {
  userId: string;
  questionId: number;
  kind: DrawingKind;
  image: string;
};

export type DrawingRecord = {
  questionId: number;
  kind: DrawingKind;
  image: string;
  updatedAt: string;
};

export type DrawingStore = {
  put(input: DrawingInput): Promise<DrawingRecord>;
  get(userId: string, questionId: number, kind: DrawingKind): Promise<DrawingRecord | null>;
  remove(userId: string, questionId: number, kind: DrawingKind): Promise<void>;
};

type SupabaseError = { code?: string; message?: string } | null;

function isMissingTable(error: SupabaseError): boolean {
  if (!error) return false;
  const code = String(error.code || "");
  const message = String(error.message || "").toLowerCase();
  return (
    code === "42P01" ||
    code === "PGRST205" ||
    message.includes("does not exist") ||
    message.includes("could not find the table")
  );
}

function toRecord(row: Record<string, unknown>): DrawingRecord {
  return {
    questionId: Number(row.question_id ?? 0),
    kind: row.kind === "task" ? "task" : "question",
    image: String(row.data_url ?? ""),
    updatedAt: String(row.updated_at ?? new Date().toISOString()),
  };
}

function supabaseStore(env: Env): DrawingStore | null {
  const client = createServiceClient(env);
  if (!client) return null;
  return {
    async put(input) {
      const saved = await client
        .from("colloquium_drawings")
        .upsert(
          {
            user_id: input.userId,
            question_id: input.questionId,
            kind: input.kind,
            data_url: input.image,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,question_id,kind" },
        )
        .select("*")
        .single();
      if (saved.error || !saved.data) throw saved.error ?? new Error("drawing upsert failed");
      return toRecord(saved.data as Record<string, unknown>);
    },
    async get(userId, questionId, kind) {
      const found = await client
        .from("colloquium_drawings")
        .select("*")
        .eq("user_id", userId)
        .eq("question_id", questionId)
        .eq("kind", kind)
        .maybeSingle();
      if (found.error) throw found.error;
      return found.data ? toRecord(found.data as Record<string, unknown>) : null;
    },
    async remove(userId, questionId, kind) {
      const removed = await client
        .from("colloquium_drawings")
        .delete()
        .eq("user_id", userId)
        .eq("question_id", questionId)
        .eq("kind", kind);
      if (removed.error) throw removed.error;
    },
  };
}

function isKind(value: unknown): value is DrawingKind {
  return value === "question" || value === "task";
}

function parseQuestionId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 100_000 ? id : null;
}

export type DrawingsDeps = {
  /** Подмена хранилища в тестах. */
  store?: DrawingStore;
  /** Готовый auth-middleware родителя; по умолчанию — ленивый `requireAuth`. */
  auth?: (c: any, next: any) => Promise<Response | void>;
};

/** Guard по умолчанию: `requireAuth` лениво, чтобы файл нельзя было смонтировать без защиты. */
async function defaultGuard(c: any, next: any) {
  const { requireAuth } = await import("../../middleware/auth.ts");
  return requireAuth(c, next);
}

export function createDrawingsRouter(deps: DrawingsDeps = {}): Hono<{
  Bindings: Env;
  Variables: AuthVariables;
}> {
  const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  router.use("*", deps.auth ?? defaultGuard);

  /** PUT /colloquium/drawings — сохранить черновик схемы (upsert). */
  router.put("/drawings", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }

    let raw: unknown = null;
    try {
      raw = await c.req.json();
    } catch {
      raw = null;
    }
    const body = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

    const questionId = parseQuestionId(body.questionId);
    if (!questionId) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const kindRaw = String(body.kind ?? "question").trim().toLowerCase();
    if (!isKind(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }
    const image = String(body.image ?? "").trim();
    const imageError = imagePayloadError(image);
    if (imageError) {
      const { body: payload, status } = fail("VALIDATION", imageError, 422, rid);
      return c.json(payload, status as 422);
    }

    const store = deps.store ?? supabaseStore(c.env);
    if (!store) {
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
      return c.json(payload, status as 503);
    }

    try {
      const drawing = await store.put({
        userId: String(user.id),
        questionId,
        kind: kindRaw,
        image,
      });
      return c.json(ok({ drawing }, rid));
    } catch (error) {
      const notMigrated = isMissingTable(error as SupabaseError);
      if (!notMigrated) console.error("[colloquium:drawings:put]", (error as Error)?.message, rid);
      const { body: payload, status } = fail(
        notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        notMigrated ? "Схемы коллоквиума ещё не подключены: нужна миграция" : "Не удалось сохранить схему",
        503,
        rid,
      );
      return c.json(payload, status as 503);
    }
  });

  /** GET /colloquium/drawings/:questionId — своя схема или null. */
  router.get("/drawings/:questionId", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }

    const questionId = parseQuestionId(c.req.param("questionId"));
    if (!questionId) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const kindRaw = String(c.req.query("kind") ?? "question").trim().toLowerCase();
    if (!isKind(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }

    const store = deps.store ?? supabaseStore(c.env);
    if (!store) {
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
      return c.json(payload, status as 503);
    }

    try {
      const drawing = await store.get(String(user.id), questionId, kindRaw);
      return c.json(ok({ drawing }, rid));
    } catch (error) {
      const notMigrated = isMissingTable(error as SupabaseError);
      if (!notMigrated) console.error("[colloquium:drawings:get]", (error as Error)?.message, rid);
      const { body: payload, status } = fail(
        notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        notMigrated ? "Схемы коллоквиума ещё не подключены: нужна миграция" : "Не удалось загрузить схему",
        503,
        rid,
      );
      return c.json(payload, status as 503);
    }
  });

  /** DELETE /colloquium/drawings/:questionId — очистка холста. */
  router.delete("/drawings/:questionId", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) {
      const { body, status } = fail("UNAUTHORIZED", "Требуется авторизация", 401, rid);
      return c.json(body, status as 401);
    }

    const questionId = parseQuestionId(c.req.param("questionId"));
    if (!questionId) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const kindRaw = String(c.req.query("kind") ?? "question").trim().toLowerCase();
    if (!isKind(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }

    const store = deps.store ?? supabaseStore(c.env);
    if (!store) {
      const { body: payload, status } = fail("DB_UNAVAILABLE", "Сервис данных недоступен", 503, rid);
      return c.json(payload, status as 503);
    }

    try {
      await store.remove(String(user.id), questionId, kindRaw);
      return c.json(ok({ removed: true }, rid));
    } catch (error) {
      const notMigrated = isMissingTable(error as SupabaseError);
      if (!notMigrated) console.error("[colloquium:drawings:delete]", (error as Error)?.message, rid);
      const { body: payload, status } = fail(
        notMigrated ? "NOT_MIGRATED" : "DB_UNAVAILABLE",
        notMigrated ? "Схемы коллоквиума ещё не подключены: нужна миграция" : "Не удалось очистить схему",
        503,
        rid,
      );
      return c.json(payload, status as 503);
    }
  });

  return router;
}

export default createDrawingsRouter();
