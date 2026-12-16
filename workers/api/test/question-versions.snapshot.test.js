import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const WORKER_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const REPO_ROOT = path.resolve(WORKER_ROOT, "..", "..");
const read = (relative, root = REPO_ROOT) => readFile(path.join(root, relative), "utf8");

/**
 * У-804: версии и rollback учебных вопросов.
 *
 * Проверяем связку, а не поведение (поведение чистых функций — в
 * vitest/question-versions.spec.ts): маршрут истории версий, снимок с
 * критериями, откат критериев в журнале и снимок критериев в попытке.
 */
test("маршрут истории версий вопроса отдаёт снимки content_versions и diff", async () => {
  const source = await read("workers/api/src/routes/admin/questions.ts");
  assert.match(source, /admin\.get\("\/questions\/:id\/versions", requireAuth/);
  assert.match(source, /if \(!await gate\(c, STRICT_ADMINS\)\) return;/);
  assert.match(source, /\.eq\("table_name", "questions"\)\.eq\("row_key->>id", id\)/);
  assert.match(source, /changes: diffQuestion\(snapshot, currentSnapshot\)/);
  assert.match(source, /published: snapshot\.is_published === true/);
  // снимок версии пишется каноническим (формулировка, варианты, эталон, критерии)
  assert.match(source, /data: snapshotQuestion\(current\)/);
});

test("откат версии вопроса возвращает критерии проверки", async () => {
  const shared = await read("workers/api/src/routes/admin-parity/shared.ts");
  assert.match(shared, /questions: \[\.\.\.QUESTION_VERSION_FIELDS\]/);
  assert.match(shared, /import \{ QUESTION_VERSION_FIELDS \} from "\.\.\/\.\.\/lib\/question-versions"/);

  const audit = await read("workers/api/src/routes/admin-parity/audit.ts");
  assert.match(audit, /table === "questions"[\s\S]{0,80}rollbackQuestionPatch\(version\.data\)/);

  const lib = await read("workers/api/src/lib/question-versions.ts");
  assert.match(lib, /src\/shared\/questions\/question-versions\.ts/);
  assert.match(lib, /rollbackQuestionPatch/);
});

test("снимок попытки хранит критерии вопроса (миграция стартует с полной копии функции)", async () => {
  const migration = await read("database/migrations/20261216070000_question_snapshot_criteria.sql");
  assert.match(migration, /CREATE OR REPLACE FUNCTION public\.medbiohim_start_test_attempt\(/);
  assert.match(migration, /'answer_pattern', q\.answer_pattern,/);
  assert.match(migration, /'solution_steps', q\.solution_steps,/);
  assert.match(migration, /'difficulty', q\.difficulty/);
  const body = migration.slice(migration.indexOf("AS $function$"));
  assert.match(body, /\$function\$;\s*$/, "функция должна быть закрыта");
});

test("клиент истории версий ходит через реестр endpoints, без сырых путей", async () => {
  const endpoints = await read("src/lib/endpoints.ts");
  assert.match(endpoints, /questionVersions: \(id: string\): string => `\/admin\/questions\/\$\{enc\(id\)\}\/versions`/);

  const client = await read("src/lib/api/question-versions.ts");
  assert.match(client, /endpoints\.admin\.questionVersions\(questionId\)/);
  assert.match(client, /endpoints\.admin\.dbAuditRollback\(versionId\)/);
  assert.doesNotMatch(client, /["'`]\/admin\//);
});
