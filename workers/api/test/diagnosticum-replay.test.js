/**
 * B-145: POST /diagnosticum/answer идемпотентен по attempt_id.
 *
 * Двойной клик, авто-отправка по таймеру и retry после обрыва приходят с тем
 * же id — второй запрос должен вернуть сохранённый результат, а не 409.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import path from "node:path";

import { replayAnswer } from "../src/routes/diagnosticum/replay.ts";

const ROOT = path.resolve(import.meta.dirname, "../../..");
const read = (relative) => readFile(path.join(ROOT, relative), "utf8");

function attempt(overrides = {}) {
  return {
    id: "attempt-1",
    mode: "complex",
    section: "Кровь",
    guide_key: "g1",
    answers: { parts: {} },
    question: { prompt: "Определи препарат", parts: [] },
    hints: [],
    hints_used: 1,
    answered_at: "2026-12-04T10:00:00.000Z",
    created_at: "2026-12-04T09:59:00.000Z",
    correct: true,
    score: 90,
    feedback: {
      parts: [{ part_id: "p1", correct: true, missing: [], extra: [], explanation: "" }],
      guide_key: "g1",
    },
    ...overrides,
  };
}

test("B-145: повторная доставка ответа возвращает сохранённый результат", () => {
  const replay = replayAnswer(attempt());

  assert.ok(replay, "отвеченная попытка должна давать повтор результата");
  assert.equal(replay.replayed, true);
  assert.equal(replay.correct, true);
  assert.equal(replay.score, 90);
  assert.equal(replay.hints_used, 1);
  assert.equal(replay.guide_key, "g1");
  assert.equal(replay.parts.length, 1);
});

test("B-145: экзамен повторяется без разбора и эталона", () => {
  const replay = replayAnswer(attempt({
    mode: "exam",
    guide_key: "exam:1",
    feedback: { score: 50, parts_correct: { p1: true } },
  }));

  assert.ok(replay);
  assert.equal(replay.exam, true);
  assert.equal(replay.hints_used, 0);
  assert.equal(replay.correct, true);
  assert.equal(Object.hasOwn(replay, "parts"), false);
  assert.equal(Object.hasOwn(replay, "guide_key"), false);
});

test("B-145: неотвеченная попытка и старая запись без разбора — не повтор", () => {
  assert.equal(replayAnswer(attempt({ answered_at: null })), null);
  assert.equal(replayAnswer(attempt({ feedback: null })), null);
});

test("B-145: маршрут /answer использует повтор до 409", async () => {
  const source = await read("workers/api/src/routes/diagnosticum/session.ts");
  const answered = source.slice(source.indexOf("if (attempt.answered_at)"));
  assert.ok(answered.includes("replayAnswer(attempt)"), "нужен повтор сохранённого результата");
  assert.ok(
    answered.indexOf("replayAnswer(attempt)") < answered.indexOf('fail("CONFLICT"'),
    "повтор проверяется раньше 409",
  );
  // Гонка: условный UPDATE вернул 0 строк — сохранённый итог отдаётся и здесь.
  assert.ok(source.includes('saved.code === "CONFLICT"'), "гонка после записи отдаёт сохранённый результат");
});
