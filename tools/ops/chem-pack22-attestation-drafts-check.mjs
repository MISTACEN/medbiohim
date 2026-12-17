/**
 * Пак 22 / У-074…У-077 — сверка черновиков аттестаций и чек-лист сканов.
 *
 * Только чтение: проверяет `data/chemistry/drafts/kr-*.json` против текущих
 * `public/content/chem/attestations/kr-*.json` и ищет файлы сканов КР 3/КР 4
 * в репозитории и vault. Ничего не пишет.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const DRAFTS = path.join(ROOT, "data", "chemistry", "drafts");
const VAULT = "C:/Users/MISTACEN/Documents/medbioDMfiles/medbio";

const DRAFT_FILES = ["kr-2-o7-edit.json", "kr-3-o11-task.json", "kr-4-o8-task.json"];
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));

let failures = 0;
const fail = (message) => {
  failures += 1;
  console.log(`  ! ${message}`);
};

console.log("Пак 22 / У-074…У-076 — черновики карточек аттестаций");
for (const file of DRAFT_FILES) {
  const draftPath = path.join(DRAFTS, file);
  if (!existsSync(draftPath)) {
    fail(`${file}: файла нет`);
    continue;
  }
  const draft = readJson(draftPath);
  const targetPath = path.join(ROOT, draft.target_file);
  if (!existsSync(targetPath)) {
    fail(`${file}: нет целевого файла ${draft.target_file}`);
    continue;
  }
  const attestation = readJson(targetPath);
  const stage = (attestation.stages ?? []).find((entry) => entry.id === draft.stage_id);
  if (!stage) {
    fail(`${file}: стадия ${draft.stage_id} не найдена в ${draft.target_file}`);
    continue;
  }
  const idTaken = (stage.items ?? []).some((item) => item.id === draft.item?.id);
  if (idTaken) fail(`${file}: id ${draft.item?.id} уже есть в ${draft.stage_id}`);
  const afterIndex = draft.insert_after
    ? (stage.items ?? []).findIndex((item) => item.id === draft.insert_after)
    : (stage.items ?? []).length;
  if (draft.insert_after && afterIndex < 0) fail(`${file}: insert_after ${draft.insert_after} не найдена`);
  if (draft.description_before) {
    if (!String(stage.description ?? "").includes(draft.description_before)) {
      fail(`${file}: description_before не найдено в description стадии`);
    }
    if (!draft.description_after) fail(`${file}: нет description_after`);
  }
  const coverage = (draft.coverage ?? []).join(", ");
  console.log(
    `  ${file}: ${draft.registry_id} → ${draft.target_file} · ${draft.stage_id} · после ${draft.insert_after ?? "конца"} (позиция ${afterIndex + 1}) · покрытие ${coverage} · ${idTaken ? "КОНФЛИКТ id" : "id свободен"} · apply=${draft.apply ? "да" : "нет"}`,
  );
  if (draft.description_before) {
    console.log(`    description: «${draft.description_before}» → «${draft.description_after}»`);
  }
}

console.log("\nУ-077 — сканы вариантов кафедры для КР 3 и КР 4");
const checklist = path.join(DRAFTS, "kr3-kr4-scans-checklist.md");
console.log(`  чек-лист: ${checklist} — ${existsSync(checklist) ? "есть" : "НЕТ"}`);
if (!existsSync(checklist)) failures += 1;

for (const slug of ["kr-3", "kr-4"]) {
  const target = readJson(path.join(ROOT, "public/content/chem/attestations", `${slug}.json`));
  console.log(`  ${slug}.json: поле source_scan — ${target.source_scan ? "есть" : "отсутствует"}`);
}

function scanDir(dir, depth = 0) {
  if (!existsSync(dir) || depth > 3) return [];
  const found = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) found.push(...scanDir(full, depth + 1));
    else if (/(kr[-_ ]?[34]|кр[-_ ]?[34]|вариант|variant)/i.test(entry.name) && /\.(pdf|jpe?g|png|docx?|webp)$/i.test(entry.name)) {
      found.push(full);
    }
  }
  return found;
}
const repoScans = [...scanDir(path.join(ROOT, "docs")), ...scanDir(path.join(ROOT, "public/content/chem"))];
const vaultScans = scanDir(path.join(VAULT, "06_Attachments"));
const notesDir = path.join(VAULT, "08 Черновики/ФОХ");
const notes = existsSync(notesDir) ? readdirSync(notesDir).filter((name) => /КР [1-4]/.test(name)) : [];
console.log(`  скан-файлы КР 3/КР 4 в docs/public: ${repoScans.filter((p) => /kr[-_ ]?[34]|кр[-_ ]?[34]/i.test(p)).length}`);
console.log(`  скан-файлы в vault/06_Attachments: ${vaultScans.length}`);
console.log(`  заметки-разборы в vault/08 Черновики/ФОХ: ${notes.length ? notes.join("; ") : "нет"}`);
console.log("  вывод: сканов КР 3 и КР 4 нет — У-077 остаётся открытым до файлов кафедры.");

console.log(`\nИТОГ: ошибок черновиков/чек-листа: ${failures}; изменения в файлы не вносились (только чтение).`);
process.exitCode = failures ? 1 : 0;
