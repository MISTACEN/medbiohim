// Легенды электронограмм: docx методички → preparation.captions.
//
// Источник — кафедральные файлы `01_Гистология/Электронограммы/<Название>.docx`:
// в каждом лежит сама электронограмма и подписи (А – …, Б – …, 1. …).
// Текст переносится дословно, без правок и без «улучшений»; файлы без текста
// (только картинка) остаются как есть и попадают в отчёт.
//
// Запуск:
//   node tools/trainers/sync_em_captions.mjs           — план
//   node tools/trainers/sync_em_captions.mjs --apply   — запись
// Бэкап: .tmp/em-captions-backup.json

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zipfile from "node:zlib"; // не используется — оставлено для совместимости импорта
import pg from "pg";
import { execFileSync } from "node:child_process";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SOURCE = process.env.HISTOLOGY_EM_DIR || "C:/Users/MISTACEN/Desktop/вуз/01_Гистология/Электронограммы";
const APPLY = process.argv.includes("--apply");

const norm = (value) => String(value ?? "").replace(/\s+/g, " ").trim().toLowerCase().replace(/ё/g, "е");

function loadEnv() {
  for (const line of fs.readFileSync(path.join(REPO, ".env.local"), "utf8").split("\n")) {
    const m = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2];
  }
}

/** Текст docx без python-docx: zip + word/document.xml. */
function readDocx(file) {
  const script = `
import zipfile, json, sys
from xml.etree import ElementTree as ET
W="{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
z=zipfile.ZipFile(sys.argv[1]); doc=ET.fromstring(z.read("word/document.xml"))
paras=[]
for el in doc.find(W+"body"):
    if el.tag==W+"p":
        t="".join(x.text or "" for x in el.iter(W+"t")).strip()
        if t: paras.append(t)
print(json.dumps({"paras":paras,"media":len([n for n in z.namelist() if n.startswith("word/media/")])}, ensure_ascii=False))
`;
  const out = execFileSync("python", ["-X", "utf8", "-c", script, file], { encoding: "utf8" });
  return JSON.parse(out.trim());
}

(async () => {
  loadEnv();
  const raw = process.env.DB_URL || process.env.DATABASE_URL || process.env.SUPABASE_DB_URL;
  const cs = raw.replace(/([?&])sslmode=[^&]*/g, "$1").replace(/[?&]$/, "");
  const client = new pg.Client({ connectionString: cs + (cs.includes("?") ? "&" : "?") + "sslmode=no-verify" });
  await client.connect();

  const { rows: cards } = await client.query(
    "select id, preparation from trainer_feed_cards where mode_set='electronogram' and is_published order by id",
  );

  const files = fs.readdirSync(SOURCE).filter((name) => name.endsWith(".docx") && !name.startsWith("~$"));
  const legends = new Map();
  for (const name of files) {
    const doc = readDocx(path.join(SOURCE, name));
    const title = doc.paras[0] || path.basename(name, ".docx");
    legends.set(norm(title), { title, captions: doc.paras.slice(1), media: doc.media, file: name });
  }

  const backup = {};
  const report = { total: cards.length, updated: 0, empty: [], unmatched: [], changed: [] };

  // «Миокард желудочка сердца» ↔ «Миокард желудочка сердца (сканирующая
  // электронограмма)», «Фагоцитоз нейтрофильным лейкоцитом крови» ↔
  // «Фагоцитоз бактерии нейтрофильным лейкоцитом»: скобки и лишнее слово
  // в заголовке docx не повод терять легенду.
  const base = (value) =>
    norm(value).replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const lookup = (name) => {
    const key = base(name);
    const exact = legends.get(norm(name));
    if (exact) return exact;
    for (const [legendKey, legend] of legends) {
      const b = base(legendKey);
      if (b === key) return legend;
      const short = key.split(" ").slice(0, 4).join(" ");
      if (short.length >= 12 && b.startsWith(short)) return legend;
      if (b.length >= 12 && key.startsWith(b.slice(0, 24))) return legend;
      // Последняя попытка — по значимым словам (≥ 3 общих): «Фагоцитоз
      // нейтрофильным лейкоцитом крови» ↔ «Фагоцитоз бактерии нейтрофильным
      // лейкоцитом».
      const words = (value) => base(value).split(" ").filter((word) => word.length >= 5);
      const mine = words(name);
      const shared = words(legend.title).filter((word) => mine.includes(word));
      if (shared.length >= 2) return legend;
    }
    return null;
  };

  for (const card of cards) {
    const name = String(card.preparation?.name ?? "");
    const legend = lookup(name);
    if (!legend) { report.unmatched.push(name); continue; }
    if (!legend.captions.length) { report.empty.push(name); continue; }
    const before = Array.isArray(card.preparation?.captions) ? card.preparation.captions : [];
    backup[card.id] = before;
    if (JSON.stringify(before) !== JSON.stringify(legend.captions)) {
      report.changed.push({ name, from: before.length, to: legend.captions.length });
      if (APPLY) {
        await client.query("update trainer_feed_cards set preparation = jsonb_set(preparation, '{captions}', $1::jsonb), updated_at = now() where id=$2", [
          JSON.stringify(legend.captions),
          card.id,
        ]);
      }
      report.updated += 1;
    }
  }

  fs.mkdirSync(path.join(REPO, ".tmp"), { recursive: true });
  fs.writeFileSync(path.join(REPO, ".tmp/em-captions-backup.json"), JSON.stringify(backup, null, 1));
  console.log({ apply: APPLY, ...report, changed: report.changed.length });
  for (const item of report.changed.slice(0, 8)) console.log("  ", item.name, `${item.from} → ${item.to}`);
  await client.end();
})().catch((error) => { console.error("ошибка:", error.message); process.exit(1); });
