import { describe, expect, it } from "vitest";
import {
  buildPrepPlan,
  prepChecklist,
  prepEntryKey,
  WEAK_TOPIC_SHARE,
  type PrepProgress,
  type PrepQuestion,
  type PrepTopic,
} from "@/lib/colloquium-prep";

const TOPICS: PrepTopic[] = [
  { id: "a", title: "1. Первая тема" },
  { id: "b", title: "2. Вторая тема" },
];

const QUESTIONS: PrepQuestion[] = [
  { id: 1, kind: "question", topic: "a" },
  { id: 2, kind: "question", topic: "a" },
  { id: 3, kind: "question", topic: "b" },
  { id: 4, kind: "question", topic: "b" },
];

const TASKS: PrepQuestion[] = [
  { id: 1, kind: "task", topic: "a" },
  { id: 2, kind: "task", topic: "b" },
];

const MATERIALS = { manual: true, lectures: 3, tests: 4 };

describe("полная подготовка по коллоквиуму: чек-лист", () => {
  it("собранный раздел закрывает все шесть пунктов", () => {
    const checklist = prepChecklist({ topics: TOPICS, questions: QUESTIONS, tasks: TASKS, materials: MATERIALS });
    expect(checklist.map((item) => item.id)).toEqual(["topics", "questions", "tasks", "manual", "lectures", "tests"]);
    expect(checklist.every((item) => item.ok)).toBe(true);
    const plan = buildPrepPlan({ topics: TOPICS, questions: QUESTIONS, tasks: TASKS, materials: MATERIALS });
    expect(plan.materialsReady).toBe(true);
  });

  it("пустой раздел честно показывает, чего не хватает", () => {
    const checklist = prepChecklist({ topics: [], questions: [], tasks: [], materials: {} });
    expect(checklist.every((item) => !item.ok)).toBe(true);
    expect(checklist.find((item) => item.id === "lectures")?.detail).toBe("лекции не привязаны");
    expect(buildPrepPlan({ topics: [], questions: [], tasks: [], materials: {} }).materialsReady).toBe(false);
  });

  it("вопрос без темы ломает пункт «вопросы»", () => {
    const checklist = prepChecklist({
      topics: TOPICS,
      questions: [{ id: 1, kind: "question", topic: "" }],
      tasks: TASKS,
      materials: MATERIALS,
    });
    const questions = checklist.find((item) => item.id === "questions");
    expect(questions?.ok).toBe(false);
    expect(questions?.detail).toContain("без темы: 1");
  });
});

describe("полная подготовка по коллоквиуму: маршрут и готовность", () => {
  it("пустой прогресс: готовность 0, первый этап — изучение, продолжать с вопроса 1", () => {
    const plan = buildPrepPlan({ topics: TOPICS, questions: QUESTIONS, tasks: TASKS, materials: MATERIALS });
    expect(plan.readiness).toBe(0);
    expect(plan.nextQuestionId).toBe(1);
    expect(plan.nextStageId).toBe("learn");
    expect(plan.weakTopicIds).toEqual([]);
    expect(plan.stages.map((stage) => stage.status)).toEqual(["current", "pending", "pending", "done"]);
  });

  it("частичный прогресс: этапы идут по порядку, слабая тема видна, следующий вопрос — первый без pass", () => {
    const progress: PrepProgress = {
      [prepEntryKey("question", 1)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("question", 2)]: { verdict: "fail", attempts: 2 },
      [prepEntryKey("question", 3)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("task", 1)]: { verdict: "pass", attempts: 1 },
    };
    const plan = buildPrepPlan({ topics: TOPICS, questions: QUESTIONS, tasks: TASKS, materials: MATERIALS, progress });
    expect(plan.readiness).toBe(50);
    expect(plan.nextQuestionId).toBe(2);
    expect(plan.nextStageId).toBe("recall");
    expect(plan.weakTopicIds).toEqual(["a"]);
    const [learn, recall, practice, review] = plan.stages;
    expect(learn).toMatchObject({ id: "learn", done: 2, total: 2, percent: 100, status: "done" });
    expect(recall).toMatchObject({ id: "recall", done: 3, total: 4, percent: 75, status: "current" });
    expect(practice).toMatchObject({ id: "practice", done: 1, total: 2, percent: 50, status: "pending" });
    expect(review).toMatchObject({ id: "review", done: 1, total: 2, percent: 50, status: "pending" });
  });

  it("всё пройдено: готовность 100 и следующих шагов нет", () => {
    const progress: PrepProgress = {
      [prepEntryKey("question", 1)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("question", 2)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("question", 3)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("question", 4)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("task", 1)]: { verdict: "pass", attempts: 1 },
      [prepEntryKey("task", 2)]: { verdict: "pass", attempts: 1 },
    };
    const plan = buildPrepPlan({ topics: TOPICS, questions: QUESTIONS, tasks: TASKS, materials: MATERIALS, progress });
    expect(plan.readiness).toBe(100);
    expect(plan.nextQuestionId).toBeNull();
    expect(plan.nextStageId).toBeNull();
    expect(plan.weakTopicIds).toEqual([]);
    expect(plan.stages.every((stage) => stage.status === "done")).toBe(true);
  });

  it("слабая тема — pass меньше 60 % попыток, на границе не считается слабой", () => {
    expect(WEAK_TOPIC_SHARE).toBe(0.6);
    const weak = buildPrepPlan({
      topics: TOPICS,
      questions: [
        { id: 1, kind: "question", topic: "a" },
        { id: 2, kind: "question", topic: "a" },
      ],
      tasks: [],
      materials: MATERIALS,
      progress: {
        [prepEntryKey("question", 1)]: { verdict: "pass", attempts: 1 },
        [prepEntryKey("question", 2)]: { verdict: "fail", attempts: 1 },
      },
    });
    expect(weak.weakTopicIds).toEqual(["a"]);

    const fine = buildPrepPlan({
      topics: TOPICS,
      questions: [
        { id: 1, kind: "question", topic: "a" },
        { id: 2, kind: "question", topic: "a" },
        { id: 3, kind: "question", topic: "a" },
      ],
      tasks: [],
      materials: MATERIALS,
      progress: {
        [prepEntryKey("question", 1)]: { verdict: "pass", attempts: 1 },
        [prepEntryKey("question", 2)]: { verdict: "pass", attempts: 1 },
        [prepEntryKey("question", 3)]: { verdict: "partial", attempts: 1 },
      },
    });
    expect(fine.weakTopicIds).toEqual([]);
  });
});
