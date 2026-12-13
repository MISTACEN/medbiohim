import test from "node:test";
import assert from "node:assert/strict";

import { attachCases, attachQuestionCases, loadCasesForQuestions } from "../src/lib/cases.ts";

/**
 * Кейсы (механика №5): условие должно доезжать до вопроса, но его отсутствие
 * не имеет права ломать тренировку или попытку.
 */
function fakeDb(rows, error = null) {
  return { rpc: () => Promise.resolve({ data: rows, error }) };
}

test("loadCasesForQuestions собирает карту по question_id", async () => {
  const map = await loadCasesForQuestions(
    fakeDb([{ question_id: "q1", case_id: "c1", title: "Кейс", stem: "Условие", media: [] }]),
    ["q1", "q2", "q1"],
  );
  assert.equal(map.size, 1);
  assert.equal(map.get("q1")?.title, "Кейс");
  assert.equal(map.get("q2"), undefined);
});

test("loadCasesForQuestions молчит без id и на ошибке RPC", async () => {
  assert.equal((await loadCasesForQuestions(fakeDb([]), [])).size, 0);
  assert.equal((await loadCasesForQuestions(fakeDb([], { message: "boom" }), ["q1"])).size, 0);
});

test("attachCases не трогает вопросы без кейса", () => {
  const items = [{ id: "q1" }, { id: "q2" }];
  const result = attachCases(items, new Map([["q1", { id: "c1", title: "Кейс", stem: "Условие", media: [] }]]));
  assert.deepEqual(result[0].case?.id, "c1");
  assert.equal("case" in result[1], false);
});

test("attachQuestionCases подкладывает условие в объекты вопросов", async () => {
  const questions = [{ id: "q1" }, { id: "q2" }];
  await attachQuestionCases(
    fakeDb([{ question_id: "q2", case_id: "c2", title: "Нервная ткань", stem: "Рассмотрите препараты", media: [] }]),
    questions,
  );
  assert.equal(questions[1].case?.id, "c2");
  assert.equal("case" in questions[0], false);
});
