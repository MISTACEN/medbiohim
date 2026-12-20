// Зеркалирование статического контента public/** на серверы.
//
// - Supabase Storage, бакет content-mirror (public): ключ = путь относительно
//   public/ — content/<путь в репо> (public/content), library/<…> (public/library),
//   study/img/<…> (public/study/img): полная копия файлов, включая те, что не
//   разобраны в таблицы (MIGRATE-9).
// MIGRATE-6 (вариант B′): зеркало больше НЕ пишет `site_content: static_content:*`.
// Слой был мёртвым (0 читателей, кроме двух манифестов админки, которые
// переезжают в `content_collections` через `tools/content/import_collections.mjs`);
// слаг-импортёр контента — `npm run seed`. Прежняя запись в site_content
// осталась только под явным флагом `--legacy-site-content` (для сверки/бэкапа).
//
// Запуск: node tools/content/mirror_static_content.mjs [--dry] [--src=public/content[,public/library,…]]
//   по умолчанию зеркалятся public/content, public/library и public/study/img;
//   --src=public/content — только контент (прежнее поведение);
//   --legacy-site-content — дополнительно писать JSON из public/content в
//   site_content (static_content:*) — по умолчанию ВЫКЛЮЧЕНО.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
/** Источники по умолчанию: контент + медиа-библиотека + картинки тренажёров. */
const DEFAULT_SRCS = ["public/content", "public/library", "public/study/img"];
const SRC_ARG = process.argv.find((a) => a.startsWith("--src="));
const SRCS = (SRC_ARG ? SRC_ARG.slice(6) : DEFAULT_SRCS.join(","))
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);
const SRC0 = path.resolve(REPO, SRCS[0] || DEFAULT_SRCS[0]);
/** Префиксы внутри источника, которые не зеркалим: картинки лекций уже в бакете lecture-media. */
const SKIP = ((process.argv.find((a) => a.startsWith("--skip=")) || "").slice(7) || "")
  .split(",")
  .filter(Boolean);

const BUCKET = (process.argv.find((a) => a.startsWith("--bucket=")) || "--bucket=content-mirror").slice(9);
const DRY = process.argv.includes("--dry");
/** MIGRATE-6/B′: запись static_content:* в site_content выключена по умолчанию. */
const LEGACY_SITE_CONTENT = process.argv.includes("--legacy-site-content");

function loadEnv() {
  const env = {};
  for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) env[m[1]] = m[2];
  }
  return env;
}

const sha1 = (buf) => crypto.createHash("sha1").update(buf).digest("hex");

function listFiles(dir, base = dir) {
  const out = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFiles(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

/**
 * Ключ site_content. Считается от public/content, а не от `--src`: иначе запуск
 * с --src=public/content/physiology писал бы ключи `static_content:cns`
 * вместо `static_content:physiology/cns`.
 */
export const contentKey = (rel, src = SRC0) => {
  const absolute = path.join(src, rel);
  const fromContent = path.relative(path.join(REPO, "public", "content"), absolute);
  const keyRel = fromContent.startsWith("..")
    ? path.relative(path.join(REPO, "public"), absolute)
    : fromContent;
  return `static_content:${keyRel.replace(/\\/g, "/").replace(/\.json$/i, "")}`;
};

/** Источник → {src, base, manifestName}; base — префикс ключей в бакете. */
function describeSource(srcRel) {
  const src = path.resolve(REPO, srcRel);
  const base = path.relative(path.join(REPO, "public"), src).replace(/\\/g, "/");
  if (!base || base.startsWith("..")) throw new Error(`--src=${srcRel} вне public/`);
  return { src, base, manifestName: `${base.replace(/\//g, "-")}-manifest.json` };
}

/** site_content — только для JSON из public/content и только под --legacy-site-content. */
const writesSiteContent = (base) => base === "content" || base.startsWith("content/");

async function mirrorSource({ srcRel, url, headers, client }) {
  const { src, base, manifestName } = describeSource(srcRel);
  const manifestLocal = path.join(REPO, "tools", "content", manifestName);
  let manifest = { files: [] };
  if (fs.existsSync(manifestLocal)) manifest = JSON.parse(fs.readFileSync(manifestLocal, "utf8"));
  // ключ манифеста — storage_path: path хранит «public/…», а rel считается от источника.
  const byPath = new Map((manifest.files || []).map((f) => [f.storage_path || `${base}/${f.path}`, f]));

  const files = listFiles(src).filter((rel) => !SKIP.some((p) => rel === p || rel.startsWith(`${p}/`)));
  console.log(`\n== public/${base}: файлов ${files.length}${SKIP.length ? ` (пропущено: ${SKIP.join(", ")})` : ""}`);

  const now = new Date().toISOString();
  const result = [];
  let uploaded = 0, uploadedBytes = 0, pending = 0, pendingBytes = 0, dbWritten = 0, dbSame = 0, skipped = 0, jsonFiles = 0;

  for (const rel of files) {
    const buf = fs.readFileSync(path.join(src, rel));
    const hash = sha1(buf);
    const storage_path = `${base}/${rel}`;
    const prev = byPath.get(storage_path);
    const entry = {
      path: `public/${base}/${rel}`,
      storage_path,
      url: `${url}/storage/v1/object/public/${BUCKET}/${storage_path}`,
      size: buf.length,
      sha1: hash,
      uploaded_at: prev?.sha1 === hash ? prev.uploaded_at : now,
    };

    if (prev?.sha1 === hash) skipped += 1;
    else {
      pending += 1;
      pendingBytes += buf.length;
      if (!DRY) {
        const up = await fetch(`${url}/storage/v1/object/${BUCKET}/${storage_path}`, {
          method: "POST",
          headers: { ...headers, "Content-Type": "application/octet-stream", "x-upsert": "true" },
          body: buf,
        });
        if (!up.ok) {
          console.error(`  !! ${rel}: ${up.status} ${(await up.text()).slice(0, 140)}`);
          continue;
        }
        uploaded += 1;
        uploadedBytes += buf.length;
      }
    }

    if (rel.toLowerCase().endsWith(".json")) {
      jsonFiles += 1;
      if (!LEGACY_SITE_CONTENT || !writesSiteContent(base)) {
        // MIGRATE-6/B′: JSON — только объектом в Storage, site_content не трогаем.
        result.push(entry);
        continue;
      }
      let payload;
      try {
        payload = JSON.parse(buf.toString("utf8"));
      } catch {
        console.error(`  !! ${rel}: невалидный JSON, только storage`);
        result.push(entry);
        continue;
      }
      if (!DRY) {
        const prevRow = await client.query("select payload::text as text from public.site_content where key = $1", [contentKey(rel, src)]);
        if (prevRow.rows[0]?.text === JSON.stringify(payload)) {
          dbSame += 1;
        } else {
          await client.query(
            `insert into public.site_content (key, payload, updated_at)
             values ($1, $2::jsonb, now())
             on conflict (key) do update set payload = excluded.payload, updated_at = now()`,
            [contentKey(rel, src), JSON.stringify(payload)],
          );
          dbWritten += 1;
        }
      }
    }

    result.push(entry);
  }

  console.log(
    `storage: залито ${uploaded} (${(uploadedBytes / 1e6).toFixed(1)} MB), без изменений ${skipped}` +
      (DRY ? `, к заливке ${pending} (${(pendingBytes / 1e6).toFixed(1)} MB) (dry)` : ""),
  );
  if (LEGACY_SITE_CONTENT) {
    console.log(`site_content: json ${jsonFiles}, записано ${dbWritten}, без изменений ${dbSame}${DRY ? " (dry)" : ""}`);
  } else {
    console.log(`site_content: json ${jsonFiles}, не пишем (MIGRATE-6/B′; флаг --legacy-site-content отключён)`);
  }

  if (DRY) {
    console.log(`(dry) манифест ${manifestName} бы содержал ${result.length} записей`);
    return;
  }

  const out = {
    generated_at: now,
    bucket: BUCKET,
    base_url: `${url}/storage/v1/object/public/${BUCKET}`,
    note: "Зеркало статики из public: path — путь в репо, storage_path — ключ в бакете. site_content: static_content:* не пишется (MIGRATE-6/B′; только с --legacy-site-content).",
    files: result,
  };
  fs.mkdirSync(path.dirname(manifestLocal), { recursive: true });
  fs.writeFileSync(manifestLocal, JSON.stringify(out, null, 1) + "\n");
  const up = await fetch(`${url}/storage/v1/object/${BUCKET}/${manifestName}`, {
    method: "POST",
    headers: { ...headers, "Content-Type": "application/json", "x-upsert": "true" },
    body: JSON.stringify(out),
  });
  if (!up.ok) throw new Error(`манифест ${manifestName}: ${up.status} ${await up.text()}`);
  console.log(`манифест: ${result.length} записей → ${BUCKET}/${manifestName} и tools/content/${manifestName}`);
}

async function main() {
  const env = loadEnv();
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_KEY || env.SUPABASE_SECRET_KEY;
  if (!url || !key) throw new Error("нет SUPABASE_URL / SUPABASE_SERVICE_KEY в .env.local");
  if (LEGACY_SITE_CONTENT && !env.DB_URL) throw new Error("нет DB_URL в .env.local");
  const headers = { apikey: key, Authorization: `Bearer ${key}` };

  if (!DRY) {
    const res = await fetch(`${url}/storage/v1/bucket`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ name: BUCKET, public: true }),
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      if (!(res.status === 409 || String(err.message || "").includes("already exists"))) {
        throw new Error(`создание бакета: ${res.status} ${JSON.stringify(err)}`);
      }
    }
  }

  const client = LEGACY_SITE_CONTENT
    ? new pg.Client({ connectionString: env.DB_URL.replace(/\?sslmode=\w+/, ""), ssl: { rejectUnauthorized: false } })
    : null;
  if (client) client.on("error", () => {});
  if (!DRY && client) await client.connect();
  try {
    for (const srcRel of SRCS) await mirrorSource({ srcRel, url, headers, client });
  } finally {
    if (client && !DRY) await client.end().catch(() => {});
  }
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((e) => {
    console.error("FAILED:", e.message);
    process.exit(1);
  });
}
