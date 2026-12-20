import { fetchWithTimeout } from "./fetch-with-timeout.ts";

/**
 * Gemini: живые модели и один вызов с перебором фолбэков.
 *
 * Живой замер (декабрь 2026): `gemini-2.0-flash`, `gemini-2.5-flash` и
 * `gemini-2.5-flash-lite` отдают 404 «no longer available to new users»;
 * работают `gemini-3.5-flash-lite` (рекомендованная замена 2.5-flash, видит
 * картинки) и `gemini-3.6-flash`, а `gemini-flash-latest` под нагрузкой отдаёт
 * 503 «high demand» — как фолбэк это допустимо. Поэтому имя модели не
 * хардкодится на месте вызова: берётся цепочка «настроенная в env → дефолт →
 * живые фолбэки», и снятая модель не роняет ответ.
 */
export const GEMINI_DEFAULT_MODEL = "gemini-3.5-flash-lite";

/** Живые модели Gemini — от дешёвой к дорогой. */
const GEMINI_FALLBACK_MODELS = ["gemini-3.5-flash-lite", "gemini-3.6-flash", "gemini-flash-latest"];

/** Порядок моделей: сначала настроенная, затем дефолт и фолбэки, без дублей. */
export function geminiModels(configured?: string): string[] {
  const value = String(configured || "").trim();
  return [value, ...GEMINI_FALLBACK_MODELS]
    .filter((model, index, all) => Boolean(model) && all.indexOf(model) === index);
}

export type GeminiPart = { text: string } | { inline_data: { mime_type: string; data: string } };

export type GeminiResult = { text: string; error: string };

/** Окружение воркера, нужное Gemini: ключ и/или Vercel-прокси региона RU. */
export type GeminiEnv = {
  GEMINI_API_KEY?: string;
  GEMINI_VERCEL_PROXY_URL?: string;
  GEMINI_VERCEL_PROXY_SECRET?: string;
};

/**
 * Vercel-прокси (`src/app/api/ai/gemini/route.ts`): маршрут держит
 * `GEMINI_API_KEY` у себя, воркер зовёт его по общему секрету
 * (`Authorization: Bearer <GEMINI_VERCEL_PROXY_SECRET>`) и с OpenAI-подобным
 * body `{ model, temperature, max_tokens, messages }` — тот же контракт, что у
 * `tools/ai/check_providers.mjs` (`geminiProbe`) и у гейта `media.ts`
 * (`proxyReady`): пары URL+секрет должно хватать обеим сторонам.
 *
 * Односторонняя настройка (URL без секрета — маршрут ответит 401, секрет без
 * URL — звать некуда), небезопасная схема (`http://` отправляет секрет
 * открытым текстом; исключение — localhost для локальной отладки) или строка,
 * не разбирающаяся как URL, считаются «прокси нет»: запрос уходит в Google
 * напрямую, как до P-189. Так поломанная конфигурация не превращается в
 * молчаливый отказ.
 */
export function geminiProxyBase(env?: GeminiEnv): { base: string; secret: string } | null {
  const base = String(env?.GEMINI_VERCEL_PROXY_URL || "").trim().replace(/\/+$/, "");
  const secret = String(env?.GEMINI_VERCEL_PROXY_SECRET || "").trim();
  if (!base || !secret) return null;
  try {
    const url = new URL(base);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1" || url.hostname === "[::1]";
    if (url.protocol !== "https:" && !(url.protocol === "http:" && local)) return null;
  } catch {
    return null;
  }
  return { base, secret };
}

/** Готова ли пара прокси (тот же критерий, что у `geminiProxyBase`). */
export function geminiProxyReady(env?: GeminiEnv): boolean {
  return Boolean(geminiProxyBase(env));
}

/** Почему прокси не сработал при наличии его env — для диагностики отказа. */
function proxyConfigIssue(env?: GeminiEnv): string | null {
  const url = String(env?.GEMINI_VERCEL_PROXY_URL || "").trim();
  const secret = String(env?.GEMINI_VERCEL_PROXY_SECRET || "").trim();
  if (!url && !secret) return null;
  if (url && secret) {
    return "URL прокси должен начинаться с https:// (http:// допустим только для localhost)";
  }
  return "неполная пара прокси — нужны и GEMINI_VERCEL_PROXY_URL (https), и GEMINI_VERCEL_PROXY_SECRET";
}

/** Части Gemini body → формат контента сообщений прокси-маршрута. */
type ProxyContentPart =
  | { type: "text"; text: string }
  | { type: "image_url"; image_url: { url: string } };

function proxyContent(parts: GeminiPart[]): ProxyContentPart[] {
  return parts.map((part) =>
    "text" in part
      ? { type: "text" as const, text: part.text }
      : {
          type: "image_url" as const,
          image_url: { url: `data:${part.inline_data.mime_type};base64,${part.inline_data.data}` },
        },
  );
}

/**
 * Один вызов Gemini с перебором моделей.
 *
 * 404/400/503 = модель снята или перегружена, пробуем следующую; 401/403 =
 * ключ отклонён, перебор бессмыслен. Ошибка возвращается по-русски, с именем
 * модели и HTTP-кодом: раньше отказ провайдера тонул в «fetch failed» и
 * выглядел как таймаут.
 *
 * При настроенном `env.GEMINI_VERCEL_PROXY_URL`+`_SECRET` запрос идёт через
 * прокси (P-189): Google-ключ воркера наружу не слётся вообще, авторизация —
 * только заголовок секрета.
 */
export async function geminiGenerate(input: {
  key?: string;
  env?: GeminiEnv;
  models: string[];
  parts: GeminiPart[];
  system?: string;
  maxTokens: number;
  temperature?: number;
  timeoutMs?: number;
  /** Абсолютный дедлайн (мс): не начинать новую модель, если время вышло. */
  deadlineMs?: number;
}): Promise<GeminiResult> {
  const proxy = geminiProxyBase(input.env);
  const key = String(input.key || input.env?.GEMINI_API_KEY || "").trim();
  if (!key && !proxy) {
    const issue = proxyConfigIssue(input.env);
    return {
      text: "",
      error: issue
        ? `Gemini не настроен: ${issue}`
        : "Gemini не настроен: нет GEMINI_API_KEY",
    };
  }
  const notes: string[] = [];
  for (const model of input.models) {
    const perModel = input.timeoutMs ?? 10_000;
    const left = input.deadlineMs ? input.deadlineMs - Date.now() : perModel;
    if (left < 1_000) {
      notes.push(`на модель «${model}» не осталось времени`);
      break;
    }
    try {
      let url: string;
      let headers: Record<string, string>;
      let body: string;
      if (proxy) {
        // P-189: воркер → Vercel-прокси → Google. Google-ключ не покидает
        // Vercel, авторизация — только общий секрет.
        url = proxy.base;
        headers = { "content-type": "application/json", authorization: `Bearer ${proxy.secret}` };
        const messages: Array<{ role: string; content: unknown }> = [];
        if (input.system) messages.push({ role: "system", content: input.system });
        messages.push({ role: "user", content: proxyContent(input.parts) });
        body = JSON.stringify({
          model,
          temperature: input.temperature ?? 0,
          max_tokens: input.maxTokens,
          messages,
        });
      } else {
        url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
        headers = { "content-type": "application/json", "x-goog-api-key": key };
        body = JSON.stringify({
          ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
          contents: [{ role: "user", parts: input.parts }],
          generationConfig: { temperature: input.temperature ?? 0, maxOutputTokens: input.maxTokens },
        });
      }
      const response = await fetchWithTimeout(url, {
        method: "POST",
        headers,
        body,
        timeoutMs: Math.min(perModel, left),
      });
      if (!response.ok) {
        console.error("ai:gemini", proxy ? "proxy" : "direct", model, response.status);
        if (response.status === 401 || response.status === 403) {
          notes.push(
            proxy
              ? `модель Gemini «${model}» недоступна (HTTP ${response.status}): прокси отклонил секрет — проверьте GEMINI_VERCEL_PROXY_SECRET на воркере и на Vercel`
              : `модель Gemini «${model}» недоступна (HTTP ${response.status}): ключ отклонён — проверьте GEMINI_API_KEY`,
          );
          break;
        }
        notes.push(`модель Gemini «${model}» недоступна (HTTP ${response.status})`);
        continue;
      }
      const payload = (await response.json().catch(() => null)) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        /** Формат Vercel-прокси (`src/app/api/ai/gemini/route.ts`): `{ text, model }`. */
        text?: string;
      } | null;
      const text = proxy
        ? String(payload?.text || "").trim()
        : (payload?.candidates?.[0]?.content?.parts || [])
            .map((part) => String(part?.text || ""))
            .join("")
            .trim();
      if (text) return { text, error: "" };
      notes.push(`модель Gemini «${model}» вернула пустой ответ`);
    } catch (error) {
      const detail = error instanceof Error ? error.message.slice(0, 80) : "fetch failed";
      notes.push(`модель Gemini «${model}» не ответила: ${detail}`);
    }
  }
  // Совет — в начале строки: debug обрезается, а именно он называет env.
  const advice = notes.some((note) => /HTTP 404/.test(note))
    ? `модель снята провайдером — проверьте GEMINI_MODEL/GEMINI_VISION_MODEL (живая модель — ${GEMINI_DEFAULT_MODEL}): `
    : "";
  return { text: "", error: advice + notes.join("; ") };
}
