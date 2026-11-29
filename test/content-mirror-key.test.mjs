import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

import { contentKey } from "../tools/content/mirror_static_content.mjs";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const CONTENT = path.join(REPO, "public", "content");

test("ключ строится от public/content при полном прогоне", () => {
  assert.equal(contentKey("physiology/cns.json", CONTENT), "static_content:physiology/cns");
  assert.equal(contentKey("portals/mc-index.json", CONTENT), "static_content:portals/mc-index");
});

test("ключ не теряет каталог при прогоне с --src на подкаталог", () => {
  // Регрессия: раньше scoped-прогон писал static_content:cns вместо
  // static_content:physiology/cns.
  const manual = path.join(CONTENT, "physiology");
  assert.equal(contentKey("cns.json", manual), "static_content:physiology/cns");
  assert.equal(contentKey("digests/cns.json", manual), "static_content:physiology/digests/cns");
  assert.notEqual(contentKey("cns.json", manual), "static_content:cns");
});

test("путь вне public/content тоже даёт стабильный ключ", () => {
  const library = path.join(REPO, "public", "library");
  assert.equal(contentKey("physiology/cns.json", library), "static_content:library/physiology/cns");
});
