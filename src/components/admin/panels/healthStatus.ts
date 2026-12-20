/**
 * Человеческие статусы backend для вкладки «Система» (B-219).
 *
 * Воркер отдаёт `/health` плоским объектом с ключами вида
 * `supabaseConfigured` и `storageProvider`, и админка показывала его как
 * `<pre>{JSON.stringify(...)}</pre>`. Здесь тот же ответ превращается в
 * строки «что это значит» — сырой JSON остаётся только в «технических деталях».
 */

export type HealthTone = "ok" | "warn" | "fail";

export type ModuleStatus = "ok" | "degraded" | "missing";
export type TableProbe = "ok" | "missing" | "unavailable" | "unchecked";

export type HealthStatusRow = {
  /** Исходный ключ воркера — только для title, не для подписи. */
  key: string;
  label: string;
  value: string;
  tone: HealthTone;
};

const moduleLabels: Record<string, string> = {
  lectures: "Лекции",
  tests: "Тесты",
  homework: "Домашние задания",
  schedule: "Расписание",
  workshop: "Мастерская",
  notifications: "Уведомления",
  ai: "AI-помощник",
};

type Payload = Record<string, unknown>;

const isOn = (value: unknown) => value === true;
const text = (value: unknown) => String(value ?? "").trim();

function providerLabel(value: string): string {
  if (value === "b2") return "Backblaze B2";
  if (value === "upstash") return "Upstash";
  if (value === "spaceweb") return "SpaceWeb";
  if (!value || value === "none") return "не настроено";
  return value;
}

function verifierLabel(value: string): string {
  if (value === "local") return "локальный секрет";
  if (value === "bot") return "проверка через бота";
  return "не задана";
}

export function healthStatusRows(health: unknown): HealthStatusRow[] {
  if (!health || typeof health !== "object") return [];
  const h = health as Payload;
  const rows: HealthStatusRow[] = [];
  const add = (key: keyof Payload & string, label: string, value: string, tone: HealthTone) => {
    rows.push({ key, label, value, tone });
  };

  const status = text(h.status) || "нет ответа";
  add("status", "API отвечает", status === "ok" ? "да" : status, status === "ok" ? "ok" : "fail");

  const env = text(h.env);
  if (env) add("env", "Окружение", env, env === "production" ? "ok" : "warn");

  const revision = text(h.revision);
  if (revision) add("revision", "Сборка API", revision, "ok");

  const db = isOn(h.supabaseConfigured);
  add("supabaseConfigured", "Supabase (база)", db ? "подключён" : "не настроен", db ? "ok" : "fail");

  const redis = isOn(h.redisConfigured);
  add("redisConfigured", "Redis (кэш и лимиты)", redis ? "подключён" : "не настроен — работаем без кэша", redis ? "ok" : "warn");

  const storage = text(h.storageProvider);
  const storageOk = Boolean(storage) && storage !== "none";
  add("storageProvider", "Хранилище файлов", providerLabel(storage), storageOk ? "ok" : "fail");

  const openai = isOn(h.openaiConfigured);
  add("openaiConfigured", "OpenAI", openai ? "ключ задан" : "ключ не задан", openai ? "ok" : "warn");

  const workersAi = isOn(h.cloudflareAiConfigured);
  const workersModel = text(h.cloudflareAiModel);
  add(
    "cloudflareAiConfigured",
    "Cloudflare Workers AI",
    workersAi ? `подключён${workersModel ? ` · ${workersModel}` : ""}` : "не настроен",
    workersAi ? "ok" : "warn",
  );

  const gigachat = isOn(h.gigachatConfigured);
  const gigachatTransport = text(h.gigachatTransport);
  add(
    "gigachatConfigured",
    "GigaChat",
    gigachat ? `подключён${gigachatTransport ? ` · ${gigachatTransport}` : ""}` : "не настроен",
    gigachat ? "ok" : "warn",
  );

  const telegram = isOn(h.telegramIngestConfigured);
  add(
    "telegramIngestConfigured",
    "Приём сообщений Telegram",
    telegram ? `настроен · проверка: ${verifierLabel(text(h.telegramIngestVerifier))}` : "не настроен",
    telegram ? "ok" : "warn",
  );

  const modules = h.modules as Record<string, { status: ModuleStatus; data: TableProbe; reason?: string }> | undefined;
  if (modules) {
    for (const [id, m] of Object.entries(modules)) {
      const label = moduleLabels[id] || id;
      const tone: HealthTone = m.status === "ok" ? "ok" : m.status === "degraded" ? "warn" : "fail";
      add(`module_${id}`, `Модуль: ${label}`, m.status, tone);
    }
  }

  return rows;
}
