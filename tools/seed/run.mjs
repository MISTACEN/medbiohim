#!/usr/bin/env node
// MIGRATE-14: единый сид форка — наполняет СВОЮ БД и Storage из public/content/**.
//
// Форк берёт код с GitHub и свой Supabase; этот скрипт — один запуск наполнения
// «с нуля» в порядке зависимостей (подробности и ограничения — docs/SEED-FORK.md).
//
// По умолчанию (и с --dry) только печатает план: шаг, команду и ожидаемый
// результат. Ничего не запускается, к БД и Storage скрипт не подключается.
//
//   node tools/seed/run.mjs                              # dry: список шагов
//   node tools/seed/run.mjs --dry                        # то же явно
//   node tools/seed/run.mjs --apply                      # выполнить все шаги
//   node tools/seed/run.mjs --apply --only=import_collections
//   node tools/seed/run.mjs --apply --only=plans         # группа шагов
//   node tools/seed/run.mjs --only=attestations          # dry только по группе
//
// Поведение:
//   - --apply выполняет выбранные шаги по порядку и передаёт каждому --apply
//     (у части скриптов запись — режим по умолчанию, они --apply игнорируют и
//     пишут, если не передан --dry; им --dry НЕ передаётся);
//   - --only=<id|группа|подстрока> можно повторять и перечислять через запятую;
//   - первая же ошибка (код выхода != 0) останавливает цепочку;
//   - секреты не печатаются: значения ключей из .env.local / process.env
//     маскируются в выводе дочерних процессов, имена переменных — можно.
//
// Файлы не запускаются с --apply этим скриптом в режиме проверки; см. отчёт pack-54.

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const RAW_ARGS = process.argv.slice(2);

const HELP = RAW_ARGS.includes("--help") || RAW_ARGS.includes("-h");
const APPLY = RAW_ARGS.includes("--apply");
const DRY_FLAG = RAW_ARGS.includes("--dry");

const ONLY_TOKENS = [];
for (let i = 0; i < RAW_ARGS.length; i += 1) {
  const arg = RAW_ARGS[i];
  if (arg.startsWith("--only=")) {
    ONLY_TOKENS.push(...arg.slice("--only=".length).split(","));
  } else if (arg === "--only" && RAW_ARGS[i + 1]) {
    ONLY_TOKENS.push(...RAW_ARGS[i + 1].split(","));
    i += 1;
  }
}
const ONLY = ONLY_TOKENS.map((t) => t.trim().toLowerCase()).filter(Boolean);

/**
 * Шаги в порядке зависимостей.
 *   env: какие группы переменных нужны шагу — db (DB_URL) и/или storage
 *        (SUPABASE_URL + SUPABASE_SERVICE_KEY|SUPABASE_SECRET_KEY).
 *   args: дополнительные аргументы (кроме --apply, он добавляется в режиме --apply).
 *   group: для --only=<группа>.
 * Ожидаемые числа — из инвентаря 2026-12-15 (docs/CONTENT-INVENTORY-2026-12-15.md).
 */
const STEPS = [
  {
    id: "import_collections",
    group: "content",
    script: "tools/content/import_collections.mjs",
    args: [],
    env: ["db"],
    expect:
      "content_collections + content_collection_items: все наборы из public/content/** и src/data/** " +
      "(lecture-set, ticket-bank, portal, physiology, histology, plans, study/library-media, " +
      "manifest em-captions/bonus-manifest)",
  },
  {
    id: "import_mc_tests",
    group: "tests",
    script: "tools/content/import_mc_tests.mjs",
    args: [],
    env: ["db"],
    expect:
      "tests + questions + test_questions из public/content/portals/mc-*.json " +
      "(идемпотентно по source_key; вопросы без ответа — needs_review)",
  },
  {
    id: "import_probability_exam",
    group: "exams",
    script: "tools/content/import_probability_exam.mjs",
    args: [],
    env: ["db"],
    expect:
      "exam_questions предмета probability из public/content/probability/exam-2025.json " +
      "(нужна строка subjects со slug=probability)",
  },
  {
    id: "seed_attestations_chem",
    group: "attestations",
    script: "tools/chem/seed_attestations.mjs",
    args: [],
    env: ["db"],
    expect:
      "site_content: attestation:organic_chemistry:<slug> из public/content/chem/attestations/*.json",
  },
  {
    id: "seed_attestations_physiology",
    group: "attestations",
    script: "tools/chem/seed_attestations.mjs",
    args: ["--subject=physiology"],
    env: ["db"],
    expect:
      "site_content: attestation:physiology:<slug> из public/content/physiology/attestations/*.json",
  },
  {
    id: "seed_plan_weeks",
    group: "plans",
    script: "tools/chem/seed_plan_weeks.mjs",
    args: [],
    env: ["db"],
    expect:
      "site_content: subject_plan:{optics,probability,informatics} — недели из public/content/chem/plan-*.json",
  },
  {
    id: "sync_plan_extras",
    group: "plans",
    script: "tools/content/sync_plan_extras.mjs",
    args: [],
    env: ["db"],
    expect:
      "site_content: subject_plan:{histology,physiology,organic_chemistry} — недостающие laboratory и controls " +
      "(отсутствующие планы пропускаются)",
  },
  {
    id: "sync_organic_plan",
    group: "plans",
    script: "tools/chem/sync_organic_plan.mjs",
    args: [],
    env: ["db"],
    expect:
      "site_content: subject_plan:organic_chemistry выровнен по активному расписанию (10 лекций / 18 практик) " +
      "+ public/content/chem/plan-organic-2025-2026.json; нужны существующий план и расписание (иначе код 1)",
  },
  {
    id: "upload_lectures_chemistry",
    group: "lectures",
    script: "tools/chemistry/upload_lectures.mjs",
    args: [],
    env: ["storage"],
    expect:
      "site_content:lectures + histology_lectures: md-лекции public/content/lectures/chemistry/*.md " +
      "(subject_slug=organic_chemistry)",
  },
  {
    id: "upload_lectures_histology",
    group: "lectures",
    script: "tools/histology/upload_lectures.mjs",
    args: [],
    env: ["storage"],
    expect:
      "site_content:lectures + histology_lectures: md-лекции public/content/lectures/histology/*.md " +
      "(subject_slug=histology)",
  },
  {
    id: "upload_lectures_physiology",
    group: "lectures",
    script: "tools/physiology/upload_lectures.mjs",
    args: [],
    env: ["storage"],
    expect:
      "site_content:lectures + histology_lectures: md-лекции public/content/lectures/physiology/*.md " +
      "(subject_slug=physiology)",
  },
  {
    id: "seed_preparation_guides",
    group: "preparations",
    script: "tools/trainers/seed_preparation_guides.mjs",
    args: [],
    env: ["db"],
    expect:
      "preparation_guides + preparation_structures из public/content/histology/preparation-guides-part2.json " +
      "и preparation-structures-new.json",
  },
  {
    id: "import_knowledge_db",
    group: "knowledge",
    script: "tools/knowledge/import_knowledge_db.mjs",
    args: [],
    env: ["db"],
    expect:
      "knowledge_shards: манифест и все шарды из subjects[*].shards[] public/content/knowledge/manifest.json",
  },
  {
    id: "mirror_static_content",
    group: "media",
    script: "tools/content/mirror_static_content.mjs",
    args: [],
    // DB_URL нужен только при --legacy-site-content (оркестратор флаг не передаёт) — по умолчанию бакет.
    env: ["storage"],
    expect:
      "бакет content-mirror (public): копия public/content/** по ключам content/… + манифест; " +
      "site_content не пишется (MIGRATE-6/B′)",
  },
  {
    id: "sync_lecture_media",
    group: "media",
    script: "tools/media/sync_to_supabase_storage.mjs",
    args: [],
    env: ["storage"],
    expect:
      "бакет lecture-media (public): зеркало public/library/lectures/** + media-manifest.json",
  },
  {
    id: "upload_library",
    group: "library",
    script: "tools/histology/upload_library.mjs",
    args: [],
    env: ["db", "storage"],
    expect:
      "бакет histology (public) + materials (subject=histology): атласы/учебники/видеолекции; " +
      "dry-run не предусмотрен, отсутствующие локальные файлы пропускаются",
  },
];

const ENV_LABELS = [
  { name: "DB_URL", hint: "строка подключения Postgres (Session pooler / direct), без кавычек" },
  { name: "SUPABASE_URL", hint: "https://<project>.supabase.co" },
  { name: "SUPABASE_SERVICE_KEY", hint: "service_role ключ (или SUPABASE_SECRET_KEY)" },
  { name: "NEXT_PUBLIC_SUPABASE_URL", hint: "для upload_library (fallback) и рантайма" },
  { name: "NEXT_PUBLIC_SUPABASE_ANON_KEY", hint: "для рантайма" },
];

function parseEnvFile(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const m = /^(?:export\s+)?([A-Za-z_][A-Za-z_0-9]*)\s*=\s*(.*)$/.exec(trimmed);
    if (!m) continue;
    let value = m[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    out[m[1]] = value;
  }
  return out;
}

const FILE_ENV = parseEnvFile(path.join(REPO, ".env.local"));
/** Окружение для дочерних процессов: .env.local, поверх — process.env (shell главнее). */
const CHILD_ENV = { ...FILE_ENV, ...process.env };
/** Для проверок наличия: значение либо из process.env, либо из .env.local. */
const available = (name) => Boolean(process.env[name] ?? FILE_ENV[name]);

function redactionValues() {
  const values = new Set();
  for (const [key, value] of Object.entries(CHILD_ENV)) {
    if (!value || typeof value !== "string") continue;
    if (/(SECRET|TOKEN|PASSWORD|PASSWD|SERVICE_KEY|SECRET_KEY|ANON_KEY|DB_URL|DATABASE_URL)/i.test(key)) {
      if (value.length >= 6) values.add(value);
    }
  }
  for (const dbKey of ["DB_URL", "DATABASE_URL", "SUPABASE_DB_URL"]) {
    const raw = CHILD_ENV[dbKey];
    if (!raw) continue;
    try {
      const pass = decodeURIComponent(new URL(raw).password || "");
      if (pass && pass.length >= 4) values.add(pass);
    } catch {
      /* не URL — игнорируем */
    }
  }
  return [...values].sort((a, b) => b.length - a.length);
}

const SECRETS = redactionValues();

function scrub(text) {
  let out = String(text ?? "");
  for (const secret of SECRETS) {
    if (!secret) continue;
    out = out.split(secret).join("***");
  }
  return out;
}

function commandFor(step, apply) {
  const args = [...step.args];
  if (apply) args.push("--apply");
  return ["node", step.script, ...args].join(" ");
}

function stepMatches(step, tokens) {
  if (!tokens.length) return true;
  const id = step.id.toLowerCase();
  const group = step.group.toLowerCase();
  return tokens.some((t) => t === id || t === group || id.includes(t) || group.includes(t));
}

function missingEnvFor(step) {
  const missing = [];
  const needs = new Set(step.env);
  if (needs.has("db") && !available("DB_URL")) missing.push("DB_URL");
  if (needs.has("storage")) {
    if (!available("SUPABASE_URL")) missing.push("SUPABASE_URL");
    if (!available("SUPABASE_SERVICE_KEY") && !available("SUPABASE_SECRET_KEY")) {
      missing.push("SUPABASE_SERVICE_KEY (или SUPABASE_SECRET_KEY)");
    }
  }
  return missing;
}

function printHelp() {
  console.log(`Использование: node tools/seed/run.mjs [--dry | --apply] [--only=<id|группа|подстрока>] [--help]

  --dry     (по умолчанию) показать шаги: команда и ожидаемый результат; ничего не запускать
  --apply   выполнить выбранные шаги по порядку, останавливаясь на первой ошибке
  --only=…  только подходящие шаги: id, группа или подстрока; можно через запятую или повторять

Шаги (id):
${STEPS.map((s, i) => `  ${String(i + 1).padStart(2)}. ${s.id} [группа: ${s.group}]`).join("\n")}

Группы: ${[...new Set(STEPS.map((s) => s.group))].join(", ")}`);
}

if (HELP) {
  printHelp();
  process.exit(0);
}

if (APPLY && DRY_FLAG) {
  console.error("Нельзя одновременно --dry и --apply: выбери один режим.");
  process.exit(1);
}

const selected = STEPS.filter((step) => stepMatches(step, ONLY));
if (!selected.length) {
  console.error(`--only=${ONLY.join(",")}: подходящих шагов нет.`);
  console.error("Доступные id: " + STEPS.map((s) => s.id).join(", "));
  console.error("Группы: " + [...new Set(STEPS.map((s) => s.group))].join(", "));
  process.exit(1);
}

const missingScripts = selected.filter((s) => !fs.existsSync(path.join(REPO, s.script)));

if (!APPLY) {
  console.log("npm run seed — наполнение своей БД из public/content/** (MIGRATE-14)");
  console.log(
    `Режим: dry-run${DRY_FLAG ? " (--dry)" : " (по умолчанию)"} — шаги не выполняются, записи нет.`,
  );
  console.log(`Шагов: ${selected.length}${ONLY.length ? ` (фильтр: ${ONLY.join(", ")})` : ""}\n`);
  selected.forEach((step, index) => {
    console.log(`${String(index + 1).padStart(2)}. ${step.id} [${step.group}] · env: ${step.env.join("+")}`);
    console.log(`    команда:   ${commandFor(step, true)}`);
    console.log(`    ожидается: ${step.expect}`);
    const missing = missingEnvFor(step);
    if (missing.length) console.log(`    ! в окружении нет: ${missing.join(", ")}`);
  });
  if (missingScripts.length) {
    console.log("\n!! нет файлов скриптов: " + missingScripts.map((s) => s.script).join(", "));
  }
  console.log("\nОкружение (.env.local / process.env; только имена, без значений):");
  for (const { name, hint } of ENV_LABELS) {
    const present = available(name);
    console.log(`  ${name.padEnd(30)} ${present ? "есть" : "НЕТ "}  — ${hint}`);
  }
  if (!Object.keys(FILE_ENV).length) {
    console.log("  (.env.local не найден или пуст — переменные можно задать в окружении)");
  }
  console.log("\nЗапуск: node tools/seed/run.mjs --apply");
  console.log("  Частично: node tools/seed/run.mjs --apply --only=<id|группа>");
  console.log("  Группы: " + [...new Set(STEPS.map((s) => s.group))].join(", "));
  console.log("  Подробности и ограничения: docs/SEED-FORK.md");
  process.exit(0);
}

/* ------------------------------- --apply ------------------------------- */

if (missingScripts.length) {
  console.error("Нет файлов скриптов: " + missingScripts.map((s) => s.script).join(", "));
  process.exit(1);
}

const envProblems = [];
for (const step of selected) {
  const missing = missingEnvFor(step);
  if (missing.length) envProblems.push(`${step.id}: ${missing.join(", ")}`);
}
if (envProblems.length) {
  console.error("Не хватает переменных окружения (.env.local или shell) — ничего не запущено:");
  for (const line of envProblems) console.error("  - " + line);
  console.error("См. docs/SEED-FORK.md, раздел «Окружение».");
  process.exit(1);
}

console.log(`npm run seed --apply: шагов ${selected.length}${ONLY.length ? ` (фильтр: ${ONLY.join(", ")})` : ""}`);
let done = 0;
for (let index = 0; index < selected.length; index += 1) {
  const step = selected[index];
  const argv = [path.join(REPO, step.script), ...step.args, "--apply"];
  console.log(`\n== [${index + 1}/${selected.length}] ${step.id} — ${commandFor(step, true)}`);
  const res = spawnSync(process.execPath, argv, {
    cwd: REPO,
    env: CHILD_ENV,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  if (res.error) {
    console.error(`✗ ${step.id}: не удалось запустить — ${scrub(res.error.message)}`);
    process.exit(1);
  }
  if (res.stdout) process.stdout.write(scrub(res.stdout));
  if (res.stderr) process.stderr.write(scrub(res.stderr));
  if (res.status !== 0) {
    console.error(
      `\n✗ Шаг ${step.id} завершился с кодом ${res.status ?? "null"}; следующие шаги не запускались.`,
    );
    process.exit(res.status && res.status > 0 ? res.status : 1);
  }
  done += 1;
  console.log(`✓ ${step.id}`);
}

console.log(`\nГотово: выполнено шагов ${done} из ${selected.length}.`);
console.log("Проверка: node tools/content/inventory_content.mjs --live");
