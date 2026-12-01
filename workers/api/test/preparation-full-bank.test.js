/**
 * Полный проход по банку в контрольной работе (count=all).
 * Гарантии: count=all берёт ВСЕ вопросы в детерминированном порядке (тема по
 * order_index/title, внутри темы created_at/id); count=N — не больше N без
 * дублей; пустой банк — пустой список; пагинация не теряет хвост >1000 строк.
 * Run: node --test test/preparation-full-bank.test.js
 */
import test from "node:test";
import assert from "node:assert/strict";
import {
  parseAttemptCount,
  isFullBankCount,
  compareAttemptQuestions,
  selectAttemptQuestions,
  groupAttemptQuestions,
  fetchAllRowsPaged,
} from "../../../integrations/cloudflare-api/src/planner.js";

const q = (id, topicId, topicOrder, topicTitle, createdAt) => ({
  id,
  topic_id: topicId,
  topic_order_index: topicOrder,
  topic_title: topicTitle,
  created_at: createdAt,
});

function bank(size) {
  const rows = [];
  for (let i = 0; i < size; i++) {
    const topic = i % 4;
    rows.push(q(
      `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
      `topic-${topic}`,
      10 - topic, // тема 0 — order_index 10, тема 3 — 7
      `Тема ${topic}`,
      new Date(Date.UTC(2026, 0, 1, 0, 0, i)).toISOString(),
    ));
  }
  return rows;
}

test("count=all берёт все вопросы банка, без случайной выборки", () => {
  const rows = bank(1200);
  const selected = selectAttemptQuestions(rows, "all");
  assert.equal(selected.length, 1200);
  assert.equal(new Set(selected.map((row) => row.id)).size, 1200);
  assert.deepEqual(selected.map((row) => row.id).sort(), rows.map((row) => row.id).sort());
});

test("count=all упорядочен по темам: order_index, затем title, затем created_at/id", () => {
  const rows = [
    q("b", "t-b", 2, "Бета", "2026-01-02T00:00:00Z"),
    q("a", "t-a", 1, "Альфа", "2026-01-03T00:00:00Z"),
    q("c", "t-a", 1, "Альфа", "2026-01-01T00:00:00Z"),
    q("d", "t-c", 1, "Альфа", "2026-01-01T00:00:00Z"),
  ];
  const ids = selectAttemptQuestions(rows, "all").map((row) => row.id);
  // Тема Альфа (order 1) идёт раньше Беты (2): внутри Альфы сначала старая (c),
  // затем новая (a); одинаковой даты хватает id как последнего критерия (d после c).
  assert.deepEqual(ids, ["c", "d", "a", "b"]);
});

test("порядок count=all воспроизводим: повторный вызов даёт тот же список", () => {
  const rows = bank(200);
  const first = selectAttemptQuestions(rows, "all").map((row) => row.id);
  const second = selectAttemptQuestions([...rows].reverse(), "all").map((row) => row.id);
  assert.deepEqual(first, second);
});

test("count=30 — не больше 30, без дублей, только из банка", () => {
  const rows = bank(500);
  const bankIds = new Set(rows.map((row) => row.id));
  for (let attempt = 0; attempt < 5; attempt++) {
    const ids = selectAttemptQuestions(rows, 30).map((row) => row.id);
    assert.equal(ids.length, 30);
    assert.equal(new Set(ids).size, 30);
    for (const id of ids) assert.ok(bankIds.has(id), "выбран вопрос вне банка");
  }
});

test("count=30 перемешивает: порядок отличается от банка", () => {
  const rows = bank(60);
  const seeded = () => 0.42; // фиксированный random, чтобы тест не мигал
  const ids = selectAttemptQuestions(rows, 30, { random: seeded }).map((row) => row.id);
  const bankIds = rows.slice(0, 30).map((row) => row.id);
  assert.notDeepEqual(ids, bankIds);
});

test("count=all на пустом банке — пустой список", () => {
  assert.deepEqual(selectAttemptQuestions([], "all"), []);
  assert.deepEqual(selectAttemptQuestions([], 30), []);
  assert.deepEqual(selectAttemptQuestions(null, "all"), []);
});

test("повторные id не дублируются в попытке", () => {
  const rows = [q("a", "t", 1, "Тема", "2026-01-01T00:00:00Z"), q("a", "t", 1, "Тема", "2026-01-01T00:00:00Z")];
  assert.equal(selectAttemptQuestions(rows, "all").length, 1);
  assert.equal(selectAttemptQuestions(rows, 30).length, 1);
});

test("count=all берёт больше 1000 вопросов (нет обрезки до страницы PostgREST)", () => {
  const rows = bank(2500);
  assert.equal(selectAttemptQuestions(rows, "all").length, 2500);
});

test("синонимы count: all / full / 0 / * — полный проход, число — выборка", () => {
  assert.equal(parseAttemptCount("all"), "all");
  assert.equal(parseAttemptCount("FULL"), "all");
  assert.equal(parseAttemptCount(0), "all");
  assert.equal(parseAttemptCount("0"), "all");
  assert.equal(parseAttemptCount("*"), "all");
  assert.equal(parseAttemptCount(30), 30);
  assert.equal(parseAttemptCount("30"), 30);
  assert.equal(parseAttemptCount(null), null);
  assert.equal(isFullBankCount("all"), true);
  assert.equal(isFullBankCount(30), false);
});

test("сравнение вопросов устойчиво к отсутствию темы и даты", () => {
  const withTopic = q("a", "t", 1, "Тема", "2026-01-01T00:00:00Z");
  const withoutTopic = { id: "b", topic_id: null, created_at: null };
  assert.ok(compareAttemptQuestions(withTopic, withoutTopic) < 0);
  assert.ok(compareAttemptQuestions(withoutTopic, withTopic) > 0);
});

test("группировка по темам: порядок тем и вопросы внутри тем", () => {
  const rows = [
    q("b2", "t-b", 2, "Бета", "2026-01-02T00:00:00Z"),
    q("a2", "t-a", 1, "Альфа", "2026-01-02T00:00:00Z"),
    q("a1", "t-a", 1, "Альфа", "2026-01-01T00:00:00Z"),
  ];
  const groups = groupAttemptQuestions(rows);
  assert.deepEqual(groups.map((g) => g.topic_id), ["t-a", "t-b"]);
  assert.deepEqual(groups.map((g) => g.title), ["Альфа", "Бета"]);
  assert.deepEqual(groups[0].question_ids, ["a1", "a2"]);
  assert.deepEqual(groups[1].question_ids, ["b2"]);
  // Каждый вопрос ровно в одной группе.
  const flat = groups.flatMap((g) => g.question_ids);
  assert.equal(flat.length, 3);
  assert.equal(new Set(flat).size, 3);
});

test("группы покрывают ровно выбранные вопросы попытки", () => {
  const rows = bank(40);
  const selected = selectAttemptQuestions(rows, "all");
  const groups = groupAttemptQuestions(selected);
  assert.equal(groups.flatMap((g) => g.question_ids).length, 40);
  assert.deepEqual(
    groups.flatMap((g) => g.question_ids).slice().sort(),
    selected.map((row) => row.id).sort(),
  );
});

test("fetchAllRowsPaged дочитывает хвост больше страницы и не теряет строки", async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => ({ id: `q${i + 1}` }));
  const requested = [];
  const collected = await fetchAllRowsPaged(({ limit, offset }) => {
    requested.push({ limit, offset });
    return rows.slice(offset, offset + limit);
  }, 1000);
  assert.equal(collected.length, 2500);
  assert.deepEqual(collected.map((row) => row.id), rows.map((row) => row.id));
  // 2500 строк = 1000 + 1000 + 500: цикл останавливается на неполной странице,
  // лишний запрос за границей банка не нужен.
  assert.deepEqual(requested.map((page) => page.offset), [0, 1000, 2000]);
  assert.equal(requested.length, 3);
});

test("fetchAllRowsPaged останавливается на пустой банке", async () => {
  let calls = 0;
  const collected = await fetchAllRowsPaged(() => { calls++; return []; }, 1000);
  assert.deepEqual(collected, []);
  assert.equal(calls, 1);
});
