#!/usr/bin/env node
// MIGRATE-9 (шаг 2 плана «сайт без своей статики»): медиа в бакет + нормализация путей.
//
// Контракт (docs/architecture/STATIC-FREE-PLAN-2026-12-19.md §2, src/lib/media-url.ts):
//   значение медиа = ключ объекта в публичном бакете content-mirror, без хоста
//   и без ведущего «/»:  content/chem/images/q-17.webp, library/physiology/cns.doc,
//   study/img/01-eps.jpg.  Старый путь `/content/x` и ключ `content/x` — один и
//   тот же объект (в бакете ключи лежат с префиксом content/, library/, study/).
//   http(s)/data/blob — внешние адреса, не трогаем.
//
// Что делает (--dry по умолчанию, только чтение):
//   1. Сканирует локальные JSON (public/content/**/*.json, src/data/*.json) и БД
//      (questions.media, site_content, content_collection_items.data): значения
//      целиком (`"url": "/content/…"`) и встроенные ссылки (HTML src=, markdown
//      ![](/…), {"url": "/…"} в markdown-блоках лекций).
//   2. Листит бакет content-mirror (Storage API, read-only, ключ из .env.local).
//   3. Считает по категориям: сколько ключей, каких объектов НЕТ в бакете, для
//      каких из них есть локальный файл public/<ключ>.
//
// --apply (реализован, но запускает координатор): заливает отсутствующие
//   объекты из public/** в content-mirror, затем одной транзакцией переписывает
//   значения-пути в БД (с бэкапом old-значений в tools/media/backups/).
//   Встроенные в HTML/markdown ссылки НЕ переписываются: их на рендере
//   переводит на базу медиа mediaHtml/mediaMarkdown (MIGRATE-8), а они ждут
//   ведущий «/»; для них скрипт только проверяет наличие объекта в бакете.
//   Ключи коллекции study:library-media (B2-бакет library, /api/media/[key]) не
//   относятся к content-mirror и пропускаются.
//
// Запуск:
//   node tools/media/normalize_media_paths.mjs --dry            # по умолчанию
//   node tools/media/normalize_media_paths.mjs --dry --limit=0  # весь список отсутствующих
//   node tools/media/normalize_media_paths.mjs --apply          # НЕ запускать без координатора

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO = path.resolve(HERE, "..", "..");
const PUBLIC_DIR = path.join(REPO, "public");
const ARGS = process.argv.slice(2);
const argValue = (name, fallback) => {
  const hit = ARGS.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};
const BUCKET = argValue("bucket", "content-mirror");
const APPLY = ARGS.includes("--apply");
const MISSING_LIMIT = Number(argValue("limit", "100")) || 0; // 0 — показать все

const ABSOLUTE_MEDIA = /^(?:https?:|data:|blob:)/i;
/** Значение — путь статики, который по контракту становится ключом бакета. */
const MEDIA_PATH = /^\/?(?:content|library|study\/img)\/.+/;

/**
 * Значение медиа → ключ объекта в бакете. Чистая функция.
 *   http(s)://, data:, blob: → null (внешний адрес, не трогаем);
 *   "/content/x" → "content/x" (в бакете объекты лежат под префиксом content/,
 *     см. листинг content-mirror и media-url.ts: ключ дописывается к базе);
 *   "/library/x" → "library/x"; "study/img/x" → "study/img/x" (идемпотентно);
 *   пустое/«/»/с «..» → null.
 */
export function toStorageKey(value) {
  if (value == null) return null;
  const raw = String(value).trim();
  if (!raw) return null;
  if (ABSOLUTE_MEDIA.test(raw)) return null;
  const key = raw.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+/, "");
  if (!key || key.endsWith("/")) return null;
  if (key.split("/").some((part) => part === "." || part === "..")) return null;
  return key;
}

/** Значение целиком — путь статики (а не текст с встроенной ссылкой). */
export function isMediaPath(value) {
  return typeof value === "string" && MEDIA_PATH.test(value.trim());
}

/** Ссылки, встроенные в HTML/markdown/JSON-строку: те же правила, что у mediaHtml/mediaMarkdown. */
const EMBEDDED_PATTERNS = [
  { re: /\bsrc\s*=\s*(["'])(\/(?!\/)[^"'\s>]+)\1/g, group: 2 }, // html: src="/…"
  { re: /\]\(\s*(\/(?!\/)[^)\s]+)/g, group: 1 }, // markdown: ![](/…)
  { re: /"(?:url|image|src)"\s*:\s*"(\/(?!\/)[^"]+)"/g, group: 1 }, // {"url": "/…"} внутри markdown-блока
];

/** Ключи, встроенные в строку (HTML src=, markdown ![](/…), {"url": "/…"}). */
export function extractEmbeddedKeys(text) {
  const hits = [];
  if (typeof text !== "string" || text.length < 24 || !text.includes("/")) return hits;
  for (const { re, group } of EMBEDDED_PATTERNS) {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      const raw = m[group];
      if (!MEDIA_PATH.test(raw)) continue;
      const key = toStorageKey(raw);
      if (key) hits.push({ at: m.index, key });
    }
  }
  // одна и та же ссылка могла совпасть двумя шаблонами — считаем один раз
  const seen = new Set();
  return hits.filter((h) => (seen.has(`${h.at}:${h.key}`) ? false : (seen.add(`${h.at}:${h.key}`), true))).map((h) => h.key);
}

/**
 * Элемент коллекции study:library-media: { key, mime, size_bytes, sha256, … }.
 * Его key — объект приватного B2-бакета library (раздаёт /api/media/[key]),
 * к content-mirror отношения не имеет.
 */
export function isLibraryMediaItem(node) {
  return (
    Boolean(node) &&
    typeof node === "object" &&
    !Array.isArray(node) &&
    typeof node.key === "string" &&
    typeof node.sha256 === "string" &&
    typeof node.mime === "string"
  );
}

/**
 * Обход JSON: какие ключи бакета упомянуты.
 * @returns {{ valueKeys: Map<string, number>, embeddedKeys: Map<string, number>, changedKeys: Map<string, number>, b2Keys: Set<string>, changedValues: number, alreadyKeys: number }}
 */
export function collectMediaKeys(root) {
  const valueKeys = new Map();
  const embeddedKeys = new Map();
  const changedKeys = new Map();
  const b2Keys = new Set();
  let changedValues = 0;
  let alreadyKeys = 0;
  const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);
  const walk = (node) => {
    if (typeof node === "string") {
      const text = node.trim();
      if (MEDIA_PATH.test(text)) {
        const key = toStorageKey(text);
        if (key) {
          bump(valueKeys, key);
          if (key === node) alreadyKeys += 1;
          else {
            changedValues += 1;
            bump(changedKeys, key);
          }
        }
        return;
      }
      for (const key of extractEmbeddedKeys(node)) bump(embeddedKeys, key);
      return;
    }
    if (Array.isArray(node)) {
      for (const item of node) walk(item);
      return;
    }
    if (node && typeof node === "object") {
      if (isLibraryMediaItem(node)) {
        const b2 = toStorageKey(node.key);
        if (b2) b2Keys.add(b2);
        for (const [k, v] of Object.entries(node)) if (k !== "key") walk(v);
        return;
      }
      for (const value of Object.values(node)) walk(value);
    }
  };
  walk(root);
  return { valueKeys, embeddedKeys, changedKeys, b2Keys, changedValues, alreadyKeys };
}

/**
 * Копия JSON, где значения-пути заменены на ключи бакета (встроенные в
 * HTML/markdown ссылки не трогаются — их переводит mediaHtml/mediaMarkdown).
 * @returns {{ value: any, changed: number }}
 */
export function normalizeMediaTree(root) {
  let changed = 0;
  const walk = (node) => {
    if (typeof node === "string") {
      if (!MEDIA_PATH.test(node.trim())) return node;
      const key = toStorageKey(node);
      if (!key || key === node) return node;
      changed += 1;
      return key;
    }
    if (Array.isArray(node)) return node.map(walk);
    if (node && typeof node === "object") {
      if (isLibraryMediaItem(node)) return node;
      const out = {};
      for (const [k, v] of Object.entries(node)) out[k] = walk(v);
      return out;
    }
    return node;
  };
  const value = walk(root);
  return { value, changed };
}

/** Категория ключа для сводки: content/chem, content/portals, library/physiology, study/img… */
export function categoryOf(key) {
  return key.split("/").slice(0, 2).join("/");
}

/* ————————————————————————— ввод-вывод ————————————————————————— */

function loadEnv() {
  const file = path.join(REPO, ".env.local");
  const env = {};
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) env[m[1]] = m[2];
  }
  return env;
}

function listFilesRecursive(dir, base = dir) {
  const out = [];
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listFilesRecursive(full, base));
    else out.push(path.relative(base, full).replace(/\\/g, "/"));
  }
  return out.sort();
}

const LOCAL_SOURCES = [
  { id: "local:public/content", dir: path.join(REPO, "public", "content"), match: (f) => f.endsWith(".json") },
  { id: "local:src/data", dir: path.join(REPO, "src", "data"), match: (f) => f.endsWith(".json") },
];
const DB_SOURCES = [
  { id: "db:questions.media", sql: "select id::text as key, media as payload from public.questions where media is not null and media <> '[]'::jsonb" },
  { id: "db:site_content", sql: "select key, payload from public.site_content" },
  { id: "db:content_collection_items", sql: "select collection_key, item_key, collection_key || '/' || item_key as key, data as payload from public.content_collection_items" },
];

const CONTENT_TYPES = {
  ".webp": "image/webp", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".pdf": "application/pdf", ".json": "application/json", ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".mp4": "video/mp4", ".zip": "application/zip", ".rar": "application/vnd.rar",
};

async function storageFetch(url, key, pathname, init = {}) {
  const headers = { apikey: key, Authorization: `Bearer ${key}`, ...(init.headers || {}) };
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const res = await fetch(`${url}${pathname}`, { ...init, headers });
    if (res.status !== 429 && res.status < 500) return res;
    if (attempt === 3) return res;
    await new Promise((resolve) => setTimeout(resolve, 700 * attempt));
  }
  throw new Error("storageFetch: недостижимо");
}

/** Листинг объектов бакета (read-only) по нужным префиксам. Ошибка → null. */
async function listBucketKeys(url, key, bucket, prefixes) {
  const keys = new Set();
  const stack = prefixes.map((p) => (p.endsWith("/") ? p : `${p}/`));
  let failed = false;
  const listPage = async (prefix, offset) => {
    const res = await storageFetch(url, key, `/storage/v1/object/list/${encodeURIComponent(bucket)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ prefix, limit: 1000, offset, sortBy: { column: "name", order: "asc" } }),
    });
    if (!res.ok) {
      failed = true;
      return [];
    }
    return res.json();
  };
  while (stack.length) {
    const prefix = stack.pop();
    let offset = 0;
    for (;;) {
      const rows = await listPage(prefix, offset);
      if (!rows.length) break;
      for (const row of rows) {
        if (row.id) keys.add(prefix + row.name);
        else stack.push(`${prefix}${row.name}/`);
      }
      if (rows.length < 1000) break;
      offset += rows.length;
    }
    if (failed) return null;
  }
  return keys;
}

/* ————————————————————————— сканирование ————————————————————————— */

function newSource(id, kind) {
  return { id, kind, count: 0, rows: 0, values: new Map(), embedded: new Map(), valueTotal: 0, embeddedTotal: 0, changedValues: 0, alreadyKeys: 0 };
}

function absorb(source, tree, global, sourceTag) {
  const stats = collectMediaKeys(tree);
  for (const [key, n] of stats.valueKeys) {
    source.values.set(key, (source.values.get(key) || 0) + n);
    source.valueTotal += n;
    register(global, key, "value", sourceTag, n);
  }
  for (const [key, n] of stats.embeddedKeys) {
    source.embedded.set(key, (source.embedded.get(key) || 0) + n);
    source.embeddedTotal += n;
    register(global, key, "embedded", sourceTag, n);
  }
  source.changedValues += stats.changedValues;
  source.alreadyKeys += stats.alreadyKeys;
  for (const [key, n] of stats.changedKeys) global.changed.set(key, (global.changed.get(key) || 0) + n);
  for (const b2 of stats.b2Keys) global.b2.set(b2, (global.b2.get(b2) || 0) + 1);
}

function register(global, key, kind, sourceTag, n) {
  let ref = global.refs.get(key);
  if (!ref) {
    ref = { value: 0, embedded: 0, sources: new Map() };
    global.refs.set(key, ref);
  }
  ref[kind] += n;
  ref.sources.set(sourceTag, (ref.sources.get(sourceTag) || 0) + n);
}

async function scanAll(env, log) {
  const global = { refs: new Map(), b2: new Map(), changed: new Map() };
  const sources = [];
  const plan = { questions: [], siteContent: [], collections: [], badJson: [] };

  for (const src of LOCAL_SOURCES) {
    const source = newSource(src.id, "local");
    for (const rel of listFilesRecursive(src.dir).filter(src.match)) {
      source.count += 1;
      let tree;
      try {
        tree = JSON.parse(fs.readFileSync(path.join(src.dir, rel), "utf8"));
      } catch {
        plan.badJson.push(`${src.id}/${rel}`);
        continue;
      }
      absorb(source, tree, global, `${src.id}:${rel}`);
    }
    sources.push(source);
  }

  if (!env.DB_URL) {
    log.push("БД: DB_URL не задан — сканированы только локальные источники");
    return { global, sources, plan, dbConnected: false };
  }
  const client = new pg.Client({ connectionString: env.DB_URL.replace(/\?sslmode=\w+/, ""), ssl: { rejectUnauthorized: false } });
  client.on("error", () => {});
  try {
    await client.connect();
  } catch {
    log.push("БД: подключиться не удалось — сканированы только локальные источники");
    return { global, sources, plan, dbConnected: false };
  }
  try {
    for (const src of DB_SOURCES) {
      const source = newSource(src.id, "db");
      let rows;
      try {
        rows = (await client.query(src.sql)).rows;
      } catch (e) {
        log.push(`${src.id}: запрос не выполнен (${String(e.message || e).slice(0, 100)})`);
        continue;
      }
      for (const row of rows) {
        source.count += 1;
        const tag = src.id === "db:questions.media" ? src.id : `${src.id}:${row.key}`;
        absorb(source, row.payload, global, tag);
        if (APPLY) {
          const { value, changed } = normalizeMediaTree(row.payload);
          if (changed) {
            if (src.id === "db:questions.media") plan.questions.push({ id: row.key, value, changed });
            else if (src.id === "db:site_content") plan.siteContent.push({ key: row.key, value, changed });
            else plan.collections.push({ collection_key: row.collection_key, item_key: row.item_key, value, changed });
          }
        }
      }
      sources.push(source);
    }
  } finally {
    await client.end().catch(() => {});
  }
  return { global, sources, plan, dbConnected: true };
}

/* ————————————————————————— --apply ————————————————————————— */

async function uploadMissing(url, key, missingKeys) {
  const width = String(missingKeys.length).length;
  let uploaded = 0;
  let uploadedBytes = 0;
  let failed = 0;
  for (let i = 0; i < missingKeys.length; i += 1) {
    const storageKey = missingKeys[i];
    const file = path.join(PUBLIC_DIR, storageKey);
    const body = fs.readFileSync(file);
    const res = await storageFetch(url, key, `/storage/v1/object/${encodeURIComponent(BUCKET)}/${storageKey.split("/").map(encodeURIComponent).join("/")}`, {
      method: "POST",
      headers: { "Content-Type": CONTENT_TYPES[path.extname(storageKey).toLowerCase()] || "application/octet-stream", "x-upsert": "true" },
      body,
    });
    if (!res.ok) {
      failed += 1;
      console.error(`  !! ${storageKey}: ${res.status} ${(await res.text()).slice(0, 140)}`);
      continue;
    }
    uploaded += 1;
    uploadedBytes += body.length;
    if ((i + 1) % 25 === 0 || i + 1 === missingKeys.length) {
      console.log(`  загружено ${String(i + 1).padStart(width)}/${missingKeys.length} (${(uploadedBytes / 1e6).toFixed(1)} MB)`);
    }
  }
  return { uploaded, uploadedBytes, failed };
}

async function applyDb(env, plan) {
  const changedTotal = plan.questions.length + plan.siteContent.length + plan.collections.length;
  if (!changedTotal) {
    console.log("БД: изменений нет — все значения уже ключи");
    return { backup: null, updated: 0 };
  }
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const backupDir = path.join(HERE, "backups");
  const backupFile = path.join(backupDir, `normalize-media-${stamp}.json`);
  fs.mkdirSync(backupDir, { recursive: true });
  const queries = [];
  const client = new pg.Client({ connectionString: env.DB_URL.replace(/\?sslmode=\w+/, ""), ssl: { rejectUnauthorized: false } });
  client.on("error", () => {});
  await client.connect();
  try {
    // бэкап старых значений: читаем строки заново перед транзакцией
    const backup = { created_at: new Date().toISOString(), bucket: BUCKET, questions: [], site_content: [], content_collection_items: [] };
    for (const item of plan.questions) {
      const old = (await client.query("select media from public.questions where id = $1", [item.id])).rows[0];
      if (old) backup.questions.push({ id: item.id, media: old.media });
      queries.push(["update public.questions set media = $2::jsonb where id = $1", [item.id, JSON.stringify(item.value)]]);
    }
    for (const item of plan.siteContent) {
      const old = (await client.query("select payload from public.site_content where key = $1", [item.key])).rows[0];
      if (old) backup.site_content.push({ key: item.key, payload: old.payload });
      queries.push(["update public.site_content set payload = $2::jsonb, updated_at = now() where key = $1", [item.key, JSON.stringify(item.value)]]);
    }
    for (const item of plan.collections) {
      const { collection_key, item_key } = item;
      const old = (await client.query("select data from public.content_collection_items where collection_key = $1 and item_key = $2", [collection_key, item_key])).rows[0];
      if (old) backup.content_collection_items.push({ collection_key, item_key, data: old.data });
      queries.push(["update public.content_collection_items set data = $2::jsonb, updated_at = now() where collection_key = $1 and item_key = $3", [collection_key, JSON.stringify(item.value), item_key]]);
    }
    fs.writeFileSync(backupFile, JSON.stringify(backup, null, 1) + "\n");
    console.log(`БД: бэкап старых значений → ${path.relative(REPO, backupFile).replace(/\\/g, "/")}`);

    await client.query("begin");
    let updated = 0;
    try {
      for (const [sql, params] of queries) {
        await client.query(sql, params);
        updated += 1;
      }
      await client.query("commit");
    } catch (e) {
      await client.query("rollback").catch(() => {});
      throw e;
    }
    return { backup: backupFile, updated };
  } finally {
    await client.end().catch(() => {});
  }
}

/* ————————————————————————— вывод ————————————————————————— */

function printReport({ global, sources, log, bucket, missingInfo }) {
  const { refs, b2 } = global;
  console.log(`\n== normalize_media_paths (${APPLY ? "APPLY" : "dry"}) ==`);
  console.log(`репозиторий: ${REPO}`);
  console.log(`бакет: ${BUCKET}${bucket ? ` (объектов: ${bucket.size})` : " — листинг недоступен, проверка «нет в бакете» пропущена"}`);
  for (const line of log) console.log(`  ! ${line}`);

  console.log("\n-- источники --");
  for (const s of sources) {
    const unit = s.kind === "db" ? `строк ${s.rows || s.count}` : `файлов ${s.count}`;
    console.log(
      `${s.id.padEnd(30)} ${unit.padEnd(11)} значений ${String(s.valueTotal).padStart(4)} (уже ключи ${s.alreadyKeys}, с «/» к нормализации ${s.changedValues})  встроенных ${s.embeddedTotal}`,
    );
  }
  if (b2.size) console.log(`b2: study:library-media          ключей ${b2.size} — приватный бакет library (/api/media/[key]), не content-mirror, пропущены`);

  // сводка по категориям
  const categories = new Map();
  const cat = (name) => {
    if (!categories.has(name)) categories.set(name, { keys: 0, values: 0, embedded: 0, missing: 0, changed: 0 });
    return categories.get(name);
  };
  for (const [key, ref] of refs) {
    const c = cat(categoryOf(key));
    c.keys += 1;
    c.values += ref.value;
    c.embedded += ref.embedded;
    c.changed += global.changed.get(key) || 0;
    if (missingInfo && missingInfo.missingSet.has(key)) c.missing += 1;
  }

  if (missingInfo) {
    console.log("\n-- по категориям (ключ бакета) --");
    console.log(`${"категория".padEnd(28)} ${"значений".padStart(8)} ${"встроен.".padStart(8)} ${"ключей".padStart(7)} ${"в бакете".padStart(8)} ${"НЕТ".padStart(5)} ${"к нормал.".padStart(8)}`);
    const rows = [...categories].sort((a, b) => b[1].keys - a[1].keys || a[0].localeCompare(b[0]));
    for (const [name, c] of rows) {
      console.log(
        `${name.padEnd(28)} ${String(c.values).padStart(8)} ${String(c.embedded).padStart(8)} ${String(c.keys).padStart(7)} ${String(c.keys - c.missing).padStart(8)} ${String(c.missing).padStart(5)} ${String(c.changed).padStart(8)}`,
      );
    }

    console.log(`\n-- нет в бакете: ${missingInfo.missing.length} ключей --`);
    const shown = MISSING_LIMIT > 0 ? missingInfo.missing.slice(0, MISSING_LIMIT) : missingInfo.missing;
    for (const item of shown) {
      const ref = refs.get(item.key);
      const tags = [...ref.sources.keys()].map((t) => (t.length > 44 ? `${t.slice(0, 42)}…` : t));
      const src = tags.slice(0, 3).join(", ") + (tags.length > 3 ? ` +${tags.length - 3}` : "");
      const local = item.localBytes != null ? `есть ${(item.localBytes / 1024).toFixed(0)} KB` : "НЕТ в public/";
      console.log(`  ${item.key}  [значений ${ref.value}, встроенных ${ref.embedded}; ${local}; ${src}]`);
    }
    if (missingInfo.missing.length > shown.length) {
      console.log(`  … ещё ${missingInfo.missing.length - shown.length} (--limit=0 — показать все)`);
    }
  } else {
    console.log("\n-- по категориям (ключ бакета) -- (проверка бакета пропущена)");
    for (const [name, c] of [...categories].sort((a, b) => b[1].keys - a[1].keys || a[0].localeCompare(b[0]))) {
      console.log(`${name.padEnd(28)} ${String(c.values).padStart(8)} ${String(c.embedded).padStart(8)} ${String(c.keys).padStart(7)}`);
    }
  }

  const totals = { keys: refs.size, values: 0, embedded: 0, changed: 0, already: 0 };
  for (const ref of refs.values()) {
    totals.values += ref.value;
    totals.embedded += ref.embedded;
  }
  for (const s of sources) {
    totals.changed += s.changedValues;
    totals.already += s.alreadyKeys;
  }
  console.log("\n-- итог --");
  console.log(`ключей: ${totals.keys} (значений ${totals.values}, встроенных ${totals.embedded}); значений с ведущим «/» к нормализации: ${totals.changed} (уже ключи: ${totals.already})`);
  if (missingInfo) {
    const uploadable = missingInfo.missing.filter((m) => m.localBytes != null);
    const noLocal = missingInfo.missing.filter((m) => m.localBytes == null);
    const bytes = uploadable.reduce((sum, m) => sum + m.localBytes, 0);
    console.log(`нет в бакете: ${missingInfo.missing.length}; из них локальный файл в public/ есть у ${uploadable.length} (${(bytes / 1e6).toFixed(1)} MB), нет у ${noLocal.length}`);
    if (noLocal.length) console.log(`  без локального файла (битые ссылки или чужой бакет): ${noLocal.slice(0, 12).map((m) => m.key).join(", ")}${noLocal.length > 12 ? ` … +${noLocal.length - 12}` : ""}`);
  }
}

function printDryFooter() {
  console.log("\n(dry) ничего не загружено и не изменено.");
  console.log("--apply: зальёт отсутствующие объекты из public/** в бакет content-mirror, затем одной транзакцией перепишет значения-пути");
  console.log("  в questions.media, site_content, content_collection_items.data (бэкап old-значений → tools/media/backups/).");
}

/* ————————————————————————— main ————————————————————————— */

async function main() {
  const env = loadEnv();
  const url = env.SUPABASE_URL;
  const key = env.SUPABASE_SERVICE_KEY || env.SUPABASE_SECRET_KEY;
  const log = [];

  const scanned = await scanAll(env, log);
  const { global } = scanned;

  // какие префиксы бакета листить: только верхние каталоги (content/, library/, study/), что есть в ключах
  const topPrefixes = new Set();
  for (const k of global.refs.keys()) topPrefixes.add(`${k.split("/")[0]}/`);

  let bucket = null;
  if (url && key) {
    try {
      const meta = await storageFetch(url, key, `/storage/v1/bucket/${encodeURIComponent(BUCKET)}`, { method: "GET" });
      if (!meta.ok) {
        log.push(`Storage: бакет ${BUCKET} не найден (${meta.status}) — проверка «нет в бакете» пропущена`);
      } else {
        bucket = await listBucketKeys(url, key, BUCKET, [...topPrefixes]);
        if (!bucket) log.push(`Storage: листинг ${BUCKET} не удался (ошибка запроса)`);
      }
    } catch (e) {
      log.push(`Storage: листинг ${BUCKET} не удался (${String(e.message || e).slice(0, 100)})`);
    }
  } else {
    log.push("Storage: нет SUPABASE_URL / SUPABASE_SERVICE_KEY в .env.local — проверка бакета пропущена");
  }

  let missingInfo = null;
  if (bucket) {
    const missing = [];
    for (const k of [...global.refs.keys()].sort()) {
      if (bucket.has(k)) continue;
      let localBytes = null;
      const file = path.join(PUBLIC_DIR, k);
      if (fs.existsSync(file) && fs.statSync(file).isFile()) localBytes = fs.statSync(file).size;
      missing.push({ key: k, localBytes });
    }
    missingInfo = { missing, missingSet: new Set(missing.map((m) => m.key)) };
  }

  printReport({ ...scanned, log, bucket, missingInfo });

  if (!APPLY) {
    printDryFooter();
    return;
  }

  // ---- APPLY ----
  if (!url || !key) throw new Error("нет SUPABASE_URL / SUPABASE_SERVICE_KEY в .env.local");
  if (!env.DB_URL) throw new Error("нет DB_URL в .env.local");
  if (!bucket) throw new Error(`листинг бакета ${BUCKET} недоступен — не рискуем писать`);
  const uploadable = missingInfo.missing.filter((m) => m.localBytes != null);
  console.log(`\n== apply ==\nзагрузка в ${BUCKET}: ключей ${uploadable.length}`);
  if (uploadable.length) {
    const up = await uploadMissing(url, key, uploadable.map((m) => m.key));
    console.log(`загружено ${up.uploaded} (${(up.uploadedBytes / 1e6).toFixed(1)} MB), ошибок ${up.failed}`);
    if (up.failed) throw new Error(`загрузка: ${up.failed} ошибок — БД не обновляем`);
  }
  const db = await applyDb(env, scanned.plan);
  console.log(`БД: обновлено строк ${db.updated} (questions ${scanned.plan.questions.length}, site_content ${scanned.plan.siteContent.length}, content_collection_items ${scanned.plan.collections.length})`);
}

const invokedDirectly = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (invokedDirectly) {
  main().catch((e) => {
    console.error("FAILED:", e.message);
    process.exit(1);
  });
}
