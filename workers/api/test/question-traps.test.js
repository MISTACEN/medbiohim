/**
 * У-781: «Ловушки» — какие неверные варианты студенты выбирают чаще всего.
 *
 * Проверяется чистая логика `src/lib/question-traps.ts` (порог answered ≥ 5,
 * топ-3, доля от ответивших, несопоставленный ответ) и правила маршрута
 * `src/routes/question-traps.ts` (только авторизованные, только агрегаты,
 * монтаж под гейтом модуля).
 *
 * Run: node --test test/question-traps.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

import {
  buildQuestionTraps,
  TRAPS_LIMIT,
  TRAPS_MIN_ANSWERED,
} from "../src/lib/question-traps.ts";

const source = async (path) => readFile(new URL(path, import.meta.url), "utf8");

const OPTIONS = [
  { key: "А", label: "Митохондрия" },
  { key: "Б", label: "Аппарат Гольджи" },
  { key: "В", label: "Лизосома" },
  { key: "Г", label: "Рибосома" },
];

const wrong = (text) => ({ answer_text: text, is_correct: false });
const right = (text) => ({ answer_text: text, is_correct: true });

test("порог: на четырёх ответах ловушек нет, enough=false", () => {
  const rows = [wrong("Лизосома"), wrong("Лизосома"), wrong("Рибосома"), right("Митохондрия")];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(TRAPS_MIN_ANSWERED, 5);
  assert.equal(result.answered, 4);
  assert.equal(result.wrong_total, 3);
  assert.equal(result.enough, false);
  assert.deepEqual(result.traps, []);
});

test("на пяти ответах ловушки считаются, доля — от всех ответивших", () => {
  const rows = [
    wrong("Аппарат Гольджи"),
    wrong("Аппарат Гольджи"),
    wrong("Аппарат Гольджи"),
    wrong("Лизосома"),
    right("Митохондрия"),
  ];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(result.answered, 5);
  assert.equal(result.wrong_total, 4);
  assert.equal(result.enough, true);
  assert.equal(result.traps.length, 2);
  const [first, second] = result.traps;
  assert.equal(first.answer_text, "Аппарат Гольджи");
  assert.equal(first.option_key, "Б");
  assert.equal(first.option_index, 1);
  assert.equal(first.wrong_count, 3);
  assert.equal(first.share, 0.6);
  assert.equal(second.answer_text, "Лизосома");
  assert.equal(second.wrong_count, 1);
  assert.equal(second.share, 0.2);
});

test("топ-3: четвёртая ловушка отрезается, порядок — по числу выбравших", () => {
  const rows = [
    wrong("Рибосома"),
    wrong("Лизосома"),
    wrong("Лизосома"),
    wrong("Аппарат Гольджи"),
    wrong("Аппарат Гольджи"),
    wrong("Аппарат Гольджи"),
  ];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(TRAPS_LIMIT, 3);
  assert.equal(result.traps.length, 3);
  assert.deepEqual(result.traps.map((trap) => trap.wrong_count), [3, 2, 1]);
  assert.deepEqual(result.traps.map((trap) => trap.option_index), [1, 2, 3]);
  assert.equal(result.wrong_total, 6);
});

test("неоценённые ответы и пропуски не считаются ошибками", () => {
  const rows = [
    wrong("Лизосома"),
    wrong("Лизосома"),
    wrong("Лизосома"),
    wrong("Лизосома"),
    wrong("Лизосома"),
    { answer_text: "Рибосома", is_correct: null },
    { answer_text: "", is_correct: false },
    { answer_text: "   ", is_correct: true },
    { answer_text: null, is_correct: false },
  ];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(result.answered, 6, "пустые ответы в «отвечали» не идут");
  assert.equal(result.wrong_total, 5, "is_correct=null — не ошибка");
  assert.equal(result.traps.length, 1);
  assert.equal(result.traps[0].wrong_count, 5);
  assert.equal(result.traps[0].share, 0.833);
});

test("старые попытки с ключом вместо подписи тоже сопоставляются с вариантом", () => {
  const rows = [wrong("в"), wrong("В"), wrong("В"), wrong("В"), right("А")];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(result.traps.length, 1);
  assert.equal(result.traps[0].option_index, 2);
  assert.equal(result.traps[0].answer_text, "Лизосома");
  assert.equal(result.traps[0].wrong_count, 4);
});

test("подпись сравнивается без регистра, ё и знаков: «митохондрия» = «Митохондрия»", () => {
  const rows = [wrong("лизосома."), wrong("Лизосома"), wrong("ЛИЗОСОМА"), wrong("аппарат гольджи"), right("Митохондрия")];
  const result = buildQuestionTraps(rows, OPTIONS);
  const lysosome = result.traps.find((trap) => trap.option_index === 2);
  assert.equal(lysosome?.wrong_count, 3);
  assert.equal(lysosome?.share, 0.6);
});

test("ответ, которого нет среди вариантов, остаётся текстом с option_index=null", () => {
  const rows = [wrong("Митохондрии"), wrong("Митохондрии"), wrong("Митохондрии"), wrong("Митохондрии"), right("Аппарат Гольджи")];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(result.traps.length, 1);
  assert.equal(result.traps[0].option_index, null);
  assert.equal(result.traps[0].option_key, null);
  assert.equal(result.traps[0].answer_text, "Митохондрии");
  assert.equal(result.traps[0].wrong_count, 4);
});

test("мультивыбор приходит JSON-массивом — подписи склеиваются, доля считается", () => {
  const rows = [
    { answer_text: JSON.stringify(["Аппарат Гольджи", "Лизосома"]), is_correct: false },
    { answer_text: JSON.stringify(["Аппарат Гольджи", "Лизосома"]), is_correct: false },
    { answer_text: JSON.stringify(["Аппарат Гольджи"]), is_correct: false },
    wrong("Лизосома"),
    right("Митохондрия"),
  ];
  const result = buildQuestionTraps(rows, OPTIONS);
  assert.equal(result.answered, 5);
  assert.equal(result.traps[0].answer_text, "Аппарат Гольджи + Лизосома");
  assert.equal(result.traps[0].option_index, null);
  assert.equal(result.traps[0].wrong_count, 2);
  const single = result.traps.find((trap) => trap.answer_text === "Аппарат Гольджи");
  assert.equal(single?.option_index, 1);
});

test("вопрос без вариантов: ловушек нет, даже если ошибок много", () => {
  const rows = Array.from({ length: 10 }, () => wrong("свободный ответ"));
  const result = buildQuestionTraps(rows, []);
  assert.equal(result.enough, true);
  assert.equal(result.wrong_total, 10);
  assert.deepEqual(result.traps, []);
});

test("нет ответов вообще — нули и enough=false", () => {
  const result = buildQuestionTraps([], OPTIONS);
  assert.deepEqual(result, { answered: 0, wrong_total: 0, enough: false, traps: [] });
});

test("маршрут: только requireAuth, только агрегаты, монтаж под гейтом предметов", async () => {
  const route = await source("../src/routes/question-traps.ts");
  assert.match(route, /questionTraps\.get\("\/:id\/traps", requireAuth/);
  assert.match(route, /createServiceClient\(c\.env\)/);
  // Из test_answers читаем только ответ и вердикт: ни id студента, ни попытки.
  assert.match(route, /\.select\("answer_text,is_correct"\)/);
  assert.doesNotMatch(route, /select\("[^"]*user_id/);
  assert.doesNotMatch(route, /select\("[^"]*attempt_id/);
  // Страницы PostgREST: читаем с запасом, а не первые 1000 строк.
  assert.match(route, /\.range\(from, from \+ PAGE - 1\)/);
  // Свободный ответ: пустой список ловушек и enough=false.
  assert.match(route, /enough: false,\s*\n\s*traps: \[\],/);

  const index = await source("../src/index.ts");
  assert.match(index, /import questionTraps from "\.\/routes\/question-traps"/);
  assert.match(index, /v1\.route\("\/questions", gatedModule\("subjects", questionTraps\)\)/);
});

test("клиент не пишет путь строкой — только через реестр", async () => {
  const client = await source("../../../src/lib/api/question-traps.ts");
  assert.match(client, /endpoints\.tests\.questionTraps\(questionId\)/);
  assert.doesNotMatch(client, /["'`]\/questions\//);
});

/* ------------------------------------------------------------------ */
/* Маршрут целиком: настоящий Hono, подменены только auth и БД        */
/* ------------------------------------------------------------------ */

const { registerHooks } = await import("node:module");
const { Hono } = await import("hono");

const AUTH_STUB = `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_TRAPS__;
  if (!state.user) {
    return c.json({ ok: false, error: { code: "UNAUTHORIZED", message: "Требуется авторизация" }, requestId: "test" }, 401);
  }
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake-access-token");
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`;

const SUPABASE_STUB = `
export function createServiceClient() { return globalThis.__MBH_TRAPS__.db; }
export function createUserClient() { return globalThis.__MBH_TRAPS__.db; }
export function isConfigured() { return true; }
`;

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier.startsWith(".") && !/\.[cm]?[jt]s$/.test(specifier)) {
      try {
        return nextResolve(`${specifier}.ts`, context);
      } catch {
        /* обычный резолвер попробует сам */
      }
    }
    return nextResolve(specifier, context);
  },
  load(url, context, nextLoad) {
    if (url.endsWith("/middleware/auth.ts")) {
      return { format: "module", shortCircuit: true, source: AUTH_STUB };
    }
    if (url.endsWith("/lib/supabase.ts")) {
      return { format: "module", shortCircuit: true, source: SUPABASE_STUB };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const QUESTION_ID = "33333333-3333-4333-8333-333333333333";
const CHOICE_QUESTION = {
  id: QUESTION_ID,
  type: "mcq",
  options: [
    { label: "Митохондрия", correct: true },
    { label: "Аппарат Гольджи" },
    { label: "Лизосома" },
    { label: "Рибосома" },
  ],
};

/** Фейковая база: вопросы — по id, ответы — списком, счётчики — head-запросами. */
function fakeDb(state) {
  return {
    from(table) {
      const query = {
        head: false,
        wrongOnly: false,
        select(_columns, options) {
          if (options && options.head) query.head = true;
          return query;
        },
        eq(column, value) {
          if (column === "is_correct" && value === false) query.wrongOnly = true;
          return query;
        },
        is() { return query; },
        not() { return query; },
        neq() { return query; },
        order() { return query; },
        range() { return query; },
        maybeSingle() {
          return Promise.resolve({
            data: table === "questions" ? state.question ?? null : null,
            error: null,
          });
        },
        then(resolve, reject) {
          let payload;
          if (table === "questions") payload = { data: state.question ?? null, error: null };
          else if (table === "test_answers" && query.head) {
            payload = { count: query.wrongOnly ? state.wrongCount : state.answeredCount, error: null };
          } else if (table === "test_answers") payload = { data: state.answers || [], error: null };
          else payload = { data: [], error: null };
          return Promise.resolve(payload).then(resolve, reject);
        },
      };
      return query;
    },
  };
}

async function requestTraps(state, id = QUESTION_ID) {
  state.user = { id: "11111111-1111-4111-8111-111111111111", email: "student@example.test" };
  state.db = fakeDb(state);
  globalThis.__MBH_TRAPS__ = state;
  const { default: routes } = await import("../src/routes/question-traps.ts");
  const app = new Hono();
  app.route("/api/v1/questions", routes);
  const response = await app.request(`/api/v1/questions/${id}/traps`);
  return { status: response.status, body: await response.json() };
}

const wrongRow = (text) => ({ answer_text: text, is_correct: false });
const rightRow = (text) => ({ answer_text: text, is_correct: true });

test("маршрут: отдаёт топ неверных вариантов и долю от ответивших", async () => {
  const { status, body } = await requestTraps({
    question: CHOICE_QUESTION,
    answers: [
      wrongRow("Аппарат Гольджи"),
      wrongRow("Аппарат Гольджи"),
      wrongRow("Аппарат Гольджи"),
      wrongRow("Лизосома"),
      rightRow("Митохондрия"),
    ],
  });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.question_id, QUESTION_ID);
  assert.equal(body.data.answered, 5);
  assert.equal(body.data.wrong_total, 4);
  assert.equal(body.data.enough, true);
  assert.equal(body.data.traps.length, 2);
  assert.equal(body.data.traps[0].option_index, 1);
  assert.equal(body.data.traps[0].answer_text, "Аппарат Гольджи");
  assert.equal(body.data.traps[0].share, 0.6);
  // Никаких персональных данных в ответе: только агрегаты.
  assert.doesNotMatch(JSON.stringify(body), /user_id|email|11111111/);
});

test("маршрут: меньше пяти ответивших — enough=false и пустой список", async () => {
  const { status, body } = await requestTraps({
    question: CHOICE_QUESTION,
    answers: [wrongRow("Лизосома"), wrongRow("Лизосома"), rightRow("Митохондрия")],
  });
  assert.equal(status, 200);
  assert.equal(body.data.answered, 3);
  assert.equal(body.data.enough, false);
  assert.deepEqual(body.data.traps, []);
});

test("маршрут: свободный ответ — traps пустой, счётчики честные", async () => {
  const { status, body } = await requestTraps({
    question: { id: QUESTION_ID, type: "open", options: [] },
    answeredCount: 12,
    wrongCount: 7,
  });
  assert.equal(status, 200);
  assert.equal(body.ok, true);
  assert.equal(body.data.answered, 12);
  assert.equal(body.data.wrong_total, 7);
  assert.equal(body.data.enough, false);
  assert.deepEqual(body.data.traps, []);
});

test("маршрут: битый id — 422, несуществующий вопрос — 404", async () => {
  const bad = await requestTraps({ question: CHOICE_QUESTION, answers: [] }, "not-a-uuid");
  assert.equal(bad.status, 422);
  assert.equal(bad.body.ok, false);

  const missing = await requestTraps({ question: null, answers: [] });
  assert.equal(missing.status, 404);
  assert.equal(missing.body.ok, false);
});
