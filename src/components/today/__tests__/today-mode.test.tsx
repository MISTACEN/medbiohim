/**
 * Режим «сегодня» (Том V, OS-01): экран отвечает на один вопрос — что делать сейчас.
 *
 * Проверяем поведение, а не разметку: шаг дня приходит с сервера и ведёт по его
 * ссылке, норма дня считается от цели, занятия сортируются по времени и пустой
 * день не выглядит поломкой.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

const getNextStep = vi.fn();
const listSchedule = vi.fn();
const fetchWeekPlan = vi.fn();

const hasToken = vi.fn(() => true);

vi.mock("@/lib/api", () => ({ hasToken: () => hasToken() }));
vi.mock("@/lib/api/next-step", () => ({ getNextStep: () => getNextStep() }));
vi.mock("@/lib/api/schedule", () => ({ listSchedule: (...args: any[]) => listSchedule(...args) }));
vi.mock("@/lib/api/agents", () => ({ fetchWeekPlan: () => fetchWeekPlan() }));

import TodayMode from "@/components/today/TodayMode";

const daily = { target: 12, answered: 3, correct: 2, xp_today: 40, xp_total: 900, done: false, streak: 4 };

function step(data: any) {
  getNextStep.mockResolvedValue({ ok: true, data });
}

describe("режим «сегодня»", () => {
  beforeEach(() => {
    hasToken.mockReturnValue(true);
    // По умолчанию паспорта методиста нет — блок плана показывает подсказку, а не пустоту.
    fetchWeekPlan.mockReset();
    fetchWeekPlan.mockResolvedValue({ plan: null, denied: true });
  });
  it("показывает шаг дня и ведёт по серверной ссылке", async () => {
    step({ kind: "marathon", subject: { slug: "physiology", name: "Физиология" }, topic: { title: "Кровь", wrong: 7 }, question_count: 20, action_url: "/tests?view=questions&mode=weak", daily });
    listSchedule.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<TodayMode />);
    expect(await screen.findByText("Кровь")).toBeTruthy();
    expect(screen.getByText(/Провалов в теме: 7/)).toBeTruthy();
    const link = screen.getByRole("link", { name: /марафон/i });
    expect(link.getAttribute("href")).toBe("/tests?view=questions&mode=weak");
  });

  it("норма дня: отвечено из цели и прогресс-бар", async () => {
    step({ kind: "practice", subject: null, topic: null, question_count: 10, action_url: "/tests", daily });
    listSchedule.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<TodayMode />);
    await waitFor(() => expect(screen.getByTestId("today-norm").textContent).toContain("3"));
    const bar = screen.getByRole("progressbar");
    expect(bar.getAttribute("aria-valuenow")).toBe("25");
  });

  it("занятия сортируются по времени", async () => {
    step({ kind: "start", subject: null, topic: null, question_count: 5, action_url: "/tests", daily });
    listSchedule.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { start_time: "14:30", end_time: "16:00", subject_name: "Биохимия", room: "12" },
          { start_time: "09:00", end_time: "10:30", subject_name: "Физиология" },
        ],
      },
    });
    render(<TodayMode />);
    await waitFor(() => expect(screen.getByTestId("today-schedule").textContent).toContain("Физиология"));
    const text = screen.getByTestId("today-schedule").textContent || "";
    expect(text.indexOf("Физиология")).toBeLessThan(text.indexOf("Биохимия"));
  });

  it("пустой день — не поломка, а подсказка идти по шагу", async () => {
    step({ kind: "start", subject: null, topic: null, question_count: 5, action_url: "/tests", daily });
    listSchedule.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<TodayMode />);
    await waitFor(() => expect(screen.getByTestId("today-schedule").textContent).toContain("нет"));
  });

  it("гостю предлагается вход, а не пустые блоки", async () => {
    hasToken.mockReturnValue(false);
    render(<TodayMode />);
    expect(screen.getByTestId("today-guest")).toBeTruthy();
    expect(screen.queryByTestId("today-step")).toBeNull();
  });

  it("сбой шага показывается честно, а не пустым экраном", async () => {
    getNextStep.mockResolvedValue({ ok: false });
    listSchedule.mockResolvedValue({ ok: false });
    render(<TodayMode />);
    expect(await screen.findByText(/Не удалось понять/)).toBeTruthy();
  });

  it("план недели: показывает дни, задания и причину", async () => {
    step({ kind: "start", subject: null, topic: null, question_count: 5, action_url: "/tests", daily });
    listSchedule.mockResolvedValue({ ok: true, data: { items: [] } });
    fetchWeekPlan.mockResolvedValue({
      plan: {
        days: [
          { date: "2026-12-15", weekday: "вторник", kind: "study", headline: "Новые темы",
            tasks: [{ title: "Разобрать ошибки: Кровь", why: "неверно 7 из 10 (верно 3)", topicId: "t1" }] },
          { date: "2026-12-20", weekday: "воскресенье", kind: "rest", headline: "Отдых", tasks: [] },
        ],
        note: "В плане 1 тем из 1: пять дней по два задания, суббота — повторение, воскресенье — отдых.",
        covered: 1, deferred: 0,
      },
      denied: false,
    });
    render(<TodayMode />);
    await waitFor(() => expect(screen.getByTestId("today-plan").textContent).toContain("Новые темы"));
    const text = screen.getByTestId("today-plan").textContent || "";
    expect(text).toContain("Разобрать ошибки: Кровь");
    expect(text).toContain("неверно 7 из 10");
    expect(text).toContain("Отдых");
  });

  it("план недели: без паспорта — подсказка, а не ошибка", async () => {
    step({ kind: "start", subject: null, topic: null, question_count: 5, action_url: "/tests", daily });
    listSchedule.mockResolvedValue({ ok: true, data: { items: [] } });
    render(<TodayMode />);
    await waitFor(() => expect(screen.getByTestId("today-plan").textContent).toContain("паспорт «Методист»"));
    const link = screen.getByRole("link", { name: /Включить его в настройках/i });
    expect(link.getAttribute("href")).toBe("/settings");
    expect(screen.queryByTestId("today-plan")?.textContent).not.toContain("Не удалось");
  });
});
