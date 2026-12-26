/**
 * Коллоквиум по физиологии: маршруты grade / explain / draw-check.
 *
 * Логика разложена по модулям: разбор данных — `colloquium/shared.ts`,
 * сверка ответа — `colloquium/grading.ts`, объяснение — `colloquium/explain.ts`,
 * рисунок — `colloquium/draw.ts`. Здесь остаются зависимости и сами обработчики.
 */
import { Hono } from "hono";
import type { MiddlewareHandler } from "hono";
import type { Env } from "../env";
import { ok, fail, normalizeRequestId } from "../lib/response.ts";
import type { AuthVariables } from "../middleware/auth.ts";
import { rateLimit } from "../lib/redis.ts";
import type { ChatMessage } from "./ai/helpers/text.ts";
import {
  MAX_IMAGE_BYTES,
  MAX_TRANSCRIPT,
  RATE_LIMIT_REQUESTS,
  RATE_LIMIT_WINDOW_SECONDS,
  RATE_LIMIT_WINDOW_SECONDS as WINDOW,
  clampTranscript,
  findItem,
  indexDataset,
  keyPointsOf,
  loadDataset,
  pointsForCheck,
  findTicketItem,
  readBody,
  type CheckMode,
  type ColloquiumDataset,
  type ColloquiumKind,
  type ColloquiumVerdict,
  type CoverageItem,
  type GradePayload,
} from "./colloquium/shared.ts";
import type { ExplainLevel } from "./colloquium/explain.ts";
import { buildGradePrompt, GRADE_SYSTEM, gradeByRules, mergeGrade, parseAiGrade } from "./colloquium/grading.ts";
import { buildExplainPrompt, explainByRules } from "./colloquium/explain.ts";
import { buildDrawPrompt, DRAW_UNAVAILABLE_COMMENT, hasVision, imagePayloadError, parseDrawResult } from "./colloquium/draw.ts";
import { createAttemptsRouter, type AttemptStore } from "./colloquium/attempts.ts";
import { createDrawingsRouter, type DrawingStore } from "./colloquium/drawings.ts";

export * from "./colloquium/shared.ts";
export * from "./colloquium/grading.ts";
export * from "./colloquium/explain.ts";
export * from "./colloquium/draw.ts";
export * from "./colloquium/attempts.ts";
export * from "./colloquium/drawings.ts";

type ColloquiumHono = Hono<{ Bindings: Env; Variables: AuthVariables }>;

export type ColloquiumDeps = {
  auth?: MiddlewareHandler<{ Bindings: Env; Variables: AuthVariables }>;
  /** Подмена rate limit: тест проверяет 429 без Redis. */
  limit?: (env: Env, key: string, limit: number, windowSeconds: number) => Promise<{ allowed: boolean; remaining: number }>;
  /** Один вызов модели; подменяется в тестах, чтобы не ходить в сеть. */
  complete?: (env: Env, messages: ChatMessage[], images?: string[]) => Promise<{ text: string } | null>;
  /** Вопросы и задачи: в тестах — фикстуры, в воркере — файл данных. */
  data?: ColloquiumDataset;
  /** Хранилище попыток: тесты подставляют фикстуру вместо Supabase. */
  attempts?: AttemptStore;
  /** Хранилище схем: тесты подставляют фикстуру вместо Supabase. */
  drawings?: DrawingStore;
};

/**
 * requireAuth и провайдеры подгружаются лениво: их граф импортов тянет Supabase
 * и shared-модули интеграций, а этот файл должен импортироваться в node:test
 * без сети (тесты подставляют auth/complete сами). В воркере оба модуля уже
 * в бандле, поэтому import стоит только первого обращения.
 */
async function defaultAuth(c: any, next: any) {
  const { requireAuth } = await import("../middleware/auth.ts");
  return requireAuth(c, next);
}

async function defaultComplete(env: Env, messages: ChatMessage[], images?: string[]) {
  const { generate } = await import("./ai/helpers/providers.ts");
  return generate(env, messages, undefined, 0, undefined, undefined, undefined, undefined, images);
}


export function createColloquiumRouter(deps: ColloquiumDeps = {}): ColloquiumHono {
  const router = new Hono<{ Bindings: Env; Variables: AuthVariables }>();
  const auth = deps.auth ?? defaultAuth;
  const limit = deps.limit ?? rateLimit;
  const complete = deps.complete ?? defaultComplete;
  const dataset = () => (deps.data ? Promise.resolve(deps.data) : loadDataset());

  router.use("*", auth);

  // Попытки и схемы (Ф5-01, Ф5-05) живут отдельными файлами, но монтируются
  // здесь: `workers/api/src/index.ts` остаётся нетронутым, а auth/лимит
  // действуют на весь раздел коллоквиума.
  router.route("/", createAttemptsRouter({ store: deps.attempts, auth }));
  router.route("/", createDrawingsRouter({ store: deps.drawings, auth }));

  /** 30 запросов / 10 минут на пользователя — общий бюджет коллоквиума. */
  const throttled = async (c: any): Promise<Response | null> => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const user = c.get("user");
    if (!user?.id) return null;
    let allowed = true;
    try {
      const rl = await limit(c.env, `colloquium:${user.id}`, RATE_LIMIT_REQUESTS, RATE_LIMIT_WINDOW_SECONDS);
      allowed = Boolean(rl?.allowed);
    } catch {
      // Отказ Redis не должен закрывать учебный маршрут: лимит вспомогательный.
      return null;
    }
    if (allowed) return null;
    const { body, status } = fail(
      "RATE_LIMITED",
      "Слишком много запросов к коллоквиуму, попробуйте через несколько минут",
      429,
      rid,
    );
    return c.json(body, status as 429);
  };

  const readJson = async (c: any): Promise<Record<string, unknown>> => {
    try {
      return readBody(await c.req.json());
    } catch {
      return {};
    }
  };

  router.post("/grade", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const blocked = await throttled(c);
    if (blocked) return blocked;

    const body = await readJson(c);
    const id = Number(body.questionId);
    const kindRaw = String(body.kind ?? "question").trim().toLowerCase();
    if (!Number.isInteger(id) || id <= 0 || id > 100_000) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    if (body.kind !== undefined && !["question", "task"].includes(kindRaw)) {
      const { body: payload, status } = fail("VALIDATION", "kind должен быть question или task", 422, rid);
      return c.json(payload, status as 422);
    }
    const kind: ColloquiumKind = kindRaw === "task" ? "task" : "question";
    // Два способа проверки билета: по критериям (по умолчанию) и по эталону.
    const modeRaw = String(body.checkMode ?? "criteria").trim().toLowerCase();
    if (modeRaw !== "criteria" && modeRaw !== "reference") {
      const { body: payload, status } = fail("VALIDATION", "checkMode должен быть criteria или reference", 422, rid);
      return c.json(payload, status as 422);
    }
    const checkMode = modeRaw as CheckMode;
    const ticketId = String(body.ticketId ?? "").trim().slice(0, 80);
    const transcript = clampTranscript(body.transcript);
    if (!transcript) {
      const { body: payload, status } = fail("VALIDATION", "Пустой ответ: расскажите тему своими словами", 422, rid);
      return c.json(payload, status as 422);
    }

    const data = await dataset();
    const item = findItem(data, id, kind);
    if (!item) {
      const { body: payload, status } = fail(
        "NOT_FOUND",
        kind === "task" ? "Задача коллоквиума не найдена" : "Вопрос коллоквиума не найден",
        404,
        rid,
      );
      return c.json(payload, status as 404);
    }
    if (ticketId && !data.tickets.has(ticketId)) {
      const { body: payload, status } = fail("VALIDATION", "Билет коллоквиума не найден", 422, rid);
      return c.json(payload, status as 422);
    }
    const ticketItem = findTicketItem(data, ticketId, kind, id);
    if (ticketId && !ticketItem) {
      const { body: payload, status } = fail("VALIDATION", "Этого вопроса нет в выбранном билете", 422, rid);
      return c.json(payload, status as 422);
    }

    // Проверка по эталону берёт предложения полного ответа, по критериям —
    // критерии билета (данные) или keyPoints вопроса.
    const points = pointsForCheck(item, checkMode, ticketItem);
    const rules = gradeByRules(item, transcript, points);
    let result: GradePayload = rules;
    try {
      const generated = await complete(c.env, [
        { role: "system", content: GRADE_SYSTEM },
        { role: "user", content: buildGradePrompt(item, transcript, points) },
      ]);
      const parsed = generated?.text ? parseAiGrade(String(generated.text), points) : null;
      if (parsed) result = mergeGrade(rules, parsed, item);
    } catch {
      // Провайдер недоступен — правила уже посчитаны; причина наружу не идёт.
      result = rules;
    }

    return c.json(ok(result, rid));
  });

  router.post("/explain", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const blocked = await throttled(c);
    if (blocked) return blocked;

    const body = await readJson(c);
    const id = Number(body.questionId);
    if (!Number.isInteger(id) || id <= 0 || id > 100_000) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const levelRaw = String(body.level ?? "simple").trim().toLowerCase();
    const level: ExplainLevel = ["simple", "deeper", "example"].includes(levelRaw) ? (levelRaw as ExplainLevel) : "simple";
    const misunderstanding = String(body.misunderstanding ?? "").trim().slice(0, 400);

    const item = findItem(await dataset(), id, "question");
    if (!item) {
      const { body: payload, status } = fail("NOT_FOUND", "Вопрос коллоквиума не найден", 404, rid);
      return c.json(payload, status as 404);
    }

    const fallback = explainByRules(item, level);
    try {
      const generated = await complete(c.env, [
        {
          role: "system",
          content: "Ты преподаватель физиологии. Объясняешь только по предоставленному эталону, без новых фактов.",
        },
        { role: "user", content: buildExplainPrompt(item, level, misunderstanding || undefined) },
      ]);
      const text = String(generated?.text || "").trim().slice(0, 1600);
      if (text) return c.json(ok({ text, provider: "ai" }, rid));
    } catch {
      // Ниже — честный пересказ эталона.
    }
    return c.json(ok({ text: fallback, provider: "rules" }, rid));
  });

  router.post("/draw-check", async (c) => {
    const rid = normalizeRequestId(c.req.header("x-request-id"));
    const blocked = await throttled(c);
    if (blocked) return blocked;

    const body = await readJson(c);
    const id = Number(body.questionId);
    if (!Number.isInteger(id) || id <= 0 || id > 100_000) {
      const { body: payload, status } = fail("VALIDATION", "Некорректный номер вопроса", 422, rid);
      return c.json(payload, status as 422);
    }
    const image = String(body.image ?? "").trim();
    const imageError = imagePayloadError(image);
    if (imageError) {
      const { body: payload, status } = fail("VALIDATION", imageError, 422, rid);
      return c.json(payload, status as 422);
    }

    const item = findItem(await dataset(), id, "question");
    if (!item) {
      const { body: payload, status } = fail("NOT_FOUND", "Вопрос коллоквиума не найден", 404, rid);
      return c.json(payload, status as 404);
    }

    const unavailable = {
      recognized: [] as string[],
      missing: [] as string[],
      verdict: "partial" as ColloquiumVerdict,
      comment: DRAW_UNAVAILABLE_COMMENT,
      provider: "none" as const,
    };
    // Нет мультимодальной модели — не выдумываем распознавание.
    if (!hasVision(c.env)) return c.json(ok(unavailable, rid));

    try {
      const generated = await complete(
        c.env,
        [
          { role: "system", content: "Ты преподаватель физиологии и проверяешь рисунок студента строго по эталону." },
          { role: "user", content: buildDrawPrompt(item, keyPointsOf(item)) },
        ],
        [image],
      );
      const parsed = generated?.text ? parseDrawResult(String(generated.text)) : null;
      if (!parsed) return c.json(ok(unavailable, rid));
      return c.json(
        ok(
          {
            recognized: parsed.recognized,
            missing: parsed.missing,
            verdict: parsed.verdict,
            comment: parsed.comment || "Сверьте рисунок с эталонными элементами.",
            provider: "ai",
          },
          rid,
        ),
      );
    } catch {
      return c.json(ok(unavailable, rid));
    }
  });

  return router;
}

export default createColloquiumRouter();
