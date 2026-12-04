import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const dir = join(root, "docs", "physiology-explanations");

test("все ссылки figures/* в разборах физиологии ведут на существующие файлы", () => {
  const md = readdirSync(dir).filter((f) => f.endsWith(".md"));
  const missing = [];
  for (const file of md) {
    const text = readFileSync(join(dir, file), "utf8");
    for (const m of text.matchAll(/!\[[^\]]*\]\(figures\/([^)\s]+)\)/g)) {
      if (!existsSync(join(dir, "figures", m[1]))) missing.push(`${file}: ${m[1]}`);
    }
  }
  assert.deepEqual(missing, [], `битые ссылки на рисунки:\n${missing.join("\n")}`);
});

test("в figures/ нет картинок нулевого размера", () => {
  const figs = join(dir, "figures");
  const empty = readdirSync(figs).filter((f) => readFileSync(join(figs, f)).length < 1000);
  assert.deepEqual(empty, []);
});
