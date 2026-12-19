/**
 * У-753 микро-сессия (5 вопросов + серия) и У-755 чек-лист «перед зачётом».
 *
 * Проверяются правила, на которых держатся обе ручки:
 *   – микро-сессия: размер 3/5/10, вопрос = пара attempt:question, пустой ответ
 *     (просмотр эталона) не считается, день закрыт с >= size вопросов, серия
 *     идёт по закрытым дням; настройка хранится в preferences.daily_micro_session
 *     и не затирает чужие ключи;
 *   – чек-лист: слабые темы (< 70 %) по возрастанию прогресса, ближайшая
 *     аттестация из PREP_KINDS, темы события из curriculum_items, пробный тест,
 *     без дублей тем события и слабых тем.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

import { Hono } from "hono";

import { readDomain } from "./domain-source.js";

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
  const state = globalThis.__MBH_MICRO__;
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

const micro = await import("../src/routes/study-prep/micro-session-routes.ts");
const { default: microRoutes } = micro;
const { microProgress, microStreakFrom, normalizeMicroSession, normalizeMicroSessionSize, MICRO_SESSION_OPTIONS } = micro;
const checklist = await import("../src/routes/study-prep/checklist-routes.ts");
const { default: checklistRoutes } = checklist;
const { buildChecklist } = checklist;

/* ------------------------------------------------------------------ */
/* Сканер исходников: маршруты на месте и без ИИ / чужих user_id       */
/* ------------------------------------------------------------------ */

test("study-prep монтирует микро-сессию и чек-лист в своём домене", async () => {
  const barrel = await readDomain("src/routes/study-prep.ts");
  assert.match(barrel, /import microSessionRoutes from "\.\/study-prep\/micro-session-routes"/);
  assert.match(barrel, /import checklistRoutes from "\.\/study-prep\/checklist-routes"/);
  assert.match(barrel, /studyPrep\.route\("\/", microSessionRoutes\)/);
  assert.match(barrel, /studyPrep\.route\("\/", checklistRoutes\)/);
});

test("микро-сессия: requireAuth, owner-scope, preferences.daily_micro_session, без ИИ", async () => {
  const route = await readDomain("src/routes/study-prep/micro-session-routes.ts");
  assert.match(route, /microSession\.get\("\/micro-session", requireAuth/);
  assert.match(route, /microSession\.patch\("\/micro-session", requireAuth/);
  // Настройки — только свои и только в preferences.daily_micro_session.
  assert.match(route, /\.from\("user_preferences"\)[\s\S]{0,140}\.eq\("user_id", user\.id\)/);
  assert.match(route, /preferences\.daily_micro_session/);
  assert.match(route, /daily_micro_session: \{ \.\.\.stored, \.\.\.next \}/);
  // Никаких ИИ-вызовов и чужого user_id из тела.
  assert.doesNotMatch(route, /aiChat|generateAiCompletion|workersAiComplete/);
  assert.doesNotMatch(route, /user_id:\s*body/);
  // Размер микро-сессии — только из списка 3/5/10.
  assert.deepEqual(MICRO_SESSION_OPTIONS, [3, 5, 10]);
  assert.equal(normalizeMicroSessionSize(25), null);
  assert.equal(normalizeMicroSessionSize("5"), 5);
});

test("чек-лист: requireAuth, owner-scope, слабые темы и ближайшая аттестация, без ИИ", async () => {
  const route = await readDomain("src/routes/study-prep/checklist-routes.ts");
  assert.match(route, /checklist\.get\("\/checklist", requireAuth/);
  assert.match(route, /\.from\("user_topic_progress"\)[\s\S]{0,200}\.eq\("user_id", user\.id\)/);
  assert.match(route, /\.from\("schedule_entries"\)/);
  assert.match(route, /in\("event_kind", \[\.\.\.PREP_KINDS\]\)/);
  assert.match(route, /prepReadinessForEvents\(db, \[nearest\], progress, \{ includeAllKinds: true \}\)/);
  assert.match(route, /generated_by: "rules"/);
  assert.doesNotMatch(route, /aiChat|generateAiCompletion|workersAiComplete/);
  assert.doesNotMatch(route, /user_id:\s*body/);
});

/* ------------------------------------------------------------------ */
/* Чистые правила                                                      */
/* ------------------------------------------------------------------ */

test("нормализация настроек: мусор → 5 вопросов и включено", () => {
  assert.deepEqual(normalizeMicroSession(undefined), { enabled: true, size: 5 });
  assert.deepEqual(normalizeMicroSession({ size: 7, enabled: "нет" }), { enabled: true, size: 5 });
  assert.deepEqual(normalizeMicroSession({ size: "10", enabled: false }), { enabled: false, size: 10 });
  assert.deepEqual(normalizeMicroSession({ size: 3 }), { enabled: true, size: 3 });
});

test("прогресс микро-сессии: перевыполнение не даёт больше 100 %", () => {
  const partial = microProgress(2, 5);
  assert.equal(partial.target, 5);
  assert.equal(partial.remaining, 3);
  assert.equal(partial.percent, 40);
  assert.equal(partial.completed, false);

  const done = microProgress(7, 5);
  assert.equal(done.answered, 7, "реальное число ответов не обрезается");
  assert.equal(done.remaining, 0);
  assert.equal(done.percent, 100);
  assert.equal(done.completed, true);
});

test("серия микро-сессий: день закрыт с >= size вопросов, пустой ответ не считается", () => {
  const today = "2026-12-19";
  const yesterday = "2026-12-18";
  const rows = [
    // сегодня — 1 настоящий ответ и 1 «просмотр эталона» (answer_text пуст)
    { attempt_id: "a1", question_id: "q1", answer_text: "митоз", graded_at: `${today}T09:00:00.000Z` },
    { attempt_id: "a1", question_id: "q2", answer_text: "  ", graded_at: `${today}T09:05:00.000Z` },
    // вчера — 5 разных вопросов: день закрыт при size=5
    ...[1, 2, 3, 4, 5].map((n) => ({ attempt_id: "a2", question_id: `y${n}`, answer_text: "ответ", graded_at: `${yesterday}T10:0${n}:00.000Z` })),
  ];

  const y = microStreakFrom(rows, 5, today);
  assert.equal(y.today_completed, false, "сегодня закрыт только 1 вопрос");
  assert.equal(y.current, 1, "серия идёт от вчерашнего закрытого дня");
  assert.equal(y.longest, 1);
  assert.equal(y.last_completed, yesterday);
  assert.equal(y.completed_days, 1);

  const withSize3 = microStreakFrom(rows, 3, today);
  assert.equal(withSize3.today_completed, false, "1 настоящий ответ и пустой не закрывают сессию из 3");
  assert.equal(withSize3.current, 1, "серия идёт от вчерашнего дня: 5 ≥ 3");
  assert.equal(withSize3.completed_days, 1);

  // третий вопрос сегодня — и микро-сессия из 3 закрыта, серия 2 дня
  const threeToday = [
    ...rows,
    { attempt_id: "a1", question_id: "q4", answer_text: "ответ", graded_at: `${today}T10:00:00.000Z` },
    { attempt_id: "a1", question_id: "q5", answer_text: "ответ", graded_at: `${today}T10:01:00.000Z` },
  ];
  const closedToday = microStreakFrom(threeToday, 3, today);
  assert.equal(closedToday.today_completed, true);
  assert.equal(closedToday.current, 2);
  assert.equal(closedToday.longest, 2);
  assert.equal(closedToday.last_completed, today);
});

test("серия микро-сессий: смена размера меняет засчитанные дни", () => {
  const today = "2026-12-19";
  const yesterday = "2026-12-18";
  const rows = [1, 2, 3, 4, 5].map((n) => ({
    attempt_id: "a3",
    question_id: `y${n}`,
    answer_text: "ответ",
    graded_at: `${yesterday}T10:0${n}:00.000Z`,
  }));
  assert.equal(microStreakFrom(rows, 5, today).current, 1);
  assert.equal(microStreakFrom(rows, 10, today).current, 0, "5 вопросов не закрывают микро-сессию из 10");
});

test("чек-лист без события: только слабые темы, пробного теста нет", () => {
  const payload = buildChecklist({
    today: "2026-12-19",
    event: null,
    weakTopics: [
      { topic_id: "t2", topic_name: "Эпителий", subject_id: "s1", subject_name: "Гистология", subject_slug: "histology", percent: 55 },
      { topic_id: "t1", topic_name: "Митохондрии", subject_id: "s1", subject_name: "Гистология", subject_slug: "histology", percent: 30 },
      { topic_id: "t9", topic_name: "Кровь", subject_id: "s1", subject_name: "Гистология", subject_slug: "histology", percent: 85 },
    ],
  });
  assert.equal(payload.nearest_event, null);
  assert.deepEqual(payload.weak_topics.map((t) => t.topic_id), ["t1", "t2"], "слабые < 70 %, сначала самые слабые");
  assert.equal(payload.total, 2);
  assert.deepEqual(payload.items.map((item) => item.id), ["weak-topic:t1", "weak-topic:t2"]);
  assert.equal(payload.items[0].priority, "high");
  assert.equal(payload.items[0].href, "/subjects/histology?tab=plan");
  assert.match(payload.items[0].text, /прогресс 30%/);
});

/* ------------------------------------------------------------------ */
/* Маршруты: подменяем только БД и авторизацию                         */
/* ------------------------------------------------------------------ */

const USER_ID = "11111111-1111-4111-8111-111111111111";
const TODAY = new Date().toISOString().slice(0, 10);
const addDays = (iso, days) => new Date(Date.parse(iso + "T00:00:00Z") + days * 86400000).toISOString().slice(0, 10);
const shift = (iso, days) => addDays(iso, days);
const gradedAt = (day, hour = 12) => `${day}T${String(hour).padStart(2, "0")}:00:00.000Z`;

const TABLE_KEYS = {
  test_answers: "answers",
  user_topic_progress: "topicProgress",
  schedule_entries: "events",
  subjects: "subjects",
  curriculum_items: "curriculum",
  modules: "modules",
  topics: "topics",
};

function hasColumn(rows, col) {
  return rows.some((row) => row && Object.prototype.hasOwnProperty.call(row, col));
}

function resolveRows(state, table, q) {
  let rows = [...(state[TABLE_KEYS[table]] || [])];
  for (const [col, val] of Object.entries(q.filters.eq)) {
    if (!hasColumn(rows, col)) continue;
    rows = rows.filter((row) => String(row[col]) === String(val));
  }
  for (const [col, vals] of Object.entries(q.filters.in)) {
    if (!hasColumn(rows, col)) continue;
    const allowed = vals.map(String);
    rows = rows.filter((row) => allowed.includes(String(row[col])));
  }
  for (const [col, val] of Object.entries(q.filters.gte)) {
    if (!hasColumn(rows, col)) continue;
    rows = rows.filter((row) => String(row[col]) >= String(val));
  }
  for (const [col, val] of Object.entries(q.filters.lt)) {
    if (!hasColumn(rows, col)) continue;
    rows = rows.filter((row) => String(row[col]) < String(val));
  }
  for (const [col, val] of Object.entries(q.filters.lte)) {
    if (!hasColumn(rows, col)) continue;
    rows = rows.filter((row) => String(row[col]) <= String(val));
  }
  if (q.order) {
    const { col, ascending } = q.order;
    rows.sort((a, b) => String(a[col]).localeCompare(String(b[col])) * (ascending ? 1 : -1));
  }
  return q.max === null ? rows : rows.slice(0, q.max);
}

function fakeDb(state) {
  const chain = (table) => {
    const q = {
      table,
      filters: { eq: {}, in: {}, gte: {}, lt: {}, lte: {} },
      order: null,
      max: null,
      select() { return q; },
      eq(col, val) { q.filters.eq[col] = val; return q; },
      in(col, vals) { q.filters.in[col] = vals; return q; },
      gte(col, val) { q.filters.gte[col] = val; return q; },
      lt(col, val) { q.filters.lt[col] = val; return q; },
      lte(col, val) { q.filters.lte[col] = val; return q; },
      not() { return q; },
      order(col, opts) { q.order = { col, ascending: opts?.ascending !== false }; return q; },
      limit(n) { q.max = n; return q; },
      maybeSingle() {
        if (table === "user_preferences") {
          if (state.preferences === undefined) return Promise.resolve({ data: null, error: null });
          return Promise.resolve({ data: { preferences: state.preferences }, error: null });
        }
        return Promise.resolve({ data: null, error: null });
      },
      upsert(payload) {
        state.saved = payload;
        state.preferences = JSON.parse(JSON.stringify(payload.preferences));
        return Promise.resolve({ data: null, error: null });
      },
      then(resolve, reject) {
        return Promise.resolve({ data: resolveRows(state, table, q), error: null }).then(resolve, reject);
      },
    };
    return q;
  };
  return { from: chain };
}

function baseState(overrides = {}) {
  const state = {
    user: { id: USER_ID, email: "student@example.com" },
    preferences: undefined,
    answers: [],
    topicProgress: [],
    events: [],
    subjects: [],
    curriculum: [],
    modules: [],
    topics: [],
    saved: null,
    ...overrides,
  };
  state.db = fakeDb(state);
  return state;
}

async function microApp(state) {
  globalThis.__MBH_MICRO__ = state;
  const app = new Hono();
  app.route("/api/v1/study-prep", microRoutes);
  return app;
}

async function checklistApp(state) {
  globalThis.__MBH_MICRO__ = state;
  const app = new Hono();
  app.route("/api/v1/study-prep", checklistRoutes);
  return app;
}

/* ------------------------------------------------------------------ */
/* Динамика: микро-сессия                                              */
/* ------------------------------------------------------------------ */

test("GET /micro-session: по умолчанию 5 вопросов, серия по закрытым дням", async () => {
  const yesterday = shift(TODAY, -1);
  const twoDaysAgo = shift(TODAY, -2);
  const answers = [
    { attempt_id: "a1", question_id: "q1", answer_text: "митоз", graded_at: gradedAt(TODAY, 1) },
    { attempt_id: "a1", question_id: "q2", answer_text: "апоптоз", graded_at: gradedAt(TODAY, 2) },
    // дубль того же вопроса в той же попытке не добавляет вопрос
    { attempt_id: "a1", question_id: "q2", answer_text: "апоптоз", graded_at: gradedAt(TODAY, 3) },
    // «просмотр эталона» — не ответ
    { attempt_id: "a1", question_id: "q3", answer_text: "", graded_at: gradedAt(TODAY, 4) },
    // вчера закрыли микро-сессию из 5
    ...[1, 2, 3, 4, 5].map((n) => ({ attempt_id: "a2", question_id: `y${n}`, answer_text: "ответ", graded_at: gradedAt(yesterday, 10) })),
    // позавчера — только 3, день не закрыт
    ...[1, 2, 3].map((n) => ({ attempt_id: "a3", question_id: `p${n}`, answer_text: "ответ", graded_at: gradedAt(twoDaysAgo, 10) })),
  ];
  const state = baseState({ answers, preferences: { theme: "dark" } });
  const app = await microApp(state);
  const response = await app.request("/api/v1/study-prep/micro-session", {}, {});
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.data.size, 5);
  assert.equal(body.data.enabled, true);
  assert.deepEqual(body.data.options, [3, 5, 10]);
  assert.equal(body.data.today.target, 5);
  assert.equal(body.data.today.answered, 2, "дубль и пустой ответ не считаются");
  assert.equal(body.data.today.remaining, 3);
  assert.equal(body.data.today.percent, 40);
  assert.equal(body.data.today.completed, false);
  assert.equal(body.data.streak.current, 1, "вчера закрыт день из 5, сегодня ещё нет");
  assert.equal(body.data.streak.today_completed, false);
  assert.equal(body.data.streak.last_completed, yesterday);
  assert.equal(body.data.streak.completed_days, 1);
});

test("GET /micro-session: читает preferences.daily_micro_session", async () => {
  const state = baseState({
    answers: [
      { attempt_id: "a1", question_id: "q1", answer_text: "ответ", graded_at: gradedAt(TODAY, 1) },
      { attempt_id: "a1", question_id: "q2", answer_text: "ответ", graded_at: gradedAt(TODAY, 2) },
    ],
    preferences: { theme: "dark", daily_micro_session: { enabled: false, size: 10 } },
  });
  const app = await microApp(state);
  const body = await (await app.request("/api/v1/study-prep/micro-session", {}, {})).json();

  assert.equal(body.data.enabled, false);
  assert.equal(body.data.size, 10);
  assert.equal(body.data.today.target, 10);
  assert.equal(body.data.today.percent, 20);
  assert.equal(body.data.streak.current, 0);
});

test("PATCH /micro-session: принимает только 3/5/10 и boolean enabled", async () => {
  const state = baseState({ preferences: { theme: "dark", daily_goal_questions: 20 } });
  const app = await microApp(state);
  const patch = (payload) => app.request(
    "/api/v1/study-prep/micro-session",
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) },
    {},
  );

  const badSize = await patch({ size: 25 });
  assert.equal(badSize.status, 422);
  const badEnabled = await patch({ enabled: "да" });
  assert.equal(badEnabled.status, 422);
  const empty = await patch({});
  assert.equal(empty.status, 422);
  assert.equal(state.saved, null, "невалидный ввод ничего не пишет");
});

test("PATCH /micro-session: сохраняет размер рядом с чужими ключами и пересчитывает прогресс", async () => {
  const state = baseState({
    preferences: { theme: "dark", daily_goal_questions: 20 },
    answers: [
      { attempt_id: "a1", question_id: "q1", answer_text: "ответ", graded_at: gradedAt(TODAY, 1) },
      { attempt_id: "a1", question_id: "q2", answer_text: "ответ", graded_at: gradedAt(TODAY, 2) },
    ],
  });
  const app = await microApp(state);
  const patch = (payload) => app.request(
    "/api/v1/study-prep/micro-session",
    { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) },
    {},
  );

  const sized = await patch({ size: 10 });
  assert.equal(sized.status, 200);
  const sizedBody = await sized.json();
  assert.equal(sizedBody.data.size, 10);
  assert.equal(sizedBody.data.enabled, true, "размер не выключает микро-сессию");
  assert.equal(sizedBody.data.today.target, 10);
  assert.equal(sizedBody.data.today.remaining, 8);
  assert.deepEqual(state.saved.preferences, {
    theme: "dark",
    daily_goal_questions: 20,
    daily_micro_session: { enabled: true, size: 10 },
  });

  const disabled = await patch({ enabled: false });
  assert.equal(disabled.status, 200);
  const disabledBody = await disabled.json();
  assert.equal(disabledBody.data.enabled, false);
  assert.equal(disabledBody.data.size, 10, "enabled не сбрасывает выбранный размер");
  assert.deepEqual(state.saved.preferences.daily_micro_session, { enabled: false, size: 10 });
  assert.deepEqual(state.saved.preferences.theme, "dark");
});

/* ------------------------------------------------------------------ */
/* Динамика: чек-лист                                                  */
/* ------------------------------------------------------------------ */

function checklistState(model) {
  return baseState(model);
}

const subject = { id: "s1", name: "Гистология", slug: "histology" };
const subjectProgress = (topicId, title, percent, subjectRef = subject) => ({
  user_id: USER_ID,
  topic_id: topicId,
  percent,
  topics: { title, module_id: "m1", modules: { subject_id: subjectRef.id, subjects: { name: subjectRef.name, slug: subjectRef.slug } } },
});

test("GET /checklist: слабые темы + ближайшая аттестация и её темы из плана", async () => {
  const eventDate = shift(TODAY, 3);
  const state = checklistState({
    topicProgress: [
      subjectProgress("t1", "Митохондрии", 30),
      subjectProgress("t2", "Эпителий", 55),
      subjectProgress("t3", "Кровь", 85),
      subjectProgress("t4", "Синусы", 20, { id: "s2", name: "Физиология", slug: "physiology" }),
    ],
    events: [
      { id: "e2", date: shift(TODAY, 10), start_time: "09:00", event_kind: "exam", subject_id: "s1", subject_name: "Гистология", schedules: { group_id: "g1", is_active: true } },
      { id: "e1", date: eventDate, start_time: "09:00", event_kind: "credit", subject_id: "s1", subject_name: "Гистология", schedules: { group_id: "g1", is_active: true } },
      { id: "e0", date: shift(TODAY, -5), start_time: "09:00", event_kind: "credit", subject_id: "s1", subject_name: "Гистология", schedules: { group_id: "g1", is_active: true } },
      { id: "e3", date: shift(TODAY, 1), start_time: "09:00", event_kind: "credit", subject_id: "s1", subject_name: "Гистология", schedules: { group_id: "g1", is_active: false } },
    ],
    subjects: [subject],
    curriculum: [
      { subject_id: "s1", topic_id: "t1", title: "Митохондрии", planned_date: shift(TODAY, -2), item_type: "lecture", is_active: true },
      { subject_id: "s1", topic_id: "t2", title: "Эпителий", planned_date: shift(TODAY, -1), item_type: "lecture", is_active: true },
      { subject_id: "s1", topic_id: "t3", title: "Кровь", planned_date: shift(TODAY, -1), item_type: "lecture", is_active: true },
    ],
  });
  const app = await checklistApp(state);
  const response = await app.request("/api/v1/study-prep/checklist", {}, {});
  assert.equal(response.status, 200);
  const body = await response.json();

  assert.equal(body.ok, true);
  assert.equal(body.data.generated_by, "rules");
  assert.equal(body.data.date, TODAY);

  // Слабые темы: только < 70 %, по возрастанию прогресса.
  assert.deepEqual(body.data.weak_topics.map((t) => [t.topic_id, t.percent]), [["t4", 20], ["t1", 30], ["t2", 55]]);

  // Ближайшая аттестация: e1 (e0 в прошлом, e3 — неактивное расписание, e2 позже).
  const event = body.data.nearest_event;
  assert.equal(event.id, "e1");
  assert.equal(event.event_kind, "credit");
  assert.equal(event.kind_label, "зачёт");
  assert.equal(event.date, eventDate);
  assert.equal(event.days_left, 3);
  assert.equal(event.subject_name, "Гистология");
  assert.equal(event.subject_slug, "histology");
  assert.deepEqual(
    event.topics.map((t) => [t.topic_id, t.mastery_pct]).sort(),
    [["t1", 30], ["t2", 55], ["t3", 85]],
  );
  assert.equal(event.mastery_pct, 57, "среднее 30/55/85 = 57 %");

  // Пункты: темы события ниже 70 % → пробный тест → слабая тема вне события.
  assert.deepEqual(body.data.items.map((item) => item.id), [
    "event-topic:t1",
    "event-topic:t2",
    "event-test:e1",
    "weak-topic:t4",
  ]);
  assert.equal(body.data.total, 4);
  assert.equal(body.data.items[0].text, "Разобрать тему «Митохондрии» — готовность 30%");
  assert.equal(body.data.items[0].priority, "high");
  assert.equal(body.data.items[0].href, "/subjects/histology?tab=plan");
  assert.equal(body.data.items[1].priority, "normal", "55 % — не критично");
  assert.match(body.data.items[2].text, /Прогнать пробный тест по предмету «Гистология» перед аттестацией/);
  assert.equal(body.data.items[2].priority, "high", "до события ≤ 7 дней");
  assert.equal(body.data.items[2].href, "/tests");
  assert.match(body.data.items[3].text, /Подтянуть тему «Синусы» \(Физиология\) — прогресс 20%/);
  // Темы t1/t2 не дублируются в слабых пунктах: они уже в списке события.
  assert.equal(body.data.items.filter((item) => item.kind === "weak_topic").length, 1);
});

test("GET /checklist: без аттестаций только слабые темы, без слабых тем — пустой список", async () => {
  const onlyWeak = checklistState({
    topicProgress: [subjectProgress("t1", "Митохондрии", 30)],
    events: [],
  });
  const app1 = await checklistApp(onlyWeak);
  const body1 = await (await app1.request("/api/v1/study-prep/checklist", {}, {})).json();
  assert.equal(body1.data.nearest_event, null);
  assert.equal(body1.data.total, 1);
  assert.equal(body1.data.items[0].id, "weak-topic:t1");

  const empty = checklistState({ topicProgress: [], events: [] });
  const app2 = await checklistApp(empty);
  const body2 = await (await app2.request("/api/v1/study-prep/checklist", {}, {})).json();
  assert.equal(body2.ok, true);
  assert.equal(body2.data.nearest_event, null);
  assert.deepEqual(body2.data.weak_topics, []);
  assert.deepEqual(body2.data.items, []);
  assert.equal(body2.data.total, 0);
});
