import { describe, expect, it } from "vitest";

/**
 * Том III (MVP): метрика «открыл совет → дошёл до верного ответа».
 *
 * Метрика должна быть честной в двух направлениях: не записывать в успех того,
 * кто разбор открыл и не ответил, и не пересчитывать исход по более поздним
 * ответам (первый ответ после разбора — тот, который показывает, помогло ли).
 */
import { explainHelpfulness } from "../src/lib/ai-help";

const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const Q1 = "aaaaaaaa-1111-4111-8111-111111111111";
const Q2 = "bbbbbbbb-2222-4222-8222-222222222222";

const call = (user: string, question: string, at: string) => ({ user_id: user, question_id: question, created_at: at });
const answer = (user: string, question: string, isCorrect: boolean, at: string) => ({
  user_id: user,
  question_id: question,
  is_correct: isCorrect,
  answered_at: at,
});

describe("полезность объяснений", () => {
  it("верный ответ после разбора — помогло", () => {
    const r = explainHelpfulness(
      [call(U1, Q1, "2026-12-15T10:00:00Z")],
      [answer(U1, Q1, true, "2026-12-15T10:05:00Z")],
    );
    expect(r).toMatchObject({ calls: 1, helped: 1, checked: 1, rate: 100 });
  });

  it("неверный ответ после разбора — не помогло", () => {
    const r = explainHelpfulness(
      [call(U1, Q1, "2026-12-15T10:00:00Z")],
      [answer(U1, Q1, false, "2026-12-15T10:05:00Z")],
    );
    expect(r).toMatchObject({ calls: 1, helped: 0, checked: 1, rate: 0 });
  });

  it("ответ до разбора не считается: разбор был уже после", () => {
    const r = explainHelpfulness(
      [call(U1, Q1, "2026-12-15T10:00:00Z")],
      [answer(U1, Q1, true, "2026-12-15T09:00:00Z")],
    );
    expect(r).toMatchObject({ calls: 1, helped: 0, checked: 0, rate: null });
  });

  it("разбор открыли, но не ответили — «ещё не проверено», процент null", () => {
    const r = explainHelpfulness([call(U1, Q1, "2026-12-15T10:00:00Z")], []);
    expect(r).toMatchObject({ calls: 1, helped: 0, checked: 0, rate: null });
  });

  it("десять открытий одного разбора — один вопрос, а не десять успехов", () => {
    const calls = Array.from({ length: 10 }, (_, i) => call(U1, Q1, `2026-12-15T1${i}:00:00Z`));
    const r = explainHelpfulness(calls, [answer(U1, Q1, true, "2026-12-15T23:00:00Z")]);
    expect(r).toMatchObject({ calls: 1, helped: 1, checked: 1 });
  });

  it("идёт первый ответ после разбора, поздние не пересчитывают исход", () => {
    const r = explainHelpfulness(
      [call(U1, Q1, "2026-12-15T10:00:00Z")],
      [
        answer(U1, Q1, false, "2026-12-15T10:10:00Z"),
        answer(U1, Q1, true, "2026-12-15T11:00:00Z"),
      ],
    );
    expect(r).toMatchObject({ helped: 0, checked: 1, rate: 0 });
  });

  it("разные студенты и вопросы считаются отдельно", () => {
    const r = explainHelpfulness(
      [call(U1, Q1, "2026-12-15T10:00:00Z"), call(U2, Q1, "2026-12-15T10:00:00Z"), call(U1, Q2, "2026-12-15T10:00:00Z")],
      [
        answer(U1, Q1, true, "2026-12-15T10:05:00Z"),
        answer(U2, Q1, false, "2026-12-15T10:05:00Z"),
      ],
    );
    expect(r).toMatchObject({ calls: 3, helped: 1, checked: 2, rate: 50 });
  });

  it("мусор в строках не ломает расчёт", () => {
    const r = explainHelpfulness(
      [{ user_id: null, question_id: Q1 }, { user_id: U1, question_id: null }, { user_id: U1, question_id: Q1, created_at: "не дата" }],
      [{ user_id: U1, question_id: Q1, is_correct: true }],
    );
    expect(r).toMatchObject({ calls: 0, helped: 0, checked: 0, rate: null });
  });
});
