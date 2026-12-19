/**
 * Сид каталога шаблонов лабораторных (public.lab_templates, миграция
 * 20261213120000_labs_public_tables.sql).
 *
 *   node tools/labs/seed_templates.mjs --dry    # по умолчанию: только проверка
 *   node tools/labs/seed_templates.mjs --apply  # upsert по slug через PostgREST
 *
 * Данные лежат в data/labs/lab-templates.json. Скрипт валидирует поля по схеме
 * таблицы (subject_area/difficulty_level/content_body/steps) и проверяет, что
 * процитированные в content_body.source файлы и строки существуют в репозитории.
 * --apply идемпотентен: строки обновляются по уникальному slug.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DATA_PATH = path.join(REPO, "data", "labs", "lab-templates.json");

const SUBJECT_AREAS = ["physiology", "biochemistry", "histology", "anatomy", "pharmacology"];
// Химия в схеме lab_templates не предусмотрена: её шаблоны заведены в
// biochemistry (ближайшее допустимое значение check-ограничения subject_area).
const EXPECTED_SUBJECTS = ["biochemistry", "physiology", "histology"];
const DIFFICULTY_LEVELS = ["beginner", "intermediate", "advanced"];
const STEP_TYPES = ["identification", "dissection", "simulation", "quiz", "calculation"];
const MIN_PER_SUBJECT = 3;
const MAX_PER_SUBJECT = 5;

const args = new Set(process.argv.slice(2));
const apply = args.has("--apply");
const dry = args.has("--dry") || !apply;
if (apply && args.has("--dry")) {
  console.error("Нельзя одновременно --dry и --apply.");
  process.exit(2);
}

const errors = [];
const fail = (msg) => errors.push(msg);
const isNonEmptyString = (v) => typeof v === "string" && v.trim().length > 0;
const isPlainObject = (v) => v !== null && typeof v === "object" && !Array.isArray(v);

function lineCount(relPath) {
  const abs = path.resolve(REPO, relPath);
  const rel = path.relative(REPO, abs);
  if (rel.startsWith("..") || path.isAbsolute(rel)) return null;
  if (!fs.existsSync(abs)) return null;
  return fs.readFileSync(abs, "utf8").split(/\r?\n/).length;
}

function validateSource(slug, source) {
  if (!Array.isArray(source) || source.length === 0) {
    fail(`${slug}: content_body.source должен быть непустым массивом {file, lines}`);
    return;
  }
  for (const [i, entry] of source.entries()) {
    if (!isPlainObject(entry) || !isNonEmptyString(entry.file) || !isNonEmptyString(entry.lines)) {
      fail(`${slug}: source[${i}] — нужны непустые строки file и lines`);
      continue;
    }
    const total = lineCount(entry.file);
    if (total === null) {
      fail(`${slug}: source[${i}] — файл не найден: ${entry.file}`);
      continue;
    }
    for (const token of entry.lines.split(",")) {
      const part = token.trim();
      const m = /^(\d+)(?:\s*-\s*(\d+))?$/.exec(part);
      if (!m) {
        fail(`${slug}: source[${i}] — некорректный диапазон строк «${part}» (${entry.file})`);
        continue;
      }
      const start = Number(m[1]);
      const end = m[2] ? Number(m[2]) : start;
      if (start < 1 || end < start || end > total) {
        fail(`${slug}: source[${i}] — строки ${part} вне файла ${entry.file} (всего ${total})`);
      }
    }
  }
}

function validateStep(slug, index, step, seenOrders) {
  const id = `${slug}: steps[${index}]`;
  if (!isPlainObject(step)) {
    fail(`${id} — шаг должен быть объектом`);
    return;
  }
  if (!Number.isInteger(step.order) || step.order < 1) fail(`${id} — order должен быть целым >= 1`);
  else if (seenOrders.has(step.order)) fail(`${id} — повторяется order=${step.order}`);
  else seenOrders.add(step.order);

  if (!STEP_TYPES.includes(step.type)) {
    fail(`${id} — type должен быть одним из: ${STEP_TYPES.join(", ")}`);
  }
  if (!isNonEmptyString(step.title)) fail(`${id} — пустой title`);
  if (typeof step.title === "string" && step.title.length > 255) fail(`${id} — title длиннее 255 символов`);
  if (!isNonEmptyString(step.prompt)) fail(`${id} — пустой prompt`);
  if (step.max_points !== undefined && (typeof step.max_points !== "number" || !(step.max_points > 0))) {
    fail(`${id} — max_points должен быть числом > 0`);
  }

  if (step.type === "quiz") {
    if (!Array.isArray(step.options) || step.options.length < 2) {
      fail(`${id} — quiz требует массив options минимум из 2 вариантов`);
    } else {
      if (!step.options.every(isNonEmptyString)) fail(`${id} — все options должны быть непустыми строками`);
      if (new Set(step.options).size !== step.options.length) fail(`${id} — options содержат повторы`);
      if (!isNonEmptyString(step.correct) || !step.options.includes(step.correct)) {
        fail(`${id} — correct должен совпадать ровно с одним из options`);
      }
    }
  } else if (step.type === "calculation") {
    if (typeof step.answer !== "number" || !Number.isFinite(step.answer)) {
      fail(`${id} — calculation требует числовой answer`);
    }
    for (const key of ["tolerance", "tolerance_pct"]) {
      if (step[key] !== undefined && (typeof step[key] !== "number" || !(step[key] >= 0))) {
        fail(`${id} — ${key} должен быть числом >= 0`);
      }
    }
  } else if (step.type === "identification") {
    if (!Array.isArray(step.accept) || step.accept.length === 0 || !step.accept.every(isNonEmptyString)) {
      fail(`${id} — identification требует непустой массив accept`);
    }
  }
}

function validateTemplate(template, index, seenSlugs) {
  const where = typeof template?.slug === "string" && template.slug ? template.slug : `templates[${index}]`;
  if (!isPlainObject(template)) {
    fail(`${where} — шаблон должен быть объектом`);
    return;
  }
  if (!isNonEmptyString(template.slug)) fail(`${where} — пустой slug`);
  else {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(template.slug)) fail(`${where} — slug только из a-z, 0-9 и дефисов`);
    if (seenSlugs.has(template.slug)) fail(`${where} — дубль slug`);
    seenSlugs.add(template.slug);
  }
  if (!isNonEmptyString(template.title)) fail(`${where} — пустой title`);
  else if (template.title.length > 255) fail(`${where} — title длиннее 255 символов`);
  if (template.description !== undefined && typeof template.description !== "string") fail(`${where} — description должен быть строкой`);
  if (typeof template.subject_area !== "string" || !SUBJECT_AREAS.includes(template.subject_area)) {
    fail(`${where} — subject_area должна быть одной из: ${SUBJECT_AREAS.join(", ")}`);
  }
  if (typeof template.difficulty_level !== "string" || !DIFFICULTY_LEVELS.includes(template.difficulty_level)) {
    fail(`${where} — difficulty_level должен быть одним из: ${DIFFICULTY_LEVELS.join(", ")}`);
  }
  if (!Number.isInteger(template.estimated_duration_min) || template.estimated_duration_min < 1 || template.estimated_duration_min > 600) {
    fail(`${where} — estimated_duration_min должен быть целым 1..600`);
  }
  if (typeof template.is_published !== "boolean") fail(`${where} — is_published должен быть boolean`);

  const body = template.content_body;
  if (!isPlainObject(body)) {
    fail(`${where} — content_body должен быть объектом`);
    return;
  }
  if (!isNonEmptyString(body.goal)) fail(`${where} — content_body.goal должен быть непустой строкой`);
  if (!Array.isArray(body.equipment) || !body.equipment.every(isNonEmptyString)) {
    fail(`${where} — content_body.equipment должен быть массивом непустых строк (можно пустым)`);
  }
  validateSource(where, body.source);
  if (!Array.isArray(body.steps) || body.steps.length === 0) {
    fail(`${where} — content_body.steps должен быть непустым массивом`);
    return;
  }
  const seenOrders = new Set();
  for (const [i, step] of body.steps.entries()) validateStep(where, i, step, seenOrders);
}

let templates;
try {
  templates = JSON.parse(fs.readFileSync(DATA_PATH, "utf8"));
} catch (error) {
  console.error(`Не удалось прочитать ${DATA_PATH}: ${error instanceof Error ? error.message : String(error)}`);
  process.exit(1);
}

if (!Array.isArray(templates) || templates.length === 0) {
  console.error("lab-templates.json должен содержать непустой массив шаблонов.");
  process.exit(1);
}

const seenSlugs = new Set();
for (const [i, template] of templates.entries()) validateTemplate(template, i, seenSlugs);

const bySubject = new Map();
for (const template of templates) {
  if (isPlainObject(template) && typeof template.subject_area === "string") {
    bySubject.set(template.subject_area, (bySubject.get(template.subject_area) || 0) + 1);
  }
}
for (const subject of EXPECTED_SUBJECTS) {
  const count = bySubject.get(subject) || 0;
  if (count < MIN_PER_SUBJECT || count > MAX_PER_SUBJECT) {
    fail(`${subject}: шаблонов ${count}, нужно ${MIN_PER_SUBJECT}–${MAX_PER_SUBJECT}`);
  }
}

if (errors.length) {
  console.error(`Проверка не пройдена: ${errors.length} ошибок`);
  for (const error of errors) console.error(`  - ${error}`);
  process.exit(1);
}

console.log(`Файл: data/labs/lab-templates.json`);
console.log(`Проверка по схеме lab_templates: OK (${templates.length} шаблонов)`);
for (const template of templates) {
  const steps = template.content_body.steps;
  const src = template.content_body.source.map((s) => `${s.file}:${s.lines}`).join("; ");
  console.log(
    `  ${template.slug} | ${template.subject_area} | ${template.difficulty_level} | ` +
      `${template.estimated_duration_min} мин | шагов: ${steps.length} | источник: ${src}`,
  );
}
console.log(`Итого к вставке (upsert по slug): ${templates.length}`);
for (const subject of EXPECTED_SUBJECTS) {
  console.log(`  ${subject}: ${bySubject.get(subject) || 0}`);
}

if (dry) {
  console.log("--dry: в БД ничего не записано. Для записи: node tools/labs/seed_templates.mjs --apply");
  process.exit(0);
}

// --apply: читаем .env.local (если есть), ключи не печатаем.
function loadEnvLocal() {
  const envPath = path.join(REPO, ".env.local");
  if (!fs.existsSync(envPath)) return;
  for (const line of fs.readFileSync(envPath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)=(.*)$/.exec(trimmed);
    if (m && process.env[m[1]] === undefined) {
      process.env[m[1]] = m[2].trim().replace(/^['"]|['"]$/g, "");
    }
  }
}
loadEnvLocal();

const baseUrl = (process.env.SUPABASE_URL || "").replace(/\/+$/, "");
const serviceKey = process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_SECRET_KEY || "";
if (!baseUrl || !serviceKey) {
  console.error("Для --apply нужны SUPABASE_URL и SUPABASE_SERVICE_KEY (можно через .env.local).");
  process.exit(1);
}

const now = new Date().toISOString();
const rows = templates.map((template) => ({
  slug: template.slug,
  title: template.title,
  description: template.description ?? null,
  subject_area: template.subject_area,
  difficulty_level: template.difficulty_level,
  estimated_duration_min: template.estimated_duration_min,
  content_body: template.content_body,
  is_published: template.is_published,
  prerequisite_lab_id: null,
  updated_at: now,
  ...(template.is_published ? { published_at: now } : {}),
}));

const response = await fetch(`${baseUrl}/rest/v1/lab_templates?on_conflict=slug`, {
  method: "POST",
  headers: {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    "Content-Type": "application/json",
    Prefer: "resolution=merge-duplicates,return=representation",
  },
  body: JSON.stringify(rows),
});
if (!response.ok) {
  const text = await response.text().catch(() => "");
  console.error(`Ошибка upsert: ${response.status} ${text.slice(0, 500)}`);
  process.exit(1);
}
const saved = await response.json().catch(() => null);
console.log(`Записано (upsert по slug): ${Array.isArray(saved) ? saved.length : rows.length}`);
if (Array.isArray(saved)) {
  for (const row of saved) console.log(`  ${row.slug} → ${row.id}`);
}
