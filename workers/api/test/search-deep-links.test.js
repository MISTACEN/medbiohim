import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-813: поиск ведёт на конкретную лекцию и конкретный вопрос, а не на общий список.
 */
test("поиск: лекции и вопросы отдают глубокие ссылки", async () => {
  const lectures = await readFile(path.join(ROOT, "src/routes/search/sources/lectures.ts"), "utf8");
  const questions = await readFile(path.join(ROOT, "src/routes/search/sources/questions.ts"), "utf8");
  assert.match(lectures, /href: `\/lectures\/\$\{encodeURIComponent/);
  assert.doesNotMatch(lectures, /href: "\/lectures"/);
  assert.match(questions, /href: `\/practice\?question=\$\{encodeURIComponent/);
  assert.doesNotMatch(questions, /href: "\/practice"/);
});
