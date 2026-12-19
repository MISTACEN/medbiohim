import type { NextConfig } from "next";
import { nextConfigRedirects } from "./src/lib/navigation-map";

/**
 * Browser always calls same-origin /api/v1/* on the Vercel deployment.
 *
 * src/app/api/v1/[...path]/route.ts proxies exclusively to Cloudflare Workers
 * (CLOUDFLARE_API_ORIGIN). SpaceWeb / legacy PHP is not used.
 */
const BUILD_FINGERPRINT = process.env.VERCEL_GIT_COMMIT_SHA || process.env.MEDBIOHIM_BUILD || "local";

function mediaRemotePatterns() {
  const raw = process.env.NEXT_PUBLIC_MEDIA_BASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "";
  try {
    const u = new URL(raw);
    if (u.protocol !== "https:") return [];
    return [{ protocol: "https" as const, hostname: u.hostname, pathname: "/storage/v1/object/public/**" }];
  } catch {
    return [];
  }
}

/** https-origin из env; пусто/невалидно/не https → "" (источник не добавляется). */
function httpsOrigin(value: string | undefined): string {
  try {
    const u = new URL(String(value || "").trim());
    return u.protocol === "https:" ? u.origin : "";
  } catch {
    return "";
  }
}

/**
 * CSP (MIGRATE-16): внешние источники только из env, хост автора не зашит.
 *  - Supabase (REST + Realtime) — из NEXT_PUBLIC_SUPABASE_URL (или SUPABASE_URL):
 *    https-origin и парный wss-origin. Переменная не задана на сборке →
 *    остаётся только общий wildcard `*.supabase.co`, чтобы не отрезать браузер
 *    от своего проекта; конкретный хост автора не подставляется.
 *  - Worker API — из CLOUDFLARE_API_ORIGIN (берётся только origin, путь /api/v1
 *    в connect-src не нужен).
 *  - Медиа — из NEXT_PUBLIC_MEDIA_BASE_URL (img-src).
 */
function contentSecurityPolicy(): string {
  const supabaseOrigin = httpsOrigin(process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL);
  const apiOrigin = httpsOrigin(process.env.CLOUDFLARE_API_ORIGIN);
  const mediaOrigin = httpsOrigin(process.env.NEXT_PUBLIC_MEDIA_BASE_URL);
  // У-769: клиентские ошибки уходят напрямую в Sentry Envelope API (fetch из
  // src/lib/monitoring/sentry-client.ts) — ingest-хост DSN должен быть в connect-src.
  // Пустой/невалидный DSN → "" и CSP не меняется.
  const sentryOrigin = httpsOrigin(process.env.NEXT_PUBLIC_SENTRY_DSN);
  const supabaseConnect = supabaseOrigin
    ? [supabaseOrigin, supabaseOrigin.replace(/^https:/, "wss:")]
    : ["https://*.supabase.co", "wss://*.supabase.co"];
  const connectSrc = [
    "'self'",
    "https://vercel.live",
    ...supabaseConnect,
    apiOrigin,
    "https://unpkg.com",
    "https://cdn.jsdelivr.net",
    "https://pubchem.ncbi.nlm.nih.gov",
    "https://cdnjs.cloudflare.com",
    sentryOrigin,
  ]
    .filter(Boolean)
    .join(" ");
  const imgSrc = ["'self'", "data:", "blob:", "https:", supabaseOrigin, mediaOrigin]
    .filter(Boolean)
    .join(" ");
  return [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://vercel.live https://unpkg.com https://cdn.jsdelivr.net https://cdnjs.cloudflare.com",
    "style-src 'self' 'unsafe-inline'",
    `img-src ${imgSrc}`,
    "font-src 'self' data:",
    `connect-src ${connectSrc}`,
    "media-src 'self' https: blob:",
    "worker-src 'self' blob:",
    "frame-src 'self' https://vercel.live https://www.youtube.com https://www.youtube-nocookie.com https://rutube.ru https://vk.com",
    "frame-ancestors 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "object-src 'none'",
  ].join("; ");
}

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Не отдаём X-Powered-By и включаем сжатие ответов на уровне Next.
  poweredByHeader: false,
  compress: true,
  // Современные форматы для <Image>: avif/webp экономят 30–50 % трафика на
  // скриншотах препаратов; кэш оптимизированных вариантов — 31 день.
  images: {
    formats: ["image/avif", "image/webp"],
    minimumCacheTTL: 60 * 60 * 24 * 31,
    // MIGRATE-8: mediaUrl() отдаёт внешний URL бакета при NEXT_PUBLIC_MEDIA_BASE_URL —
    // без remotePatterns next/image падал бы с Invalid src prop.
    remotePatterns: mediaRemotePatterns(),
  },
  // Keep build worker fan-out bounded on free/low-memory CI runners.
  experimental: { cpus: 1 },
  env: {
    NEXT_PUBLIC_API_URL: "/api/v1",
    // B-184: тот же отпечаток, что уходит в X-Medbiohim-Build. Клиентские
    // кэши (service worker, статический JSON) включают его в ключ, поэтому
    // после релиза старые записи недостижимы, а не ждут истечения TTL.
    NEXT_PUBLIC_BUILD_ID: BUILD_FINGERPRINT,
  },
  // pptxgenjs (экспорт слайдов в PPTX, динамический импорт) тянет node:builtin —
  // в браузере они нужны только для удалённых картинок, которых мы не вставляем:
  // стабим их пустыми модулями в обеих формах (fs и node:fs).
  webpack: (config, options) => {
    // Схема "node:*" не покрывается resolve.fallback напрямую: сначала
    // переписываем префикс (NormalModuleReplacementPlugin), затем fallback:false
    // стабирует builtin пустым модулем (pptxgenjs в браузере ими не пользуется).
    const webpackInstance = (options as any).webpack;
    if (webpackInstance) {
      config.plugins.push(
        new webpackInstance.NormalModuleReplacementPlugin(/^node:/, (resource: any) => {
          resource.request = String(resource.request || "").replace(/^node:/, "");
        }),
      );
    }
    config.resolve.fallback = {
      ...config.resolve.fallback,
      fs: false,
      http: false,
      https: false,
      os: false,
      path: false,
      stream: false,
    };
    return config;
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(self), geolocation=()",
          },
          {
            key: "X-Content-Type-Options",
            value: "nosniff",
          },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
          // B-017: кликджекинг и внешние скрипты. Политика честно допускает
          // inline-стили и eval: Next.js вставляет inline-бутстрап, а RDKit WASM
          // собирается из строки. Без 'unsafe-*' приложение ломается, поэтому
          // защита здесь — запрет чужих источников скриптов, фреймов и
          // frame-ancestors, а не полный отказ от inline.
          {
            key: "Content-Security-Policy",
            value: contentSecurityPolicy(),
          },
          {
            key: "X-Frame-Options",
            value: "DENY",
          },
          {
            // HSTS включаем на самом домене: preload без явного решения не ставим.
            key: "Strict-Transport-Security",
            value: "max-age=63072000; includeSubDomains",
          },
          {
            key: "X-Medbiohim-Build",
            value: BUILD_FINGERPRINT,
          },
          {
            key: "X-Medbiohim-Api-Mode",
            value: "cloudflare-only",
          },
        ],
      },
    ];
  },
  // У-323: единственный список редиректов — реестр алиасов в
  // src/lib/navigation-map.ts (ALIAS_REDIRECTS, у каждой записи deprecatedAt).
  async redirects() {
    return nextConfigRedirects();
  },
};

export default nextConfig;
