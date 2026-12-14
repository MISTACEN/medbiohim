/**
 * У-747: разбор завершённой попытки.
 *
 * Проверяется то, что нельзя заметить глазами до жалобы студента:
 *  - состав берётся по снимку попытки (вопрос, добавленный в тест позже, не
 *    появляется в разборе уже сданной попытки);
 *  - порядок — как в снимке, а не как в базе;
 *  - эталон и верные варианты раскрываются, ответ студента и вердикт приходят
 *    из `test_answers` именно этой попытки;
 *  - вопрос без опубликованности/в архиве в разбор не попадает;
 *  - соответствия приходят с правой колонкой (`match_right`), иначе разбор
 *    «сопоставьте» нечего показывать.
 */
import { describe, expect, test } from "vitest";

// `match_right` — массив перемешанных подписей правой колонки (string[]), не объектов.

import { buildReviewQuestions, snapshotQuestionIds } from "../src/lib/attempt-review";

const Q1 = "11111111-1111-4111-8111-111111111111";
const Q2 = "22222222-2222-4222-8222-222222222222";
const Q3 = "33333333-3333-4333-8333-333333333333";

function link(id: string, overrides: Record<string, unknown> = {}) {
  return {
    question: {
      id,
      type: "mcq",
      text: `Вопрос ${id.slice(0, 1)}`,
      answer: "2",
      is_published: true,
      archived_at: null,
      options: [
        { key: "a", label: "неверный" },
        { key: "b", label: "верный" },
      ],
      explanation: "потому что так",
      media: null,
      ...overrides,
    },
  };
}

describe("snapshotQuestionIds", () => {
  test("строки, объекты с id и с question_id", () => {
    expect(snapshotQuestionIds([Q1, { id: Q2 }, { question_id: Q3 }])).toEqual([Q1, Q2, Q3]);
  });

  test("мусор и отсутствие снимка не ломают разбор", () => {
    expect(snapshotQuestionIds(null)).toEqual([]);
    expect(snapshotQuestionIds([null, 42, { id: "не-uuid" }, ""])).toEqual([]);
  });
});

describe("buildReviewQuestions", () => {
  test("эталон и верные варианты раскрываются, ответ студента подтягивается", () => {
    const [q] = buildReviewQuestions(
      [link(Q1)],
      [{ question_id: Q1, answer_text: "a", is_correct: false, score: 0 }],
      [Q1],
    );
    expect(q.answer).toBe("2");
    expect(q.user_answer).toBe("неверный");
    expect(q.is_correct).toBe(false);
    expect(q.options.some((o: any) => o.correct === true)).toBe(true);
    expect(q.explanation).toBe("потому что так");
    expect(q.answered).toBe(true);
  });

  test("вопрос вне снимка попытки в разбор не попадает", () => {
    const questions = buildReviewQuestions([link(Q1), link(Q2)], [], [Q1]);
    expect(questions.map((q) => q.id)).toEqual([Q1]);
  });

  test("порядок берётся из снимка, а не из порядка базы", () => {
    const questions = buildReviewQuestions([link(Q1), link(Q2)], [], [Q2, Q1]);
    expect(questions.map((q) => q.id)).toEqual([Q2, Q1]);
  });

  test("неопубликованный и архивный вопрос не показывается", () => {
    const questions = buildReviewQuestions(
      [link(Q1, { is_published: false }), link(Q2, { archived_at: "2026-12-01" })],
      [],
      [Q1, Q2],
    );
    expect(questions).toEqual([]);
  });

  test("без ответа студента вопрос остаётся в разборе с пустым вердиктом", () => {
    const [q] = buildReviewQuestions([link(Q1)], [], [Q1]);
    expect(q.user_answer).toBeNull();
    expect(q.is_correct).toBeNull();
    expect(q.answered).toBe(false);
  });

  test("вопрос без эталона не получает выдуманный ответ", () => {
    const [q] = buildReviewQuestions([link(Q1, { answer: "", options: [] })], [], [Q1]);
    expect(q.answer).toBeNull();
  });

  test("ответ студента показывается подписью, а не ключом варианта", () => {
    const [q] = buildReviewQuestions(
      [link(Q1)],
      [{ question_id: Q1, answer_text: "a", is_correct: false }],
      [Q1],
    );
    expect(q.user_answer).toBe("неверный");
  });

  test("мультивыбор раскрывается по всем ключам, неизвестное значение остаётся как есть", () => {
    const [q] = buildReviewQuestions(
      [link(Q1)],
      [{ question_id: Q1, answer_text: "a, b, ЧУЖОЕ", is_correct: false }],
      [Q1],
    );
    expect(q.user_answer).toBe("неверный, верный, ЧУЖОЕ");
  });

  test("соответствия отдают правую колонку в match_right", () => {
    const [q] = buildReviewQuestions([
      {
        question: {
          id: Q1,
          type: "matching",
          text: "Установите соответствие",
          answer: "А-1; Б-2",
          is_published: true,
          archived_at: null,
          options: [
            { key: "1", label: "первое", side: "left" },
            { key: "2", label: "второе", side: "left" },
            { key: "А", label: "альфа", side: "right" },
            { key: "Б", label: "бета", side: "right" },
          ],
        },
      },
    ], [], [Q1]);
    const right = q.match_right as string[] | undefined;
    expect(right?.length).toBe(2);
    expect(right).toEqual(expect.arrayContaining(["альфа", "бета"]));
  });
});
