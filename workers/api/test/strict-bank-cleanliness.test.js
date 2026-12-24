/**
 * S1-F — контракт чистоты банков в строгих режимах.
 *
 * Проверяет по исходникам воркера инварианты, на которых держится строгий
 * экзаменационный режим: архивные вопросы не участвуют в сборках тестов,
 * билеты собираются только из опубликованных билетных вопросов и честно
 * отвечают 404, когда подходящих вопросов нет.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

const read = (path) => readFile(new URL(path, import.meta.url), "utf8");

test("строгий режим тестов не видит архивных вопросов", async () => {
  const shared = await read("../src/routes/tests/shared.ts");
  // Вопросы присоединяются через questions!inner и фильтруются по archived_at.
  assert.match(shared, /questions!inner/);
  assert.match(shared, /\.is\("question\.archived_at", null\)/);
});

test("билеты собираются только из опубликованных билетных вопросов", async () => {
  const tickets = await read("../src/routes/tickets.ts");
  assert.match(tickets, /\.eq\("is_published", true\)/);
  assert.match(tickets, /\.eq\("for_ticket", true\)/);
  // Пустой банк — честный 404, а не «билет из ничего».
  assert.match(tickets, /NO_TICKET_QUESTIONS/);
});

test("билетный банк считает только подходящие вопросы", async () => {
  const tickets = await read("../src/routes/tickets.ts");
  // banks: количество считается по опубликованным билетным вопросам предмета.
  assert.match(tickets, /\.eq\("is_published", true\)\s*\n\s*\.eq\("for_ticket", true\)/);
});

test("план подготовки детерминирован и без ИИ (строгий режим не зависит от квот)", async () => {
  const plan = await read("../src/routes/study-prep/plan/01-plan.ts");
  assert.doesNotMatch(plan, /aiChat|generateAiCompletion|workersAiComplete/);
  assert.match(plan, /generated_by: "rules"/);
});
