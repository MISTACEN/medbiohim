/**
 * Возвращает фото 178 гистологическим вопросам «Какой препарат изображён на
 * фотографии?» (B-280).
 *
 * Вопросы пришли из карточек подготовки, у которых есть `preparation.imageUrl`
 * вида «/content/histology/5_Фотографии препаратов/…» — этих файлов в репозитории
 * нет (404 на проде). Исходники лежат в `Desktop/вуз/01_Гистология/Фотографии
 * препаратов` (179 файлов, 24 МБ). Копируем их в `public/library/histology/`
 * под латинскими именами (кириллица в静态-путях и в Storage ломается) и
 * прописываем каждому вопросу `media`.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import pg from "pg";

const ROOT = "C:/Users/MISTACEN/Documents/deepseek-harness/default-workspace/medbiohim-main";
const SOURCE_DIR = "C:/Users/MISTACEN/Desktop/вуз/01_Гистология/Фотографии препаратов";
const OUT_DIR = path.join(ROOT, "public/library/histology");

const env = {};
for (const line of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = line.match(/^([A-Z0-9_]+)=(.*)$/);
  if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const conn = (env.DB_URL || "").replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");

/** Индекс исходников: имя файла (в нижнем регистре) → полный путь. */
const filesByName = new Map();
function walk(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (/\.(jpe?g|png|webp)$/i.test(entry.name)) {
      const key = entry.name.toLowerCase().replace(/\s+/g, " ").trim();
      if (!filesByName.has(key)) filesByName.set(key, full);
    }
  }
}
walk(SOURCE_DIR);
console.log("исходных файлов:", filesByName.size);

fs.mkdirSync(OUT_DIR, { recursive: true });

const client = new pg.Client({ connectionString: conn, ssl: { rejectUnauthorized: false } });
await client.connect();

const questions = (await client.query(
  `select id, source_key from public.questions where text ilike '%изображён на фотографии%' and source_key like 'histology-mbh-card-feed-%'`,
)).rows;
const cardIds = questions.map((q) => q.source_key.replace("histology-mbh-card-", ""));
const cards = (await client.query("select id, preparation from public.trainer_feed_cards where id = any($1)", [cardIds])).rows;
const byId = new Map(cards.map((card) => [card.id, card]));

let copied = 0, updated = 0, missing = [];
const copiedBySource = new Map();

for (const question of questions) {
  const card = byId.get(question.source_key.replace("histology-mbh-card-", ""));
  if (!card) continue;
  const rawPath = card.preparation.imageUrl || card.preparation.imageStatic || "";
  const baseName = decodeURIComponent(rawPath.split("/").pop() || "");
  const key = baseName.toLowerCase().replace(/\s+/g, " ").trim();
  const source = filesByName.get(key);
  if (!source) { missing.push(baseName); continue; }

  let publicName = copiedBySource.get(source);
  if (!publicName) {
    const hash = crypto.createHash("sha1").update(source).digest("hex").slice(0, 14);
    const ext = path.extname(source).toLowerCase() === ".jpeg" ? ".jpg" : path.extname(source).toLowerCase();
    publicName = `prep-${hash}${ext}`;
    fs.copyFileSync(source, path.join(OUT_DIR, publicName));
    copiedBySource.set(source, publicName);
    copied++;
  }

  const media = [{
    url: `/library/histology/${publicName}`,
    kind: "figure",
    label: card.preparation.name || "Препарат",
    alt: card.preparation.name || "",
  }];
  await client.query(
    `update public.questions set media = $2, is_published = true where id = $1 and coalesce(jsonb_array_length(media), 0) = 0`,
    [question.id, JSON.stringify(media)],
  );
  updated++;
}

console.log(`скопировано файлов: ${copied}, вопросов получили картинку: ${updated}, не нашли файл: ${missing.length}`);
if (missing.length) console.log("не найдено:", [...new Set(missing)].slice(0, 10));
await client.end();
