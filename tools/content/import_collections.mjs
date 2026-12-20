// Import auxiliary learning sets into Supabase content_collections.
// Dry-run is the default. Production writes require an explicit --apply.
//
// Run:
//   node tools/content/import_collections.mjs
//   node tools/content/import_collections.mjs --apply
//   node tools/content/import_collections.mjs --only=portal:

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const onlyArg = process.argv.find((a) => a.startsWith("--only="));
const ONLY = onlyArg ? onlyArg.slice(7) : "";

const SOURCES = [
  "public/content/portals/hoba-theory.json",
  "public/content/portals/hoba-practical.json",
  "public/content/portals/hoba-tasks.json",
  "public/content/portals/hoba-extra.json",
  "public/content/portals/chem-sdf.json",
  "public/content/portals/latin-recipes.json",
  "public/content/portals/parasitology-tests.json",
  "public/content/physiology/index.json",
  "public/content/physiology/cns.json",
  "public/content/physiology/dyhanie-vydelenie.json",
  "public/content/physiology/krov-endokrin.json",
  "public/content/physiology/pishchevarenie-obmen.json",
  "public/content/physiology/sensornye-vnd.json",
  "public/content/physiology/serdce-sosudistaya.json",
  "public/content/physiology/vozbudimye-sistemy.json",
  "public/content/physiology/plan-semester3-2026-2027.json",
  "public/content/physiology/tickets.json",
  "public/content/physiology/exam-questions-2026-12-04.json",
  "public/content/histology/index.json",
  "public/content/histology/plan-semester3-2026-2027.json",
  "public/content/histology/citologiya-embriologiya.json",
  "public/content/histology/obschaya-gistologiya.json",
  "public/content/histology/chastnaya-gistologiya.json",
  "public/content/histology/preparation-guides-part2.json",
  "public/content/histology/preparation-structures-new.json",
  "public/content/study/electronograms.json",
  "public/content/study/nerve-electronograms.json",
  "public/content/library-media.json",
  // MIGRATE-6/B′: манифесты админки (раньше читались из site_content
  // static_content:* маршрутом admin-content-extras) — теперь обычные наборы.
  "public/content/em-captions.json",
  "public/content/bonus-manifest.json",
  "src/data/chemical-elements.json",
  "src/data/preparations-exam-list-2026-11.json",
  "src/data/embryology-self-work.json",
  "src/data/physiology-colloquium.json",
  "src/data/physiology-colloquium-test-map.json",
];

for (const file of fs.readdirSync(path.join(REPO, "public/content/portals")).sort()) {
  if (file.startsWith("lectures-") && file.endsWith(".json")) SOURCES.push(`public/content/portals/${file}`);
}
for (const file of fs.readdirSync(path.join(REPO, "public/content/portals/ticket-banks")).sort()) {
  if (file.endsWith(".json") && file !== "index.json") SOURCES.push(`public/content/portals/ticket-banks/${file}`);
}
for (const file of fs.readdirSync(path.join(REPO, "public/content/physiology/digests")).sort()) {
  if (file.endsWith(".json")) SOURCES.push(`public/content/physiology/digests/${file}`);
}
for (const file of fs.readdirSync(path.join(REPO, "public/content/physiology/attestations")).sort()) {
  if (file.endsWith(".json")) SOURCES.push(`public/content/physiology/attestations/${file}`);
}
for (const file of fs.readdirSync(path.join(REPO, "src/data")).sort()) {
  if (file.startsWith("physiology-colloquium-") && file.endsWith(".json")) {
    const rel = `src/data/${file}`;
    if (!SOURCES.includes(rel) && rel !== "src/data/physiology-colloquium-tests.json" && rel !== "src/data/physiology-colloquium-test-map.json") {
      SOURCES.push(rel);
    }
  }
}

const sha256 = (buf) => crypto.createHash("sha256").update(buf).digest("hex");
const slug = (value) => String(value || "").toLowerCase().replace(/[^a-z0-9а-яё_-]+/gi, "-").replace(/^-+|-+$/g, "").slice(0, 80) || "item";

function subjectFor(rel, data) {
  const explicit = data?.subject_slug || data?.subjectSlug;
  if (explicit) return String(explicit);
  if (rel.includes("/portals/lectures-")) {
    const id = path.basename(rel, ".json").replace(/^lectures-/, "");
    const map = { bio: "biology", chem: "chemistry_organic_physical", "chem-organic": "chemistry_organic_physical", phys: "physics", math: "math", latin: "latin", english: "english", history: "history", hist: "histology" };
    return map[id] || null;
  }
  if (rel.includes("hoba") || rel.includes("chem-sdf")) return "inorganic_chemistry";
  if (rel.includes("latin-recipes")) return "latin_english";
  if (rel.includes("/study/")) return "histology";
  if (rel.includes("physiology") || rel.includes("embryology")) return "physiology";
  if (rel.includes("histology") || rel.includes("preparation")) return "histology";
  return null;
}

function kindFor(rel) {
  if (rel.endsWith("/em-captions.json") || rel.endsWith("/bonus-manifest.json")) return "manifest";
  if (rel.includes("/portals/lectures-")) return "lecture-set";
  if (rel.includes("/ticket-banks/") || rel.endsWith("/physiology/tickets.json")) return "ticket-bank";
  if (rel.endsWith("/portals/parasitology-tests.json")) return "test-set";
  if (rel.includes("/physiology/exam-questions-")) return "exam-question-set";
  if (rel.includes("/digests/")) return "digest";
  if (rel.includes("/attestations/")) return "attestation";
  if (rel.includes("colloquium")) return "colloquium";
  if (rel.includes("plan-")) return "plan";
  if (rel.includes("hoba") || rel.includes("chem-sdf") || rel.includes("latin-recipes")) return "reference";
  return "reference";
}

function collectionKey(rel) {
  // MIGRATE-6/B′: манифесты админки — один документ одной коллекцией.
  if (rel === "public/content/em-captions.json") return "manifest:em-captions";
  if (rel === "public/content/bonus-manifest.json") return "manifest:bonus-manifest";
  if (rel.startsWith("public/content/portals/lectures-")) return `lecture-set:${path.basename(rel, ".json").replace(/^lectures-/, "")}`;
  if (rel.startsWith("public/content/portals/ticket-banks/")) return `ticket-bank:${path.basename(rel, ".json")}`;
  if (rel.startsWith("public/content/portals/")) return `portal:${path.basename(rel, ".json")}`;
  if (rel.startsWith("public/content/physiology/")) return `physiology:${rel.slice("public/content/physiology/".length, -5).replace(/\//g, ":")}`;
  if (rel.startsWith("public/content/histology/")) return `histology:${path.basename(rel, ".json")}`;
  if (rel.startsWith("src/data/")) return `src-data:${path.basename(rel, ".json")}`;
  if (rel.startsWith("public/content/study/")) return `study:${path.basename(rel, ".json")}`;
  if (rel === "public/content/library-media.json") return "study:library-media";
  return `other:${slug(rel)}`;
}

function extractItems(data) {
  if (Array.isArray(data)) return { items: data, rest: {} };
  if (!data || typeof data !== "object") return { items: [{ value: data }], rest: {} };
  const arrays = ["items", "questions", "tests", "recipes", "rows", "sections", "manuals", "modules", "criteria", "banks", "lessons", "openQuestions"]
    .filter((key) => Array.isArray(data[key]) && data[key].length > 0);
  // Один явный список — раскладываем на элементы. Если списков несколько
  // (например, разделы + занятия + банки), храним документ целиком одним
  // элементом, чтобы не потерять части набора.
  if (arrays.length === 1) {
    const key = arrays[0];
    const rest = { ...data };
    delete rest[key];
    return { items: data[key], rest };
  }
  return { items: [data], rest: {} };
}

function itemKey(item, index, seen) {
  const raw = item && typeof item === "object"
    ? (item.id ?? item.key ?? item.slug ?? item.num ?? item.number ?? item.name ?? `item-${index + 1}`)
    : `item-${index + 1}`;
  let key = slug(raw) || `item-${index + 1}`;
  if (seen.has(key)) {
    let n = 2;
    while (seen.has(`${key}-${n}`)) n += 1;
    key = `${key}-${n}`;
  }
  seen.add(key);
  return key;
}

function buildCollections() {
  const collections = [];
  for (const rel of [...new Set(SOURCES)].sort()) {
    const full = path.join(REPO, rel);
    if (!fs.existsSync(full)) {
      console.warn(`skip missing: ${rel}`);
      continue;
    }
    const key = collectionKey(rel);
    if (ONLY && !key.startsWith(ONLY)) continue;
    const buf = fs.readFileSync(full);
    let data;
    try {
      data = JSON.parse(buf.toString("utf8"));
    } catch {
      console.warn(`skip invalid json: ${rel}`);
      continue;
    }
    // Манифесты админки храним одним документом: маршруту нужен весь объект
    // (files[] + matching[] / preparations[]), а не разобранные элементы.
    const wholeDoc =
      rel === "public/content/em-captions.json" || rel === "public/content/bonus-manifest.json";
    const { items, rest } = wholeDoc ? { items: [data], rest: {} } : extractItems(data);
    const seen = new Set();
    const rows = items.map((item, index) => ({
      item_key: itemKey(item, index, seen),
      order_index: index,
      data: item ?? null,
    }));
    const title = String(data?.title || data?.subject || data?.subject_name || path.basename(rel, ".json"));
    const metadata = {
      source_path: rel,
      source_sha256: sha256(buf),
      source_keys: Object.keys(data && typeof data === "object" && !Array.isArray(data) ? data : {}),
      rest,
    };
    collections.push({
      key,
      subject_slug: subjectFor(rel, data),
      kind: kindFor(rel),
      title: title.slice(0, 240),
      description: String(data?.description || data?.note || "").slice(0, 500) || null,
      source_path: rel,
      source_sha256: metadata.source_sha256,
      metadata,
      items: rows,
    });
  }
  return collections;
}

async function applyCollections(collections) {
  try {
    process.loadEnvFile(path.join(REPO, ".env.local"));
  } catch {
    /* fall through to env check */
  }
  const raw = process.env.DB_URL;
  if (!raw) throw new Error("DB_URL is missing in .env.local or environment");
  const pg = (await import("pg")).default;
  const connectionString = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({ connectionString, ssl: { rejectUnauthorized: false } });
  await client.connect();
  const report = { inserted: 0, updated: 0, items_upserted: 0, items_deleted: 0, collections: [] };
  try {
    for (const col of collections) {
      await client.query("begin");
      try {
        const before = await client.query("select key from public.content_collections where key = $1", [col.key]);
        await client.query(
          `insert into public.content_collections
             (key, subject_slug, kind, title, description, source_path, source_sha256, metadata, is_published, updated_at)
           values ($1,$2,$3,$4,$5,$6,$7,$8::jsonb,true,now())
           on conflict (key) do update set
             subject_slug = excluded.subject_slug,
             kind = excluded.kind,
             title = excluded.title,
             description = excluded.description,
             source_path = excluded.source_path,
             source_sha256 = excluded.source_sha256,
             metadata = excluded.metadata,
             is_published = true,
             version = public.content_collections.version + case when public.content_collections.source_sha256 is distinct from excluded.source_sha256 then 1 else 0 end,
             updated_at = now()`,
          [col.key, col.subject_slug, col.kind, col.title, col.description, col.source_path, col.source_sha256, JSON.stringify(col.metadata)],
        );
        if (col.items.length) {
          await client.query(
            `insert into public.content_collection_items (collection_key, item_key, order_index, data, updated_at)
             select $1, x.item_key, x.order_index, x.data, now()
             from jsonb_to_recordset($2::jsonb) as x(item_key text, order_index integer, data jsonb)
             on conflict (collection_key, item_key) do update set
               order_index = excluded.order_index,
               data = excluded.data,
               updated_at = now()`,
            [col.key, JSON.stringify(col.items)],
          );
          const keep = col.items.map((it) => it.item_key);
          const del = await client.query(
            "delete from public.content_collection_items where collection_key = $1 and not (item_key = any($2::text[]))",
            [col.key, keep],
          );
          report.items_deleted += del.rowCount || 0;
        } else {
          const del = await client.query("delete from public.content_collection_items where collection_key = $1", [col.key]);
          report.items_deleted += del.rowCount || 0;
        }
        report.items_upserted += col.items.length;
        if (before.rowCount) report.updated += 1;
        else report.inserted += 1;
        report.collections.push({ key: col.key, items: col.items.length });
        await client.query("commit");
      } catch (error) {
        await client.query("rollback");
        throw new Error(`${col.key}: ${error instanceof Error ? error.message : error}`);
      }
    }
  } finally {
    await client.end().catch(() => {});
  }
  return report;
}

async function main() {
  const collections = buildCollections();
  const totalItems = collections.reduce((s, c) => s + c.items.length, 0);
  console.log(`${APPLY ? "APPLY" : "DRY-RUN"}: наборов ${collections.length}, элементов ${totalItems}`);
  for (const col of collections) {
    console.log(`  ${col.key} [${col.kind}] subject=${col.subject_slug || "-"} items=${col.items.length}`);
  }
  if (!APPLY) {
    console.log("Режим dry-run: данные не записаны. Для записи нужен явный --apply и резервная копия.");
    return;
  }
  const report = await applyCollections(collections);
  console.log(`Записано: наборов новых ${report.inserted}, обновлено ${report.updated}, элементов ${report.items_upserted}, удалено устаревших ${report.items_deleted}.`);
}

main().catch((error) => {
  console.error("FAILED:", error instanceof Error ? error.message : error);
  process.exit(1);
});
