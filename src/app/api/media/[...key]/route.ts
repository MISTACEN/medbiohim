import { NextRequest } from "next/server";

/**
 * Раздача облачной медиа-библиотеки из Backblaze B2 (бакет приватный).
 *
 * GET /api/media/<object_key> → 302 на подписанный B2 download URL
 * (b2_get_download_authorization, токен на 1 час).
 *
 * Безопасность: ключи только из allowlist — набора `study:library-media`
 * из `content_collections` (его читает воркер API тем же токеном, что пришёл
 * с запросом: Authorization или HttpOnly-кука mb_at). Файл
 * `public/content/library-media.json` остаётся только сидом импортёра.
 * Произвольные ключи бакета и листинг недоступны. Ключи бакета в браузер
 * не попадают: подписание целиком на сервере.
 */

type LibraryMediaItem = { key: string };

type CollectionResponse = {
  ok?: boolean;
  data?: { items?: Array<{ data?: Partial<LibraryMediaItem> | null }> };
};

type DownloadAuth = { url: string; expiresAt: number };

/** Воркер отклонил токен (401) — клиенту нужен вход, а не 503. */
class UnauthorizedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnauthorizedError";
  }
}

function unauthorizedResponse(): Response {
  return Response.json(
    { ok: false, error: { code: "UNAUTHORIZED", message: "Требуется вход" } },
    { status: 401 },
  );
}

const COLLECTION_KEY = "study:library-media";
const ALLOWLIST_TTL_MS = 5 * 60 * 1000;
const ALLOWLIST_TIMEOUT_MS = 8000;

let cachedAuth: { token: DownloadAuth; prefix: string } | null = null;
let cachedAllowlist: { keys: Set<string>; expiresAt: number } | null = null;

function secureCloudflareOrigin(value: string): string {
  try {
    const url = new URL(value.trim());
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      url.search ||
      url.hash ||
      !url.pathname.replace(/\/$/, "").endsWith("/api/v1")
    ) {
      return "";
    }
    return url.toString().replace(/\/$/, "");
  } catch {
    return "";
  }
}

function apiOrigin(): string {
  return secureCloudflareOrigin(process.env.CLOUDFLARE_API_ORIGIN || "");
}

/** Тот же путь токена, что у /api/v1: Bearer из заголовка или HttpOnly-кука mb_at. */
function bearerToken(request: NextRequest): string {
  const value = request.headers.get("authorization") || "";
  if (value.startsWith("Bearer ")) {
    const token = value.slice(7).trim();
    if (token) return token;
  }
  return request.cookies.get("mb_at")?.value || "";
}

/** Allowlist ключей B2 из content_collections:study:library-media (через воркер API). */
async function fetchAllowedKeys(token: string): Promise<Set<string>> {
  if (!token) throw new UnauthorizedError("content collections: нет токена");
  const origin = apiOrigin();
  if (!origin) throw new Error("content collections: origin не настроен");
  const response = await fetch(`${origin}/content-collections/${encodeURIComponent(COLLECTION_KEY)}`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(ALLOWLIST_TIMEOUT_MS),
  });
  if (response.status === 401) throw new UnauthorizedError("content collections: 401");
  if (!response.ok) throw new Error(`content collections: ${response.status}`);
  const payload = (await response.json()) as CollectionResponse;
  const rows = payload?.data?.items;
  if (!payload?.ok || !Array.isArray(rows)) throw new Error("content collections: некорректный ответ");
  const keys = new Set<string>();
  for (const row of rows) {
    const key = row?.data?.key;
    if (typeof key === "string" && key) keys.add(key);
  }
  return keys;
}

async function allowedKeys(token: string): Promise<Set<string>> {
  if (cachedAllowlist && cachedAllowlist.expiresAt > Date.now()) return cachedAllowlist.keys;
  const keys = await fetchAllowedKeys(token);
  cachedAllowlist = { keys, expiresAt: Date.now() + ALLOWLIST_TTL_MS };
  return keys;
}

function envRequired(): { keyId: string; applicationKey: string; bucket: string } {
  const keyId = process.env.B2_KEY_ID;
  const applicationKey = process.env.B2_APPLICATION_KEY;
  const bucket = process.env.B2_BUCKET;
  if (!keyId || !applicationKey || !bucket) throw new Error("B2 env не настроен");
  return { keyId, applicationKey, bucket };
}

type B2Authorize = {
  authorizationToken: string;
  apiInfo?: { storageApi?: { apiUrl?: string; bucketId?: string; downloadUrl?: string } };
};

async function b2Authorize(keyId: string, applicationKey: string): Promise<B2Authorize> {
  const basic = Buffer.from(`${keyId}:${applicationKey}`).toString("base64");
  const response = await fetch("https://api.backblazeb2.com/b2api/v3/b2_authorize_account", {
    headers: { Authorization: `Basic ${basic}` },
    cache: "no-store",
  });
  if (!response.ok) throw new Error(`b2_authorize_account: ${response.status}`);
  return response.json();
}

async function downloadAuth(key: string): Promise<DownloadAuth> {
  if (cachedAuth && cachedAuth.prefix === key && cachedAuth.token.expiresAt > Date.now() + 60_000) {
    return cachedAuth.token;
  }
  const env = envRequired();
  const auth = await b2Authorize(env.keyId, env.applicationKey);
  const storage = auth.apiInfo?.storageApi ?? {};
  const apiUrl = storage.apiUrl;
  const bucketId = storage.bucketId;
  const downloadUrl = storage.downloadUrl;
  if (!apiUrl || !bucketId || !downloadUrl) throw new Error("b2_authorize_account: нет apiUrl/bucketId/downloadUrl");
  const authResponse = await fetch(`${apiUrl}/b2api/v3/b2_get_download_authorization`, {
    method: "POST",
    headers: {
      // B2 native API: токен передаётся как есть, без Bearer-префикса
      Authorization: auth.authorizationToken,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ bucketId, fileNamePrefix: key, validDurationInSeconds: 3600 }),
    cache: "no-store",
  });
  if (!authResponse.ok) throw new Error(`b2_get_download_authorization: ${authResponse.status}`);
  const json = (await authResponse.json()) as { authorizationToken: string };
  const token = {
    url: `${downloadUrl}/file/${env.bucket}/${key}?Authorization=${encodeURIComponent(json.authorizationToken)}`,
    expiresAt: Date.now() + 55 * 60 * 1000,
  };
  cachedAuth = { token, prefix: key };
  return token;
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ key: string[] }> },
) {
  const { key: segments } = await params;
  // ключи бакета содержат «/» — склеиваем сегменты catch-all
  const key = segments.map((segment) => decodeURIComponent(segment)).join("/");
  const token = bearerToken(request);
  if (!token) return unauthorizedResponse();
  let allowed: Set<string>;
  try {
    allowed = await allowedKeys(token);
  } catch (error) {
    if (error instanceof UnauthorizedError) return unauthorizedResponse();
    return Response.json(
      { ok: false, error: { code: "STORAGE_UNAVAILABLE", message: "Облачное хранилище временно недоступно" } },
      { status: 503 },
    );
  }
  if (!allowed.has(key)) {
    return Response.json({ ok: false, error: { code: "NOT_FOUND", message: "Файл не найден" } }, { status: 404 });
  }
  try {
    const auth = await downloadAuth(key);
    return Response.redirect(auth.url, 302);
  } catch (error) {
    const message = error instanceof Error ? error.message : "media download failed";
    if (message.includes("B2 env")) {
      return Response.json(
        { ok: false, error: { code: "STORAGE_UNAVAILABLE", message: "Облачное хранилище не настроено" } },
        { status: 503 },
      );
    }
    return Response.json(
      { ok: false, error: { code: "STORAGE_ERROR", message: "Не удалось открыть файл" } },
      { status: 502 },
    );
  }
}
