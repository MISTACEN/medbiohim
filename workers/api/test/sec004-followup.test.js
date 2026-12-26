/**
 * wave61-T · SEC-004 follow-up: сверка auth.uid() у 4 user-param RPC +
 * service-only для 2 data-RPC + fail-closed вызовы без `?? supabase`.
 *
 * Проверяется:
 *  - SQL-миграции: 4 user-param функции получили auth.uid()-сверку (42501)
 *    с сохранением тела/security definer/search_path; 2 data-RPC —
 *    revoke authenticated, grant service_role; guard-блоки и идемпотентность;
 *  - me-next-step: service-клиент null → 503 DB_UNAVAILABLE, user-клиент не
 *    вызывается (fail-closed);
 *  - lib/question-progress: RPC questions_topic_progress только через
 *    createServiceClient; service null → null;
 *  - lib/cases: medbiohim_cases_for_questions с null-клиентом → пустая карта;
 *  - исходники: нет fallback `?? supabase` в me-next-step/subjects и вызовов
 *    data-RPC через readDb.
 *
 * Run: cd workers/api && node --test test/sec004-followup.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { registerHooks } from "node:module";
import { Hono } from "hono";

const source = (path) => readFile(new URL(path, import.meta.url), "utf8");

const MIG_USER = "../../../database/migrations/20261226130000_sec004_user_param_auth_uid.sql";
const MIG_DATA = "../../../database/migrations/20261226130100_sec004_data_rpc_service_only.sql";

const USER_ID = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const SUBJECT_ID = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_SEC004__;
  c.set("user", state.user);
  c.set("supabase", state.userDb);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function optionalAuth(c, next) { await requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_SEC004__.serviceDb ?? null; }
export function createUserClient() { return globalThis.__MBH_SEC004__.userDb ?? null; }
export function createAnonClient() { return null; }
export async function verifyBearerUser() { return null; }
export function isConfigured() { return true; }
export const authFetch = (input, init) => fetch(input, init);
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* fall through */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) return { format: "module", source: AUTH_STUB, shortCircuit: true };
    if (url.endsWith("/lib/supabase.ts")) return { format: "module", source: SUPABASE_STUB, shortCircuit: true };
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

function stateFor({ serviceDb = null, userDb = null } = {}) {
  const state = {
    user: { id: USER_ID, email: "student@example.test" },
    serviceDb,
    userDb: userDb || {
      from() { throw new Error("user-клиент не должен читать таблицы в fail-closed пути"); },
      rpc() { throw new Error("user-клиент не должен вызывать RPC"); },
    },
    serviceRpc: [],
  };
  globalThis.__MBH_SEC004__ = state;
  return state;
}

function serviceDbWithRpc() {
  const state = globalThis.__MBH_SEC004__;
  return {
    from() { return {}; },
    rpc(name, args) {
      state.serviceRpc.push({ name, args });
      if (name === "questions_topic_progress") {
        return Promise.resolve({ data: [{ topic_id: "t1", solved: 3 }], error: null });
      }
      return Promise.resolve({ data: [], error: null });
    },
  };
}

// ---------------------------------------------------------------- SQL migration

const userParamFuncs = [
  { name: "me_streak", sig: "me_streak(p_user uuid)", param: "p_user", body: ["user_question_states", "Asia/Vladivostok"] },
  { name: "me_today", sig: "me_today(p_user uuid)", param: "p_user", body: ["xp_events", "answered_today"] },
  { name: "medbiohim_subject_outline", sig: "medbiohim_subject_outline(p_subject_id uuid, p_user_id uuid)", param: "p_user_id", body: ["solved_training", "solved_states", "solved_tests"] },
  { name: "questions_topic_progress", sig: "questions_topic_progress(p_subject uuid, p_user uuid)", param: "p_user", body: ["user_question_states", "group by q.topic_id"] },
];

test("SQL: 4 user-param RPC получили auth.uid() сверку без потери тела и security definer", async () => {
  const sql = await source(MIG_USER);
  assert.match(sql, /^\s*begin;\s*$/m);
  assert.match(sql, /^\s*commit;\s*$/m);
  for (const fn of userParamFuncs) {
    const start = sql.indexOf(`create or replace function public.${fn.name}(`);
    assert.ok(start >= 0, `нет create or replace function public.${fn.name}`);
    const next = sql.indexOf("create or replace function public.", start + 10);
    const block = sql.slice(start, next > start ? next : undefined);
    assert.match(block, /language plpgsql/);
    assert.match(block, /stable/);
    assert.match(block, /security definer/);
    assert.match(block, /set search_path = public/);
    assert.match(
      block,
      new RegExp(`auth\\.uid\\(\\) is not null and auth\\.uid\\(\\) is distinct from ${fn.param}`),
      `${fn.name}: нет сверки auth.uid() с ${fn.param}`,
    );
    assert.match(block, /raise exception 'FORBIDDEN' using errcode = '42501'/);
    assert.match(block, /return query/);
    for (const piece of fn.body) assert.ok(block.includes(piece), `${fn.name}: потеряно тело (${piece})`);
  }
  // Гранты не менялись: authenticated/service_role сохраняют EXECUTE.
  assert.doesNotMatch(sql, /revoke\s+execute\s+on\s+function/i);
  assert.match(sql, /has_function_privilege\('authenticated'/);
  assert.match(sql, /has_function_privilege\('service_role'/);
  assert.match(sql, /position\('auth\.uid\(\)' in/);
  assert.match(sql, /to_regprocedure\(/);
});

test("SQL: data-RPC service-only — revoke authenticated, grant service_role, guard", async () => {
  const sql = await source(MIG_DATA);
  assert.match(sql, /^\s*begin;\s*$/m);
  assert.match(sql, /^\s*commit;\s*$/m);
  for (const sig of [
    "medbiohim_cases_for_questions\\(uuid\\[\\]\\)",
    "questions_topic_closed_counts\\(uuid\\)",
  ]) {
    assert.match(
      sql,
      new RegExp(`revoke\\s+execute\\s+on\\s+function\\s+public\\.${sig}\\s+from\\s+public,\\s*anon,\\s*authenticated;`, "i"),
    );
    assert.match(
      sql,
      new RegExp(`grant\\s+execute\\s+on\\s+function\\s+public\\.${sig}\\s+to\\s+service_role;`, "i"),
    );
  }
  assert.match(sql, /has_function_privilege\('authenticated'/);
  assert.match(sql, /has_function_privilege\('service_role'/);
  assert.match(sql, /to_regprocedure\(/);
});

// ------------------------------------------------------------- me-next-step

test("me-next-step: service null → 503 DB_UNAVAILABLE без fallback на user-клиент", async () => {
  stateFor({ serviceDb: null });
  const { default: nextStep } = await import("../src/routes/me-next-step.ts");
  const app = new Hono();
  app.route("/", nextStep);
  const res = await app.request("/next-step", { method: "GET", headers: { authorization: "Bearer t" } }, {});
  const body = await res.json();
  assert.equal(res.status, 503);
  assert.equal(body.ok, false);
  assert.equal(body.error.code, "DB_UNAVAILABLE");
});

// --------------------------------------------------- lib/question-progress

test("question-progress: RPC идёт через service-клиент, service null → null (fail-closed)", async () => {
  const { topicProgressBySubject } = await import("../src/lib/question-progress.ts");
  const state = stateFor({ serviceDb: null });
  assert.equal(await topicProgressBySubject({}, SUBJECT_ID, USER_ID), null);
  assert.equal(state.serviceRpc.length, 0);

  state.serviceDb = serviceDbWithRpc();
  const map = await topicProgressBySubject({}, SUBJECT_ID, USER_ID);
  assert.deepEqual([...map.entries()], [["t1", 3]]);
  assert.equal(state.serviceRpc.length, 1);
  assert.deepEqual(state.serviceRpc[0], {
    name: "questions_topic_progress",
    args: { p_subject: SUBJECT_ID, p_user: USER_ID },
  });
});

// ------------------------------------------------------------- lib/cases

test("cases: RPC без сервисного клиента → пустая карта (fail-closed)", async () => {
  const { loadCasesForQuestions } = await import("../src/lib/cases.ts");
  const map = await loadCasesForQuestions(null, ["11111111-1111-4111-8111-111111111111"]);
  assert.equal(map.size, 0);
});

// ------------------------------------------------------------- исходники

test("исходники: нет fallback `?? supabase` у service-only RPC и вызовов через readDb", async () => {
  const [nextStep, subjects, progress, practice, cases] = await Promise.all([
    source("../src/routes/me-next-step.ts"),
    source("../src/routes/subjects.ts"),
    source("../src/lib/question-progress.ts"),
    source("../src/routes/questions-practice.ts"),
    source("../src/lib/cases.ts"),
  ]);
  assert.doesNotMatch(nextStep, /createServiceClient\(c\.env\)\s*\?\?/);
  assert.match(nextStep, /if \(!db\)[\s\S]{0,200}DB_UNAVAILABLE/);
  assert.doesNotMatch(subjects, /createServiceClient\(c\.env\)\s*\?\?/);
  assert.match(subjects, /createServiceClient\(c\.env\)/);
  assert.doesNotMatch(progress, /\?\?\s*supabase|createUserClient/);
  assert.match(progress, /createServiceClient\(env\)/);
  assert.doesNotMatch(practice, /loadCasesForQuestions\(readDb/);
  assert.match(practice, /loadCasesForQuestions\(createServiceClient\(c\.env\)/);
  assert.match(cases, /if \(!ids\.length \|\| !db\) return map;/);
});
