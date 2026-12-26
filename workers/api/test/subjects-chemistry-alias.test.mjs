/**
 * QA54-SUBJ-CHEMISTRY-404: /subjects/chemistry и /api/v1/subjects/chemistry
 * отдавали 404 — старый короткий slug не был алиасом актуального предмета.
 *
 * Run: cd workers/api && node --test test/subjects-chemistry-alias.test.mjs
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { canonicalSubjectSlug, resolveSubjectSlug } from "../../../src/lib/subjectSlug.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const subjectsSource = readFileSync(path.join(here, "..", "src", "routes", "subjects.ts"), "utf8");
// Слаги и алиасы вынесены в subjects-slug.ts (архитектурный лимит 400 строк).
const slugSource = readFileSync(path.join(here, "..", "src", "routes", "subjects-slug.ts"), "utf8");

test("API: slug chemistry ведёт к chemistry_organic_physical", () => {
  assert.match(slugSource, /SLUG_ALIASES[^}]*chemistry:\s*"chemistry_organic_physical"/);
  // Резолв GET /subjects/:id использует slugVariants(id), а не голый slug.
  assert.match(subjectsSource, /\.in\("slug", slugVariants\(id\)\)/);
});

test("клиент: canonicalSubjectSlug и resolveSubjectSlug канонизируют chemistry", () => {
  assert.equal(canonicalSubjectSlug("chemistry"), "organic_chemistry");
  assert.equal(resolveSubjectSlug("chemistry"), "organic_chemistry");
  assert.equal(canonicalSubjectSlug("chemistry_organic_physical"), "organic_chemistry");
});
