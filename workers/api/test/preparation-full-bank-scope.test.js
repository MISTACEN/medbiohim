/**
 * scope=bank — полный проход по ВСЕМУ опубликованному банку предмета теста.
 *
 * Проверяем через настоящий startSupabasePreparation и фейковый Supabase REST:
 * (а) берутся все опубликованные вопросы subject_id теста, а не test_questions;
 * (б) точные повторы текста БЕЗ media склеиваются (импорт из разных источников);
 * (в) фото-вопросы с одинаковым текстом не склеиваются (гистология);
 * (г) порядок по темам стабилен от запуска к запуску.
 * Run: node --test test/preparation-full-bank-scope.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  startSupabasePreparation,
  getSupabasePreparation,
  dedupeBankQuestions,
} from "../../../integrations/cloudflare-api/src/planner.js";

const TEST_ID = "11111111-1111-4111-8111-111111111111";
const GROUP_ID = "22222222-2222-4222-8222-222222222222";
const USER_ID = "33333333-3333-4333-8333-333333333333";
const PAGE = 1000;

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

function response(data, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    headers: new Headers({ "content-type": "application/json" }),
    async json() { return data; },
    async text() { return JSON.stringify(data); },
  };
}

const MEDIA = [{ kind: "image", url: "https://cdn.example.test/preparat.webp" }];

/**
 * Банк: 60 опубликованных строк химии (subject теста), 30 неопубликованных и
 * 25 опубликованных чужого предмета. Только 10 вопросов привязаны к тесту.
 *
 * Дубли без media: 5 текстов × 3 копии → остаётся 5 (−10 строк).
 * Фото-вопросы: 3 копии одного текста с media + 2 текстовых близнеца без media
 * → остаются 3 фото-вопроса (−2 текстовых близнеца).
 * Итого 60 − 12 = 48 уникальных.
 */
function makeBank() {
  const subject = uuid(7000);
  const otherSubject = uuid(7001);
  const topics = [
    { id: uuid(9001), title: "Тема Б", order_index: 10, module_id: uuid(8000) },
    { id: uuid(9002), title: "Тема В", order_index: 10, module_id: uuid(8000) },
    { id: uuid(9003), title: "Тема А", order_index: 20, module_id: uuid(8000) },
  ];
  const questions = [];
  let seconds = 0;
  const push = (row) => {
    questions.push({ created_at: new Date(Date.UTC(2026, 0, 1, 0, 0, seconds++)).toISOString(), ...row });
    return questions[questions.length - 1];
  };

  // 40 обычных опубликованных вопросов по темам.
  const regular = [];
  for (let i = 0; i < 40; i++) {
    const topic = topics[i % topics.length];
    regular.push(push({
      id: uuid(100 + i),
      subject_id: subject,
      module_id: topic.module_id,
      topic_id: topic.id,
      type: "open",
      text: `Вопрос банка ${i + 1}`,
      answer: `Эталон ${i + 1}`,
      options: [],
      explanation: null,
      media: [],
      is_published: true,
      archived_at: null,
    }));
  }

  // 5 текстов × 3 копии без media — импорт из разных источников.
  const duplicates = [];
  for (let copy = 0; copy < 3; copy++) {
    for (let i = 0; i < 5; i++) {
      duplicates.push(push({
        id: uuid(300 + copy * 10 + i),
        subject_id: subject,
        module_id: topics[0].module_id,
        topic_id: topics[0].id,
        type: "open",
        // Регистр/пунктуация/число подчёркиваний не делают вопрос новым.
        text: copy === 0 ? `Повтор текста ${i + 1}.` : copy === 1 ? `повтор текста ${i + 1}` : `Повтор  текста ${i + 1} _____`,
        answer: `Эталон ${i + 1}`,
        options: [],
        explanation: null,
        media: [],
        is_published: true,
        archived_at: null,
      }));
    }
  }

  // Фото-вопросы: одинаковый текст, разные картинки — все должны остаться.
  const photos = [];
  for (let i = 0; i < 3; i++) {
    photos.push(push({
      id: uuid(500 + i),
      subject_id: subject,
      module_id: topics[1].module_id,
      topic_id: topics[1].id,
      type: "mcq",
      text: "Какой препарат изображён на фотографии?",
      answer: "1",
      options: [{ key: "1", label: "Эпителий" }],
      explanation: null,
      media: [{ ...MEDIA[0], url: `${MEDIA[0].url}?p=${i}` }],
      is_published: true,
      archived_at: null,
    }));
  }
  // …и два текстовых близнеца без картинки: они не нужны, картинка информативнее.
  const photoTwins = [];
  for (let i = 0; i < 2; i++) {
    photoTwins.push(push({
      id: uuid(600 + i),
      subject_id: subject,
      module_id: topics[1].module_id,
      topic_id: topics[1].id,
      type: "open",
      text: "какой препарат изображён на фотографии",
      answer: "",
      options: [],
      explanation: null,
      media: [],
      is_published: true,
      archived_at: null,
    }));
  }

  // Неопубликованные и чужой предмет — в проход попасть не должны.
  for (let i = 0; i < 30; i++) {
    push({
      id: uuid(700 + i),
      subject_id: subject,
      module_id: topics[0].module_id,
      topic_id: topics[0].id,
      type: "open",
      text: `Черновик ${i + 1}`,
      answer: "",
      options: [],
      explanation: null,
      media: [],
      is_published: false,
      archived_at: null,
    });
  }
  for (let i = 0; i < 25; i++) {
    push({
      id: uuid(800 + i),
      subject_id: otherSubject,
      module_id: null,
      topic_id: null,
      type: "open",
      text: `Чужой предмет ${i + 1}`,
      answer: "",
      options: [],
      explanation: null,
      media: [],
      is_published: true,
      archived_at: null,
    });
  }

  // К тесту привязано только 10 вопросов — bank scope их игнорирует.
  const links = regular.slice(0, 10).map((row, i) => ({ test_id: TEST_ID, question_id: row.id, order_index: i }));

  return { subject, otherSubject, topics, questions, links, regular, duplicates, photos, photoTwins };
}

function applyEqFilters(rows, params) {
  let out = rows;
  for (const [key, value] of params.entries()) {
    if (["select", "limit", "offset", "order"].includes(key)) continue;
    if (value === "is.null") {
      out = out.filter((row) => row[key] == null);
    } else if (value.startsWith("eq.")) {
      const target = value.slice(3);
      out = out.filter((row) => String(row[key]) === target);
    } else if (value.startsWith("neq.")) {
      const target = value.slice(4);
      out = out.filter((row) => String(row[key]) !== target);
    } else if (value.startsWith("in.(")) {
      const set = new Set(value.slice(4, -1).split(",").map((item) => item.replace(/^"|"$/g, "")));
      out = out.filter((row) => set.has(String(row[key])));
    }
  }
  return out;
}

function fakeSupabase(bank) {
  const state = { sessions: [], results: [], pageRequests: [], maxLimit: 0, questionCalls: [] };

  async function fetcher(input, init = {}) {
    const url = new URL(String(input));
    const params = url.searchParams;
    const method = (init.method || "GET").toUpperCase();
    if (url.pathname === "/auth/v1/user") return response({ id: USER_ID, email: "student@example.test" });

    const table = url.pathname.replace("/rest/v1/", "");
    const limit = Math.max(0, Math.min(PAGE, Number(params.get("limit") || PAGE)));
    const offset = Math.max(0, Number(params.get("offset") || 0));
    state.maxLimit = Math.max(state.maxLimit, Number(params.get("limit") || 0));
    const page = (rows) => response(rows.slice(offset, offset + limit));

    if (table.startsWith("rpc/")) return response({});

    if (table === "group_memberships") {
      return response([{ group_id: GROUP_ID, groups: { id: GROUP_ID, name: "Группа", code: "G-1", course_number: 2, specialty_slug: null, is_active: true } }]);
    }
    if (table === "tests") {
      return response(applyEqFilters(
        [{ id: TEST_ID, title: "Контрольная", subject_id: bank.subject, module_id: null, topic_id: null, is_published: true, time_limit_sec: null }],
        params,
      ));
    }
    if (table === "test_questions") {
      state.pageRequests.push({ limit, offset });
      return page(applyEqFilters(bank.links, params));
    }
    if (table === "questions") {
      state.questionCalls.push({ filter: String(params.get("subject_id") || ""), select: String(params.get("select") || ""), limit, offset });
      return page(applyEqFilters(bank.questions, params));
    }
    if (table === "topics") return page(applyEqFilters(bank.topics, params));
    if (table === "modules") return response([]);
    if (table === "test_preparation_sessions") {
      if (method === "POST") {
        const created = { id: uuid(5000 + state.sessions.length), ...JSON.parse(init.body) };
        state.sessions.push(created);
        return response([created], 201);
      }
      if (method === "PATCH") return response([]);
      if (method === "DELETE") return response([], 204);
      const idFilter = String(params.get("id") || "");
      if (idFilter.startsWith("eq.")) {
        return response(state.sessions.filter((row) => String(row.id) === idFilter.slice(3)));
      }
      return response([]);
    }
    if (table === "test_preparation_results") return response([]);
    return response([]);
  }

  return { fetcher, state };
}

const env = { SUPABASE_URL: "https://example.supabase.co", SUPABASE_ANON_KEY: "anon-key" };
const request = (body) => new Request(`https://app.example/api/v1/tests/${TEST_ID}/preparation/start`, {
  method: "POST",
  headers: { authorization: "Bearer test-token", "content-type": "application/json" },
  body: JSON.stringify(body),
});

const BODY = { mode: "count", count: "all", scope: "bank", experience: "prepare" };

test("scope=bank: весь опубликованный банк предмета, а не вопросы теста", async () => {
  const bank = makeBank();
  const { fetcher, state } = fakeSupabase(bank);
  const result = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, fetcher);

  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.status, 201);
  const { question_ids: ids, total_questions: total, groups, session } = result.data;

  // 60 опубликованных строк предмета минус 12 склеенных дублей = 48.
  assert.equal(ids.length, 48);
  assert.equal(total, 48);
  assert.equal(session.question_limit, null, "полный проход не хранит обрезку");
  assert.equal(session.mode, "count");

  // Банк, а не test_questions: вопросов больше, чем связей теста (10).
  assert.ok(ids.length > bank.links.length);
  const linked = new Set(bank.links.map((row) => row.question_id));
  assert.ok(ids.some((id) => !linked.has(id)), "в проход не попали вопросы вне теста");

  // Чужой предмет и черновики не утекли.
  assert.ok(ids.every((id) => !id.startsWith("00000000-0000-4000-8000-0000000008")));
  assert.ok(ids.every((id) => ![700, 701, 702].some((n) => id === uuid(n))));

  // Фильтр по subject_id действительно уходил в PostgREST.
  assert.ok(state.questionCalls.some((call) => call.filter === "eq." + bank.subject));
  // Выборка шла страницами ≤1000.
  assert.ok(state.maxLimit <= PAGE);
});

test("scope=bank: повторы текста без media склеены, фото-вопросы — нет", async () => {
  const bank = makeBank();
  const { fetcher } = fakeSupabase(bank);
  const result = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, fetcher);
  assert.equal(result.ok, true, JSON.stringify(result));
  const ids = new Set(result.data.question_ids);

  // Из каждой тройки одинаковых текстов осталась ровно одна строка.
  const groupsByText = new Map();
  for (const row of bank.duplicates) {
    const key = row.text.toLowerCase().replace(/[^0-9a-zа-я]+/g, " ").trim();
    groupsByText.set(key, [...(groupsByText.get(key) || []), row.id]);
  }
  for (const [, copies] of groupsByText) {
    assert.equal(copies.filter((id) => ids.has(id)).length, 1, "осталась одна копия текста: " + copies.join(","));
  }

  // Фото-вопросы с одинаковым текстом сохранились все три.
  for (const row of bank.photos) {
    assert.ok(ids.has(row.id), "потерян фото-вопрос " + row.id);
  }
  // Текстовые близнецы фото-вопроса выброшены.
  for (const row of bank.photoTwins) {
    assert.ok(!ids.has(row.id), "текстовый близнец фото-вопроса остался: " + row.id);
  }

  // Среди оставшихся вопросов без media нет двух одинаковых нормализованных текстов.
  const byId = new Map(bank.questions.map((row) => [row.id, row]));
  const seen = new Set();
  for (const id of ids) {
    const row = byId.get(id);
    if (!row || (Array.isArray(row.media) && row.media.length)) continue;
    const key = row.text.toLowerCase().replace(/ё/g, "е").replace(/[^0-9a-zа-я]+/g, " ").trim();
    assert.ok(!seen.has(key), "остался дубль текста без media: " + row.text);
    seen.add(key);
  }
});

test("scope=bank: порядок по темам (order_index, title) стабилен", async () => {
  const bank = makeBank();
  const first = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, fakeSupabase(bank).fetcher);
  const second = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, fakeSupabase(bank).fetcher);
  assert.equal(first.ok, true, JSON.stringify(first));
  assert.deepEqual(first.data.question_ids, second.data.question_ids, "порядок не должен зависеть от запуска");

  const ordered = [...bank.topics].sort(
    (a, b) => a.order_index - b.order_index || a.title.localeCompare(b.title, "ru"),
  );
  assert.deepEqual(first.data.groups.map((group) => group.topic_id), ordered.map((topic) => topic.id));
  assert.equal(first.data.groups.flatMap((group) => group.question_ids).length, 48);
  assert.ok(first.data.groups.every((group) => group.title));

  // Внутри темы — от старого к новому.
  const byId = new Map(bank.questions.map((row) => [row.id, row]));
  for (const group of first.data.groups) {
    const times = group.question_ids.map((id) => Date.parse(byId.get(id).created_at));
    assert.deepEqual(times, [...times].sort((a, b) => a - b), "вопросы темы не по created_at");
  }
});

test("scope=bank без subject_id у теста падает на прежний выбор теста", async () => {
  const bank = makeBank();
  // Тест без subject_id: банк предмета не определить — работаем по test_questions.
  const patched = {
    ...bank,
    questions: bank.questions,
  };
  const statefulFetcher = (input, init) => {
    const url = new URL(String(input));
    if (url.pathname.endsWith("/rest/v1/tests")) {
      return Promise.resolve(response([{ id: TEST_ID, title: "Без предмета", subject_id: null, module_id: null, topic_id: null, is_published: true }]));
    }
    return fakeSupabase(patched).fetcher(input, init);
  };
  const result = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, statefulFetcher);
  assert.equal(result.ok, true, JSON.stringify(result));
  const linked = new Set(bank.links.map((row) => row.question_id));
  assert.ok(result.data.question_ids.every((id) => linked.has(id)), "fallback должен брать test_questions");
});

test("count=all без scope по-прежнему берёт вопросы теста, а не банк", async () => {
  const bank = makeBank();
  const { fetcher } = fakeSupabase(bank);
  const body = { mode: "count", count: "all", experience: "prepare" };
  const result = await startSupabasePreparation(request(body), env, TEST_ID, body, fetcher);
  assert.equal(result.ok, true, JSON.stringify(result));
  assert.equal(result.data.question_ids.length, bank.links.length);
  assert.ok(result.data.question_ids.every((id) => bank.links.some((row) => row.question_id === id)));
});

test("GET сессии scope=bank отдаёт группы и общее число", async () => {
  const bank = makeBank();
  const { fetcher } = fakeSupabase(bank);
  const started = await startSupabasePreparation(request(BODY), env, TEST_ID, BODY, fetcher);
  assert.equal(started.ok, true, JSON.stringify(started));
  const sessionId = started.data.session.id;

  const got = await getSupabasePreparation(
    new Request(`https://app.example/api/v1/preparation/${sessionId}`, { headers: { authorization: "Bearer test-token" } }),
    env,
    sessionId,
    fetcher,
  );
  assert.equal(got.ok, true, JSON.stringify(got));
  assert.equal(got.data.total_questions, 48);
  assert.equal(got.data.questions.length, 48);
  assert.equal(got.data.groups.flatMap((group) => group.question_ids).length, 48);
  assert.ok(got.data.questions.every((question) => question.answer === undefined), "эталон не должен утекать");
});

test("dedupeBankQuestions: приоритет у строки с media, затем у более новой", () => {
  const rows = [
    { id: "a", text: "Один вопрос", created_at: "2026-01-01T00:00:00Z", media: [] },
    { id: "b", text: "один вопрос.", created_at: "2026-01-02T00:00:00Z", media: [] },
    { id: "c", text: "С картинкой", created_at: "2026-01-01T00:00:00Z", media: [] },
    { id: "d", text: "С картинкой", created_at: "2026-01-03T00:00:00Z", media: [{ url: "x" }] },
  ];
  const kept = dedupeBankQuestions(rows).map((row) => row.id);
  assert.deepEqual(kept, ["b", "d"], "без media остаётся более новый, с media — строка с media");
});
