import { describe, expect, it } from "vitest";

import { radarForErrors, targetedPracticeHref } from "@/lib/learning-radar";

const concepts = [
  {
    id: "concept-oxidation",
    title: "Окисление альдегидов",
    topicKey: "3.5",
    lectureAnchor: "lectures-chemistry#oxidation",
    synonyms: ["окисление", "альдегид"],
  },
  {
    id: "concept-stereo",
    title: "Стереоизомерия",
    topicKey: "3.6",
    lectureAnchor: null,
    synonyms: ["изомерия", "стерео"],
  },
  {
    id: "concept-unused",
    title: "Без ошибок",
    topicKey: "9.9",
    lectureAnchor: "lectures-chemistry#unused",
    synonyms: [],
  },
];

describe("radarForErrors: сопоставление", () => {
  it("ошибка по topicKey попадает в понятие", () => {
    const entries = radarForErrors({
      errors: [{ questionId: "q1", topicKey: "3.5" }],
      concepts,
    });
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({
      conceptId: "concept-oxidation",
      title: "Окисление альдегидов",
      lectureAnchor: "lectures-chemistry#oxidation",
      questionIds: ["q1"],
      priority: 1,
    });
  });

  it("вхождение синонима в теги связывает ошибку с понятием", () => {
    const entries = radarForErrors({
      errors: [{ questionId: "q2", tags: ["стерео", "циклы"] }],
      concepts,
    });
    expect(entries.map((e) => e.conceptId)).toEqual(["concept-stereo"]);
    expect(entries[0].questionIds).toEqual(["q2"]);
  });

  it("одна ошибка может указывать на несколько понятий", () => {
    const entries = radarForErrors({
      errors: [{ questionId: "q3", topicKey: "3.5", tags: ["изомерия"] }],
      concepts,
    });
    expect(entries.map((e) => e.conceptId).sort()).toEqual(["concept-oxidation", "concept-stereo"].sort());
  });

  it("несовпадающая тема не порождает записей", () => {
    expect(radarForErrors({ errors: [{ questionId: "q4", topicKey: "7.1" }], concepts })).toEqual([]);
  });
});

describe("radarForErrors: приоритет", () => {
  it("сортировка по числу ошибок на понятие", () => {
    const entries = radarForErrors({
      errors: [
        { questionId: "q1", topicKey: "3.5" },
        { questionId: "q2", topicKey: "3.5" },
        { questionId: "q3", tags: ["стерео"] },
      ],
      concepts,
    });
    expect(entries[0].conceptId).toBe("concept-oxidation");
    expect(entries[0].priority).toBe(2);
    expect(entries[0].questionIds).toEqual(["q1", "q2"]);
    expect(entries[1].conceptId).toBe("concept-stereo");
    expect(entries[1].priority).toBe(1);
  });

  it("один вопрос не считается дважды на одно понятие", () => {
    const entries = radarForErrors({
      errors: [{ questionId: "q1", topicKey: "3.5", tags: ["окисление"] }],
      concepts,
    });
    expect(entries[0].priority).toBe(1);
    expect(entries[0].questionIds).toEqual(["q1"]);
  });
});

describe("radarForErrors: пусто и мусор", () => {
  it("нет ошибок — пусто", () => {
    expect(radarForErrors({ errors: [], concepts })).toEqual([]);
  });

  it("нет понятий — пусто", () => {
    expect(radarForErrors({ errors: [{ questionId: "q1", topicKey: "3.5" }], concepts: [] })).toEqual([]);
  });

  it("пустые id вопроса/ошибки без темы отбрасываются", () => {
    expect(
      radarForErrors({
        errors: [
          { questionId: "", topicKey: "3.5" },
          { questionId: "q9" },
        ],
        concepts,
      }),
    ).toEqual([]);
  });
});

describe("targetedPracticeHref", () => {
  it("ссылка на подготовку с ?topic= и уточнением понятия", () => {
    expect(targetedPracticeHref("3.5", "concept-oxidation")).toBe(
      "/tests/preparation?topic=3.5&concept=concept-oxidation",
    );
  });

  it("без понятия — только тема", () => {
    expect(targetedPracticeHref("3.6", "")).toBe("/tests/preparation?topic=3.6");
  });
});
