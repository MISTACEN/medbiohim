import { NextRequest, NextResponse } from "next/server";
import { protectTrainingPayload } from "@/lib/training-payload-sanitizer.mjs";

function secureCloudflareOrigin(value: string): string {
  try {
    const url = new URL(value.trim());
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash ||
        !url.pathname.replace(/\/$/, "").endsWith("/api/v1")) return "";
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}
const CLOUDFLARE_UPSTREAM = secureCloudflareOrigin(process.env.CLOUDFLARE_API_ORIGIN || "");
const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
const SUPABASE_ANON_KEY = process.env.SUPABASE_ANON_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";
// Several authenticated Worker routes perform multiple Supabase/Blob calls.
// Keep the proxy alive long enough for those bounded upstream operations.
// AI chat is the long pole: external providers get up to 16 s, then Workers AI
// gets up to 25 s, so 18 s cut the request off before the fallback could answer.
export const maxDuration = 60;

// Dual-read (RFC docs/COOKIES-RFC-E1.md §5 этап 1): Authorization header first
// (legacy localStorage client and browser extension), then the HttpOnly cookie.
function bearer(req: NextRequest) {
  const value = req.headers.get("authorization") || "";
  if (value.startsWith("Bearer ")) {
    const token = value.slice(7).trim();
    if (token) return token;
  }
  return req.cookies.get("mb_at")?.value || "";
}

async function isCanonicalAdminRequest(req: NextRequest): Promise<boolean> {
  const token = bearer(req);
  if (!token || !SUPABASE_URL || !SUPABASE_ANON_KEY) return false;
  try {
    const base = new URL(SUPABASE_URL);
    if (base.protocol !== "https:") return false;
    const headers = { apikey: SUPABASE_ANON_KEY, Authorization: `Bearer ${token}`, Accept: "application/json" };
    const auth = await fetch(new URL("/auth/v1/user", base), {
      method: "GET", headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
    });
    if (!auth.ok) return false;
    const user = (await auth.json()) as { id?: unknown };
    if (typeof user?.id !== "string" || !user.id) return false;
    const rolesUrl = new URL("/rest/v1/user_roles", base);
    rolesUrl.searchParams.set("select", "roles(code)");
    rolesUrl.searchParams.set("user_id", `eq.${user.id}`);
    rolesUrl.searchParams.set("limit", "25");
    const rolesResponse = await fetch(rolesUrl, { method: "GET", headers, cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500) });
    if (!rolesResponse.ok) return false;
    const rows = await rolesResponse.json();
    return Array.isArray(rows) && rows.some((row: any) => {
      const related = Array.isArray(row?.roles) ? row.roles : row?.roles ? [row.roles] : [];
      return related.some((role: any) => String(role?.code || "").toLowerCase() === "admin");
    });
  } catch {
    return false;
  }
}

/**
 * REL-001: единый request id на весь путь браузер → Vercel-прокси → Worker.
 * Входящий x-request-id принимаем только безопасного вида (1..64 символов
 * [A-Za-z0-9._-]), иначе генерируем свой — иначе клиент мог бы прислать
 * мусор/огромную строку, и он попал бы в логи воркера и заголовок ответа.
 */
function proxyRequestId(req: NextRequest): string {
  const incoming = (req.headers.get("x-request-id") || "").trim();
  if (/^[A-Za-z0-9._-]{1,64}$/.test(incoming)) return incoming;
  return crypto.randomUUID().replace(/-/g, "").slice(0, 16);
}

async function withTransportDiagnostics(req: NextRequest, response: Response, source: string): Promise<Response> {
  const headers = new Headers(response.headers);
  headers.set("x-mbh-api-source", source);
  if (req.headers.get("x-mbh-transport-diagnostics") === "1" && await isCanonicalAdminRequest(req)) {
    headers.set("x-mbh-transport-source", source);
    headers.set("x-mbh-transport-fallback", source.includes("fallback") ? "true" : "false");
  }
  return new NextResponse(response.body, { status: response.status, statusText: response.statusText, headers });
}

function requestInit(req: NextRequest, bodyBuffer: ArrayBuffer | null, timeoutMs: number): RequestInit {
  const headers = new Headers();
  // Фиксированный allowlist заголовков. Ранее здесь пробрасывался
  // x-bootstrap-secret одноразового маршрута миграций — маршрут удалён
  // (test/bootstrap-route-removed.test.mjs), секретный заголовок не forwarding-ся.
  // B-031: guard в воркере сравнивает Origin, но браузерный признак CSRF —
  // `Sec-Fetch-Site` (`cross-site` ставит сам браузер, подделать из JS нельзя).
  // Пробрасываем только его: Origin не форвардим, иначе мутации с preview-доменов
  // (`*.vercel.app`) упирались бы в белый список прода и ломали тестовые деплои.
  for (const h of ["content-type", "authorization", "accept", "x-request-id", "sec-fetch-site"]) {
    const v = req.headers.get(h);
    if (v) headers.set(h, v);
  }
  // Cookie-транспорт (RFC docs/COOKIES-RFC-E1.md §3.2/§5): токен мог прийти
  // только кукой mb_at. Воркер понимает исключительно Bearer — без подстановки
  // cookie-сессии получали бы 401 уже на upstream.
  if (!headers.has("authorization")) {
    const token = bearer(req);
    if (token) headers.set("authorization", `Bearer ${token}`);
  }
  if (!headers.has("accept")) headers.set("accept", "application/json");
  return {
    method: req.method,
    headers,
    redirect: "manual",
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
    ...(bodyBuffer && bodyBuffer.byteLength ? { body: bodyBuffer.slice(0) } : {}),
  };
}

async function proxy(req: NextRequest, pathParts: string[]) {
  const sub = pathParts.join("/");
  const url = new URL(req.url);
  let bodyBuffer: ArrayBuffer | null = null;
  if (!["GET", "HEAD"].includes(req.method.toUpperCase())) bodyBuffer = await req.arrayBuffer();
  const init = requestInit(req, bodyBuffer, 45000);
  // REL-001: один id на запрос — уходит в Worker и возвращается в ошибке 502.
  const rid = proxyRequestId(req);
  (init.headers as Headers).set("x-request-id", rid);

  let upstream: Response | null = null;
  let source = "cloudflare";
  if (CLOUDFLARE_UPSTREAM) {
    try {
      upstream = await fetch(`${CLOUDFLARE_UPSTREAM}/${sub}${url.search}`, init);
    } catch {
      source = "cloudflare-unavailable";
    }
  } else {
    source = "cloudflare-unavailable";
  }

  if (!upstream) {
    const failed = NextResponse.json({
      ok: false,
      error: { code: "UPSTREAM", message: "Cloudflare API недоступен" },
      requestId: rid,
    }, { status: 502, headers: { "x-request-id": rid } });
    return withTransportDiagnostics(req, failed, source);
  }

  const contentType = upstream.headers.get("content-type") || "";
  const repackTrainings = sub.startsWith("trainings") && contentType.includes("json");
  // W58-PROXY-STREAM: обычные ответы отдаём потоком upstream.body — тело не
  // копируется целиком в память. Буферизация (arrayBuffer) остаётся только для
  // перепаковки trainings-JSON, где нужно вырезать ответы из снимка.
  let out: NextResponse;
  const upstreamBody = upstream.body;
  if (repackTrainings || !upstreamBody) {
    let buf = await upstream.arrayBuffer();
    if (repackTrainings) {
      try {
        const payload = JSON.parse(new TextDecoder().decode(buf));
        const safePayload = protectTrainingPayload(payload, req.method.toUpperCase(), sub);
        buf = new TextEncoder().encode(JSON.stringify(safePayload)).buffer as ArrayBuffer;
      } catch {
        // Preserve non-JSON responses unchanged.
      }
    }
    out = new NextResponse(buf, { status: upstream.status, statusText: upstream.statusText });
  } else {
    // Поток: content-length/content-encoding/transfer-encoding не копируются —
    // fetch уже декомпрессировал тело, а Next сам выставит нужные заголовки.
    out = new NextResponse(upstreamBody, { status: upstream.status, statusText: upstream.statusText });
  }
  // Диагностика каталога воркера: время сборки снимка и его источник видны
  // снаружи через прокси (QA 25.12 фиксировала их отсутствие на публичных хостах).
  for (const h of ["content-type", "location", "content-disposition", "etag", "last-modified", "x-request-id", "x-mbh-catalog-ms", "x-mbh-catalog-source"]) {
    const value = upstream.headers.get(h);
    if (value) out.headers.set(h, value);
  }
  // REL-001: если upstream не вернул x-request-id, клиент всё равно получает
  // тот же id, что ушёл в Worker — по нему можно связать ответ и логи.
  out.headers.set("x-request-id", out.headers.get("x-request-id") || rid);
  // W58: публичный content-changelog (только GET) отдаёт в воркере собственную
  // политику кэша (public, max-age=60, s-maxage=300) — пробрасываем её как есть.
  // Все остальные ответы персональные (сессия, ДЗ, тесты, админ-данные), поэтому
  // общий кеш запрещён: без явного заголовка Vercel отдавал public, max-age=0,
  // и 401/личные данные могли переиспользоваться промежуточными кешами.
  const pathname = sub.split("?")[0];
  const isPublicChangelog = req.method.toUpperCase() === "GET"
    && (pathname === "content-changelog" || pathname.startsWith("content-changelog/"));
  const upstreamCacheControl = isPublicChangelog ? upstream.headers.get("cache-control") : null;
  if (upstreamCacheControl) {
    out.headers.set("cache-control", upstreamCacheControl);
  } else {
    out.headers.set("cache-control", "private, no-store");
    out.headers.set("vary", "Authorization, Cookie");
  }
  out.headers.set("x-medbiohim-proxy", "cloudflare-only");
  return withTransportDiagnostics(req, out, source);
}

type Ctx = { params: Promise<{ path: string[] }> };
export async function GET(req: NextRequest, ctx: Ctx) { const { path } = await ctx.params; return proxy(req, path || []); }
export async function POST(req: NextRequest, ctx: Ctx) { const { path } = await ctx.params; return proxy(req, path || []); }
export async function PUT(req: NextRequest, ctx: Ctx) { const { path } = await ctx.params; return proxy(req, path || []); }
export async function PATCH(req: NextRequest, ctx: Ctx) { const { path } = await ctx.params; return proxy(req, path || []); }
export async function DELETE(req: NextRequest, ctx: Ctx) { const { path } = await ctx.params; return proxy(req, path || []); }
export async function OPTIONS() {
  return new NextResponse(null, { status: 204, headers: {
    "Access-Control-Allow-Methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Request-Id",
  }});
}
