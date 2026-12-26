import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

test("загрузка: лимит частоты и квота проверяются до записи объекта (P-117)", async () => {
  const quota = await source("../src/lib/upload-quota.ts");
  assert.match(quota, /export async function checkUploadAllowance/);
  assert.match(quota, /rateLimit\(env, `upload:\$\{userId\}`/);
  assert.match(quota, /\.eq\("uploaded_by", userId\)/);
  assert.match(quota, /MAX_ACTIVE_FILES/);
  assert.match(quota, /MAX_TOTAL_BYTES/);

  for (const path of ["../src/routes/files.ts", "../src/routes/storage.ts"]) {
    const route = await source(path);
    assert.match(route, /checkUploadAllowance\(c\.env/, `${path}: проверка подключена`);
    const check = route.indexOf("checkUploadAllowance(c.env");
    const put = route.indexOf("bucket.put(");
    assert.ok(check > 0 && check < put, `${path}: проверка идёт до bucket.put`);
  }
});

test("загрузка: storage_provider остаётся вставленным полем, а не комментарием", async () => {
  const route = await source("../src/routes/files.ts");
  // Однажды две строки комментария склеились литеральными \n, и поле ушло
  // в комментарий: insert падал на CHECK files_storage_provider_check.
  assert.doesNotMatch(route, /\\n {6}storage_provider:/);
  // DATA-002: провайдер — фактический выбранный backend (B2 если настроен, иначе upstash_blob).
  assert.match(route, /\n {6}storage_provider: bucket\.provider === "b2" \? "b2" : "upstash_blob",/);
  assert.doesNotMatch(route, /storage_provider: "b2"/);
});
