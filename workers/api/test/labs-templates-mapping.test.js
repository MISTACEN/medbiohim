// У-040b: лаб-шаблоны химии не видны — маппинг slug → subject_area.
// Проверяем реальную функцию resolveLabSubjectArea из 01-templates.ts (типы
// снимает node:module.stripTypeScriptTypes, импорты отбрасываем — они не нужны
// для чистой функции) и сверяем счётчики на сид-файле data/labs/lab-templates.json.
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { stripTypeScriptTypes } from "node:module";

const ROUTE_URL = new URL("../src/routes/labs/01-templates.ts", import.meta.url);
const SEED_URL = new URL("../../../data/labs/lab-templates.json", import.meta.url);

const CHEMISTRY_SLUGS = [
  "chemistry",
  "organic_chemistry",
  "inorganic_chemistry",
  "chemistry_organic_physical",
];

async function loadRouteModule() {
  const source = await readFile(ROUTE_URL, "utf8");
  const stripped = stripTypeScriptTypes(source, { mode: "strip" })
    .replace(/^import[^\n]*\n/gm, "");
  const url = "data:text/javascript;base64," + Buffer.from(stripped, "utf8").toString("base64");
  return import(url);
}

async function loadSeed() {
  const raw = JSON.parse(await readFile(SEED_URL, "utf8"));
  return Array.isArray(raw) ? raw : raw.items || [];
}

test("resolveLabSubjectArea: слаги химии ведут в biochemistry, остальные — как есть", async () => {
  const { resolveLabSubjectArea } = await loadRouteModule();
  assert.equal(typeof resolveLabSubjectArea, "function");

  for (const slug of CHEMISTRY_SLUGS) {
    assert.equal(resolveLabSubjectArea(slug), "biochemistry", `slug ${slug}`);
  }
  // регистр и пробелы не ломают маппинг
  assert.equal(resolveLabSubjectArea(" Chemistry "), "biochemistry");
  assert.equal(resolveLabSubjectArea("ORGANIC_CHEMISTRY"), "biochemistry");

  for (const slug of ["physiology", "histology", "anatomy", "pharmacology", "biochemistry"]) {
    assert.equal(resolveLabSubjectArea(slug), slug, `slug ${slug} передаётся как есть`);
  }

  assert.equal(resolveLabSubjectArea(""), undefined);
  assert.equal(resolveLabSubjectArea("   "), undefined);
  assert.equal(resolveLabSubjectArea(undefined), undefined);
  assert.equal(resolveLabSubjectArea(null), undefined);
});

test("маршрут /labs/templates нормализует subject до фильтра по subject_area", async () => {
  const source = await readFile(ROUTE_URL, "utf8");
  assert.match(source, /const subject = resolveLabSubjectArea\(c\.req\.query\("subject"\)\);/);
  assert.match(source, /if \(subject\) query = query\.eq\("subject_area", subject\);/);
});

test("счётчики шаблонов: chemistry → 4, physiology → 5, histology → 4", async () => {
  const { resolveLabSubjectArea } = await loadRouteModule();
  const templates = await loadSeed();
  const countFor = (slug) => {
    const area = resolveLabSubjectArea(slug);
    return templates.filter((t) => t.is_published !== false && t.subject_area === area).length;
  };

  assert.equal(countFor("chemistry"), 4);
  for (const slug of CHEMISTRY_SLUGS) {
    assert.equal(countFor(slug), 4, `слаг ${slug} видит 4 шаблона химии`);
  }
  assert.equal(countFor("physiology"), 5);
  assert.equal(countFor("histology"), 4);

  // Химические шаблоны в сиде действительно помечены biochemistry и имеют slug chem-*.
  const chemTemplates = templates.filter((t) => resolveLabSubjectArea("chemistry") === t.subject_area);
  assert.equal(chemTemplates.length, 4);
  assert.ok(chemTemplates.every((t) => t.subject_area === "biochemistry"));
  assert.ok(chemTemplates.every((t) => String(t.slug).startsWith("chem-")));
});
