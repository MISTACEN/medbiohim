// Сидирование аттестаций предмета: по умолчанию organic_chemistry (КР 1–4 и зачёт),
// также physiology (--subject=physiology).
//
// Payload-файлы лежат в public/content/<subject>/attestations/*.json и повторяют
// форму Attestation из workers/api/src/lib/attestation.ts. Скрипт пишет их в
// site_content по ключу attestation:<subject_slug>:<slug> — ровно то, что
// читают GET /attestations/:subject/:slug и карточка «Аттестации» предмета.
//
// Запуск:
//   node tools/chem/seed_attestations.mjs --dry                    # химия, проверка без записи
//   node tools/chem/seed_attestations.mjs --dry --subject=physiology
//   node tools/chem/seed_attestations.mjs --apply [--subject=physiology]
//
// Соединение с БД — как в tools/chem/sync_organic_plan.mjs: pg + .env.local.
// Даты контрольных сверяются с планом кафедры (controls[]): расхождение —
// предупреждение, а не ошибка, потому что план может сдвинуться раньше, чем payload.
// Ссылки {{eff:...}} на эффекты проверяются только у химии (у физиологии
// справочника effects.ts нет).

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");

const SUBJECTS = {
  organic_chemistry: {
    dir: path.join(REPO, "public", "content", "chem", "attestations"),
    plan: path.join(REPO, "public", "content", "chem", "plan-organic-2025-2026.json"),
    effects: path.join(REPO, "src", "lib", "chemistry", "effects.ts"),
  },
  physiology: {
    dir: path.join(REPO, "public", "content", "physiology", "attestations"),
    plan: path.join(REPO, "public", "content", "physiology", "plan-semester3-2026-2027.json"),
  },
};
const DEFAULT_SUBJECT = "organic_chemistry";

const RAW_ARGS = process.argv.slice(2);
const DRY = RAW_ARGS.includes("--dry");
const APPLY = RAW_ARGS.includes("--apply");

let subjectArg = "";
for (let i = 0; i < RAW_ARGS.length; i++) {
  const arg = RAW_ARGS[i];
  if (arg.startsWith("--subject=")) subjectArg = arg.slice("--subject=".length);
  else if (arg === "--subject") {
    subjectArg = RAW_ARGS[i + 1] || "";
    i++;
  }
}
const SUBJECT = subjectArg || DEFAULT_SUBJECT;
const CONFIG = SUBJECTS[SUBJECT];
const DIR = CONFIG ? CONFIG.dir : "";
const PLAN = CONFIG ? CONFIG.plan : "";
const EFFECTS_DTS = CONFIG ? CONFIG.effects : "";

const SLUG = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const ID = /^[a-zA-Z0-9_-]{1,64}$/;
const TYPES = new Set(["colloquium", "exam", "credit", "test", "control"]);
const KINDS = new Set(["theory", "test", "task"]);
const EFFECT_TOKEN = /\{\{\s*eff\s*:\s*([A-Za-z0-9+\-()₀-₉=]+)\s*\}\}/g;

/** id эффектов — из того же справочника, что рендерит чипы на сайте. */
function effectKeys(file) {
  const source = fs.readFileSync(file, "utf8");
  const start = source.indexOf("export const EFFECT_ENTRIES");
  const end = source.indexOf("export type EffectFilter");
  const slice = start >= 0 && end > start ? source.slice(start, end) : "";
  const keys = new Set();
  for (const match of slice.matchAll(/id:\s*"([^"]+)"/g)) keys.add(match[1].toLowerCase());
  return keys;
}

function loadPlanDates(file) {
  try {
    const plan = JSON.parse(fs.readFileSync(file, "utf8"));
    const dates = new Map();
    for (const control of plan.controls || []) {
      const day = String(control.date || "");
      const iso = `${day.slice(8, 10)}.${day.slice(5, 7)}.${day.slice(2, 4)}`;
      if (iso.length === 8) dates.set(iso, String(control.title || ""));
    }
    return dates;
  } catch {
    return new Map();
  }
}

const problems = [];
const notes = [];
const knownEffects = EFFECTS_DTS && fs.existsSync(EFFECTS_DTS) ? effectKeys(EFFECTS_DTS) : null;
const planDates = loadPlanDates(PLAN);

function validate(doc, file) {
  const fail = (message) => problems.push(`${file}: ${message}`);
  if (!doc || typeof doc !== "object" || Array.isArray(doc)) return fail("ожидается объект аттестации");
  if (!SLUG.test(String(doc.slug || ""))) fail("slug: латиница, цифры, дефис и подчёркивание");
  if (String(doc.subject_slug || "") !== SUBJECT) fail(`subject_slug должен быть ${SUBJECT}`);
  if (!TYPES.has(String(doc.type || ""))) fail(`неизвестный тип ${doc.type}`);
  if (!doc.is_published) fail("is_published должен быть true");
  if (!String(doc.title || "").trim()) fail("нет title");
  if (!Array.isArray(doc.stages) || doc.stages.length === 0) return fail("нет этапов");

  const ids = new Set();
  for (const stage of doc.stages) {
    if (!String(stage.title || "").trim()) fail("этап без названия");
    if (!Array.isArray(stage.items) || stage.items.length === 0) fail(`этап «${stage.title}» пуст`);
    for (const item of stage.items || []) {
      const id = String(item.id || "");
      if (!ID.test(id)) fail(`id «${id}»: латиница, цифры, дефис и подчёркивание, до 64`);
      if (ids.has(id)) fail(`дубль id «${id}»`);
      ids.add(id);
      if (!KINDS.has(String(item.kind || ""))) fail(`id «${id}»: неизвестный вид`);
      if (!String(item.title || "").trim()) fail(`id «${id}»: пустой заголовок`);

      if (knownEffects) {
        for (const field of ["title", "body", "answer", "explanation"]) {
          for (const match of String(item[field] || "").matchAll(EFFECT_TOKEN)) {
            const key = match[1].toLowerCase();
            if (!knownEffects.has(key)) fail(`id «${id}»: эффект «${match[1]}» не найден в effects.ts`);
          }
        }
      }
      if (item.kind === "test") {
        const options = Array.isArray(item.options) ? item.options : [];
        if (options.length < 2) fail(`id «${id}»: нужно минимум два варианта`);
        const correct = Array.isArray(item.correct) ? item.correct : [];
        if (!correct.length) fail(`id «${id}»: не отмечен правильный вариант`);
        if (correct.some((index) => !Number.isInteger(index) || index < 0 || index >= options.length)) {
          fail(`id «${id}»: correct вне диапазона вариантов`);
        }
        if (!String(item.explanation || "").trim()) fail(`id «${id}»: тест без разбора`);
      }
      if (item.kind === "task" && !String(item.answer || "").trim()) fail(`id «${id}»: задача без эталона`);
      if (item.kind === "theory" && !String(item.body || "").trim()) fail(`id «${id}»: теория без тезисов`);
    }
  }
  return { ids };
}

function describe(doc) {
  const counts = { theory: 0, task: 0, test: 0 };
  for (const stage of doc.stages) for (const item of stage.items) counts[item.kind] = (counts[item.kind] || 0) + 1;
  const dateMatch = /(\d{2})\.(\d{2})\.(\d{2})/.exec(String(doc.title || ""));
  const date = dateMatch ? dateMatch[0] : "";
  const planTitle = date ? planDates.get(date) : "";
  return { counts, date, planTitle, key: `attestation:${SUBJECT}:${doc.slug}` };
}

if (!DRY && !APPLY) {
  console.error("Укажите режим: --dry (проверка) или --apply (запись в site_content).");
  process.exit(1);
}

if (!CONFIG) {
  console.error(`Неизвестный предмет «${SUBJECT}». Доступны: ${Object.keys(SUBJECTS).join(", ")}.`);
  process.exit(1);
}

if (!fs.existsSync(DIR)) {
  console.error(`Нет каталога с payload-файлами: ${path.relative(REPO, DIR)}`);
  process.exit(1);
}

const files = fs.readdirSync(DIR).filter((name) => name.endsWith(".json")).sort();
if (!files.length) {
  console.error("В каталоге нет JSON-файлов аттестаций.");
  process.exit(1);
}

const docs = [];
for (const file of files) {
  const full = path.join(DIR, file);
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(full, "utf8"));
  } catch (error) {
    problems.push(`${file}: JSON не парсится — ${error.message}`);
    continue;
  }
  validate(doc, file);
  docs.push({ file, doc, meta: describe(doc) });
}

// Аттестации одного slug в разных файлах перетёрли бы друг друга в site_content.
const seenSlugs = new Set();
for (const { file, doc } of docs) {
  if (seenSlugs.has(doc.slug)) problems.push(`${file}: slug «${doc.slug}» уже занят другим файлом`);
  seenSlugs.add(doc.slug);
}

console.log(`payload-файлов: ${docs.length} · предмет: ${SUBJECT} · режим: ${DRY ? "dry (без записи)" : "apply"}`);
console.log("");
console.log("slug      type     stages  теория/задачи/тесты  дата     ключ");
for (const { doc, meta } of docs) {
  const c = meta.counts;
  console.log(
    `${String(doc.slug).padEnd(9)} ${String(doc.type).padEnd(8)} ${String(doc.stages.length).padEnd(7)} ` +
      `${String(c.theory)}/${String(c.task)}/${String(c.test)}`.padEnd(20) +
      `${(meta.date || "—").padEnd(9)}${meta.key}`,
  );
  if (meta.date && !meta.planTitle) notes.push(`${doc.slug}: даты ${meta.date} нет среди controls[] плана кафедры`);
  else if (meta.date && meta.planTitle) notes.push(`${doc.slug}: ${meta.date} — «${meta.planTitle}» (план)`);
}

console.log("");
for (const note of notes) console.log(`  · ${note}`);

if (problems.length) {
  console.error("");
  console.error(`Проверка не пройдена (${problems.length}):`);
  for (const problem of problems) console.error(`  ✗ ${problem}`);
  process.exit(1);
}

if (DRY) {
  console.log("");
  console.log(`Проверка пройдена: ${docs.length} документов, ${docs.map((d) => d.meta.key).join(", ")}`);
  console.log("(dry) в базу ничего не записано. Для записи: --apply");
  process.exit(0);
}

/* ------------------------------ запись ------------------------------- */

const env = {};
const envPath = path.join(REPO, ".env.local");
if (fs.existsSync(envPath)) {
  for (const line of fs.readFileSync(envPath, "utf8").split("\n")) {
    const match = /^([A-Za-z_0-9]+)=(.*)$/.exec(line.trim());
    if (match) env[match[1]] = match[2];
  }
}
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
  for (const { file, doc, meta } of docs) {
    await client.query(
      `insert into public.site_content (key, payload, updated_at)
       values ($1, $2::jsonb, now())
       on conflict (key) do update set payload = excluded.payload, updated_at = now()`,
      [meta.key, JSON.stringify(doc)],
    );
    console.log(`записано: ${meta.key} (${file})`);
  }
  await client.query("commit");
  console.log(`готово: ${docs.length} аттестаций в site_content`);
} catch (error) {
  await client.query("rollback").catch(() => {});
  console.error("запись отменена:", error.message);
  process.exitCode = 1;
} finally {
  await client.end();
}
