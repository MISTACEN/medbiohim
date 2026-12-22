/**
 * Форма биндинга Workers AI.
 *
 * `Ai` объявлен глобально только в @cloudflare/workers-types (конфиг воркера),
 * а фронтовый tsc видит этот файл через тесты и глобального имени не знает.
 * Локальный алиас описывает ту же форму и не мешает воркеру: приведение к
 * конкретному `run` всё равно делается на месте вызова.
 */
type Ai = { run?: (model: string, payload: unknown) => Promise<unknown> };

/** Typed environment bindings for the Worker. */
export type Env = {
  // Cloudflare Workers AI (no API key; bound in wrangler.toml).
  AI?: Ai;
  CLOUDFLARE_AI_MODEL?: string;
  /** cloudflare (default) | auto | gigachat. */
  AI_SORT_PROVIDER?: string;
  // Compatibility service binding for legacy routes not yet ported to Hono.
  MEDBIOHIM_UPSTREAM?: { fetch: (request: Request | string, init?: RequestInit) => Promise<Response> };
  // Bot Worker service binding: initData/widget verification and notify calls.
  // Public workers.dev fetches are cut at the edge by bot protection, so
  // worker → bot traffic must go through the binding, never the public URL.
  TELEGRAM_BOT?: { fetch: (request: Request | string, init?: RequestInit) => Promise<Response> };
  // Supabase
  SUPABASE_URL: string;
  SUPABASE_ANON_KEY: string;
  SUPABASE_SERVICE_ROLE_KEY?: string;
  SUPABASE_SERVICE_KEY?: string;
  SUPABASE_SECRET_KEY?: string;

  // Upstash Redis
  UPSTASH_REDIS_REST_URL?: string;
  UPSTASH_REDIS_REST_TOKEN?: string;

  // Upstash Blob (private object storage)
  B2_APPLICATION_KEY?: string;
  B2_BUCKET?: string;
  B2_ENDPOINT?: string;
  B2_KEY_ID?: string;
  B2_REGION?: string;
  TELEGRAM_NOTIFY_URL?: string;
  UPSTASH_BLOB_TOKEN?: string;
  // Public Upstash Blob endpoint used for authenticated Worker-side media proxying.
  UPSTASH_BLOB_PUBLIC_BASE_URL?: string;

  // Внешний OCR-шлюз (vLLM/Ollama с Xiaomi-OCR-0, OpenAI-совместимый /v1/chat/completions).
  OCR_API_URL?: string;
  OCR_API_KEY?: string;
  OCR_MODEL?: string;

  // Telegram bot administration (secrets must be configured in Cloudflare, never committed)
  TELEGRAM_BOT_TOKEN?: string;
  TELEGRAM_WEBHOOK_SECRET?: string;
  // Shared secret for the internal API → bot call (falls back to TELEGRAM_WEBHOOK_SECRET).
  TELEGRAM_INTERNAL_SECRET?: string;
  // Public endpoint on the bot Worker that verifies Mini App initData; that Worker
  // is the only place that holds the bot token.
  TELEGRAM_BOT_VERIFY_URL?: string;
  // Same trust model for the website Login Widget ("Sign in with Telegram").
  TELEGRAM_BOT_VERIFY_WIDGET_URL?: string;
  TELEGRAM_WEBHOOK_ORIGIN?: string;
  TELEGRAM_WEBHOOK_URL?: string;
  TELEGRAM_BOT_USERNAME?: string;

  // AI providers configured from Worker secrets
  OPENAI_API_KEY?: string;
  OPENAI_MODEL?: string;
  GROQ_API_KEY?: string;
  /** BYOM: ключ шифрования пользовательских API-ключей (AES-GCM-256, base64). */
  USER_KEY_ENCRYPTION_KEY?: string;
  GROQ_BASE_URL?: string;
  GROQ_MODEL?: string;
  MISTRAL_API_KEY?: string;
  MISTRAL_BASE_URL?: string;
  MISTRAL_MODEL?: string;
  OPENROUTER_API_KEY?: string;
  OPENROUTER_BASE_URL?: string;
  OPENROUTER_MODEL?: string;
  /** Модель OpenRouter для фото: нужны и ключ, и кредиты (иначе HTTP 402). */
  OPENROUTER_VISION_MODEL?: string;
  /** "1" — считать OpenRouter недоступным (баланс 402), не дожидаясь живого отказа. */
  OPENROUTER_BILLING_BLOCKED?: string;
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  /** Модель Gemini для распознавания фото. Дефолт — gemini-3.5-flash-lite. */
  GEMINI_VISION_MODEL?: string;
  /** `off` отключает ИИ-проверку свободного ответа, оставляя правила. */
  AI_TEXT_GRADING?: string;
  GIGACHAT_CREDENTIALS?: string;
  GIGACHAT_AUTH_KEY?: string;
  GIGACHAT_ACCESS_TOKEN?: string;
  GIGACHAT_MODEL?: string;
  GIGACHAT_SCOPE?: string;
  GIGACHAT_BASE_URL?: string;
  /**
   * HTTPS-прокси GigaChat на Layero (или другом хосте с CA НУЦ Минцифры).
   * Контракт: POST {BASE}/oauth и POST {BASE}/chat/completions, заголовки
   * x-relay-secret и x-medbiohim-internal (docs/DEPLOY-LAYERO.md).
   * Если задан — воркер ходит в GigaChat через прокси, иначе напрямую.
   */
  GIGACHAT_FALLBACK_BASE_URL?: string;
  /** @deprecated Старое имя того же прокси; используйте GIGACHAT_FALLBACK_BASE_URL. */
  GIGACHAT_RELAY_URL?: string;
  GIGACHAT_RELAY_SECRET?: string;
  /** "1" forces direct OAuth + chat from the Worker (local tests/diagnostics). */
  GIGACHAT_DIRECT?: string;

  // Telegram group ingestion. The bot Worker forwards group updates here with
  // TELEGRAM_WEBHOOK_SECRET; no user session exists in that flow.
  TELEGRAM_INGEST_SECRET?: string;
  /** Bot Worker route that confirms the forwarded ingest secret without storing it here. */
  TELEGRAM_BOT_VERIFY_INGEST_URL?: string;
  LLM_PRIMARY_API_KEY?: string;
  AI_BACKEND_REGION?: string;
  GEMINI_VERCEL_PROXY_URL?: string;
  GEMINI_VERCEL_PROXY_SECRET?: string;
  AI_CHAT_PRIMARY_PROVIDER?: string;

  // Bridge для PdfMentor: адрес документного движка и HMAC-секрет обмена
  // одноразовым SSO-кодом (PdfMentor → MEDBIOHIM). Без секрета обмен закрыт.
  PDFMENTOR_URL?: string;
  BRIDGE_SECRET?: string;
  /** "0" выключает встроенный режим PdfMentor и оставляет старый просмотрщик. */
  MENTOR_ENABLED?: string;

  // App
  APP_ENV?: string;
  APP_ORIGIN?: string;
  /**
   * У-464: "1" разрешает деструктивные админ-действия (удаление аттестаций,
   * sweep удаления аккаунтов, откаты версий/расписания) вне dev-окружения.
   * Не задано/иное значение — на проде такие действия отвечают 403
   * DESTRUCTIVE_ADMIN_BLOCKED (см. lib/admin-guards.ts).
   */
  ALLOW_DESTRUCTIVE_ADMIN?: string;
  /**
   * "1" включает строгий (fail-closed) режим moduleGate/teacherBlock: при
   * недоступности БД, service-клиента или неМигрировавшем реестре разделов
   * ответы 503 MODULE_GATE_UNAVAILABLE вместо fail-open пропуска (next() /
   * allowed={"*"}). Распознаётся ТОЛЬКО значение "1" (не "true" — см.
   * lib/module-access.ts). Поведение по умолчанию не меняется.
   */
  MODULE_GATE_STRICT?: string;
  /**
   * База публичного бакета медиа (docs/architecture/STATIC-FREE-PLAN-2026-12-19.md §2):
   * `https://<project>.supabase.co/storage/v1/object/seeds/content-mirror`.
   * Приоритет для статики `/library/...`: MEDIA_BASE_URL → APP_ORIGIN → пусто.
   */
  MEDIA_BASE_URL?: string;
  CORS_ORIGINS?: string;
};

export function requireEnv(env: Env, key: keyof Env): string {
  const value = env[key];
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`Missing required env: ${String(key)}`);
  }
  return value.trim();
}

export function isHttpsUrl(url: string): boolean {
  try {
    return new URL(url).protocol === "https:";
  } catch {
    return false;
  }
}
