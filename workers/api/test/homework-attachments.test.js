import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("сдача ДЗ файлом: вложение возвращается проверяющему (P-105)", async () => {
  const shared = await source("../src/routes/teacher/_shared.ts");
  assert.match(shared, /SUBMISSION_FIELDS =\s*\n?\s*"[^"]*file_id/);

  const submit = await source("../src/routes/homework/02-submit.ts");
  // Файл принимается только от того, кто его загрузил.
  assert.match(submit, /select\("id,uploaded_by"\)/);
  assert.match(submit, /String\(file\.uploaded_by \|\| ""\) !== user\.id/);
  assert.match(submit, /file_id: fileId/);
});

test("сдача ДЗ файлом: клиент грузит вложение и отправляет file_id (P-105)", async () => {
  const hook = await source("../../../src/components/homework/useHomeworkData.ts");
  assert.match(hook, /uploadFile\(attachment\)/);
  assert.match(hook, /submitHomework\(h\.id, answer\.trim\(\) \|\| undefined, fileId\)/);

  const card = await source("../../../src/components/homework/HomeworkCard.tsx");
  assert.match(card, /hw\.setAttachment\(e\.target\.files\?\.\[0\] \?\? null\)/);
});
