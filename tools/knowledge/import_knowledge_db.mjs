/**
 * MIGRATE-3: импортёр индекса знаний в БД.
 *
 *   node tools/knowledge/import_knowledge_db.mjs --dry    # по умолчанию: только отчёт
 *   node tools/knowledge/import_knowledge_db.mjs --apply  # записать upsert-ом
 *
 * Читает public/content/knowledge/manifest.json и все шарды из refs манифеста
 * (файлы вне манифеста не импортируются — их клиент всё равно не запросит).
 * Манифест хранится отдельной строкой subject='_manifest', section='_manifest'.
 * Соединение — как в tools/chem/seed_attestations.mjs: pg + DB_URL из .env.local.
 */

import { createHash } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const KNOWLEDGE_DIR = path.join(REPO, "public", "content", "knowledge");
const MANIFEST_ROW = { subject: "_manifest", section: "_manifest", shard: "manifest.json" };

const DRY = process.argv.includes("--dry") || !process.argv.includes("--apply");
const APPLY = process.argv.includes("--apply");

function loadEnvLocal() {
  const env = {};
  const envPath = path.join(REPO, ".env.local");
  if (fs.existsSync(envPath)) {
    for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
      const match = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
      if (match) env[match[1]] = match[2];
    }
  }
  return env;
}

function readRow(subject, section, shard, file) {
  const bytes = fs.readFileSync(file);
  const payload = JSON.parse(bytes.toString("utf8"));
  return {
    subject,
    section,
    shard,
    payload,
    sha256: createHash("sha256").update(bytes).digest("hex"),
    bytes: bytes.length,
  };
}

function collectRows() {
  const manifestPath = path.join(KNOWLEDGE_DIR, "manifest.json");
  if (!fs.existsSync(manifestPath)) {
    console.error(`нет ${path.relative(REPO, manifestPath)} — сначала собери индекс`);
    process.exit(1);
  }
  const rows = [readRow(MANIFEST_ROW.subject, MANIFEST_ROW.section, MANIFEST_ROW.shard, manifestPath)];
  const manifest = rows[0].payload;
  const seen = new Set();
  for (const [subject, index] of Object.entries(manifest.subjects || {})) {
    for (const ref of index.shards || []) {
      const file = path.join(KNOWLEDGE_DIR, ref.file.replace(/^\/+/, "").replace(/^content\/knowledge\//, ""));
      if (seen.has(file)) continue;
      seen.add(file);
      if (!fs.existsSync(file)) {
        console.error(`⚠ шард из манифеста отсутствует: ${ref.file}`);
        continue;
      }
      rows.push(readRow(subject, ref.id, ref.file, file));
    }
  }
  return rows;
}

const rows = collectRows();
const totalBytes = rows.reduce((sum, r) => sum + r.bytes, 0);
console.log(`найдено строк: ${rows.length} (манифест + ${rows.length - 1} шардов), ${(totalBytes / 1024 / 1024).toFixed(2)} МБ`);
for (const row of rows) {
  console.log(`  ${row.subject}/${row.section} → ${row.shard} (${row.payload.chunks?.length ?? 0} чанков, sha256 ${row.sha256.slice(0, 12)}…)`);
}

if (DRY) {
  console.log("(dry) в базу ничего не записано. Для записи: --apply");
  process.exit(0);
}

const env = loadEnvLocal();
if (!env.DB_URL) {
  console.error(".env.local не содержит DB_URL — запись невозможна.");
  process.exit(1);
}

const { default: pg } = await import("pg");
const client = new pg.Client({
  connectionString: env.DB_URL.replace(/\?sslmode=\w+/, ""),
  ssl: { rejectUnauthorized: false },
});
client.on("error", () => {});
await client.connect();

try {
  await client.query("begin");
  for (const row of rows) {
    await client.query(
      `insert into public.knowledge_shards (subject, section, shard, payload, sha256, updated_at)
       values ($1, $2, $3, $4::jsonb, $5, now())
       on conflict (subject, section, shard) do update
         set payload = excluded.payload, sha256 = excluded.sha256, updated_at = now()`,
      [row.subject, row.section, row.shard, JSON.stringify(row.payload), row.sha256],
    );
    console.log(`записано: ${row.subject}/${row.section} (${row.shard})`);
  }
  await client.query("commit");
  console.log(`готово: ${rows.length} строк в knowledge_shards`);
} catch (error) {
  await client.query("rollback");
  console.error("ошибка записи:", error.message);
  process.exit(1);
} finally {
  await client.end();
}
