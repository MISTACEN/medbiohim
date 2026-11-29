import test from "node:test";
import assert from "node:assert/strict";

import { publicTicketQuestions } from "../src/routes/tickets-public.ts";

test("билеты: эталон не уходит клиенту в вопросах (P-125)", () => {
  const questions = [
    { id: "q1", text: "Строение нефрона", answer: "Эталон", correct: ["a"], explanation: "Разбор" },
    { id: "q2", text: "Типы эпителия", correct_answer: "Эталон", solution: "Решение" },
  ];
  const result = publicTicketQuestions(questions);
  assert.deepEqual(result, [
    { id: "q1", text: "Строение нефрона", explanation: "Разбор" },
    { id: "q2", text: "Типы эпителия" },
  ]);
});

test("билеты: формулировки и служебные поля не теряются", () => {
  const questions = [{ id: "q1", text: "Вопрос", subject_slug: "histology", order_index: 3 }];
  assert.deepEqual(publicTicketQuestions(questions), questions);
});

test("билеты: не-массив вопросов возвращается как есть", () => {
  assert.equal(publicTicketQuestions(null), null);
  const object = { a: 1 };
  assert.deepEqual(publicTicketQuestions(object), object);
});
