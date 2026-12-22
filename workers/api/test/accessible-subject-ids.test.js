/**
 * OS-CAT-05-GATE: гейт доступности предметов по специальности (tests/shared.ts).
 *
 * После заполнения public.subjects.specialty_slug пользователь без активного
 * членства в группе (специальность неизвестна — сотрудник, студент без группы)
 * не должен терять доступ ко всем тестам: ограничение применяется только когда
 * у пользователя есть хотя бы одна активная группа со specialty_slug.
 *
 * Run: cd workers/api && node --test test/accessible-subject-ids.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(here, "..", "src", "routes", "tests", "shared.ts");
const src = readFileSync(SRC, "utf8");

test("accessibleSubjectIds: restricted только при наличии активной специальности", () => {
  assert.match(src, /const hasSpecialty = specialties\.size > 0;/);
  assert.match(src, /return !specialty \|\| !hasSpecialty \|\| specialties\.has\(specialty\);/);
  assert.ok(!/return !specialty \|\| specialties\.has\(specialty\);/.test(src), "старая ветка без hasSpecialty удалена");
});

test("accessibleSubjectIds: специализация берётся только из активной группы", () => {
  assert.match(src, /\.from\("group_memberships"\)/);
  assert.match(src, /\.eq\("user_id", userId\)/);
  assert.match(src, /\.eq\("is_active", true\)/);
  assert.match(src, /group\?\.is_active === true && specialty/);
});

test("accessibleSubjectIds: пустой список id — пустой Set без запросов", () => {
  assert.match(src, /if \(!ids\.length\) return new Set\(\);/);
});
