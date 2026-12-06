import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

test("B-262: /submissions маршрут монтируется через authorOnly (без teacherBlock), а не studentOnly", async () => {
  const indexSrc = await readFile(new URL("../src/index.ts", import.meta.url), "utf8");
  assert.match(indexSrc, /v1\.route\("\/submissions", authorOnly\(submissions\)\)/);
  assert.doesNotMatch(indexSrc, /v1\.route\("\/submissions", studentOnly\(submissions\)\)/);
});

test("B-263: /submissions/:id/grade и :id/return требуют capability teacher.submissions.grade и не допускают модератора через STAFF_ROLES", async () => {
  const subSrc = await readFile(new URL("../src/routes/submissions.ts", import.meta.url), "utf8");
  assert.match(subSrc, /hasCapability\(roles, "teacher\.submissions\.grade"\)/);
  assert.doesNotMatch(subSrc, /STAFF_ROLES/);
});
