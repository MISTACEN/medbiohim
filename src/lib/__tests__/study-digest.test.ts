import { describe, expect, it } from "vitest";

import {
  LESSON_SOON_MINUTES,
  buildStudyDigest,
  daysBetween,
  digestLine,
  isDueToday,
  isOverdue,
  nextStepHref,
  openHomeworkCount,
  type StudyDigestInput,
} from "../study-digest";

const TODAY = "2026-12-16";

describe("стр. 77 — персональная учебная сводка", () => {
  it("пустой вход даёт одно действие «всё закрыто» и нулевые счётчики", () => {
    const digest = buildStudyDigest({ today: TODAY });
    expect(digest.counts).toEqual({ dueToday: 0, overdue: 0, debts: 0, weakTopics: 0, srsDue: 0 });
    expect(digest.actions).toHaveLength(1);
    expect(digest.primary?.id).toBe("empty");
    expect(digest.headline).toBe("На сегодня всё закрыто");
    expect(digest.daysToKr).toBeNull();
    expect(digest.progress).toBeNull();
  });

  it("просроченные задания важнее всего и считаются отдельно от «на сегодня»", () => {
    const input: StudyDigestInput = {
      today: TODAY,
      homeworks: [
        { title: "Реферат по гистологии", dueDate: "2026-12-14" },
        { title: "Задачи по химии", dueDate: TODAY },
        { title: "Старое, уже сдано", dueDate: "2026-12-01", done: true },
      ],
    };
    const digest = buildStudyDigest(input);
    expect(digest.counts.overdue).toBe(1);
    expect(digest.counts.dueToday).toBe(1);
    expect(digest.primary?.id).toBe("homework");
    expect(digest.primary?.priority).toBe(10);
    expect(digest.primary?.href).toBe("/homework");
    expect(digest.primary?.title).toBe("Домашние задания: просрочено 1, на сегодня 1");
    expect(digest.primary?.detail).toContain("Реферат по гистологии");
    expect(digest.primary?.detail).toContain("Задачи по химии");
    expect(digest.headline).toBe("На сегодня: просрочено 1, на сегодня 1");
  });

  it("если просроченных нет, задание на сегодня всё равно первое", () => {
    const digest = buildStudyDigest({
      today: TODAY,
      homeworks: [{ title: "Задачи по химии", dueDate: TODAY }],
      nextStep: { kind: "practice", title: "Тема «Ферменты»", href: "/practice" },
    });
    expect(digest.primary?.id).toBe("homework");
    expect(digest.primary?.priority).toBe(20);
    expect(digest.actions[1].id).toBe("next-step");
  });

  it("порядок действий детерминирован по приоритету", () => {
    const digest = buildStudyDigest({
      today: TODAY,
      homeworks: [{ title: "ДЗ", dueDate: "2026-12-15" }],
      nextLesson: { title: "Химия", subject: "Биохимия", startsInMinutes: 45 },
      nextStep: { kind: "practice", title: "Тема «Ферменты»", href: "/practice" },
      srsDue: 12,
      weakTopics: [{ title: "Гликолиз", wrong: 5 }],
      debts: 1,
      daily: { target: 10, answered: 4, done: false },
    });
    expect(digest.actions.map((action) => action.id)).toEqual([
      "homework",
      "lesson-soon",
      "next-step",
      "srs",
      "weak-topics",
      "debts",
      "daily-goal",
    ]);
    expect(digest.primary?.id).toBe("homework");
  });

  it("дубли одного адреса схлопываются в самый важный шаг", () => {
    // Следующий шаг сервера тоже ведёт в /homework — он не показывает карточку второй раз.
    const digest = buildStudyDigest({
      today: TODAY,
      homeworks: [{ title: "ДЗ", dueDate: TODAY }],
      nextStep: { kind: "practice", title: "Сдать ДЗ", href: "/homework" },
    });
    const homeworkCards = digest.actions.filter((action) => action.href === "/homework");
    expect(homeworkCards).toHaveLength(1);
    expect(homeworkCards[0].id).toBe("homework");
    expect(digest.actions.map((action) => action.id)).not.toContain("next-step");
  });

  it("занятие попадает в сводку только если оно не дальше трёх часов", () => {
    const soon = buildStudyDigest({
      today: TODAY,
      nextLesson: { title: "Химия", subject: "Биохимия", startsInMinutes: 45 },
    });
    expect(soon.actions[0].id).toBe("lesson-soon");
    expect(soon.actions[0].title).toBe("Скоро занятие: Химия");
    expect(soon.actions[0].detail).toContain("через 45 мин.");

    const far = buildStudyDigest({
      today: TODAY,
      nextLesson: { title: "Химия", startsInMinutes: LESSON_SOON_MINUTES + 120 },
    });
    expect(far.actions.map((action) => action.id)).toEqual(["empty"]);

    const running = buildStudyDigest({
      today: TODAY,
      nextLesson: { title: "Физиология", startsInMinutes: -5 },
    });
    expect(running.actions[0].title).toBe("Идёт занятие: Физиология");
  });

  it("закрытый следующий шаг (done) не предлагается, lab ведёт в лаборатории", () => {
    const done = buildStudyDigest({
      today: TODAY,
      nextStep: { kind: "done", title: "Всё закрыто" },
    });
    expect(done.actions.map((action) => action.id)).toEqual(["empty"]);

    expect(nextStepHref({ kind: "lab", title: "Опыты" })).toBe("/labs");
    expect(nextStepHref({ kind: "done", title: "Всё закрыто" })).toBe("/tests");
    expect(nextStepHref({ kind: "start", title: "Старт" })).toBe("/practice");
    expect(nextStepHref({ kind: "practice", title: "Тема", href: "/tests?open=1" })).toBe("/tests?open=1");
    expect(nextStepHref({ kind: "practice", title: "Тема", href: "https://evil.example" })).toBe("/practice");
  });

  it("норма дня показывает, сколько ответов осталось, и уходит при done", () => {
    const open = buildStudyDigest({
      today: TODAY,
      daily: { target: 10, answered: 4, done: false, streak: 3 },
    });
    expect(open.primary?.id).toBe("daily-goal");
    expect(open.primary?.title).toBe("Норма дня: 4 из 10");
    expect(open.primary?.detail).toContain("Осталось 6 ответов");
    expect(open.primary?.detail).toContain("серия 3 дн.");
    expect(open.progress).toEqual({ answered: 4, target: 10, done: false });

    const closed = buildStudyDigest({
      today: TODAY,
      daily: { target: 10, answered: 10, done: true },
    });
    expect(closed.actions.map((action) => action.id)).toEqual(["empty"]);
    expect(closed.progress).toEqual({ answered: 10, target: 10, done: true });
  });

  it("слабые темы перечисляют не больше трёх названий и «и ещё N»", () => {
    const digest = buildStudyDigest({
      today: TODAY,
      weakTopics: [
        { title: "Гликолиз", wrong: 7 },
        { title: "Цикл Кребса", wrong: 5 },
        { title: "Окислительное фосфорилирование", wrong: 4 },
        { title: "Ферменты", wrong: 3 },
      ],
    });
    const weak = digest.actions.find((action) => action.id === "weak-topics");
    expect(weak?.href).toBe("/progress");
    expect(weak?.title).toBe("Слабые темы: 4");
    expect(weak?.detail).toBe("Гликолиз · Цикл Кребса · Окислительное фосфорилирование и ещё 1");
    expect(digest.headline).toContain("4 слабые темы");
  });

  it("долги ведут в отработки и склоняются по-русски", () => {
    const one = buildStudyDigest({ today: TODAY, debts: 1 });
    expect(one.primary?.href).toBe("/study#assignments");
    expect(one.headline).toBe("На сегодня: 1 долг");

    const two = buildStudyDigest({ today: TODAY, debts: 2 });
    expect(two.headline).toBe("На сегодня: 2 долга");

    const five = buildStudyDigest({ today: TODAY, debts: 5 });
    expect(five.headline).toBe("На сегодня: 5 долгов");
  });

  it("дни до контрольной считаются по календарю и не уходят в прошлое", () => {
    expect(daysBetween(TODAY, "2026-12-20")).toBe(4);
    expect(daysBetween("2026-12-31", "2027-01-02")).toBe(2);
    expect(daysBetween(TODAY, "не дата")).toBeNull();
    expect(daysBetween(null, TODAY)).toBeNull();

    expect(buildStudyDigest({ today: TODAY, krDate: "2026-12-20" }).daysToKr).toBe(4);
    expect(buildStudyDigest({ today: TODAY, krDate: "2026-12-10" }).daysToKr).toBeNull();
  });

  it("служебные предикаты согласованы с правилами сводки", () => {
    expect(isOverdue({ title: "x", dueDate: "2026-12-15" }, TODAY)).toBe(true);
    expect(isOverdue({ title: "x", dueDate: "2026-12-15", done: true }, TODAY)).toBe(false);
    expect(isDueToday({ title: "x", dueDate: TODAY }, TODAY)).toBe(true);
    expect(isDueToday({ title: "x", dueDate: "2026-12-17" }, TODAY)).toBe(false);
    expect(openHomeworkCount({
      today: TODAY,
      homeworks: [
        { title: "a", dueDate: "2026-12-15" },
        { title: "b", dueDate: TODAY },
        { title: "c", dueDate: "2026-12-20" },
        { title: "d", dueDate: TODAY, done: true },
      ],
    })).toBe(2);
  });

  it("строка для карточки короткая и не дублирует заголовок", () => {
    const digest = buildStudyDigest({
      today: TODAY,
      nextStep: { kind: "practice", title: "Тема «Ферменты»", href: "/practice" },
      srsDue: 3,
    });
    expect(digestLine(digest)).toBe("Следующий шаг: Тема «Ферменты» · на сегодня: 3 карточки");

    const empty = buildStudyDigest({ today: TODAY });
    expect(digestLine(empty)).toBe("На сегодня всё закрыто");
  });

  it("сводка не мутирует входные массивы", () => {
    const homeworks = Object.freeze([
      Object.freeze({ title: "ДЗ", dueDate: TODAY }),
    ]);
    const weakTopics = Object.freeze([Object.freeze({ title: "Тема", wrong: 2 })]);
    expect(() => buildStudyDigest({ today: TODAY, homeworks, weakTopics })).not.toThrow();
  });
});
