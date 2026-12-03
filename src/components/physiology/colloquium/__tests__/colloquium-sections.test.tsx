import { describe, expect, it } from "vitest";
import { getColloquium, getColloquiums } from "../registry";

/**
 * Все коллоквиумы физиологии должны быть на месте и пригодны студенту:
 * вопрос с ответом, ключевыми тезисами и источником, а не пустой каркас.
 */
describe("разделы коллоквиума физиологии", () => {
  const sections = getColloquiums("physiology");

  it("собраны все семь разделов курса", () => {
    expect(sections.map((section) => section.id)).toEqual([
      "vozbudimye",
      "cns",
      "krov",
      "dyhanie",
      "pishchevarenie",
      "serdce",
      "sensornye",
    ]);
  });

  it("в каждом разделе есть вопросы с эталоном, тезисами и источником", () => {
    for (const section of sections) {
      expect(section.questions.length, section.id).toBeGreaterThanOrEqual(15);
      for (const question of section.questions) {
        expect(question.answer.length, `${section.id} №${question.id}`).toBeGreaterThan(200);
        expect(question.keyPoints.length, `${section.id} №${question.id}`).toBeGreaterThanOrEqual(4);
        expect(question.source, `${section.id} №${question.id}`).toBeTruthy();
      }
    }
  });

  it("темы раздела покрывают все его вопросы", () => {
    for (const section of sections) {
      const topicIds = new Set(section.topics.map((topic) => topic.id));
      const orphans = section.questions.filter((question) => !topicIds.has(question.topic));
      expect(orphans.map((question) => `${section.id}:${question.id}`)).toEqual([]);
    }
  });


  it("карта тестов не подмешивается из другого раздела", () => {
    for (const section of sections) {
      const topicIds = new Set(section.topics.map((topic) => topic.id));
      const foreign = section.topicTests.filter((entry) => !topicIds.has(entry.topicId));
      expect(foreign.map((entry) => `${section.id}:${entry.topicId}`)).toEqual([]);
      if (!section.topicTests.length) expect(section.mixQuestions, section.id).toBe(0);
    }
  });

  it("getColloquium открывает раздел по id и падает на первый при неизвестном", () => {
    expect(getColloquium("physiology", "serdce")?.title).toContain("Сердечно");
    expect(getColloquium("physiology", "nope")?.id).toBe("vozbudimye");
    expect(getColloquiums("histology")).toEqual([]);
  });
});
