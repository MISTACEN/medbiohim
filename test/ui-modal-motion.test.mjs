/**
 * B-223: `main > *` анимировал fade-up (`transform`) и на backdrop модалки.
 * Transform на прямом ребёнке `<main>` создаёт containing block, поэтому
 * `position: fixed` считается от документа: backdrop растягивался на высоту
 * страницы, а карточка диалога уезжала ниже сгиба.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("fade-up применяется только к контенту в потоке, не к fixed-слоям", async () => {
  const css = await read("../src/app/globals.css");
  assert.doesNotMatch(
    css,
    /main\s*>\s*\*\s*\{[^}]*animation:\s*mbh-fade-up/,
    "правило main > * снова анимирует fixed-слои",
  );
  assert.match(css, /main > \*:not\(\.fixed\):not\(\[data-motion="none"\]\)/);
  assert.match(css, /main > \.fixed,\s*main > \[data-motion="none"\]\s*\{\s*animation:\s*none;/);
});

test("backdrop общего Modal помечен как fixed-слой без анимации", async () => {
  const modal = await read("../src/components/ui/Modal.tsx");
  assert.match(modal, /data-motion="none"/);
  assert.match(modal, /fixed inset-0/);
});

test("анимация не держит transform после завершения", async () => {
  const css = await read("../src/app/globals.css");
  assert.doesNotMatch(css, /animation:\s*mbh-fade-up 320ms var\(--motion-smooth\) both/);
});
