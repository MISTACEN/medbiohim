/**
 * Короткая голосовая реплика звонка → текст (Groq Whisper).
 *
 * Нужен телефонам и браузерам без SpeechRecognition (iOS Safari, Firefox):
 * клиент пишет реплику MediaRecorder'ом и присылает её base64. Запись никуда
 * не сохраняется — распознали и забыли; в журнал ИИ уходит только факт вызова
 * (feature `voice_turn`) без содержимого реплики.
 *
 * Ограничения намеренно жёстче, чем у конспекта из аудио: это одна фраза
 * разговора, а не лекция. Поэтому свой лимит размера/длительности, своя
 * суточная квота и короткий таймаут провайдера — за минуту студент уже
 * бросил звонок.
 */
import { Hono } from "hono";
import type { Env } from "../../env";
import { ok, fail, requestId } from "../../lib/response";
import { requireAuth, type AuthVariables } from "../../middleware/auth";
import { rateLimit } from "../../lib/redis";
import { aiDailyQuota, aiQuotaMessage, logAiCall, logAiQuotaRejection } from "../../lib/ai-usage";
import { transcribeAudio } from "./helpers/media";

const ai = new Hono<{ Bindings: Env; Variables: AuthVariables }>();

/** 1,5 МБ base64 ≈ 1,1 МБ бинарно: 30 с opus с большим запасом. */
const MAX_BASE64 = 1_500_000;
/** Реплика звонка — до 30 с; всё длиннее отправляется как конспект из аудио. */
const MAX_DURATION_MS = 30_000;
/** Ответ нужен сразу: 20 с ожидания — уже отказ, а не «подождите минуту». */
const TRANSCRIBE_TIMEOUT_MS = 20_000;
/** Всплеск от повторных тапов: 30 реплик за 5 минут, суточная квота — отдельно. */
const BURST_LIMIT = 30;
const BURST_WINDOW_SECONDS = 300;
const BASE64_RE = /^[A-Za-z0-9+/=_-]+$/;

/** Whisper определяет формат по расширению файла — даём ему правдоподобное. */
function filenameFor(mime: string): string {
  if (mime.includes("webm")) return "turn.webm";
  if (mime.includes("mp4") || mime.includes("m4a") || mime.includes("aac")) return "turn.m4a";
  if (mime.includes("ogg") || mime.includes("opus")) return "turn.ogg";
  if (mime.includes("wav")) return "turn.wav";
  if (mime.includes("mpeg") || mime.includes("mp3")) return "turn.mp3";
  return "turn.webm";
}

/**
 * Один ход голосового звонка. Тело: `{ audio_base64, mime, duration_ms }`,
 * ответ: `{ text }`. Ошибки — русским текстом: пустое/большое/долгое аудио 400,
 * исчерпанная квота 429, нет ключа Groq — 503 «Распознавание речи не настроено».
 */
ai.post("/transcribe", requireAuth, async (c) => {
  const rid = requestId();
  const user = c.get("user");

  // Всплеск: студент мог зажать кнопку или клиент зациклился.
  const burst = await rateLimit(c.env, `ai:transcribe:${user.id}`, BURST_LIMIT, BURST_WINDOW_SECONDS);
  if (!burst.allowed) {
    const { body, status } = fail(
      "RATE_LIMIT",
      "Слишком много реплик подряд. Подождите пару минут и продолжайте звонок.",
      429,
      rid,
    );
    return c.json(body, status as 429);
  }

  let payload: { audio_base64?: string; mime?: string; duration_ms?: number } = {};
  try {
    payload = await c.req.json();
  } catch {
    const { body, status } = fail("VALIDATION", "Некорректный JSON", 400, rid);
    return c.json(body, status as 400);
  }

  // Клиент может прислать data URL целиком — отрезаем префикс, пробелы
  // и приводим URL-safe алфавит к обычному (atob понимает только его).
  const base64 = String(payload.audio_base64 || "")
    .replace(/^data:[^,]+,/, "")
    .replace(/\s+/g, "")
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  if (!base64) {
    const { body, status } = fail("VALIDATION", "Пустое аудио: запишите реплику заново.", 400, rid);
    return c.json(body, status as 400);
  }
  if (!BASE64_RE.test(base64)) {
    const { body, status } = fail("VALIDATION", "Аудио повреждено: запишите реплику заново.", 400, rid);
    return c.json(body, status as 400);
  }
  if (base64.length > MAX_BASE64) {
    const { body, status } = fail(
      "PAYLOAD_TOO_LARGE",
      "Реплика больше 1,5 МБ. Говорите короче — до 30 секунд за раз.",
      400,
      rid,
    );
    return c.json(body, status as 400);
  }

  const durationMs = Number(payload.duration_ms);
  if (!Number.isFinite(durationMs) || durationMs <= 0) {
    const { body, status } = fail("VALIDATION", "Не передана длительность реплики.", 400, rid);
    return c.json(body, status as 400);
  }
  if (durationMs > MAX_DURATION_MS) {
    const { body, status } = fail(
      "DURATION_TOO_LONG",
      "Реплика длиннее 30 секунд. Скажите короче — или отправьте запись как конспект из аудио.",
      400,
      rid,
    );
    return c.json(body, status as 400);
  }

  const mime = String(payload.mime || "").trim().toLowerCase();
  if (!/^audio\//.test(mime) && mime !== "video/webm") {
    const { body, status } = fail(
      "UNSUPPORTED_TYPE",
      "Поддерживается только аудио (webm, mp4/m4a, ogg, wav, mp3).",
      400,
      rid,
    );
    return c.json(body, status as 400);
  }

  // Квота расходуется до вызова провайдера: зависший Groq не должен давать
  // бесконечно долбить внешний API (как и в notes_audio).
  const quota = await aiDailyQuota(c.env, "voice_turn", user.id);
  if (!quota.allowed) {
    await logAiQuotaRejection(c.env, {
      route: "POST /ai/transcribe",
      feature: "voice_turn",
      userId: user.id,
      requestId: rid,
    });
    const { body, status } = fail("AI_DAILY_LIMIT", aiQuotaMessage(quota, "voice_turn"), 429, rid);
    return c.json(body, status as 429);
  }

  const started = Date.now();
  let result: { text: string; code: string; message: string };
  try {
    // Файл живёт только в памяти воркера: в storage и в БД он не попадает.
    result = await transcribeAudio(c.env, base64, mime, filenameFor(mime), {
      timeoutMs: TRANSCRIBE_TIMEOUT_MS,
    });
  } catch (error) {
    console.error("[ai:transcribe-turn]", error instanceof Error ? error.message : String(error));
    await logAiCall(c.env, {
      route: "POST /ai/transcribe",
      feature: "voice_turn",
      userId: user.id,
      requestId: rid,
      outcome: "error",
      provider: "groq",
      model: "whisper-large-v3",
      errorCode: "UPSTREAM_ERROR",
      latencyMs: Date.now() - started,
    });
    const { body, status } = fail(
      "TRANSCRIBE_FAILED",
      "Не удалось распознать реплику. Попробуйте ещё раз.",
      502,
      rid,
    );
    return c.json(body, status as 502);
  }

  if (result.code === "AUDIO_NOT_CONFIGURED") {
    await logAiCall(c.env, {
      route: "POST /ai/transcribe",
      feature: "voice_turn",
      userId: user.id,
      requestId: rid,
      outcome: "error",
      provider: "groq",
      model: "whisper-large-v3",
      errorCode: result.code,
      latencyMs: Date.now() - started,
    });
    // Отсутствие ключа — не поломка сервера: говорим прямо, что делать.
    const { body, status } = fail(
      "TRANSCRIBE_NOT_CONFIGURED",
      "Распознавание речи не настроено. Отправьте сообщение текстом.",
      503,
      rid,
    );
    return c.json(body, status as 503);
  }

  if (result.code !== "ok") {
    await logAiCall(c.env, {
      route: "POST /ai/transcribe",
      feature: "voice_turn",
      userId: user.id,
      requestId: rid,
      outcome: "error",
      provider: "groq",
      model: "whisper-large-v3",
      errorCode: result.code || "TRANSCRIBE_FAILED",
      latencyMs: Date.now() - started,
    });
    const { body, status } = fail(
      "TRANSCRIBE_FAILED",
      "Не удалось распознать реплику. Попробуйте ещё раз.",
      502,
      rid,
    );
    return c.json(body, status as 502);
  }

  const text = String(result.text || "").trim();
  if (!text) {
    const { body, status } = fail(
      "NO_SPEECH",
      "Речь не распознана. Говорите ближе к микрофону и повторите.",
      422,
      rid,
    );
    return c.json(body, status as 422);
  }

  await logAiCall(c.env, {
    route: "POST /ai/transcribe",
    feature: "voice_turn",
    userId: user.id,
    requestId: rid,
    outcome: "ok",
    provider: "groq",
    model: "whisper-large-v3",
    latencyMs: Date.now() - started,
    metadata: { duration_ms: Math.round(durationMs), mime },
  });

  // Только текст: провайдер, модель и служебные поля клиенту не нужны.
  return c.json(ok({ text }, rid));
});

export default ai;
