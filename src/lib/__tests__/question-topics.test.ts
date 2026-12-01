import { describe, expect, it } from "vitest";

import {
  UNTITLED_TOPIC,
  firstUnansweredInTopic,
  groupQuestionsByTopic,
  groupsFromServer,
  topicAnswered,
  topicPosition,
} from "@/lib/question-topics";

type Question = { id: string; topic_title?: string | null };

function questions(): Question[] {
  return [
    { id: "q1", topic_title: "Строение атома" },
    { id: "q2", topic_title: "Строение атома" },
    { id: "q3", topic_title: "Химическая связь" },
    { id: "q4", topic_title: null },
    { id: "q5", topic_title: "Строение атома" },
    { id: "q6", topic_title: "  " },
    { id: "q7", topic_title: "Растворы" },
  ];
}

describe("groupQuestionsByTopic", () => {
  it("раскладывает вопросы по темам в порядке первого появления", () => {
    const groups = groupQuestionsByTopic(questions());
    expect(groups.map((group) => group.title)).toEqual([
      "Строение атома",
      "Химическая связь",
      "Растворы",
      UNTITLED_TOPIC,
    ]);
  });

  it("сохраняет вопросы темы и запоминает их индексы в общем списке", () => {
    const groups = groupQuestionsByTopic(questions());
    const atom = groups[0];
    expect(atom.questions.map((question) => question.id)).toEqual(["q1", "q2", "q5"]);
    // Темы могут чередоваться: q5 идёт после q3/q4, но остаётся в своей теме.
    expect(atom.indexes).toEqual([0, 1, 4]);
    expect(atom.count).toBe(3);
    expect(atom.startIndex).toBe(0);
  });

  it("вопросы без темы уходят в конец: пустой title — это «Без темы»", () => {
    const groups = groupQuestionsByTopic(questions());
    const untitled = groups[groups.length - 1];
    expect(untitled.title).toBe(UNTITLED_TOPIC);
    expect(untitled.questions.map((question) => question.id)).toEqual(["q4", "q6"]);
    expect(untitled.indexes).toEqual([3, 5]);
  });

  it("не падает на пустом и не-массиве", () => {
    expect(groupQuestionsByTopic([])).toEqual([]);
    expect(groupQuestionsByTopic(null)).toEqual([]);
    expect(groupQuestionsByTopic(undefined)).toEqual([]);
    expect(groupQuestionsByTopic("nope" as any)).toEqual([]);
  });

  it("сумма вопросов групп равна исходному списку", () => {
    const source = questions();
    const groups = groupQuestionsByTopic(source);
    const total = groups.reduce((sum, group) => sum + group.count, 0);
    expect(total).toBe(source.length);
    const indexes = groups.flatMap((group) => group.indexes).sort((a, b) => a - b);
    expect(indexes).toEqual(source.map((_, index) => index));
  });
});

describe("topicPosition", () => {
  it("находит тему по индексу вопроса", () => {
    const groups = groupQuestionsByTopic(questions());
    const source = questions();

    for (let index = 0; index < source.length; index += 1) {
      const position = topicPosition(groups, index);
      expect(position.total).toBe(groups.length);
      expect(position.index).toBeGreaterThanOrEqual(0);
      const group = groups[position.index];
      const offset = group.indexes.indexOf(index);
      expect(group.questions[offset].id).toBe(source[index].id);
    }
  });

  it("вне диапазона возвращает -1 вместо исключения", () => {
    const groups = groupQuestionsByTopic(questions());
    expect(topicPosition(groups, -1).index).toBe(-1);
    expect(topicPosition(groups, 99).index).toBe(-1);
    expect(topicPosition([], 0)).toEqual({ index: -1, total: 0, group: null });
  });
});

describe("firstUnansweredInTopic", () => {
  it("ведёт к первому неотвеченному вопросу темы, даже если тема чередуется", () => {
    const groups = groupQuestionsByTopic(questions());
    const atom = groups[0];
    const answered = new Set(["q1", "q2"]);
    // q5 — последний вопрос темы в общем списке (индекс 4).
    expect(firstUnansweredInTopic(atom, (question) => answered.has(question.id))).toBe(4);
  });

  it("если тема пройдена — возвращает её первый вопрос", () => {
    const groups = groupQuestionsByTopic(questions());
    expect(firstUnansweredInTopic(groups[1], () => true)).toBe(2);
  });

  it("для пустой группы и null — -1", () => {
    expect(firstUnansweredInTopic(null, () => false)).toBe(-1);
    expect(firstUnansweredInTopic({ title: "x", questions: [], indexes: [], startIndex: 0, count: 0 }, () => false)).toBe(-1);
  });
});

describe("topicAnswered", () => {
  it("считает отвеченные вопросы темы", () => {
    const groups = groupQuestionsByTopic(questions());
    const answered = new Set(["q1", "q5"]);
    expect(topicAnswered(groups[0], (question) => answered.has(question.id))).toBe(2);
    expect(topicAnswered(groups[1], () => false)).toBe(0);
  });
});

describe("groupsFromServer", () => {
  const source = questions();

  it("раскладывает вопросы по серверным группам в их порядке", () => {
    const groups = groupsFromServer(
      [
        { title: "Растворы", question_ids: ["q7"] },
        { title: "Строение атома", question_ids: ["q1", "q5", "q2"] },
      ],
      source,
    );
    expect(groups?.map((group) => group.title)).toEqual(["Растворы", "Строение атома"]);
    // Индексы внутри группы отсортированы по общему списку — так удобнее считать прогресс.
    expect(groups?.[1].indexes).toEqual([0, 1, 4]);
    expect(groups?.[1].questions.map((question) => question.id)).toEqual(["q1", "q2", "q5"]);
    expect(groups?.[1].startIndex).toBe(0);
  });

  it("пропускает группы без совпавших вопросов и пустые id", () => {
    const groups = groupsFromServer(
      [
        { title: "Чужая тема", question_ids: ["nope"] },
        { title: "Строение атома", question_ids: ["q1", "nope"] },
      ],
      source,
    );
    expect(groups?.map((group) => group.title)).toEqual(["Строение атома"]);
    expect(groups?.[0].count).toBe(1);
  });

  it("возвращает null, чтобы вызывающий код сгруппировал сам", () => {
    expect(groupsFromServer(null, source)).toBeNull();
    expect(groupsFromServer([], source)).toBeNull();
    expect(groupsFromServer([{ title: "x", question_ids: ["nope"] }], source)).toBeNull();
    expect(groupsFromServer([{ title: "x", question_ids: ["q1"] }], [])).toBeNull();
  });

  it("берёт topic_title, если title нет, и «Без темы» для пустого названия", () => {
    const groups = groupsFromServer(
      [
        { topic_title: "Растворы", question_ids: ["q7"] },
        { title: "", question_ids: ["q4"] },
      ],
      source,
    );
    expect(groups?.map((group) => group.title)).toEqual(["Растворы", UNTITLED_TOPIC]);
  });
});
