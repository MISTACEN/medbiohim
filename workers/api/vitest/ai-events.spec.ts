import { describe, expect, it } from "vitest";

/**
 * События AI-контура: серии провалов.
 *
 * Главное правило — «подряд» значит в хронологии и обнуляется верным ответом.
 * Если это сломать, студент получит подсказку по вопросу, который давно закрыл,
 * и перестанет ей верить.
 */
import { answerEventsFromResults, hintRows, wrongStreaks, type AiEventRow } from "../src/lib/ai-events";

const U = "11111111-1111-4111-8111-111111111111";
const Q = "aaaaaaaa-1111-4111-8111-111111111111";
const Q2 = "bbbbbbbb-2222-4222-8222-222222222222";

const ev = (kind: string, at: string, question = Q, user = U): AiEventRow => ({
  kind, user_id: user, question_id: question, created_at: at,
});

describe("серии провалов по вопросу", () => {
  it("два неверных подряд дают подсказку", () => {
    const s = wrongStreaks([ev("answer_wrong", "2026-12-15T10:00:00Z"), ev("answer_wrong", "2026-12-15T10:05:00Z")]);
    expect(hintRows(s)).toEqual([{ user_id: U, question_id: Q, wrong_streak: 2 }]);
  });

  it("верный ответ обнуляет серию", () => {
    const s = wrongStreaks([
      ev("answer_wrong", "2026-12-15T10:00:00Z"),
      ev("answer_wrong", "2026-12-15T10:05:00Z"),
      ev("answer_right", "2026-12-15T10:10:00Z"),
    ]);
    expect(hintRows(s)).toEqual([]);
  });

  it("провал после верного начинает серию заново", () => {
    const s = wrongStreaks([
      ev("answer_wrong", "2026-12-15T10:00:00Z"),
      ev("answer_right", "2026-12-15T10:05:00Z"),
      ev("answer_wrong", "2026-12-15T10:10:00Z"),
    ]);
    expect([...s.values()][0].wrong_streak).toBe(1);
  });

  it("порядок берётся по времени, а не по порядку в массиве", () => {
    // Верный ответ был до провалов, поэтому серия из двух провалов сохраняется.
    const s = wrongStreaks([
      ev("answer_wrong", "2026-12-15T10:05:00Z"),
      ev("answer_right", "2026-12-15T09:00:00Z"),
      ev("answer_wrong", "2026-12-15T10:00:00Z"),
    ]);
    expect(hintRows(s)).toEqual([{ user_id: U, question_id: Q, wrong_streak: 2 }]);
  });

  it("открытый разбор серию не увеличивает", () => {
    const s = wrongStreaks([
      ev("answer_wrong", "2026-12-15T10:00:00Z"),
      ev("explain_opened", "2026-12-15T10:01:00Z"),
      ev("explain_opened", "2026-12-15T10:02:00Z"),
    ]);
    expect([...s.values()][0].wrong_streak).toBe(1);
  });

  it("накопленная серия продолжается новыми событиями", () => {
    const pair = `${U}|${Q}`;
    const s = wrongStreaks([ev("answer_wrong", "2026-12-15T10:00:00Z")], { [pair]: 2 });
    expect(hintRows(s)).toEqual([{ user_id: U, question_id: Q, wrong_streak: 3 }]);
  });

  it("вопросы и студенты считаются раздельно", () => {
    const s = wrongStreaks([
      ev("answer_wrong", "2026-12-15T10:00:00Z", Q),
      ev("answer_wrong", "2026-12-15T10:01:00Z", Q2),
    ]);
    expect(hintRows(s).length).toBe(0);
  });

  it("мусорные строки игнорируются", () => {
    const s = wrongStreaks([{ kind: "answer_wrong" }, { kind: "answer_wrong", user_id: U }, ev("answer_right", "2026-12-15T10:00:00Z")]);
    expect(hintRows(s)).toEqual([]);
  });

  it("ответ теста приводится к событию того же правила", () => {
    const events = answerEventsFromResults([
      { user_id: U, question_id: Q, is_correct: false, answered_at: "2026-12-15T10:00:00Z" },
      { user_id: U, question_id: Q, is_correct: true, answered_at: "2026-12-15T10:05:00Z" },
    ]);
    expect(events.map((e) => e.kind)).toEqual(["answer_wrong", "answer_right"]);
  });

  it("серия собирается из практикума и теста вместе", () => {
    // Провал в практике + провал в тесте = два подряд, хотя пути записи разные.
    const practice = [ev("answer_wrong", "2026-12-15T10:00:00Z")];
    const tested = answerEventsFromResults([
      { user_id: U, question_id: Q, is_correct: false, answered_at: "2026-12-15T09:00:00Z" },
    ]);
    expect(hintRows(wrongStreaks([...practice, ...tested]))).toEqual([{ user_id: U, question_id: Q, wrong_streak: 2 }]);
  });

  it("верный ответ в тесте обнуляет серию практикума", () => {
    const practice = [ev("answer_wrong", "2026-12-15T10:00:00Z"), ev("answer_wrong", "2026-12-15T10:05:00Z")];
    const tested = answerEventsFromResults([
      { user_id: U, question_id: Q, is_correct: true, answered_at: "2026-12-15T11:00:00Z" },
    ]);
    expect(hintRows(wrongStreaks([...practice, ...tested]))).toEqual([]);
  });

  it("строки без времени или пары отбрасываются", () => {
    expect(answerEventsFromResults([{ user_id: U }, { question_id: Q }, {}])).toEqual([]);
  });

  it("порог подсказки можно поднять", () => {
    const s = wrongStreaks([ev("answer_wrong", "2026-12-15T10:00:00Z"), ev("answer_wrong", "2026-12-15T10:05:00Z")]);
    expect(hintRows(s, 3)).toEqual([]);
  });
});
