/**
 * Дневная сводка: серия, цель и XP.
 *
 * Проверяются ровно те правила, на которых ломается геймификация:
 *   – серия не переживает пропущенный день, но «сегодня ещё не занимался»
 *     не обнуляет вчерашнюю серию;
 *   – цель не перевыполняется: 25 ответов при цели 20 дают 100 %, а не 125 %;
 *   – после полуночи вчерашние ответы в сегодняшнюю цель не попадают;
 *   – XP за вопрос считается по вердикту (верный дороже), показ эталона и
 *     повторное сохранение того же ответа XP не добавляют.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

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
      return {
        format: "module",
        shortCircuit: true,
        source: `
export async function requireAuth(c, next) {
  const state = globalThis.__MBH_DAILY__;
  c.set("user", state.user);
  c.set("supabase", state.db);
  c.set("accessToken", "fake");
  await next();
}
export async function requireAdmin(c, next) { return requireAuth(c, next); }
export async function optionalAuth(c, next) { return requireAuth(c, next); }
`,
      };
    }
    return nextLoad(url, context);
  },
});
test.after(() => hooks.deregister());

const {
  computeStreak,
  dailyProgress,
  summarizeAnswers,
  xpForAnswer,
  dayKey,
  shiftDay,
} = await import("../src/lib/study-daily.ts");

const today = dayKey(new Date());

test("серия: пропущенный день рвёт счёт, сегодняшний — ещё нет", () => {
  const yesterday = shiftDay(today, -1);
  const twoDaysAgo = shiftDay(today, -2);
  const fourDaysAgo = shiftDay(today, -4);

  const streak = computeStreak([yesterday, twoDaysAgo, fourDaysAgo], today);
  assert.equal(streak.current, 2, "серия идёт от вчера, сегодня ещё не занимался");
  assert.equal(streak.today_active, false);
  assert.equal(streak.longest, 2, "пропуск трёхдневной давности не удлиняет текущую серию");

  const broken = computeStreak([yesterday, shiftDay(today, -3)], today);
  assert.equal(broken.current, 1, "позавчерашний пропуск обрывает серию");
});

test("серия: активность сегодня продолжает серию и помечает день", () => {
  const streak = computeStreak([today, shiftDay(today, -1), shiftDay(today, -2)], today);
  assert.equal(streak.current, 3);
  assert.equal(streak.today_active, true);
  assert.equal(streak.last_active, today);
});

test("серия: лучшая серия считается по всей истории окна", () => {
  const days = [];
  for (let i = 0; i < 5; i += 1) days.push(shiftDay(today, -(10 + i)));
  days.push(today);
  const streak = computeStreak(days, today);
  assert.equal(streak.current, 1);
  assert.equal(streak.longest, 5);
});

test("цель: перевыполнение не даёт больше 100 %", () => {
  const progress = dailyProgress(25, 20);
  assert.equal(progress.target, 20);
  assert.equal(progress.answered, 25);
  assert.equal(progress.counted, 20);
  assert.equal(progress.percent, 100);
  assert.equal(progress.remaining, 0);
  assert.equal(progress.met, true);

  const partial = dailyProgress(13, 20);
  assert.equal(partial.remaining, 7, "«осталось 7 вопросов»");
  assert.equal(partial.percent, 65);
  assert.equal(partial.met, false);
});

test("цель: допустимы только 10/20/40, иначе дефолт 20", () => {
  assert.equal(dailyProgress(0, 40).target, 40);
  assert.equal(dailyProgress(0, 25).target, 20);
  assert.equal(dailyProgress(0, 0).target, 20);
});

test("XP: верный ответ дороже неверного, эталон и повтор не считаются", () => {
  assert.equal(xpForAnswer({ answer_text: "митоз", is_correct: true }), 10);
  assert.equal(xpForAnswer({ answer_text: "митоз", is_correct: false }), 2);
  assert.equal(xpForAnswer({ answer_text: "", is_correct: true }), 0, "просмотр эталона без ответа");
  assert.equal(xpForAnswer({ answer_text: null, is_correct: null }), 0);
  assert.equal(xpForAnswer({ answer_text: "ответ", is_correct: null }), 0, "пока не проверено — XP нет");

  const stats = summarizeAnswers([
    { attempt_id: "a1", question_id: "q1", answer_text: "верно", is_correct: true },
    { attempt_id: "a1", question_id: "q1", answer_text: "верно", is_correct: true },
    { attempt_id: "a1", question_id: "q2", answer_text: "мимо", is_correct: false },
    { attempt_id: "a1", question_id: "q3", answer_text: "жду проверки", is_correct: null },
    { attempt_id: "a1", question_id: "q4", answer_text: null, is_correct: null },
  ]);
  assert.equal(stats.answered, 3, "дубль и пустой ответ не добавляют вопрос");
  assert.equal(stats.correct, 1);
  assert.equal(stats.wrong, 1);
  assert.equal(stats.xp, 12, "10 за верный + 2 за неверный, без наград за просмотр");
});

/* ------------------------------------------------------------------ */
/* Маршрут: подменяем только БД и авторизацию                           */
/* ------------------------------------------------------------------ */

function fakeDb(state) {
  const chain = (table) => {
    const query = {
      table,
      select() { return query; },
      eq() { return query; },
      gte() { return query; },
      limit() { return query; },
      maybeSingle() {
        if (table === "user_preferences") {
          return Promise.resolve(
            state.preferences === undefined
              ? { data: null, error: null }
              : { data: { preferences: state.preferences }, error: null },
          );
        }
        return Promise.resolve({ data: null, error: null });
      },
      upsert(payload) {
        state.saved = payload;
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve, reject) {
        const data =
          table === "test_attempts" ? state.attempts
            : table === "activity_events" ? state.events
              : table === "test_answers" ? state.answers
                : [];
        return Promise.resolve({ data, error: null }).then(resolve, reject);
      },
    };
    return query;
  };
  return { from: chain };
}

async function appFor(state) {
  globalThis.__MBH_DAILY__ = state;
  const { default: routes } = await import("../src/routes/study-prep/daily-goal-routes.ts");
  const app = new Hono();
  app.route("/api/v1/study-prep", routes);
  return app;
}

function stateWith(answers = [], attempts = [], events = [], preferences = undefined) {
  return {
    user: { id: "11111111-1111-4111-8111-111111111111", email: "student@example.com" },
    attempts,
    events,
    answers,
    preferences,
    saved: null,
  };
}

const at = (day, hour = 12) => `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;

test("маршрут: вчерашние ответы не попадают в цель после полуночи", async () => {
  const yesterday = shiftDay(today, -1);
  const state = stateWith(
    [
      { attempt_id: "a1", question_id: "q1", answer_text: "вчера", is_correct: true, grading_status: "deterministic", graded_at: at(yesterday, 23) },
      { attempt_id: "a2", question_id: "q2", answer_text: "сегодня", is_correct: true, grading_status: "deterministic", graded_at: at(today, 1) },
    ],
    [{ started_at: at(today, 1) }],
    [{ kind: "srs_review", created_at: at(yesterday, 22) }],
    { daily_goal_questions: 10 },
  );
  state.db = fakeDb(state);
  const app = await appFor(state);
  const body = await (await app.request("/api/v1/study-prep/summary", {}, {})).json();

  assert.equal(body.ok, true);
  assert.equal(body.data.date, today);
  assert.equal(body.data.goal.answered, 1, "только сегодняшний ответ");
  assert.equal(body.data.goal.percent, 10);
  assert.equal(body.data.goal.remaining, 9);
  assert.equal(body.data.xp.today, 10);
  assert.equal(body.data.xp.week, 20, "неделя видит и вчерашний ответ: 10 + 10");
  assert.equal(body.data.streak.today_active, true);
});

test("маршрут: серия из попыток и карточек, цель из настроек", async () => {
  const state = stateWith(
    [],
    [{ started_at: at(shiftDay(today, -1), 10) }],
    [
      { kind: "srs_review", created_at: at(shiftDay(today, -1), 9) },
      { kind: "srs_review", created_at: at(shiftDay(today, -2), 9) },
    ],
    { daily_goal_questions: 40, theme: "dark" },
  );
  state.db = fakeDb(state);
  const app = await appFor(state);
  const body = await (await app.request("/api/v1/study-prep/summary", {}, {})).json();

  assert.equal(body.data.streak.current, 2);
  assert.equal(body.data.streak.today_active, false, "сегодня ещё не занимался");
  assert.equal(body.data.streak.longest, 2);
  assert.equal(body.data.goal.target, 40);
  assert.deepEqual(body.data.goal.options, [10, 20, 40]);
});

test("маршрут: PATCH цели принимает только 10/20/40 и не стирает чужие настройки", async () => {
  const state = stateWith([], [], [], { theme: "dark", daily_goal_questions: 10 });
  state.db = fakeDb(state);
  const app = await appFor(state);

  const bad = await app.request(
    "/api/v1/study-prep/goal",
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal: 25 }) },
    {},
  );
  assert.equal(bad.status, 422);

  const good = await app.request(
    "/api/v1/study-prep/goal",
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ goal: 40 }) },
    {},
  );
  assert.equal(good.status, 200);
  assert.deepEqual(state.saved.preferences, { theme: "dark", daily_goal_questions: 40 });
});
