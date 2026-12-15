import { describe, expect, it } from "vitest";

/**
 * План на неделю от методиста (Том IV): считаем из ошибок, без модели.
 *
 * Правила, которые здесь закреплены: доля ошибок важнее объёма; пять учебных дней
 * по два задания; суббота — повторение, воскресенье — отдых; дедлайн перебивает
 * учебный день; без данных план не выдумывается.
 */
import { buildWeekPlan, deadlinesFromSchedule, mergeTopicStats, topicPriority, type Deadline, type TopicStat } from "../src/lib/week-plan";

const now = new Date("2026-12-15T09:00:00Z"); // вторник
const topic = (id: string, title: string, total: number, wrong: number): TopicStat => ({ topicId: id, title, total, wrong });

describe("план недели", () => {
  it("семь дней, начиная с сегодня", () => {
    const plan = buildWeekPlan({ topics: [topic("a", "Пищеварение", 10, 6)], now });
    expect(plan.days).toHaveLength(7);
    expect(plan.days[0].date).toBe("2026-12-15");
    expect(plan.days[6].date).toBe("2026-12-21");
    expect(plan.days[0].weekday).toBe("вторник");
  });

  it("суббота — повторение, воскресенье — отдых", () => {
    const plan = buildWeekPlan({ topics: [topic("a", "Тема", 10, 5)], now });
    const byWeekday = Object.fromEntries(plan.days.map((day) => [day.weekday, day]));
    expect(byWeekday["суббота"].kind).toBe("repeat");
    expect(byWeekday["воскресенье"].kind).toBe("rest");
    expect(byWeekday["воскресенье"].tasks).toHaveLength(0);
  });

  it("доля ошибок важнее объёма: 6 из 10 выше, чем 3 из 40", () => {
    expect(topicPriority(topic("a", "A", 10, 6))).toBeGreaterThan(topicPriority(topic("b", "B", 40, 3)));
    const plan = buildWeekPlan({ topics: [topic("b", "Слабая объёмом", 40, 3), topic("a", "Слабая долей", 10, 6)], now });
    expect(plan.days[0].tasks[0].topicId).toBe("a");
  });

  it("не больше двух заданий в учебный день", () => {
    const topics = ["a", "b", "c", "d", "e"].map((id, index) => topic(id, `Тема ${index}`, 10, 9 - index));
    const plan = buildWeekPlan({ topics, now });
    for (const day of plan.days) expect(day.tasks.length).toBeLessThanOrEqual(2);
  });

  it("дедлайн садится на свой день и перебивает учёбу", () => {
    const deadlines: Deadline[] = [{ title: "Коллоквиум по физиологии", at: "2026-12-17T09:00:00Z" }];
    const plan = buildWeekPlan({ topics: [topic("a", "Тема", 10, 5)], deadlines, now });
    const day = plan.days.find((item) => item.date === "2026-12-17");
    expect(day?.kind).toBe("deadline");
    expect(day?.tasks[0].title).toContain("Коллоквиум");
  });

  it("дедлайн вне недели не попадает в план", () => {
    const plan = buildWeekPlan({ topics: [topic("a", "Тема", 10, 5)], deadlines: [{ title: "Экзамен", at: "2027-01-20T09:00:00Z" }], now });
    expect(plan.days.some((day) => day.kind === "deadline")).toBe(false);
  });

  it("тема без ответов — «начать», а не «разобрать ошибки»", () => {
    const plan = buildWeekPlan({ topics: [topic("new", "Новая тема", 0, 0)], now });
    const task = plan.days.flatMap((day) => day.tasks)[0];
    expect(task.title).toContain("Начать тему");
    expect(task.why).toContain("ещё нет ответов");
  });

  it("без данных план не выдумывается", () => {
    const plan = buildWeekPlan({ topics: [], now });
    expect(plan.covered).toBe(0);
    expect(plan.note).toContain("Нет данных");
    expect(plan.days.every((day) => day.tasks.length === 0)).toBe(true);
  });

  it("расписание → дедлайны: отменённое и мусор пропускаем", () => {
    const deadlines = deadlinesFromSchedule([
      { date: "2026-12-17", start_time: "10:40:00", subject_name: "Физиология" },
      { date: "2026-12-18", start_time: "09:00:00", subject_name: "Химия", is_cancelled: true },
      { date: "не дата", start_time: "09:00:00", subject_name: "Что-то" },
      { date: "2026-12-19", start_time: null, subject_name: null },
    ]);
    expect(deadlines).toHaveLength(2);
    expect(deadlines[0]).toEqual({ title: "Физиология", at: "2026-12-17T10:40:00Z" });
    expect(deadlines[1]).toEqual({ title: "Аттестация", at: "2026-12-19T09:00:00Z" });
  });

  it("дедлайн из расписания попадает в нужный день плана", () => {
    const plan = buildWeekPlan({
      topics: [topic("a", "Тема", 10, 5)],
      deadlines: deadlinesFromSchedule([{ date: "2026-12-17", start_time: "10:40:00", subject_name: "Физиология" }]),
      now,
    });
    const day = plan.days.find((item) => item.date === "2026-12-17");
    expect(day?.kind).toBe("deadline");
    expect(day?.tasks[0].why).toContain("дедлайн");
  });

  it("слияние источников: темы складываются, пустой второй ничего не портит", () => {
    const merged = mergeTopicStats(
      [topic("a", "Кровь", 10, 6), topic("b", "Дыхание", 4, 1)],
      [],
      [topic("a", "Кровь", 2, 2), topic("c", "Почки", 5, 4)],
    );
    const byId = Object.fromEntries(merged.map((item) => [item.topicId, item]));
    expect(byId.a).toMatchObject({ total: 12, wrong: 8 });
    expect(byId.b).toMatchObject({ total: 4, wrong: 1 });
    expect(byId.c).toMatchObject({ total: 5, wrong: 4 });
    expect(merged).toHaveLength(3);
  });

  it("слияние: мусор без темы пропускается", () => {
    expect(mergeTopicStats([{ topicId: "", title: "—", total: 1, wrong: 1 }])).toEqual([]);
    expect(mergeTopicStats(null as any, undefined as any)).toEqual([]);
  });

  it("чего не влезло — считается отложенным", () => {
    // Неделя от вторника: пять учебных дней по два задания = 10 слотов на 12 тем.
    const topics = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l"].map((id, index) => topic(id, `Тема ${index}`, 10, 9));
    const plan = buildWeekPlan({ topics, now });
    expect(plan.covered).toBe(10);
    expect(plan.deferred).toBe(2);
    expect(plan.note).toContain(`из ${topics.length}`);
  });
});
