/**
 * B-223: `main > *` анимировал fade-up, transform на прямом ребёнке `<main>`
 * делал `position: fixed` относительным документу — затемнение модалки
 * растягивалось на высоту страницы (2241 px вместо 800 px viewport), а
 * карточка уезжала ниже сгиба. Здесь закреплено, что анимация не трогает
 * fixed-слои и сам затемнение помечено `data-motion="none"`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const css = await readFile(new URL("../src/app/globals.css", import.meta.url), "utf8");
const modal = await readFile(new URL("../src/components/ui/Modal.tsx", import.meta.url), "utf8");

test("fade-up не применяется к fixed-слоям и помеченным data-motion=none", () => {
  assert.match(css, /main > \*:not\(\.fixed\):not\(\[data-motion="none"\]\)/);
  assert.doesNotMatch(css, /^main > \* \{/m);
});

test("затемнение Modal исключено из анимации", () => {
  assert.match(modal, /data-motion="none"/);
  assert.match(modal, /fixed inset-0/);
});
