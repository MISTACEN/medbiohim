/**
 * Привязка нарезанных структур методички к вопросам химии (B-277, остаток).
 *
 * Вопросы, пришедшие из оцифровки, помечены `source_key = methodichka:<тема>:<номер>`
 * — по этой связке картинку можно поставить без угадывания. Для остальных
 * (текстовые переносы из других импортов) не трогаем: там стем совпадает у
 * десятка заданий с разными структурами, и привязка была бы случайной.
 *
 * PNG из `Desktop/вуз/Химия/metodichka-1-zadaniya/img` конвертируются в webp
 * (300 КБ → ~40 КБ) и кладутся в `public/library/chem-methodichka/`.
 *
 *   node tools/content/attach_chem_figures.mjs            # сухой прогон
 *   node tools/content/attach_chem_figures.mjs --apply    # запись
 */
import fs from "node:fs";
import path from "node:path";
import pg from "pg";
import sharp from "sharp";

const ROOT = "C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main";
const SRC_DIR = "C:/Users/MISTACEN/Desktop/вуз/Химия/metodichka-1-zadaniya";
const OUT_DIR = path.join(ROOT, "public/library/chem-methodichka");
const apply = process.argv.includes("--apply");

const env = {};
for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const conn = (env.DB_URL || "").replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");

const items = JSON.parse(fs.readFileSync(path.join(ROOT, "data/chemistry/methodichka-2026-12-14.json"), "utf8"));

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();

const rows = (await client.query(
  "select source_key, id, media from public.questions where source_key like 'methodichka:%' and archived_at is null",
)).rows;
const byKey = new Map(rows.map((row) => [row.source_key, row]));

fs.mkdirSync(OUT_DIR, { recursive: true });

let attached = 0, skipped = 0, missingFile = 0;
for (const item of items) {
  const images = [...item.text.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]);
  if (!images.length) continue;
  const topic = String(item.topic).match(/Тема (\d+\.\d+)/);
  if (!topic) continue;
  const key = `methodichka:${topic[1]}:${item.nums[0]}`;
  const row = byKey.get(key);
  if (!row) { skipped++; continue; }
  if (Array.isArray(row.media) && row.media.length) { skipped++; continue; }

  const source = path.join(SRC_DIR, images[0].replace(/\//g, path.sep));
  if (!fs.existsSync(source)) { missingFile++; continue; }

  const base = path.basename(source, path.extname(source));
  const webp = `${base}.webp`;
  const target = path.join(OUT_DIR, webp);
  if (apply && !fs.existsSync(target)) {
    await sharp(source).resize({ width: 900, withoutEnlargement: true }).webp({ quality: 82 }).toFile(target);
  }
  const media = [{
    url: `/library/chem-methodichka/${webp}`,
    kind: "figure",
    label: `Структура к заданию ${item.nums[0]}`,
  }];
  console.log(`· ${key}: ${webp}`);
  if (apply) {
    await client.query("update public.questions set media = $2 where id = $1", [row.id, JSON.stringify(media)]);
  }
  attached++;
}

console.log(`привязано: ${attached}, пропущено: ${skipped}, нет файла: ${missingFile}${apply ? "" : " (сухой прогон)"}`);
await client.end();
