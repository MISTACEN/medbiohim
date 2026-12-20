"use client";

/**
 * Матрица ИИ-провайдеров: кто настроен, кто отвечает прямо сейчас и почему нет.
 *
 * Источники:
 *  - `GET /api/v1/ai/providers` (requireAuth) — `configured/available/model/reason`,
 *    где `reason` уже содержит degraded-пометку из Redis-проб воркера;
 *  - `GET /api/v1/ai/diagnostics` (requireAdmin) — живая проверка по кнопке.
 *
 * Значения ключей не показываются никогда: только «есть/нет». Любая строка из
 * API проходит `redactSecrets` — провайдерская подсказка (`···ab12`) и токены,
 * случайно попавшие в текст ошибки, до DOM не доходят.
 */
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleSlash,
  Loader2,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { api, hasToken } from "@/lib/api";
import { describeApiError } from "@/lib/errors";

export type ProviderMeta = {
  configured?: boolean;
  available?: boolean;
  model?: string | null;
  models?: string[];
  reason?: string | null;
  prefer_own?: boolean;
};

export type ProvidersPayload = {
  region?: string;
  default?: string;
  providers?: Record<string, ProviderMeta>;
};

export type LiveProbe = {
  id: string;
  configured?: boolean;
  ok?: boolean;
  provider?: string;
  model?: string;
  ms?: number;
  code?: string;
  fell_back_to?: string;
};

export type DiagnosticsPayload = { providers?: LiveProbe[] };

type RowStatus = "ok" | "degraded" | "off" | "unknown";

export type ProviderRow = {
  id: string;
  label: string;
  configured: boolean;
  status: RowStatus;
  model: string;
  models: string[];
  reason: string;
  live?: LiveProbe;
};

const PROBE_AT_KEY = "mbh:ai-providers:last-probe";

/** Порядок как в воркере: сначала основные, `custom` (BYOM) — в конце. */
const PROVIDER_ORDER = ["openai", "groq", "gigachat", "gemini", "mistral", "openrouter", "custom"];

const PROVIDER_INFO: Record<string, { label: string; env: string; missing: string }> = {
  openai: { label: "OpenAI", env: "OPENAI_API_KEY", missing: "Ключ не задан (OPENAI_API_KEY)" },
  groq: { label: "Groq", env: "GROQ_API_KEY", missing: "Ключ не задан (GROQ_API_KEY)" },
  gigachat: {
    label: "GigaChat (Сбер)",
    env: "GIGACHAT_CREDENTIALS",
    missing: "Ключ не задан (GIGACHAT_CREDENTIALS: base64 client_id:client_secret)",
  },
  gemini: {
    label: "Google Gemini",
    env: "GEMINI_API_KEY",
    missing: "Ключ не задан (GEMINI_API_KEY); из РФ нужен ещё GEMINI_VERCEL_PROXY_URL",
  },
  mistral: { label: "Mistral", env: "MISTRAL_API_KEY", missing: "Ключ не задан (MISTRAL_API_KEY)" },
  openrouter: {
    label: "OpenRouter",
    env: "OPENROUTER_API_KEY",
    missing: "Нужны и ключ, и модель (OPENROUTER_API_KEY + OPENROUTER_MODEL)",
  },
  custom: { label: "Своя модель (BYOM)", env: "", missing: "Личная модель не настроена" },
};

/** Подписи для фолбэка: «ответил другой провайдер (Mistral)». */
const FALLBACK_LABELS: Record<string, string> = {
  openai: "OpenAI",
  groq: "Groq",
  gigachat: "GigaChat",
  gemini: "Google Gemini",
  mistral: "Mistral",
  openrouter: "OpenRouter",
  cloudflare: "Cloudflare Workers AI",
  workers_ai: "Cloudflare Workers AI",
};

export function providerLabel(id: string): string {
  return PROVIDER_INFO[id]?.label || FALLBACK_LABELS[id] || id;
}

/**
 * Токен-подобные подстроки и «хвосты» ключей (`···ab12`) заменяются на
 * «[скрыто]». Длинные строки режем: причина должна читаться, а не пугать.
 */
const SECRET_PATTERNS: RegExp[] = [
  /\b(?:sk|pk|rk|gsk|hf|api)[-_][A-Za-z0-9_-]{6,}\b/g,
  /\bAIza[0-9A-Za-z_-]{10,}\b/g,
  /\bxai-[A-Za-z0-9]{8,}\b/g,
  /\bBearer\s+[A-Za-z0-9._-]{8,}/gi,
  /[·*•]{1,}\s*[A-Za-z0-9_-]{2,10}\b/g,
];

export function redactSecrets(input: unknown): string {
  let text = String(input ?? "");
  for (const pattern of SECRET_PATTERNS) text = text.replace(pattern, "[скрыто]");
  text = text.replace(/\s+/g, " ").trim();
  return text.length > 240 ? `${text.slice(0, 237)}…` : text;
}

/** Технический `detail` пробы → русская фраза без кодов и адресов. */
export function describeProbeFailure(detail: unknown): string {
  const raw = String(detail ?? "").trim();
  const lower = raw.toLowerCase();
  if (!raw) return "провайдер не ответил при последнем вызове";
  const fellBack = lower.match(/fell back to\s+([a-z0-9_.-]+)/);
  if (fellBack) return `сам провайдер отказал, ответ дал ${providerLabel(fellBack[1])}`;
  if (/timed?\s*out|timeout/.test(lower)) return "не уложился в таймаут";
  if (/\b401\b|unauthorized/.test(lower)) return "ключ не принят (HTTP 401)";
  if (/\b403\b|forbidden/.test(lower)) return "доступ запрещён (HTTP 403)";
  if (/\b404\b|not.?found/.test(lower)) return "модель или маршрут не найдены (HTTP 404)";
  if (/\b429\b|rate.?limit|too.?many/.test(lower)) return "превышен лимит запросов (HTTP 429)";
  if (/\b5\d\d\b|unavailable|network|fetch failed|econn|dns/.test(lower)) return "сервер провайдера недоступен";
  if (/^[a-z_]{3,30}$/i.test(raw)) return `провайдер вернул ошибку (${redactSecrets(raw)})`;
  return "провайдер отказал при последнем вызове";
}

/** `reason` из /ai/providers: degraded-строка переводится, человеческий текст — как есть. */
export function describeUnavailableReason(raw: unknown): string {
  const text = String(raw ?? "").trim();
  if (!text) return "Провайдер настроен, но проверка не прошла. Нажмите «Проверить сейчас».";
  if (!/^degraded:/i.test(text)) return redactSecrets(text);
  const detail = text
    .replace(/^degraded:\s*/i, "")
    .replace(/\s*—\s*проверьте\s+\/ai\/diagnostics\s*$/i, "")
    .trim();
  return `Последний живой вызов завершился отказом: ${describeProbeFailure(detail)}.`;
}

function orderIndex(id: string): number {
  const index = PROVIDER_ORDER.indexOf(id);
  return index === -1 ? PROVIDER_ORDER.length : index;
}

export function buildProviderRows(
  providers: Record<string, ProviderMeta> | undefined,
  live: Record<string, LiveProbe>
): ProviderRow[] {
  return Object.keys(providers || {})
    .sort((a, b) => orderIndex(a) - orderIndex(b) || a.localeCompare(b))
    .map((id) => {
      const meta = providers?.[id] || {};
      const probe = live[id];
      const configured = Boolean(meta.configured);
      const model = String(meta.model || "");
      const models = Array.isArray(meta.models) ? meta.models.filter(Boolean) : [];
      const row: ProviderRow = {
        id,
        label: providerLabel(id),
        configured,
        status: "unknown",
        model,
        models,
        reason: "",
        ...(probe ? { live: probe } : {}),
      };
      if (!configured) {
        row.status = "off";
        row.reason = PROVIDER_INFO[id]?.missing || "Провайдер не настроен";
        return row;
      }
      if (probe && probe.ok === true) {
        row.status = "ok";
        row.reason = "";
        return row;
      }
      if (probe && probe.ok === false) {
        row.status = "degraded";
        row.reason = probe.fell_back_to
          ? `Сам провайдер отказал: ответ дал ${providerLabel(probe.fell_back_to)}.`
          : `Живая проверка: ${describeProbeFailure(probe.code)}.`;
        return row;
      }
      if (meta.available === false) {
        row.status = "degraded";
        row.reason = describeUnavailableReason(meta.reason);
        return row;
      }
      if (meta.available) {
        row.status = "ok";
        return row;
      }
      row.status = "unknown";
      row.reason = "Статус неизвестен: нет ни конфигурации, ни живой пробы.";
      return row;
    });
}

function statusBadge(row: ProviderRow): { label: string; className: string } {
  if (row.status === "ok") return { label: "Доступен", className: "badge-success" };
  if (row.status === "degraded") return { label: "Недоступен", className: "badge-danger" };
  if (row.status === "off") return { label: "Выключен", className: "badge-neutral" };
  return { label: "Неизвестно", className: "badge-warning" };
}

function formatLatency(ms?: number): string {
  if (!ms || ms < 0) return "";
  return ms >= 1000 ? `${(ms / 1000).toFixed(1)} с` : `${ms} мс`;
}

function formatProbeAt(ts: number | null): string {
  if (!ts) return "ещё не запускали";
  try {
    return new Date(ts).toLocaleString("ru-RU", {
      day: "numeric",
      month: "long",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "ещё не запускали";
  }
}

function readProbeAt(): number | null {
  if (typeof window === "undefined") return null;
  try {
    const value = Number(window.localStorage.getItem(PROBE_AT_KEY));
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

function writeProbeAt(ts: number) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PROBE_AT_KEY, String(ts));
  } catch {
    /* приватный режим — дата просто не переживёт перезагрузку */
  }
}

export function AiProvidersPanel() {
  const [payload, setPayload] = useState<ProvidersPayload | null>(null);
  const [live, setLive] = useState<Record<string, LiveProbe>>({});
  const [loading, setLoading] = useState(true);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [noticeTone, setNoticeTone] = useState<"ok" | "warn">("ok");
  const [probeAt, setProbeAt] = useState<number | null>(null);

  useEffect(() => {
    setProbeAt(readProbeAt());
  }, []);

  const load = useCallback(async (silent = false) => {
    if (!hasToken()) {
      setLoading(false);
      return;
    }
    if (!silent) setLoading(true);
    setError("");
    const response = await api<ProvidersPayload>("/ai/providers");
    if (!silent) setLoading(false);
    if (!response.ok) {
      setError(describeApiError(response.error));
      return;
    }
    setPayload(response.data || {});
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const checkNow = useCallback(async () => {
    if (!hasToken() || checking) return;
    setChecking(true);
    setNotice("");
    const diagnostics = await api<DiagnosticsPayload>("/ai/diagnostics", { timeoutMs: 90000 });
    if (diagnostics.ok) {
      const next: Record<string, LiveProbe> = {};
      for (const probe of diagnostics.data?.providers || []) {
        if (probe?.id) next[probe.id] = probe;
      }
      setLive(next);
      const at = Date.now();
      setProbeAt(at);
      writeProbeAt(at);
      setNoticeTone("ok");
      setNotice("Живая проверка выполнена: статус в таблице обновлён.");
      await load(true);
    } else {
      setNoticeTone("warn");
      setNotice(
        `Живая проверка недоступна (${describeApiError(diagnostics.error)}). Показан статус из конфигурации — он обновлён.`
      );
      await load(true);
    }
    setChecking(false);
  }, [checking, load]);

  const rows = useMemo(() => buildProviderRows(payload?.providers, live), [payload, live]);
  const availableCount = rows.filter((row) => row.status === "ok").length;
  const totalCount = rows.length;
  const anyLive = Object.keys(live).length > 0;

  if (!hasToken()) {
    return (
      <div className="card p-6 text-sm text-[var(--muted)]">
        Войдите, чтобы увидеть состояние ИИ-провайдеров.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {error ? (
        <div role="alert" className="card p-4 text-sm text-[var(--status-critical-fg)]">
          <b className="block font-semibold">Не удалось получить статус провайдеров</b>
          <span>{error}</span>
          <button
            type="button"
            className="btn-secondary mt-3 inline-flex min-h-[44px] items-center gap-2"
            onClick={() => void load()}
          >
            <RefreshCw className="h-4 w-4" /> Повторить
          </button>
        </div>
      ) : null}

      {loading && !payload ? (
        <div role="status" aria-live="polite" aria-label="Загружаем статус провайдеров" className="space-y-4">
          <div className="card space-y-3 p-5">
            <div className="skeleton h-6 w-48" />
            <div className="skeleton h-4 w-64" />
          </div>
          <div className="card space-y-3 p-5">
            {[0, 1, 2, 3, 4].map((index) => (
              <div key={index} className="skeleton h-10 w-full" />
            ))}
          </div>
        </div>
      ) : null}

      {payload ? (
        <>
          <section className="card flex flex-wrap items-start justify-between gap-4" aria-label="Сводка доступности">
            <div>
              <div className="text-[11px] font-semibold uppercase tracking-wide text-[var(--muted)]">
                Доступно провайдеров
              </div>
              <div className="mt-1 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-[var(--text)]" data-testid="available-count">
                  {availableCount} из {totalCount}
                </span>
                <span className="text-sm text-[var(--muted)]">доступны</span>
              </div>
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--muted)]">
                <span>Регион бэкенда: <b className="text-[var(--text)]">{payload.region || "не указан"}</b></span>
                <span>
                  По умолчанию:{" "}
                  <b className="text-[var(--text)]">
                    {!payload.default
                      ? "не указан"
                      : payload.default === "auto"
                        ? "авто-выбор"
                        : providerLabel(String(payload.default))}
                  </b>
                </span>
                <span data-testid="last-probe">Последняя проверка отсюда: {formatProbeAt(probeAt)}</span>
              </div>
            </div>
            <div className="flex flex-col items-stretch gap-2 sm:items-end">
              <button
                type="button"
                className="btn-primary inline-flex min-h-[44px] items-center justify-center gap-2"
                disabled={checking}
                onClick={() => void checkNow()}
              >
                {checking ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
                {checking ? "Проверяем…" : "Проверить сейчас"}
              </button>
              <span className="text-xs text-[var(--muted)]">Реальный запрос к каждому настроенному провайдеру</span>
            </div>
          </section>

          {notice ? (
            <div
              role="status"
              aria-live="polite"
              className={
                "card p-3 text-sm " +
                (noticeTone === "ok" ? "text-[var(--status-ok-fg)]" : "text-[var(--status-warn-fg)]")
              }
            >
              {notice}
            </div>
          ) : null}

          <section className="card overflow-hidden" aria-label="Провайдеры и их доступность">
            <div className="overflow-x-auto">
              <table className="hidden w-full min-w-[760px] text-left text-sm sm:table">
                <caption className="sr-only">
                  ИИ-провайдеры: настроен ли ключ, доступен ли сейчас, модель и причина недоступности
                </caption>
                <thead>
                  <tr className="text-xs uppercase tracking-wide text-[var(--muted)]">
                    <th scope="col" className="px-4 py-3 font-semibold">Провайдер</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Ключ настроен</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Доступен сейчас</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Модель</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Причина недоступности</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row) => {
                    const badge = statusBadge(row);
                    return (
                      <tr key={row.id} className="border-t border-[var(--border)] align-top" data-testid={`provider-${row.id}`}>
                        <td className="px-4 py-3">
                          <div className="font-semibold text-[var(--text)]">{row.label}</div>
                          <div className="font-mono text-[11px] text-[var(--muted)]">{row.id}</div>
                        </td>
                        <td className="px-4 py-3">
                          <span className={row.configured ? "badge-success" : "badge-neutral"}>
                            {row.configured ? "есть" : "нет"}
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span className={badge.className}>{badge.label}</span>
                          {row.live?.ok === true && row.live.ms ? (
                            <div className="mt-1 text-[11px] text-[var(--muted)]">{formatLatency(row.live.ms)}</div>
                          ) : null}
                        </td>
                        <td className="px-4 py-3">
                          <span className="font-mono text-xs text-[var(--text)]" title={row.models.join(", ")}>
                            {row.model || "—"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs text-[var(--muted)]">{row.reason || "—"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <ul className="divide-y divide-[var(--border)] sm:hidden">
              {rows.map((row) => {
                const badge = statusBadge(row);
                return (
                  <li key={row.id} className="space-y-2 p-4" data-testid={`provider-card-${row.id}`}>
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[var(--text)]">{row.label}</span>
                      <span className={badge.className}>{badge.label}</span>
                    </div>
                    <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                      <dt className="text-[var(--muted)]">Ключ</dt>
                      <dd className="text-[var(--text)]">{row.configured ? "есть" : "нет"}</dd>
                      <dt className="text-[var(--muted)]">Модель</dt>
                      <dd className="truncate font-mono text-[var(--text)]" title={row.model || ""}>
                        {row.model || "—"}
                      </dd>
                    </dl>
                    {row.reason ? <p className="text-xs text-[var(--muted)]">{row.reason}</p> : null}
                  </li>
                );
              })}
            </ul>
          </section>

          <section className="card space-y-3 p-4" aria-label="Как включить провайдера">
            <h2 className="inline-flex items-center gap-2 text-sm font-bold">
              <AlertTriangle className="h-4 w-4 text-[var(--status-warn-fg)]" />
              Как включить провайдера
            </h2>
            <ul className="space-y-2 text-xs text-[var(--muted)]">
              <li className="flex gap-2">
                <span className="text-[var(--primary)]">•</span>
                <span>
                  <b className="text-[var(--text)]">Gemini из РФ</b> работает только через Vercel-прокси: нужен{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">GEMINI_VERCEL_PROXY_URL</code>{" "}
                  (маршрут <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">/api/ai/gemini</code>)
                  и его секрет. Без прокси ключ есть, а вызовов нет.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="text-[var(--primary)]">•</span>
                <span>
                  <b className="text-[var(--text)]">GigaChat (Сбер)</b> включается секретом{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">GIGACHAT_CREDENTIALS</code>{" "}
                  — это base64 от <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">client_id:client_secret</code>{" "}
                  из личного кабинета Сбера. Если Cloudflare не видит Сбер (TLS/сеть), нужен прокси на Layero:{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">GIGACHAT_FALLBACK_BASE_URL</code> и{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">GIGACHAT_RELAY_SECRET</code>.
                  Проверка одной командой:{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">
                    node tools/ai/check_providers.mjs --provider=gigachat
                  </code>
                  .
                </span>
              </li>
              <li className="flex gap-2">
                <span className="text-[var(--primary)]">•</span>
                <span>
                  <b className="text-[var(--text)]">OpenRouter</b> включается только парой:{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">OPENROUTER_API_KEY</code> и{" "}
                  <code className="rounded bg-[var(--background)] px-1 py-0.5 font-mono">OPENROUTER_MODEL</code>. Один ключ
                  без модели оставляет провайдера выключенным.
                </span>
              </li>
              <li className="flex gap-2">
                <span className="text-[var(--primary)]">•</span>
                <span>
                  <b className="text-[var(--text)]">Cloudflare Workers AI</b> работает без ключа и подключается
                  автоматически как фолбэк, когда внешние провайдеры отказали. Поэтому «все внешние недоступны» — ещё не
                  значит, что тьютор молчит.
                </span>
              </li>
            </ul>
            <p className="flex items-start gap-2 border-t border-[var(--border)] pt-3 text-[11px] text-[var(--muted)]">
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--status-ok-fg)]" />
              Значения ключей здесь не показываются и не запрашиваются — только факт «есть/нет». Живые результаты
              проверки воркер хранит 10 минут и учитывает при выборе провайдера в тьюторе.
            </p>
          </section>

          {!anyLive && !loading ? (
            <p className="inline-flex items-center gap-2 text-xs text-[var(--muted)]">
              <CircleSlash className="h-3.5 w-3.5" />
              «Доступен» без живой проверки означает «настроен и не помечен degraded». Кнопка «Проверить сейчас» делает
              реальный вызов.
            </p>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

export default AiProvidersPanel;
