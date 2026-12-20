"use client";

/**
 * Здоровье системы одним экраном.
 *
 * Раньше состояние смотрели в трёх местах: версия API — в заголовках ответа,
 * ledger миграций — скриптом из терминала, деплой — в GitHub/Vercel. Здесь
 * только то, что можно проверить из браузера под сессией админа; ничего не
 * меняет и не требует нового API.
 */
import { useCallback, useEffect, useState } from "react";

type Check = {
  id: string;
  title: string;
  status: "ok" | "warn" | "fail";
  detail: string;
};

type ApiResult<T> = { ok: boolean; data?: T; error?: unknown };

async function getJson<T>(url: string): Promise<{ status: number; body: T | null; source: string }> {
  const response = await fetch(url, { headers: { accept: "application/json" } });
  const body = (await response.json().catch(() => null)) as T | null;
  return { status: response.status, body, source: response.headers.get("x-mbh-api-source") || "" };
}

export function SystemHealth() {
  const [checks, setChecks] = useState<Check[]>([]);
  const [busy, setBusy] = useState(false);
  const [checkedAt, setCheckedAt] = useState<string | null>(null);

  const run = useCallback(async () => {
    setBusy(true);
    // Проверки не зависят друг от друга, а раньше шли строго последовательно:
    // `/admin/system` складывал задержки всех запросов и в замерах реестра
    // (B-018) стоил 7 890 мс. Параллельный запуск даёт время самого медленного
    // запроса; порядок карточек ниже сохранён, чтобы экран не «прыгал».
    const emptyJson = { status: 0, body: null, source: "" };
    const [overview, cards, sessions, stats, manifest, atlas] = await Promise.all([
      getJson<ApiResult<{ migrated?: boolean; total_guides?: number; total_cards?: number; sections?: unknown[] }>>(
        "/api/v1/diagnosticum",
      ).catch(() => emptyJson),
      getJson<ApiResult<{ items?: unknown[] }>>("/api/v1/admin/trainer-cards").catch(() => emptyJson),
      getJson<ApiResult<{ total?: number }>>("/api/v1/diagnosticum/sessions").catch(() => emptyJson),
      getJson<ApiResult<{ answered?: number; legacy?: { available?: boolean; total?: number } }>>(
        "/api/v1/diagnosticum/stats",
      ).catch(() => emptyJson),
      // MIGRATE-15: манифест проверяем по API (GET /admin/content/em-captions →
      // content_collections), а не HEAD-пробником статики /content/em-captions.json.
      getJson<ApiResult<{ slug?: string }>>("/api/v1/admin/content/em-captions").catch(() => emptyJson),
      getJson<unknown>("/api/v1/trainers/feed?subject=histology&specialty=mbh&catalog=1&limit=1").catch(() => emptyJson),
    ]);
    const next: Check[] = [];

    next.push({
      id: "api",
      title: "API отвечает",
      status: overview.status === 200 ? "ok" : "fail",
      detail: `HTTP ${overview.status}${overview.source ? ` · источник: ${overview.source}` : ""}`,
    });
    const overviewData = overview.body?.data;
    next.push({
      id: "diagnosticum",
      title: "Диагностикум подключён",
      status: overviewData?.migrated ? "ok" : "warn",
      detail: overviewData
        ? `разделов: ${overviewData.sections?.length ?? 0} · методичек: ${overviewData.total_guides ?? 0} · карточек: ${overviewData.total_cards ?? 0}`
        : "нет данных",
    });

    next.push({
      id: "cards",
      title: "Карточки препаратов",
      status: cards.status === 200 ? "ok" : cards.status === 401 || cards.status === 403 ? "warn" : "fail",
      detail: cards.status === 200 ? `доступно: ${cards.body?.data?.items?.length ?? 0}` : `HTTP ${cards.status}`,
    });

    next.push({
      id: "sessions",
      title: "История серий",
      status: sessions.status === 200 ? "ok" : "fail",
      detail: sessions.status === 200 ? `серий: ${sessions.body?.data?.total ?? 0}` : `HTTP ${sessions.status}`,
    });

    next.push({
      id: "stats",
      title: "Статистика и legacy",
      status: stats.status === 200 ? (stats.body?.data?.legacy?.available ? "ok" : "warn") : "fail",
      detail:
        stats.status === 200
          ? `ответов: ${stats.body?.data?.answered ?? 0} · тренировок legacy: ${stats.body?.data?.legacy?.total ?? 0}`
          : `HTTP ${stats.status}`,
    });

    const manifestOk = manifest.status === 200 && manifest.body?.ok === true;
    next.push({
      id: "manifest",
      title: "Манифест подписей ЭМ",
      status: manifestOk ? "ok" : "warn",
      detail: manifestOk ? "из content_collections" : `HTTP ${manifest.status}`,
    });

    next.push({
      id: "atlas",
      title: "Каталог атласа",
      status: atlas.status === 200 ? "ok" : "fail",
      detail: `HTTP ${atlas.status}`,
    });

    setChecks(next);
    setCheckedAt(new Date().toLocaleString("ru-RU"));
    setBusy(false);
  }, []);

  useEffect(() => {
    void run();
  }, [run]);

  const tone = (status: Check["status"]) =>
    status === "ok"
      ? "bg-[var(--status-ok-bg)] text-[var(--status-ok-fg)]"
      : status === "warn"
        ? "bg-[var(--status-warn-bg)] text-[var(--status-warn-fg)]"
        : "bg-[var(--status-critical-bg)] text-[var(--status-critical-fg)]";

  return (
    <div className="card space-y-3 p-4">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={() => void run()}
          disabled={busy}
          className="rounded-xl border px-3 py-1.5 text-sm font-semibold disabled:opacity-50"
        >
          {busy ? "Проверяю…" : "Проверить снова"}
        </button>
        <span className="text-xs text-[var(--muted)]">
          {checkedAt ? `проверено: ${checkedAt}` : "ещё не проверялось"}
        </span>
      </div>

      <ul className="space-y-2">
        {checks.map((check) => (
          <li key={check.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm">
            <span className="font-semibold text-[var(--text)]">{check.title}</span>
            <span className="flex items-center gap-2">
              <span className="text-xs text-[var(--muted)]">{check.detail}</span>
              <span className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${tone(check.status)}`}>
                {check.status === "ok" ? "ок" : check.status === "warn" ? "внимание" : "сбой"}
              </span>
            </span>
          </li>
        ))}
        {!checks.length && !busy ? <li className="text-sm text-[var(--muted)]">нет данных</li> : null}
      </ul>

      <p className="text-xs text-[var(--muted)]">
        Ledger миграций и деплой живут вне браузера: паритет проверяется
        `scripts/check-migration-ledger.mjs`, история деплоя — в GitHub Actions и Vercel.
      </p>
    </div>
  );
}
