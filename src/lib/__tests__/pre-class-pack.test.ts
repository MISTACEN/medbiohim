import { describe, expect, it } from "vitest";
import { buildPreClassPack, type PreClassQuestion } from "@/lib/pre-class-pack";

/** У-783: подборка перед занятием — окно 1–2 дня, до 20 вопросов по теме. */

function questions(count: number, topicKey = "3.5", prefix = "q"): PreClassQuestion[] {
  return Array.from({ length: count }, (_, index) => ({
    id: `${prefix}-${index + 1}`,
    topicKey,
    text: `Вопрос ${index + 1}`,
  }));
}

const lesson = { date: "2026-12-17", subject: "Физиология ЦНС", topicKeys: ["3.5", "3.6"] };

describe("buildPreClassPack", () => {
  it("за 1 день до занятия — due=true и ровно 20 вопросов по теме", () => {
    const pack = buildPreClassPack({
      lesson,
      questions: [...questions(15, "3.5", "a"), ...questions(15, "3.6", "b")],
      now: "2026-12-16",
    });
    expect(pack.due).toBe(true);
    expect(pack.picks).toHaveLength(20);
    expect(new Set(pack.picks).size).toBe(20);
    expect(pack.title).toBe("Подготовка к занятию: Физиология ЦНС");
    expect(pack.emptyReason).toBeUndefined();
  });

  it("за 2 дня — ещё due, за 3 дня и за 10 дней — уже нет", () => {
    const base = { lesson, questions: questions(5) };
    expect(buildPreClassPack({ ...base, now: "2026-12-15" }).due).toBe(true);
    expect(buildPreClassPack({ ...base, now: "2026-12-14" }).due).toBe(false);
    expect(buildPreClassPack({ ...base, now: "2026-12-07" }).due).toBe(false);
  });

  it("в день занятия и после него подборка не показывается", () => {
    const base = { lesson, questions: questions(5) };
    expect(buildPreClassPack({ ...base, now: "2026-12-17" }).due).toBe(false);
    expect(buildPreClassPack({ ...base, now: "2026-12-18" }).due).toBe(false);
  });

  it("берёт только вопросы по темам занятия, без дублей", () => {
    const list: PreClassQuestion[] = [
      { id: "q-1", topicKey: "3.5" },
      { id: "q-2", topicKey: "1.1" },
      { id: "q-3", topics: ["3.6", "9.9"] },
      { id: "q-1", topicKey: "3.5" },
      { id: "q-4", topicKey: "3.5" },
    ];
    const pack = buildPreClassPack({ lesson, questions: list, now: "2026-12-16" });
    expect(pack.picks).toEqual(["q-1", "q-3", "q-4"]);
  });

  it("нет вопросов по теме — пусто и понятный текст", () => {
    const pack = buildPreClassPack({
      lesson,
      questions: [{ id: "q-9", topicKey: "1.1" }],
      now: "2026-12-16",
    });
    expect(pack.due).toBe(true);
    expect(pack.picks).toEqual([]);
    expect(pack.emptyReason).toBe("В банке пока нет вопросов по теме этого занятия.");
  });

  it("у занятия нет тем — пусто и понятная причина", () => {
    const pack = buildPreClassPack({
      lesson: { ...lesson, topicKeys: [] },
      questions: questions(5),
      now: "2026-12-16",
    });
    expect(pack.picks).toEqual([]);
    expect(pack.emptyReason).toContain("не указаны темы");
  });

  it("пустой банк вопросов не падает", () => {
    const pack = buildPreClassPack({ lesson, questions: [], now: "2026-12-16" });
    expect(pack.due).toBe(true);
    expect(pack.picks).toEqual([]);
  });

  it("принимает Date как «сейчас» и не ломается на кривой дате занятия", () => {
    const pack = buildPreClassPack({
      lesson,
      questions: questions(3),
      now: new Date("2026-12-16T10:00:00"),
    });
    expect(pack.due).toBe(true);
    const broken = buildPreClassPack({
      lesson: { ...lesson, date: "не дата" },
      questions: questions(3),
      now: "2026-12-16",
    });
    expect(broken.due).toBe(false);
  });
});
