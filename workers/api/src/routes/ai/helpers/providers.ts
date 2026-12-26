import type { Env } from "../../../env";
import { ok } from "../../../lib/response.ts";
import { withAiCall } from "../../../lib/ai-usage.ts";
import type { AiUsageContext } from "../../../lib/ai-usage.ts";
import { WorkersAiError, workersAiComplete, workersAiConfigured } from "../../../lib/workers-ai.ts";
import type { WorkersAiResult } from "../../../lib/workers-ai.ts";
// Shared JavaScript AI provider implementation bundled by Wrangler.
// @ts-expect-error The integration module is plain JavaScript without type declarations.
import { generateAiCompletion } from "../../../../../../integrations/cloudflare-api/src/ai-chat.js";
import { getRedis } from "../../../lib/redis.ts";
import { compactForWorkersAi, FAST_WORKERS_AI_MODEL } from "./text.ts";
import type { ChatMessage, ProviderResult } from "./text.ts";

/**
 * Провайдеры, которые можно СОХРАНИТЬ в ai_conversations.provider: после
 * миграции 20261115_ai_conversations_provider_expand CHECK пропускает весь
 * список SUPPORTED_PROVIDERS. Значение вне списка честно трактуем как «auto» —
 * прежнее поведение для старых клиентов.
 */
export const CONVERSATION_PROVIDERS = ["auto", "openai", "groq", "gigachat", "gemini", "mistral", "openrouter", "custom"] as const;

export type ConversationProvider = (typeof CONVERSATION_PROVIDERS)[number];

export function normalizeConversationProvider(value: unknown): ConversationProvider {
  const key = String(value || "auto").trim().toLowerCase();
  return (CONVERSATION_PROVIDERS as readonly string[]).includes(key) ? key as ConversationProvider : "auto";
}

/**
 * Предел текста одного сообщения модели: `generate()` режет `content` каждого
 * сообщения до этого числа. Экспортируется, чтобы потребители (например,
 * `routes/ai/notes.ts`) считали тот же предел и честно отдавали усечение.
 */
export const MODEL_MESSAGE_MAX_CHARS = 12_000;

export async function generate(
  env: Env,
  messages: ChatMessage[],
  requested?: string,
  temperature = 0.25,
  onAttempt?: (attempt: Record<string, unknown>) => void,
  userOverride?: unknown,
  model?: string,
  unhealthy?: string[],
  images?: string[],
): Promise<ProviderResult> {
  const system = messages.find((message) => message.role === "system");
  const context = [...(system ? [system] : []), ...messages.filter((message) => message.role !== "system").slice(-23)];
  const result = await generateAiCompletion(env, context.map((message) => ({
    role: message.role,
    content: message.content.slice(0, MODEL_MESSAGE_MAX_CHARS),
  })), requested || "auto", fetch, { temperature,
    ...(onAttempt ? { onAttempt } : {}),
    ...(userOverride ? { userOverride } : {}),
    ...(model ? { model } : {}),
    ...(unhealthy?.length ? { unhealthy } : {}),
    ...(images?.length ? { images } : {}),
  });
  // usage провайдера (токены) кладём в metadata — с 10.12.2026 по нему считается
  // расход ИИ; раньше он терялся, и стоимость нельзя было посчитать.
  const usageMeta = result.usage && typeof result.usage === "object" ? { usage: result.usage } : undefined;
  // F13/REVIEW53: провайдер может сам сообщить, что фото не учтены (BYOM anthropic).
  const providerDropped = Boolean((result as any).images_dropped && images?.length);
  const metadata = usageMeta || providerDropped
    ? { ...(usageMeta || {}), ...(providerDropped ? { images_dropped: true } : {}) }
    : undefined;
  return { text: result.content, provider: result.provider, model: result.model, metadata };
}

/**
 * Внешние провайдеры (Groq, GigaChat, Mistral) могут отказать все сразу —
 * например, из-за сертификатов или исчерпанных ключей. Workers AI работает
 * внутри Cloudflare без ключей, поэтому он последний фолбэк тьютора.
 */
/**
 * Второй проход по уменьшенному запросу. Биндинг Workers AI отвечает ровно и
 * быстро на короткий промпт (3-7 с), но иногда зависает сверх 25 с — тогда
 * ответ не успевал и студент получал 502. Повтор с урезанным контекстом и
 * меньшим лимитом токенов укладывается в бюджет прокси и обычно проходит.
 */

/** F14: ответ фолбэка Workers AI — usage (если модель его прислала) кладём в metadata. */
/** F13: при непустых фото в фолбэке — `images_dropped: true`, фото теряются молча. */
function workersAiProviderResult(result: WorkersAiResult, images?: string[]): ProviderResult {
  const hasUsage = Boolean(result.usage && typeof result.usage === "object");
  const dropped = Boolean(images?.length);
  const metadata = hasUsage || dropped
    ? { ...(hasUsage ? { usage: result.usage } : {}), ...(dropped ? { images_dropped: true } : {}) }
    : undefined;
  return {
    text: result.content,
    provider: result.provider,
    model: result.model,
    metadata,
  };
}

export async function generateWithFallback(
  env: Env,
  messages: ChatMessage[],
  requested?: string,
  temperature = 0.25,
  onAttempt?: (attempt: Record<string, unknown>) => void,
  userOverride?: unknown,
  model?: string,
  unhealthy?: string[],
  images?: string[],
): Promise<ProviderResult> {
  try {
    return await generate(env, messages, requested, temperature, onAttempt, userOverride, model, unhealthy, images);
  } catch (error) {
    if (!workersAiConfigured(env)) throw error;
    console.error("[ai:workers-ai-fallback]", error instanceof Error ? error.message : String(error));
    const attempt = async (input: ChatMessage[], maxTokens: number, timeoutMs: number) =>
      workersAiComplete(env, input, { temperature, maxTokens, timeoutMs });
    try {
      const result = await attempt(messages, 900, 10000);
      return workersAiProviderResult(result, images);
    } catch (retryError) {
      const code = retryError instanceof WorkersAiError ? retryError.code : "NOT_AVAILABLE";
      if (code !== "TIMEOUT" && code !== "NOT_AVAILABLE") throw retryError;
      console.error("[ai:workers-ai-retry]", code);
      const compact = compactForWorkersAi(messages);
      try {
        // Модель поменьше отвечает за секунды — важно уложиться в бюджет прокси.
        const result = await workersAiComplete(env, compact, {
          temperature, maxTokens: 400, timeoutMs: 8000, model: FAST_WORKERS_AI_MODEL,
        });
        return workersAiProviderResult(result, images);
      } catch (fastError) {
        console.error("[ai:workers-ai-retry2]", fastError instanceof Error ? fastError.message : String(fastError));
        const result = await attempt(compact, 300, 6000);
        return workersAiProviderResult(result, images);
      }
    }
  }
}

/**
 * Ответ тьютора с записью в журнал ИИ: одна строка на ответ, включая все
 * фолбэки между провайдерами (итоговый provider/model и суммарная задержка).
 */

/**
 * Ответ тьютора с записью в журнал ИИ: одна строка на ответ, включая все
 * фолбэки между провайдерами (итоговый provider/model и суммарная задержка).
 */
export { requestExecutionContext } from "./exec-context.ts";

/**
 * F6: проба провайдера для честного /providers — не должна терять промис и не
 * должна ронять ответ: в Worker ждём через waitUntil (жизнь после ответа),
 * без ctx — обычный fire-and-forget с подавлением ошибки.
 */
function scheduleProviderProbe(env: Env, ctx: ExecutionContext | undefined, provider: string, ok: boolean, detail: string): void {
  const probe = recordProviderProbe(env, provider, ok, detail).catch(() => {});
  if (ctx && typeof ctx.waitUntil === "function") {
    try { ctx.waitUntil(probe); return; } catch { /* вне контекста запроса — падаем в void */ }
  }
  void probe;
}

export function trackedGeneration(
  env: Env,
  messages: ChatMessage[],
  requested: string | undefined,
  temperature: number,
  usage: AiUsageContext,
  userOverride?: unknown,
  model?: string,
  unhealthy?: string[],
  images?: string[],
  ctx?: ExecutionContext,
): Promise<ProviderResult> {
  return withAiCall(env, usage, () =>
    generateWithFallback(env, messages, requested, temperature, (attempt) => {
      (usage.attempts ??= []).push(attempt);
      // Каждая реальная попытка — проба провайдера для честного /providers:
      // отказ живёт в Redis 10 минут и убирает провайдера из выбора /tutor.
      const id = String(attempt?.id || "");
      if (id && id !== "custom") {
        scheduleProviderProbe(env, ctx, id, attempt?.outcome === "ok", `${attempt?.outcome || "error"} ${attempt?.status || ""}`.trim());
      }
    }, userOverride, model, unhealthy, images));
}

/**
 * Провайдеры, которые можно СОХРАНИТЬ в ai_conversations.provider: после
 * миграции 20261115_ai_conversations_provider_expand CHECK пропускает весь
 * список SUPPORTED_PROVIDERS. Значение вне списка честно трактуем как «auto» —
 * прежнее поведение для старых клиентов.
 */

/**
 * Честный /providers: провайдер, чей последний живой вызов провалился
 * (диагностика админа или реальный вызов студента), помечается degraded на
 * 10 минут — и в /tutor он больше не предлагается, пока сам не ответит.
 * Кэш в Redis: пишется при diagnostics и при фолбэке в trackedGeneration.
 */
export const PROBE_TTL_SECONDS = 600;

export const PROBED_PROVIDERS = ["groq", "mistral", "gigachat", "openai", "openrouter", "gemini"];

export async function recordProviderProbe(env: Env, provider: string, ok: boolean, detail: string): Promise<void> {
  const redis = getRedis(env);
  if (!redis) return;
  try {
    await redis.set(`ai:probe:${provider}`, JSON.stringify({ ok, detail: detail.slice(0, 120), at: Date.now() }), { ex: PROBE_TTL_SECONDS });
  } catch { /* кэш проб не критичен */ }
}

export async function readProviderProbes(env: Env): Promise<Record<string, { ok: boolean; detail: string } | null>> {
  const redis = getRedis(env);
  const out: Record<string, { ok: boolean; detail: string } | null> = {};
  if (!redis) return out;
  try {
    for (const id of PROBED_PROVIDERS) {
      const raw = await redis.get(`ai:probe:${id}`);
      out[id] = raw ? (JSON.parse(String(raw)) as { ok: boolean; detail: string }) : null;
    }
  } catch { /* без кэша — статус как есть */ }
  return out;
}
