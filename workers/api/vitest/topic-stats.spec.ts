import { describe, expect, it } from "vitest";

/**
 * Сводка ошибок по темам: два источника (проверенные тесты и практика)
 * складываются по теме. Фейк базы отвечает таблицами из словаря.
 */
import { loadTopicStats } from "../src/lib/topic-stats";

function fakeDb(tables: Record<string, any[]>) {
  const builder = (table: string) => {
    const b: any = {
      select: () => b,
      eq: () => b,
      in: () => b,
      order: () => b,
      limit: () => b,
      then: (resolve: any) => resolve({ data: tables[table] ?? [], error: null }),
    };
    return b;
  };
  return { from: (table: string) => builder(table) };
}

describe("сводка ошибок по темам", () => {
  it("складывает тесты и практику по одной теме", async () => {
    const db = fakeDb({
      test_attempts: [{ id: "a1" }],
      test_answers: [
        { question_id: "q1", is_correct: false },
        { question_id: "q1", is_correct: true },
      ],
      questions: [{ id: "q1", topic_id: "t1" }, { id: "q2", topic_id: "t1" }],
      topics: [{ id: "t1", title: "Кровь" }],
      user_question_states: [{ question_id: "q2", status: "in_progress" }],
    });
    const stats = await loadTopicStats(db, "u1");
    expect(stats).toHaveLength(1);
    expect(stats[0]).toMatchObject({ topicId: "t1", title: "Кровь", total: 3, wrong: 2 });
  });

  it("без попыток и состояний — пусто, без ошибок", async () => {
    expect(await loadTopicStats(fakeDb({}), "u1")).toEqual([]);
    expect(await loadTopicStats(null, "u1")).toEqual([]);
  });

  it("сбой одного источника не роняет другой", async () => {
    const db = {
      from: (table: string) => {
        if (table === "test_answers") {
          return { select: () => ({ in: async () => { throw new Error("нет связи"); } }) };
        }
        const b: any = { select: () => b, eq: () => b, in: () => b, order: () => b, limit: () => b, then: (resolve: any) => resolve({ data: table === "test_attempts" ? [{ id: "a1" }] : [], error: null }) };
        return b;
      },
    };
    await expect(loadTopicStats(db, "u1")).resolves.toEqual([]);
  });
});
