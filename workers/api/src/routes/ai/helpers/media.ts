import type { Env } from "../../../env";
import { ok } from "../../../lib/response";
import { decodeBase64Url } from "./text";
import type { ImageExtract } from "./text";
import { fetchWithTimeout } from "../../../lib/fetch-with-timeout";
import { GEMINI_DEFAULT_MODEL, geminiGenerate, geminiModels, geminiProxyReady } from "../../../lib/gemini.ts";

/**
 * Расшифровка аудио в текст (roadmap 2.5.2 «конспект из записи»): Groq Whisper.
 * Расшифровка идёт в тот же конспект-промпт, что и PDF/фото. Groq выбран потому,
 * что whisper-large-v3 у него быстрый (×200 realtime) и ключ уже есть у воркера.
 * Без GROQ_API_KEY — честный 503 AUDIO_NOT_CONFIGURED.
 *
 * Таймаут по умолчанию (60 с) рассчитан на конспект. Короткой реплике звонка
 * ждать минуту незачем: маршрут передаёт свой через `options.timeoutMs`.
 */
export async function transcribeAudio(
  env: Env,
  base64: string,
  mime: string,
  filename: string,
  options: { timeoutMs?: number } = {},
): Promise<ImageExtract> {
  const key = String(env.GROQ_API_KEY || "").trim();
  if (!key) {
    return { text: "", code: "AUDIO_NOT_CONFIGURED", message: "Расшифровка аудио не настроена на сервере" };
  }
  const bytes = decodeBase64Url(base64);
  const form = new FormData();
  form.append("file", new Blob([bytes as never], { type: mime || "audio/mpeg" }), filename || "audio.mp3");
  form.append("model", "whisper-large-v3");
  form.append("language", "ru");
  form.append("response_format", "json");
  form.append("temperature", "0");
  const res = await fetchWithTimeout("https://api.groq.com/openai/v1/audio/transcriptions", {
    method: "POST",
    headers: { authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(Math.max(5_000, Math.min(120_000, options.timeoutMs ?? 60_000))),
  });
  if (!res.ok) {
    const detail = (await res.text()).slice(0, 300);
    console.error("[ai:transcribe]", res.status, detail);
    if (res.status === 401 || res.status === 403) {
      return { text: "", code: "AUDIO_NOT_CONFIGURED", message: "Расшифровка аудио недоступна (ключ отклонён)" };
    }
    return { text: "", code: "TRANSCRIBE_FAILED", message: "Не удалось расшифровать аудио — попробуйте другой формат (mp3/m4a/wav)" };
  }
  const payload = await res.json().catch(() => null) as { text?: string } | null;
  return { text: String(payload?.text || "").trim(), code: "ok", message: "" };
}

/**
 * Текст с фото: Gemini Vision (читает картинку сам), затем — необязательный
 * OpenRouter (нужны и ключ, и кредиты), затем настроенный OCR-шлюз (тот же, что
 * в Мастерской). Если не настроено ничего — подсказка, а не пустой ответ.
 *
 * Живой замер (декабрь 2026): Gemini принимает картинки, но `gemini-2.0-flash`
 * и `gemini-2.5-flash` отдают 404 «no longer available to new users», а
 * `OPENROUTER_VISION_MODEL=google/gemini-2.5-flash` в каталоге OpenRouter
 * отсутствует. Из-за этого фолбэк молча висел до таймаута и студент видел
 * «не получилось» без причины. Теперь модель проверяется по живым фолбэкам, а
 * отказ называется по-русски с указанием, какой env поправить.
 */
export const GEMINI_VISION_DEFAULT_MODEL = GEMINI_DEFAULT_MODEL;

/**
 * Бюджет распознавания фото: несколько коротких попыток вместо одной длинной.
 * Мёртвая модель отвечает 404 сразу — 20 с на модель хватает, а зависание
 * обрывается, чтобы не держать запрос весь лимит прокси.
 */
const VISION_DEADLINE_MS = 45_000;
const VISION_ATTEMPT_TIMEOUT_MS = 20_000;

/** Порядок моделей: `GEMINI_VISION_MODEL`, иначе `GEMINI_MODEL`, затем фолбэки. */
export function geminiVisionModels(env: Env): string[] {
  return geminiModels(env.GEMINI_VISION_MODEL || env.GEMINI_MODEL);
}

type VisionAttempt = { text: string; note: string | null };

function geminiVisionPrompt(): string {
  return "Это фото страницы конспекта/слайда/учебника по медицине. Перепиши весь видимый текст дословно в markdown: заголовки, списки, таблицы. Формулы — латиницей. Ничего не добавляй от себя, неразборчивые места помечай [неразборчиво].";
}

/** Gemini читает фото сам; снятая модель не блокирует распознавание. */
async function geminiVision(env: Env, base64: string, mime: string, deadline: number): Promise<VisionAttempt> {
  const call = await geminiGenerate({
    key: env.GEMINI_API_KEY,
    env,
    models: geminiVisionModels(env),
    parts: [{ inline_data: { mime_type: mime, data: base64 } }, { text: geminiVisionPrompt() }],
    maxTokens: 8000,
    temperature: 0.1,
    timeoutMs: VISION_ATTEMPT_TIMEOUT_MS,
    deadlineMs: deadline,
  });
  if (call.text) return { text: call.text, note: null };
  return { text: "", note: call.error || "Gemini не ответил" };
}

/**
 * Необязательный путь OpenRouter. Без `OPENROUTER_VISION_MODEL` он просто
 * выключен — это не ошибка настройки. 402 («нет средств») и 404 («модели нет
 * в каталоге») называются разными причинами, чтобы было видно, что править.
 */
async function openRouterVision(
  env: Env,
  base64: string,
  mime: string,
  deadline: number,
): Promise<VisionAttempt> {
  const key = String(env.OPENROUTER_API_KEY || "").trim();
  const model = String(env.OPENROUTER_VISION_MODEL || "").trim();
  if (!key || !model) return { text: "", note: null };
  const left = deadline - Date.now();
  if (left < 1_000) return { text: "", note: "OpenRouter пропущен: не осталось времени" };
  const base = String(env.OPENROUTER_BASE_URL || "https://openrouter.ai/api/v1").trim().replace(/\/$/, "");
  try {
    const response = await fetchWithTimeout(base + "/chat/completions", {
      method: "POST",
      headers: { authorization: "Bearer " + key, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({
        model,
        temperature: 0.1,
        max_tokens: 8000,
        messages: [{
          role: "user",
          content: [
            { type: "text", text: geminiVisionPrompt() },
            { type: "image_url", image_url: { url: "data:" + mime + ";base64," + base64 } },
          ],
        }],
      }),
      signal: AbortSignal.timeout(Math.min(VISION_ATTEMPT_TIMEOUT_MS, left)),
    });
    const payload: any = await response.json().catch(() => null);
    if (response.ok) {
      const text = String(payload?.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, note: null };
      return { text: "", note: "OpenRouter вернул пустой ответ" };
    }
    console.error(
      "[ai:notes-openrouter]",
      model,
      "HTTP " + response.status,
      String(payload?.error?.message || "").slice(0, 200),
    );
    if (response.status === 402) {
      // Студенту — только нейтральный текст; «нет средств / пополните» остаётся в логе.
      console.error("[ai:notes-openrouter] на аккаунте нет средств (HTTP 402) — фолбэк отключён до пополнения", model);
      return { text: "", note: "Распознавание изображения временно недоступно" };
    }
    if (response.status === 404) {
      return { text: "", note: "модели OpenRouter «" + model + "» нет в каталоге (HTTP 404) — проверьте OPENROUTER_VISION_MODEL" };
    }
    return { text: "", note: "OpenRouter недоступен (HTTP " + response.status + ")" };
  } catch (error) {
    console.error("[ai:notes-openrouter]", model, error instanceof Error ? error.message : String(error));
    return { text: "", note: "OpenRouter не ответил за 20 с" };
  }
}

export async function extractImageText(env: Env, base64: string, mime: string): Promise<ImageExtract> {
  const region = String(env.AI_BACKEND_REGION || "ru").trim().toLowerCase();
  const proxyReady = geminiProxyReady(env);
  const geminiKey = String(env.GEMINI_API_KEY || "").trim();
  const notes: string[] = [];
  const deadline = Date.now() + VISION_DEADLINE_MS;

  // Через готовую пару прокси ключ воркеру не нужен: его держит Vercel.
  if ((geminiKey || proxyReady) && (region !== "ru" || proxyReady)) {
    const gemini = await geminiVision(env, base64, mime, deadline);
    if (gemini.text) return { text: gemini.text, code: "", message: "" };
    if (gemini.note) notes.push(gemini.note);
  } else if (geminiKey) {
    notes.push("Gemini заблокирован из региона RU — задайте GEMINI_VERCEL_PROXY_URL и GEMINI_VERCEL_PROXY_SECRET");
  }

  const openrouter = await openRouterVision(env, base64, mime, deadline);
  if (openrouter.text) return { text: openrouter.text, code: "", message: "" };
  if (openrouter.note) notes.push(openrouter.note);

  const ocrEndpoint = String(env.OCR_API_URL || "").trim();
  if (ocrEndpoint) {
    const left = deadline - Date.now();
    try {
      const response = await fetchWithTimeout(ocrEndpoint, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          ...(env.OCR_API_KEY ? { authorization: "Bearer " + String(env.OCR_API_KEY).trim() } : {}),
        },
        body: JSON.stringify({
          model: env.OCR_MODEL || "xiaomi-ocr-0",
          temperature: 0,
          messages: [{ role: "user", content: [
            { type: "text", text: geminiVisionPrompt() },
            { type: "image_url", image_url: { url: "data:" + mime + ";base64," + base64 } },
          ] }],
        }),
        signal: AbortSignal.timeout(Math.max(5_000, left)),
      });
      const payload: any = await response.json().catch(() => null);
      const text = String(payload?.choices?.[0]?.message?.content || "").trim();
      if (text) return { text, code: "", message: "" };
      console.error("[ai:notes-ocr]", response.status);
      notes.push("OCR-шлюз ответил HTTP " + response.status + " без текста");
    } catch (error) {
      console.error("[ai:notes-ocr]", error instanceof Error ? error.message : String(error));
      notes.push("OCR-шлюз не ответил");
    }
  }

  if (!notes.length) {
    return {
      text: "",
      code: "VISION_NOT_CONFIGURED",
      message: "Распознавание фото не настроено на сервере. Загрузите PDF с текстовым слоем или текстовый файл.",
    };
  }
  return {
    text: "",
    code: "VISION_FAILED",
    message: "Не удалось распознать фото: " + notes.join("; ")
      + ". Проверьте GEMINI_VISION_MODEL (живая модель — " + GEMINI_VISION_DEFAULT_MODEL + ") и повторите.",
  };
}

/**
 * Парсинг вердикта экзаменатора. Провайдеры иногда оборачивают JSON в
 * markdown-код-блок или добавляют прозу — вырезаем первое валидное вхождение.
 */
