import { describe, expect, it } from "vitest";

import {
  answerToTokenMap,
  buildMatchingTask,
  gradeMatching,
  parseMatchingBlock,
  resolveRightOption,
} from "@/lib/chemistry/matching-pairs";

const LEFT = ["Окончание (заместительная номенклатура)", "1. -аль", "2. -оат"];
const RIGHT = ["Класс соединений", "А. карбоновая кислота", "Б. амин", "В. альдегид", "Г. простой эфир", "Д. сложный эфир"];

describe("разбор блока соответствия из методички", () => {
  it("выносит заголовки, номера и буквы в модель задания", () => {
    const block = parseMatchingBlock(LEFT, RIGHT);
    expect(block.leftTitle).toBe("Окончание (заместительная номенклатура)");
    expect(block.rightTitle).toBe("Класс соединений");
    expect(block.items).toEqual([
      { id: "1", label: "-аль" },
      { id: "2", label: "-оат" },
    ]);
    expect(block.options.map((option) => option.id)).toEqual(["А", "Б", "В", "Г", "Д"]);
    expect(block.options[2]).toEqual({ id: "В", label: "альдегид" });
    expect(block.allowReuse).toBe(true);
  });

  it("сам придумывает буквы и id, если нумерации в блоке нет", () => {
    const block = parseMatchingBlock(["альдегид", "кетон"], ["восстановитель", "окислитель"]);
    expect(block.items).toEqual([
      { id: "pos-1", label: "альдегид" },
      { id: "pos-2", label: "кетон" },
    ]);
    expect(block.options).toEqual([
      { id: "А", label: "восстановитель" },
      { id: "Б", label: "окислитель" },
    ]);
  });
});

describe("построение задания с эталоном", () => {
  it("сопоставляет ключ «В|Д» пунктам по порядку", () => {
    const { task, problems } = buildMatchingTask(LEFT, RIGHT, "В|Д");
    expect(problems).toEqual([]);
    expect(task.expected).toEqual({ "1": "В", "2": "Д" });
  });

  it("понимает пары «1-В; 2-Д», массив букв и подписи вариантов", () => {
    expect(buildMatchingTask(LEFT, RIGHT, "1-В; 2-Д").task.expected).toEqual({ "1": "В", "2": "Д" });
    expect(buildMatchingTask(LEFT, RIGHT, ["В", "Д"]).task.expected).toEqual({ "1": "В", "2": "Д" });
    expect(buildMatchingTask(LEFT, RIGHT, "альдегид|сложный эфир").task.expected).toEqual({ "1": "В", "2": "Д" });
    expect(resolveRightOption(parseMatchingBlock(LEFT, RIGHT), "3")?.id).toBe("В");
  });

  it("не падает, если ключ неполный или содержит неизвестную букву", () => {
    const { task, problems } = buildMatchingTask(LEFT, RIGHT, "В|Я");
    expect(task.expected).toEqual({ "1": "В" });
    expect(problems).toHaveLength(1);
    expect(problems[0]).toMatch(/Правый вариант «Я»/);
  });

  it("принимает объект «id → токен» и лишние пробелы", () => {
    const block = parseMatchingBlock(LEFT, RIGHT);
    expect(answerToTokenMap(block, { "1": " В ", "2": "Д" })).toEqual({ "1": "В", "2": "Д" });
  });
});

describe("проверка соответствия", () => {
  const { task } = buildMatchingTask(LEFT, RIGHT, "В|Д");

  it("засчитывает все верные пары", () => {
    const grade = gradeMatching(task, "В|Д");
    expect(grade.correct).toBe(true);
    expect(grade.hits).toBe(2);
    expect(grade.percent).toBe(100);
    expect(grade.errors).toEqual([]);
    expect(grade.feedback).toBe("Все пары верны (2 из 2).");
  });

  it("даёт частичный зачёт и показывает, где ошибка", () => {
    const grade = gradeMatching(task, ["В", "А"]);
    expect(grade.correct).toBe(false);
    expect(grade.hits).toBe(1);
    expect(grade.score).toBe(0.5);
    expect(grade.percent).toBe(50);
    expect(grade.pairs[1]).toMatchObject({
      leftId: "2",
      given: "А",
      expected: "Д",
      ok: false,
    });
    expect(grade.errors[0]).toMatch(/Выбрано «карбоновая кислота», верно «сложный эфир»/);
    expect(grade.feedback).toMatch(/Верно 1 из 2 пар/);
  });

  it("находит пару по подписи варианта, а не только по букве", () => {
    const grade = gradeMatching(task, "1-В; 2-сложный эфир");
    expect(grade.correct).toBe(true);
  });

  it("запрещает повтор варианта, если задание не разрешает повторы", () => {
    const strict = buildMatchingTask(LEFT, RIGHT, "В|Д", { allowReuse: false }).task;
    const grade = gradeMatching(strict, "В|В");
    expect(grade.correct).toBe(false);
    expect(grade.hits).toBe(1);
    expect(grade.pairs[1].message).toMatch(/уже использован в пункте «1»/);
  });

  it("разрешает повторы, если эталон сам использует одну букву дважды", () => {
    const shared = buildMatchingTask(LEFT, RIGHT, "В|В", { allowReuse: false }).task;
    expect(gradeMatching(shared, "В|В").correct).toBe(true);
  });

  it("сообщает о пустом ответе, а не молча ставит ноль", () => {
    const grade = gradeMatching(task, "");
    expect(grade.correct).toBe(false);
    expect(grade.hits).toBe(0);
    expect(grade.errors).toHaveLength(2);
    expect(grade.errors[0]).toMatch(/Нет ответа/);
  });
});
