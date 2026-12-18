/**
 * pack-25: сервисный клиент читает/пишет строки Supabase по `id` в обход RLS,
 * поэтому владение должно быть частью самого запроса, а не только проверкой
 * после чтения. Тесты узкие: фиксируют user_id-скоуп в каждом из 6 мест аудита.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

test("mentor/results: файл читается с проверкой владельца (object_key/uploaded_by)", async () => {
  const source = await read("src/routes/mentor/results.ts");
  assert.match(source, /\.select\("id,status,object_key,uploaded_by"\)/);
  // Чужой файл — как отсутствующий: 200 со stored:false, без 404.
  assert.match(source, /uploaded_by[\s\S]{0,120}===\s*userId/);
  assert.match(source, /objectKey\.startsWith\(`users\/\$\{userId\}\/`\)/);
  assert.match(source, /!owned/);
  assert.ok(source.includes("stored: false"));
});

test("labs/03-session: не-staff читает lab_sessions с user_id-скоупом", async () => {
  const source = await read("src/routes/labs/03-session.ts");
  assert.match(source, /\.from\("lab_sessions"\)/);
  assert.match(source, /\.eq\("id", sessionId\)/);
  assert.match(source, /isStaff\s*\?\s*query\s*:\s*query\.eq\("user_id", user\.id\)/);
  // Прежняя проверка владения «после чтения» больше не нужна: её заменил фильтр.
  assert.ok(!source.includes("Доступ только к собственным сессиям"));
});

test("diagnosticum/session: UPDATE попытки в /hint скоупится user_id", async () => {
  const source = await read("src/routes/diagnosticum/session.ts");
  assert.match(
    source,
    /\.from\("diagnosticum_attempts"\)\s*\.update\(\{ hints: levels, hints_used: levels\.length \}\)\s*\.eq\("id", attempt\.id\)\s*\.eq\("user_id", c\.get\("user"\)\.id\)/,
  );
});

test("diagnosticum/sessions-model: loadOwnedSession фильтрует сессию по user_id", async () => {
  const source = await read("src/routes/diagnosticum/sessions-model.ts");
  const start = source.indexOf("export async function loadOwnedSession");
  assert.ok(start > 0, "loadOwnedSession должен существовать");
  const body = source.slice(start);
  assert.match(
    body,
    /\.from\("diagnosticum_sessions"\)[\s\S]*?\.eq\("id", sessionId\)\s*\.eq\("user_id", userId\)\s*\.maybeSingle\(\)/,
  );
});

test("diagnosticum/sessions: update/delete сессии скоупится user_id", async () => {
  const source = await read("src/routes/diagnosticum/sessions.ts");
  assert.match(
    source,
    /\.from\("diagnosticum_sessions"\)\.delete\(\)\.eq\("id", sessionId\)\.eq\("user_id", user\.id\)/,
  );
  assert.match(
    source,
    /\.from\("diagnosticum_sessions"\)\.update\(\{ attempt_ids: attemptIds \}\)\.eq\("id", sessionId\)\.eq\("user_id", user\.id\)/,
  );
  assert.match(
    source,
    /\.from\("diagnosticum_sessions"\)[\s\S]*?\.update\(\{[\s\S]*?status: "finished"[\s\S]*?\.eq\("id", sessionId\)\s*\.eq\("user_id", c\.get\("user"\)\.id\)/,
  );
});

test("content-changelog: публичный маршрут прикрыт лимитом частоты по IP", async () => {
  const source = await read("src/routes/content-changelog.ts");
  assert.match(source, /import \{ clientIp \} from "\.\/auth\/shared"/);
  assert.match(source, /import \{ rateLimit \} from "\.\.\/lib\/redis"/);
  assert.match(source, /const ip = clientIp\(c\);/);
  assert.match(source, /rateLimit\(c\.env, `changelog:\$\{ip\}`, 60, 60\)/);
  assert.match(source, /fail\("RATE_LIMITED", "Слишком много запросов", 429, rid\)/);
  // Маршрут остаётся публичным по замыслу (У-792).
  assert.ok(!source.includes("requireAuth"));
  const index = await read("src/index.ts");
  assert.match(index, /v1\.route\("\/content-changelog", contentChangelog\)/);
});
