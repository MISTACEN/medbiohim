/**
 * pack-325 (ARCH-GUARDS): архивный вопрос не проходит ни в поиск, ни в банк теста.
 *
 * Страховки §5.4 и §5.5 аудита docs/ARCHIVED-READS-AUDIT-2-2026-12-24.md:
 *  - поиск (routes/search/sources/questions.ts) держал только is_published=true
 *    и отдал бы архивный вопрос вместе с эталоном (`answer`), окажись у него
 *    is_published=true; теперь в цепочке есть `archived_at is null`;
 *  - банк теста (routes/tests/shared.ts, loadBankQuestionLinks) читал связи
 *    `question:questions(...)` без `!inner`/фильтров и отсекал архив/черновики
 *    только JS-проверками в вызовах; теперь фильтр в SQL (`questions!inner` +
 *    is_published/archived_at), а алиас `question` сохраняет форму `row.question`.
 *
 * Настоящие addQuestions и loadBankQuestionLinks; подменена только БД —
 * фейковый клиент с PostgREST-семантикой eq/in/is/ilike/limit/range и
 * `!inner`-вложением `question:questions`.
 *
 * Run: node --test test/archived-guards.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";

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
});
test.after(() => hooks.deregister());

const { addQuestions } = await import("../src/routes/search/sources/questions.ts");
const { loadBankQuestionLinks } = await import("../src/routes/tests/shared.ts");

const SUBJECT_ID = "22222222-2222-4222-8222-222222222222";
const TOPIC_ID = "66666666-6666-4666-8666-666666666666";
const TEST_ID = "99999999-9999-4999-8999-999999999999";
const LIVE_ID = "33333333-3333-4333-8333-333333333333";
const ARCHIVED_ID = "44444444-4444-4444-8444-444444444444";
const DRAFT_ID = "55555555-5555-4555-8555-555555555555";
const ORPHAN_ID = "77777777-7777-4777-8777-777777777777";
const ARCHIVED_AT = "2026-11-01T00:00:00.000Z";

const LIVE_TEXT = "Живой вопрос про почки";
const ARCHIVED_TEXT = "Архивный вопрос про печень";
const DRAFT_TEXT = "Черновой вопрос про сердце";
const ARCHIVED_ANSWER = "Эталон архивного вопроса";
const LIVE_ANSWER = "Эталон живого вопроса";

function makeTables() {
  const question = (extra) => ({
    subject_id: SUBJECT_ID, topic_id: TOPIC_ID, module_id: null,
    type: "single", options: [], explanation: null, media: null, difficulty: 2,
    subjects: { name: "Гистология", slug: "histology" },
    topics: { title: "Печень и почки" },
    ...extra,
  });
  return {
    questions: [
      question({ id: LIVE_ID, text: LIVE_TEXT, answer: LIVE_ANSWER, is_published: true, archived_at: null }),
      // Архивный с is_published=true — именно тот случай, ради которого стоит страховка.
      question({ id: ARCHIVED_ID, text: ARCHIVED_TEXT, answer: ARCHIVED_ANSWER, is_published: true, archived_at: ARCHIVED_AT }),
      question({ id: DRAFT_ID, text: DRAFT_TEXT, answer: "черновой эталон", is_published: false, archived_at: null }),
    ],
    test_questions: [
      { test_id: TEST_ID, question_id: LIVE_ID, order_index: 1 },
      { test_id: TEST_ID, question_id: ARCHIVED_ID, order_index: 2 },
      { test_id: TEST_ID, question_id: DRAFT_ID, order_index: 3 },
      // Связь без вопроса: `!inner` обязан выкинуть её строку.
      { test_id: TEST_ID, question_id: ORPHAN_ID, order_index: 4 },
    ],
  };
}

/** Значение колонки, в том числе вложенной (`question.is_published` у `!inner`). */
function pick(row, column) {
  return column.split(".").reduce((acc, key) => (acc == null ? acc : acc[key]), row);
}

/**
 * Фейковая база с PostgREST-семантикой: eq/in/is/ilike, limit, range, order.
 * Вложение `alias:questions!inner(...)` джойнит `test_questions` с `questions`
 * по question_id и выкидывает строки без вопроса; фильтры по `alias.*`
 * применяются к вложенному объекту — как настоящий inner join.
 */
function makeDb(state) {
  return {
    from(table) {
      const query = { table, select: "", filters: [], limit: null, range: null };
      const rowsFor = () => {
        const rows = state.tables[table] || [];
        if (table !== "test_questions") return rows;
        const embed = query.select.match(/(\w+):questions(!inner)?\(/);
        if (!embed) return rows;
        const alias = embed[1];
        const inner = Boolean(embed[2]);
        return rows.flatMap((link) => {
          const q = (state.tables.questions || []).find((row) => row.id === link.question_id) || null;
          if (!q) return inner ? [] : [{ ...link, [alias]: null }];
          // `topic:topics(title)` в select — алиас вложенной таблицы тем.
          const nested = { ...q };
          if (/topic:topics\(/.test(query.select)) nested.topic = q.topics;
          return [{ ...link, [alias]: nested }];
        });
      };
      const matches = (row) => query.filters.every(({ op, column, value, pattern }) => {
        const got = pick(row, column);
        if (op === "eq") return String(got) === String(value);
        if (op === "in") return value.map(String).includes(String(got));
        if (op === "is") return value === null ? got == null : String(got) === String(value);
        if (op === "ilike") return String(got ?? "").toLowerCase().includes(String(pattern).replaceAll("%", "").toLowerCase());
        return true;
      });
      function run() {
        state.queries.push({
          table,
          select: query.select,
          filters: query.filters.map(({ op, column, value, pattern }) => `${column} ${op} ${JSON.stringify(op === "ilike" ? pattern : value)}`),
        });
        let out = rowsFor().filter(matches);
        if (query.range) out = out.slice(query.range[0], query.range[1] + 1);
        if (typeof query.limit === "number") out = out.slice(0, query.limit);
        return { data: out, error: null };
      }
      const api = {
        select(columns) { query.select = String(columns || ""); return api; },
        eq(column, value) { query.filters.push({ op: "eq", column, value }); return api; },
        is(column, value) { query.filters.push({ op: "is", column, value }); return api; },
        ilike(column, pattern) { query.filters.push({ op: "ilike", column, pattern }); return api; },
        in(column, value) { query.filters.push({ op: "in", column, value }); return api; },
        order() { return api; },
        limit(value) { query.limit = value; return api; },
        range(from, to) { query.range = [from, to]; return api; },
        then(onFulfilled, onRejected) {
          return Promise.resolve(run()).then(onFulfilled, onRejected);
        },
      };
      return api;
    },
  };
}

function setup() {
  const state = { queries: [], tables: makeTables() };
  state.db = makeDb(state);
  return state;
}

test("поиск: архивный вопрос с is_published=true не попадает в выдачу", async () => {
  const state = setup();
  const results = [];
  await addQuestions({
    db: state.db,
    query: "вопрос",
    term: "вопрос",
    subjectSlug: null,
    results,
    subjects: [],
    matchedIds: [],
  });

  const ids = results.map((item) => item.id);
  assert.deepEqual(ids, [LIVE_ID], "в выдаче только живой вопрос");
  const text = JSON.stringify(results);
  assert.equal(text.includes(ARCHIVED_TEXT), false, "текст архивного вопроса не ушёл");
  assert.equal(text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не ушёл");
  assert.equal(text.includes(DRAFT_TEXT), false, "черновик не ушёл");
  assert.equal(results[0].answer, LIVE_ANSWER, "живой вопрос отдаётся как раньше, с эталоном");

  const query = state.queries.find((item) => item.table === "questions");
  assert.ok(query, "чтение questions было");
  assert.ok(query.filters.includes("is_published eq true"), JSON.stringify(query.filters));
  assert.ok(query.filters.includes("archived_at is null"), JSON.stringify(query.filters));
});

test("банк теста: loadBankQuestionLinks отсекает архив, черновик и связь без вопроса", async () => {
  const state = setup();
  const { rows, error } = await loadBankQuestionLinks(state.db, TEST_ID);
  assert.equal(error, null);
  assert.ok(Array.isArray(rows), "строки вернулись списком");
  assert.deepEqual(rows.map((row) => row.question?.id), [LIVE_ID], "в банке только живой вопрос");

  // Форма ответа сохранена: вложенный объект лежит в `row.question` (алиас).
  const live = rows[0];
  assert.equal(live.order_index, 1);
  assert.equal(live.question.id, LIVE_ID);
  assert.equal(live.question.text, LIVE_TEXT);
  assert.equal(live.question.subject_id, SUBJECT_ID);
  assert.equal(live.question.topic?.title, "Печень и почки");

  const text = JSON.stringify(rows);
  assert.equal(text.includes(ARCHIVED_TEXT), false, "архивный вопрос не прочитан");
  assert.equal(text.includes(ARCHIVED_ANSWER), false, "эталон архивного вопроса не прочитан");
  assert.equal(text.includes(DRAFT_TEXT), false, "черновик не прочитан");

  const query = state.queries.find((item) => item.table === "test_questions");
  assert.ok(query, "чтение test_questions было");
  assert.ok(/(\w+):questions!inner\(/.test(query.select), `вложение inner с алиасом: ${query.select}`);
  assert.ok(query.select.includes("is_published,archived_at"), "колонки фильтров на месте");
  assert.ok(query.filters.includes("question.is_published eq true"), JSON.stringify(query.filters));
  assert.ok(query.filters.includes("question.archived_at is null"), JSON.stringify(query.filters));
});

test("банк теста: живой вопрос с archived_at=null и is_published=true остаётся как раньше", async () => {
  const state = setup();
  // Вторая страница добивки не нужна: одна страница из 1 строки останавливает цикл.
  const { rows, error } = await loadBankQuestionLinks(state.db, TEST_ID);
  assert.equal(error, null);
  assert.equal(rows.length, 1);
  const links = state.queries.filter((item) => item.table === "test_questions");
  assert.equal(links.length, 1, "лишних страниц не запрашивали");
});
