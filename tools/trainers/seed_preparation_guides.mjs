// Загружает методички частной гистологии (33 позиции) и слаги структур (170)
// из `public/content/histology/` в базу. Источник — кафедральные docx,
// собранные в JSON без выдумок: каждая строка шага имеет источник в `sources`.
//
// Запуск:
//   node tools/trainers/seed_preparation_guides.mjs           — план
//   node tools/trainers/seed_preparation_guides.mjs --apply   — запись в базу
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const APPLY = process.argv.includes("--apply");
const GUIDES = path.join(REPO, "public/content/histology/preparation-guides-part2.json");
const STRUCTURES = path.join(REPO, "public/content/histology/preparation-structures-new.json");

for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
  const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
  if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
}
const raw = process.env.DB_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
const cs = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });
await client.connect();

const guides = JSON.parse(fs.readFileSync(GUIDES, "utf8")).guides;
const structures = JSON.parse(fs.readFileSync(STRUCTURES, "utf8")).structures;
const cols = ["key","name","section","system","organ","tissue","stain","difficulty","low_magnification","high_magnification","steps","features","inclusions","differential","mistakes","structures","sources"];
const jsonCols = new Set(["steps","features","inclusions","differential","mistakes","sources"]);
const arrayCols = new Set(["structures"]);

for (const g of guides) {
  const values = cols.map((c) => {
    const v = g[c];
    if (jsonCols.has(c)) return JSON.stringify(Array.isArray(v) ? v : []);
    if (arrayCols.has(c)) return Array.isArray(v) ? v : [];
    return v ?? null;
  });
  if (APPLY) {
    await client.query(
      `insert into preparation_guides (${cols.join(",")}) values (${cols.map((_,i)=>"$"+(i+1)).join(",")})
       on conflict (key) do update set ${cols.filter(c=>c!=="key").map(c=>c+"=excluded."+c).join(", ")}`,
      values,
    );
  }
}
for (const s of structures) {
  if (APPLY) {
    await client.query(
      "insert into preparation_structures (slug, title, kind, sort_order) values ($1,$2,$3,$4) on conflict (slug) do nothing",
      [s.slug, s.title, s.kind || "structure", Number(s.sort_order) || 0],
    );
  }
}
const total = (await client.query("select count(*) n from preparation_guides")).rows[0].n;
console.log({ apply: APPLY, guides: guides.length, structures: structures.length, guidesInDb: total });
await client.end();
