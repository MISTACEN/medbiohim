/**
 * REVIEW54 Low: service/user-клиенты без authFetch — зависший GoTrue-вызов
 * (admin.getUserById / generateLink / signOut) ограничен дедлайном withAuthDeadline.
 * REVIEW53 Info: пустое сообщение в /ai/conversations/:id/messages → 400 (как /ai/chat).
 *
 * Run: node --test test/auth-deadline.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { withAuthDeadline } from "../src/routes/auth/shared.ts";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("withAuthDeadline: успешный промис возвращает значение", async () => {
  assert.equal(await withAuthDeadline(Promise.resolve("ok"), 50), "ok");
});

test("withAuthDeadline: зависший промис обрывается по дедлайну (AUTH_UPSTREAM)", async () => {
  const started = Date.now();
  await assert.rejects(
    () => withAuthDeadline(new Promise(() => {}), 30),
    /AUTH_UPSTREAM/,
  );
  assert.ok(Date.now() - started < 1_000, "обрыв по дедлайну, а не по 45-с таймауту прокси");
});

test("REVIEW54: mint (service) и logout (user) оборачивают GoTrue-вызовы в withAuthDeadline", async () => {
  const shared = await source("../src/routes/auth/shared.ts");
  assert.match(shared, /withAuthDeadline\(service\.auth\.admin\.getUserById\(/);
  assert.match(shared, /withAuthDeadline\(service\.auth\.admin\.generateLink\(/);
  const session = await source("../src/routes/auth/01-session.ts");
  assert.match(session, /withAuthDeadline\(client\.auth\.signOut\(\)\)/);
  // Таймаут именно в fetch (authFetch), а не только гонка промиса: запрос к
  // GoTrue обрывается за 8 с, а не висит до обрыва прокси (~45 с).
  assert.match(session, /createUserClient\(c\.env, verified\.accessToken, \{ authFetch: true \}\)/);
  const supabaseLib = await source("../src/lib/supabase.ts");
  assert.match(supabaseLib, /options: \{ authFetch\?: boolean \} = \{\}/);
  assert.match(supabaseLib, /\.\.\.\(options\.authFetch \? \{ fetch: authFetch \} : \{\}\)/);
  const profile = await source("../src/routes/settings/profile.ts");
  assert.match(profile, /authFetch\(new URL\(`\/auth\/v1\/admin\/users\/\$\{encodeURIComponent\(String\(user\.id\)\)\}\/logout`/, "admin signOut тоже с authFetch-таймаутом");
  const deletion = await source("../src/jobs/account-deletion.ts");
  assert.match(deletion, /withAuthDeadline\(supabase\.auth\.admin\.deleteUser\(userId\)\)/);
  const helper = await source("../src/lib/auth-deadline.ts");
  assert.match(helper, /export function withAuthDeadline/);
});

test("REVIEW53: пустое сообщение в conversations — 400 VALIDATION (единый контракт с /ai/chat)", async () => {
  const text = await source("../src/routes/ai/conversations.ts");
  assert.match(text, /fail\("VALIDATION", "Сообщение не может быть пустым", 400, rid\)/);
  assert.doesNotMatch(text, /fail\("VALIDATION", "Сообщение не может быть пустым", 422, rid\)/);
});
