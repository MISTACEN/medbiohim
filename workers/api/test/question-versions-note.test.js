import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/**
 * У-791: diff версий вопроса — «что изменили и почему». Причина правки
 * (change_note) пишется в content_versions.note; журнал фильтруется по id
 * объекта (row_key->>id), отдаёт note в списке и в разборе версии.
 */
test("журнал версий: причина правки и фильтр по объекту", async () => {
  const adminQuestions = await readFile(path.join(ROOT, "src/routes/admin/questions.ts"), "utf8");
  const audit = await readFile(path.join(ROOT, "src/routes/admin-parity/audit.ts"), "utf8");
  assert.match(adminQuestions, /input\.change_note/);
  assert.match(adminQuestions, /\.\.\.\(changeNote \? \{ note: changeNote \} : \{\}\)/);
  assert.match(audit, /const rowId = String\(c\.req\.query\("row_id"\)/);
  assert.match(audit, /query = query\.eq\("row_key->>id", rowId\)/);
  assert.match(audit, /actor_user_id,created_at,note", \{ count: "exact" \}/);
  assert.match(audit, /note: \(version as any\)\.note \|\| null/);
  assert.match(audit, /UUID\.test\(rowId\)/);
});
