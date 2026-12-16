import { describe, expect, it } from "vitest";
import {
  QUESTION_VERSION_FIELDS,
  diffQuestion,
  questionFieldText,
  rollbackQuestionPatch,
  snapshotQuestion,
} from "../src/lib/question-versions";

/**
 * У-804: версии и откат учебных вопросов — снимок формулировки, вариантов,
 * эталона и критериев проверки плюс diff «версия → сейчас».
 */

const BASE = {
  id: "11111111-2222-4333-8444-555555555555",
  subject_id: "s-1",
  module_id: "m-1",
  topic_id: "t-1",
  type: "mcq",
  text: "Какой газ переносит гемоглобин?",
  answer: "2",
  options: [
    { label: "Азот", correct: false },
    { label: "Кислород", correct: true },
    { label: "Гелий", correct: false },
  ],
  answer_pattern: null,
  solution_steps: null,
  difficulty: 2,
  is_published: true,
  archived_at: null,
  source_key: "bank:p1",
};

describe("snapshotQuestion", () => {
  it("держит только поля версии: формулировка, варианты, эталон и критерии", () => {
    const snapshot = snapshotQuestion({ ...BASE, id: "x", created_at: "2026-12-16", media: ["m.png"] });
    expect(Object.keys(snapshot).sort()).toEqual([...QUESTION_VERSION_FIELDS].sort());
    expect(snapshot).not.toHaveProperty("id");
    expect(snapshot).not.toHaveProperty("media");
    expect(snapshot.answer).toBe("2");
    expect(snapshot.options).toHaveLength(3);
  });

  it("отсутствующие поля получают ровные значения, чтобы не было ложных отличий", () => {
    const a = snapshotQuestion({ text: "Вопрос", type: "short_answer" });
    const b = snapshotQuestion({ text: "Вопрос", type: "short_answer", options: null, answer_pattern: null, difficulty: null });
    expect(a.options).toEqual([]);
    expect(b.options).toEqual([]);
    expect(diffQuestion(a, b)).toEqual([]);
  });

  it("хранит критерии обоих свободных типов", () => {
    const short = snapshotQuestion({ ...BASE, type: "short_answer", answer_pattern: { any_order: true } });
    expect(short.answer_pattern).toEqual({ any_order: true });
    const long = snapshotQuestion({
      ...BASE,
      type: "long_answer",
      solution_steps: [{ text: "Секретируют обкладочные клетки", keywords: ["обкладочн"] }],
    });
    expect(long.solution_steps).toEqual([{ text: "Секретируют обкладочные клетки", keywords: ["обкладочн"] }]);
  });
});

describe("diffQuestion", () => {
  it("одинаковые снимки — изменений нет", () => {
    expect(diffQuestion(BASE, { ...BASE })).toEqual([]);
  });

  it("правка формулировки и эталона — две строки с подписями полей", () => {
    const rows = diffQuestion(BASE, { ...BASE, text: "Какой газ переносит гемоглобин эритроцитов?", answer: "1" });
    expect(rows.map((row) => row.field)).toEqual(["text", "answer"]);
    expect(rows[0].label).toBe("Формулировка");
    expect(rows[0].before).toContain("Какой газ переносит гемоглобин?");
    expect(rows[0].after).toContain("эритроцитов");
    expect(rows[1]).toMatchObject({ label: "Эталон ответа", before: "2", after: "1" });
  });

  it("варианты: добавленные и удалённые, смена верного варианта видна", () => {
    const after = {
      ...BASE,
      options: [
        { label: "Кислород", correct: false },
        { label: "Углекислый газ", correct: true },
      ],
    };
    const rows = diffQuestion(BASE, after);
    const options = rows.find((row) => row.field === "options");
    expect(options).toBeTruthy();
    expect(options!.added).toEqual(expect.arrayContaining(["✓ Углекислый газ", "· Кислород"]));
    expect(options!.removed).toEqual(expect.arrayContaining(["✓ Кислород", "· Азот", "· Гелий"]));
    expect(options!.label).toBe("Варианты ответа");
  });

  it("критерий короткого ответа и шаги развёрнутого — отдельные поля diff", () => {
    const before = { ...BASE, type: "short_answer", answer_pattern: { any_order: false } };
    const after = { ...BASE, type: "short_answer", answer_pattern: { any_order: true } };
    const rows = diffQuestion(before, after);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      field: "answer_pattern",
      label: "Критерий короткого ответа",
      before: "порядок важен",
      after: "порядок не важен",
    });

    const stepsBefore = { ...BASE, type: "long_answer", solution_steps: [{ text: "Шаг 1", keywords: ["a"] }] };
    const stepsAfter = {
      ...BASE,
      type: "long_answer",
      solution_steps: [
        { keywords: ["a"], text: "Шаг 1" },
        { text: "Шаг 2", keywords: ["b", "c"] },
      ],
    };
    const steps = diffQuestion(stepsBefore, stepsAfter);
    expect(steps.map((row) => row.field)).toEqual(["solution_steps"]);
    expect(steps[0].before).toContain("1. Шаг 1 — a");
    expect(steps[0].after).toContain("2. Шаг 2 — b, c");
  });

  it("порядок ключей в jsonb не даёт ложного отличия", () => {
    const rows = diffQuestion(
      { ...BASE, solution_steps: [{ text: "Шаг 1", keywords: ["a"] }] },
      { ...BASE, solution_steps: [{ keywords: ["a"], text: "Шаг 1" }] },
    );
    expect(rows).toEqual([]);
  });

  it("публикация — отдельное поле diff: булево читается словами", () => {
    const rows = diffQuestion({ ...BASE, is_published: true }, { ...BASE, is_published: false });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ field: "is_published", before: "да", after: "нет" });
  });

  it("длинный текст в diff обрезается", () => {
    const long = "а".repeat(2000);
    const rows = diffQuestion({ ...BASE, answer: "коротко" }, { ...BASE, answer: long });
    expect(rows[0].after.length).toBeLessThan(700);
    expect(rows[0].after.endsWith("…")).toBe(true);
  });
});

describe("rollbackQuestionPatch", () => {
  it("возвращает только колонки версии, включая критерии", () => {
    const patch = rollbackQuestionPatch({
      ...BASE,
      answer_pattern: { any_order: true },
      solution_steps: null,
      id: "чужой",
      created_at: "2026-12-16",
    });
    expect(patch).not.toHaveProperty("id");
    expect(patch).not.toHaveProperty("created_at");
    expect(patch).toMatchObject({ text: BASE.text, answer: "2", answer_pattern: { any_order: true }, solution_steps: null });
    expect(Object.keys(patch).sort()).toEqual([...QUESTION_VERSION_FIELDS].sort());
  });

  it("пустой или битый снимок — пустой патч", () => {
    expect(rollbackQuestionPatch(null)).toEqual({});
    expect(rollbackQuestionPatch([])).toEqual({});
    expect(rollbackQuestionPatch("строка")).toEqual({});
  });
});

describe("questionFieldText", () => {
  it("короткий ответ: пустой критерий — прочерк", () => {
    expect(questionFieldText("answer_pattern", null)).toBe("—");
    expect(questionFieldText("answer_pattern", { any_order: true })).toBe("порядок не важен");
  });

  it("шаги развёрнутого ответа нумеруются", () => {
    expect(
      questionFieldText("solution_steps", [
        { text: "Шаг 1", keywords: ["a", "b"] },
        { text: "Шаг 2", keywords: [] },
      ]),
    ).toBe("1. Шаг 1 — a, b\n2. Шаг 2");
    expect(questionFieldText("solution_steps", [])).toBe("—");
  });
});
