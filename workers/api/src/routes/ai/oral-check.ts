/**
 * POST /ai/oral-check — устная проверка ответа по эталону.
 *
 * Экзаменатор в звонке читает вопрос, слышит ответ и должен сразу сказать,
 * что верно и чего не хватило. Оценку смысла даёт общий грейдер
 * (`aiGradeOpenAnswer`) в устном режиме: короткий ответ по ключевым пунктам
 * не должен считаться «частичным» только из-за того, что эталон — абзац.
 *
 * Границы:
 *  - только авторизованный студент, раздел уже закрыт `gatedModule("tutor")`;
 *  - тело — `{ question, reference, answer, subject?, mode? }`; лимиты 6 КБ /
 *    6 КБ / 4 КБ, пустые вопрос и ответ — 400, а не пустая проверка;
 *  - суточная квота `oral_exam` расходуется ДО вызова модели: зависший
 *    провайдер не должен давать бесконечно долбить внешний API;
 *  - нет ни Workers AI, ни Gemini — 503 AI_UNAVAILABLE, а не 500;
 *  - в журнал уходят только длины, вердикт и длительность: ни вопроса, ни
 *    эталона, ни ответа студента (речь звонка — персональные данные).
 */
import { Hono } from "hono";

import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { rateLimit } from "../../lib/redis";
import { aiDailyQuota, aiQuotaMessage, logAiCall, logAiQuotaRejection } from "../../lib/ai-usage";
import { aiGradingEnabled } from "../diagnosticum/ai-grade";
import { aiGradeOpenAnswer } from "../tests/open-answer-ai";

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** Спека: вопрос и эталон — до 6 КБ, устная реплика — до 4 КБ. */
const MAX_QUESTION_BYTES = 6 * 1024;
const MAX_REFERENCE_BYTES = 6 * 1024;
const MAX_ANSWER_BYTES = 4 * 1024;
/** Всплеск повторных нажатий «Проверить»; суточная квота — отдельно. */
const BURST_LIMIT = 30;
const BURST_WINDOW_SECONDS = 300;

export type OralVerdict = "correct" | "partial" | "incorrect" | "unsure";

/**
 * Слаги предметов → человеческие названия для роли экзаменатора. Без словаря
 * модель получала бы «Ты экзаменатор по органической химии» на физиологии.
 * Неизвестный слаг не подставляем: пусть останется нейтральная роль, а не
 * «по предмету «some-slug»».
 */
const SUBJECT_NAMES: Record<string, string> = {
  physiology: "Физиология",
  histology: "Гистология",
  chemistry: "Химия",
  "organic-chemistry": "Органическая химия",
  biology: "Биология",
  biochemistry: "Биологическая химия",
  anatomy: "Анатомия",
  microbiology: "Микробиология",
  pharmacology: "Фармакология",
  embryology: "Эмбриология",
  pathophysiology: "Патологическая физиология",
};

const text = (value: unknown): string => String(value ?? "").trim();

/** Байты, а не символы: 6 КБ кириллицы — это ~3 тыс. знаков. */
function bytes(value: string): number {
  return new TextEncoder().encode(value).length;
}

function reply(c: any, rid: string, status: number, code: string, message: string) {
  const { body, status: responseStatus } = fail(code, message, status, rid);
  return c.json(body, responseStatus as any);
}

/** Есть ли вообще кому проверять: Workers AI-биндинг или ключ Gemini. */
function aiAvailable(env: Env): boolean {
  if (!aiGradingEnabled(env)) return false;
  const binding = env.AI as { run?: unknown } | undefined;
  return (
    Boolean(binding && typeof binding.run === "function") ||
    Boolean(text(env.GEMINI_API_KEY))
  );
}

/** Слаг из тела → имя для промпта; уже русское название принимаем как есть. */
function subjectNameOf(raw: unknown): string | null {
  const value = text(raw).slice(0, 80);
  if (!value) return null;
  if (/[А-Яа-яЁё]/.test(value)) return value;
  return SUBJECT_NAMES[value.toLowerCase()] ?? null;
}

/** `subject` в журнале — только слаг: кириллическое название не нужно. */
function subjectSlugOf(raw: unknown): string | null {
  const value = text(raw).slice(0, 80).toLowerCase();
  return /^[a-z0-9][a-z0-9-]{1,79}$/.test(value) ? value : null;
}

/**
 * `missing` у грейдера — строка «чего не хватает». Для карточки в звонке
 * разбиваем её на 2–3 пункта, но не режем фразу по каждой запятой: модель
 * пишет «одной фразой», и дробление ухудшает читаемость.
 */
export function splitMissing(raw: unknown): string[] {
  const cleaned = text(raw);
  if (!cleaned) return [];
  const parts = cleaned
    .split(/[;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);
  const expanded =
    parts.length === 1
      ? parts[0].split(/,\s+/).map((part) => part.trim()).filter(Boolean)
      : parts;
  const source = expanded.length <= 3 ? expanded : parts;
  const items = source
    .map((item) => item.replace(/^[-•\s]+/, "").replace(/[.;]+$/, "").trim())
    .filter(Boolean);
  return [...new Set(items)].slice(0, 3);
}

/**
 * Обратная связь — 2–4 коротких предложения по-русски: вердикт, чего не
 * хватило, что делать дальше. Эталон целиком не пересказываем — в звонке это
 * не помещается в 180 знаков и превращает проверку в лекцию.
 */
export function buildFeedback(verdict: OralVerdict, missing: string[]): string {
  const list = missing.join("; ");
  if (verdict === "correct") {
    return [
      "Верно — ответ совпадает с эталоном по смыслу.",
      missing.length ? `Можно добавить: ${list}.` : "Все ключевые пункты названы.",
    ].join(" ");
  }
  if (verdict === "partial") {
    return [
      "Ответ частично верный — главное названо, но не всё.",
      missing.length ? `Не хватает: ${list}.` : "Не хватает части ключевых пунктов эталона.",
      "Дополните ответ и повторите.",
    ].join(" ");
  }
  if (verdict === "incorrect") {
    return [
      "Ответ неверный — смысл расходится с эталоном.",
      missing.length ? `В эталоне главное — ${list}.` : "Сверьтесь с эталоном и попробуйте снова.",
    ].join(" ");
  }
  return [
    "Не удалось уверенно оценить ответ.",
    "Сформулируйте главное ещё раз, чуть подробнее.",
  ].join(" ");
}

/** 0...100 у грейдера → 0...1 в контракте звонка. */
function toScore(raw: unknown): number {
  const value = Number(raw);
  if (!Number.isFinite(value)) return 0;
  return Math.round(Math.min(100, Math.max(0, value))) / 100;
}

ai.post("/oral-check", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");

  // Всплеск: студент мог зажать «Проверить» или клиент зациклился на повторе.
  const burst = await rateLimit(c.env, `ai:oral-check:${user.id}`, BURST_LIMIT, BURST_WINDOW_SECONDS);
  if (!burst.allowed) {
    return reply(c, rid, 429, "RATE_LIMIT", "Слишком много проверок подряд. Подождите пару минут.");
  }

  let body: Record<string, unknown>;
  try {
    const parsed = await c.req.json();
    body = parsed && typeof parsed === "object" && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return reply(c, rid, 400, "VALIDATION", "Некорректный JSON");
  }

  const question = text(body.question);
  const reference = text(body.reference);
  const answer = text(body.answer);

  if (!question) return reply(c, rid, 400, "VALIDATION", "Пустой вопрос: пришлите его текст.");
  if (bytes(question) > MAX_QUESTION_BYTES) {
    return reply(c, rid, 400, "PAYLOAD_TOO_LARGE", "Вопрос длиннее 6 КБ — пришлите формулировку короче.");
  }
  if (!reference) return reply(c, rid, 400, "VALIDATION", "Нужен эталонный ответ: без него проверить нечем.");
  if (bytes(reference) > MAX_REFERENCE_BYTES) {
    return reply(c, rid, 400, "PAYLOAD_TOO_LARGE", "Эталон длиннее 6 КБ — оставьте ключевые пункты.");
  }
  if (!answer) return reply(c, rid, 400, "VALIDATION", "Пустой ответ: запишите реплику или наберите текст.");
  if (bytes(answer) > MAX_ANSWER_BYTES) {
    return reply(c, rid, 400, "PAYLOAD_TOO_LARGE", "Ответ длиннее 4 КБ — устная реплика должна быть короче.");
  }

  // Режим грейдера: устный по умолчанию. Значения звонка (`stream`/`record`,
  // `colloquium`/`test`) к промпту отношения не имеют и остаются устными.
  const graderMode: "oral" | "written" = text(body.mode).toLowerCase() === "written" ? "written" : "oral";

  const lengths = {
    question_len: question.length,
    reference_len: reference.length,
    answer_len: answer.length,
  };
  const usage = {
    route: "POST /ai/oral-check",
    feature: "oral_exam" as const,
    userId: user.id,
    requestId: rid,
    subjectSlug: subjectSlugOf(body.subject),
  };

  // Нет провайдера — честный 503 до расхода квоты: платить за заведомо
  // недоступную проверку студент не должен.
  if (!aiAvailable(c.env)) {
    await logAiCall(c.env, {
      ...usage,
      outcome: "error",
      errorCode: "AI_UNAVAILABLE",
      provider: null,
      latencyMs: 0,
      metadata: lengths,
    });
    return reply(
      c,
      rid,
      503,
      "AI_UNAVAILABLE",
      "ИИ-проверка устного ответа сейчас недоступна. Попробуйте позже.",
    );
  }

  // Квота расходуется до вызова модели: зависший провайдер не должен давать
  // бесконечно долбить внешний API.
  const quota = await aiDailyQuota(c.env, "oral_exam", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, { ...usage, metadata: lengths });
    return reply(c, rid, 429, "AI_DAILY_LIMIT", aiQuotaMessage(quota, "oral_exam"));
  }

  const started = Date.now();
  const result = await aiGradeOpenAnswer({
    question,
    reference,
    answer,
    env: c.env,
    // Устный ответ короткий: без мягких правил любой верный пересказ
    // «своими словами» получал бы partial.
    mode: graderMode,
    subjectName: subjectNameOf(body.subject) ?? undefined,
  });
  const latencyMs = Date.now() - started;
  const grade = result.grade;

  // Гонка с флагом/секретом: провайдер пропал между проверкой и вызовом.
  if (!grade && result.debug.provider === "none") {
    await logAiCall(c.env, {
      ...usage,
      outcome: "error",
      errorCode: "AI_UNAVAILABLE",
      provider: "none",
      latencyMs,
      metadata: lengths,
    });
    return reply(
      c,
      rid,
      503,
      "AI_UNAVAILABLE",
      "ИИ-проверка устного ответа сейчас недоступна. Попробуйте позже.",
    );
  }

  // Модель ответила, но разобрать её JSON не вышло: это не ошибка студента и
  // не 500 — отдаём «не уверен», чтобы звонок предложил повторить.
  if (!grade) {
    await logAiCall(c.env, {
      ...usage,
      outcome: "error",
      errorCode: "AI_GRADE_UNPARSED",
      provider: result.debug.provider,
      latencyMs,
      metadata: lengths,
    });
    return c.json(
      ok(
        {
          verdict: "unsure" as OralVerdict,
          score: 0,
          feedback: buildFeedback("unsure", []),
          missing: [],
          reason: "",
          debug: { provider: result.debug.provider, mode: graderMode, latency_ms: latencyMs },
        },
        rid,
      ),
    );
  }

  // Низкая уверенность модели — это «не уверен», а не ложная точность:
  // вердикт correct/incorrect при confidence < 0.35 студенту не показываем.
  const verdict: OralVerdict = grade.confidence < 0.35 ? "unsure" : grade.verdict;
  const missing = splitMissing(grade.missing);

  await logAiCall(c.env, {
    ...usage,
    outcome: "ok",
    provider: result.debug.provider,
    latencyMs,
    metadata: { ...lengths, verdict, score: toScore(grade.score) },
  });

  return c.json(
    ok(
      {
        verdict,
        score: toScore(grade.score),
        feedback: buildFeedback(verdict, missing),
        missing,
        reason: grade.reason,
        // Только провайдер и время: сырой ответ модели может цитировать
        // реплику студента, поэтому в ответ и в журнал он не идёт.
        debug: { provider: result.debug.provider, mode: graderMode, latency_ms: latencyMs },
      },
      rid,
    ),
  );
});

export default ai;
