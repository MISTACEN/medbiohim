import test from "node:test";
import assert from "node:assert/strict";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";

/**
 * Протокол `docs/LECTURE-FORMAT.md` описывает, какие блоки понимает рендер.
 * Документ легко отстаёт от кода: новый фенс появляется в LectureRenderer, а
 * агент, который пишет лекцию, о нём не знает и вставляет сырой JSON.
 * Гейт сверяет список фенсов в рендере, в реальных лекциях и в протоколе.
 */
const ROOT = path.resolve(import.meta.dirname, "..");
const LECTURES = path.join(ROOT, "public/content/lectures");

async function walk(dir) {
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(full)));
    else if (e.name.endsWith(".md")) out.push(full);
  }
  return out;
}

test("протокол перечисляет все фенсы рендера", async () => {
  const renderer = await readFile(path.join(ROOT, "src/components/lectures/LectureRenderer.tsx"), "utf8");
  const kinds = new Set([...renderer.matchAll(/p\.kind === "([a-z]+)"/g)].map((m) => m[1]));
  assert.ok(kinds.size >= 8, `в рендере найдено только ${kinds.size} фенсов`);
  const doc = await readFile(path.join(ROOT, "docs/LECTURE-FORMAT.md"), "utf8");
  const missing = [...kinds].filter((kind) => !doc.includes("`" + kind + "`"));
  assert.deepEqual(missing, [], `в протоколе нет фенсов: ${missing.join(", ")}`);
});

test("протокол покрывает фенсы, которые реально используются в лекциях", async () => {
  const used = new Set();
  for (const file of await walk(LECTURES)) {
    const body = await readFile(file, "utf8");
    for (const m of body.matchAll(/^```([a-z]+)/gm)) used.add(m[1]);
  }
  const doc = await readFile(path.join(ROOT, "docs/LECTURE-FORMAT.md"), "utf8");
  const missing = [...used].filter((kind) => !doc.includes("`" + kind + "`"));
  assert.deepEqual(missing, [], `в лекциях используются неописанные блоки: ${missing.join(", ")}`);
});

test("frontmatter лекций: id без кириллицы и уникален", async () => {
  const seen = new Map();
  for (const file of await walk(LECTURES)) {
    const body = await readFile(file, "utf8");
    const id = /^id:\s*(\S+)/m.exec(body)?.[1];
    if (!id) continue;
    assert.match(id, /^[a-z0-9-]+$/, `${path.relative(ROOT, file)}: id «${id}» должен быть латиницей с дефисами`);
    assert.equal(seen.has(id), false, `id ${id} встречается в ${seen.get(id)} и ${path.relative(ROOT, file)}`);
    seen.set(id, path.relative(ROOT, file));
  }
});
