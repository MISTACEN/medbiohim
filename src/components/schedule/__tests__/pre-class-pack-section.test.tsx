import { render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-783: панель занятия подтягивает подборку «Подготовка к занятию» только
 * когда занятие через 1–2 дня (due) и тема занятия нашлась среди тем предмета.
 * Сеть замокана: проверяем порядок «темы → практика по теме → карточка».
 */

vi.mock("@/lib/api/content", () => ({
  listQuestionTopics: vi.fn(),
  listTopicPractice: vi.fn(),
}));

import { listQuestionTopics, listTopicPractice } from "@/lib/api/content";
import type { ScheduleItem, SubjectPlanWeek } from "@/lib/api/types";
import { PreClassPackSection } from "../PreClassPackSection";

const topicsMock = vi.mocked(listQuestionTopics);
const practiceMock = vi.mocked(listTopicPractice);

const selected = {
  id: "lesson-1",
  date: "2026-12-17",
  subject_id: "subj-1",
  subject_name: "Физиология ЦНС",
} as unknown as ScheduleItem;

const lesson = { lecture: "Рефлекторная дуга" } as SubjectPlanWeek;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-16T10:00:00"));
  topicsMock.mockReset();
  practiceMock.mockReset();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("PreClassPackSection", () => {
  it("due-занятие: находит тему по словам лекции и показывает вопросы по теме", async () => {
    topicsMock.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "t-1", title: "Возбудимые ткани" },
          { id: "t-2", title: "Рефлекторная дуга и торможение в ЦНС" },
        ],
      },
    } as never);
    practiceMock.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "q-1", topic_id: "t-2", text: "Звенья рефлекторной дуги?" },
          { id: "q-2", topic_id: "t-2", text: "Что такое торможение?" },
        ],
      },
    } as never);

    render(<PreClassPackSection selected={selected} lesson={lesson} />);

    await waitFor(() => expect(screen.getByTestId("lesson-pre-class-pack")).toBeInTheDocument());
    expect(screen.getByTestId("pre-class-pack")).toBeInTheDocument();
    expect(screen.getByText("Звенья рефлекторной дуги?")).toBeInTheDocument();
    expect(screen.getByText("Что такое торможение?")).toBeInTheDocument();
    expect(screen.getByTestId("pre-class-link")).toHaveAttribute("href", "/tests?topic=t-2");

    expect(topicsMock).toHaveBeenCalledWith("subj-1");
    expect(practiceMock).toHaveBeenCalledWith({ subject_id: "subj-1", topic_id: "t-2", limit: 20 });
  });

  it("занятие не due (через две недели) — ничего не грузит и не рендерит", () => {
    const far = { ...selected, date: "2026-12-30" } as unknown as ScheduleItem;
    const { container } = render(<PreClassPackSection selected={far} lesson={lesson} />);
    expect(container).toBeEmptyDOMElement();
    expect(topicsMock).not.toHaveBeenCalled();
    expect(practiceMock).not.toHaveBeenCalled();
  });

  it("нет совпадения темы — практика не запрашивается, секция пустая", async () => {
    topicsMock.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "t-9", title: "Высшая нервная деятельность" }] },
    } as never);

    const { container } = render(<PreClassPackSection selected={selected} lesson={lesson} />);
    await waitFor(() => expect(topicsMock).toHaveBeenCalledTimes(1));
    expect(practiceMock).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("ошибка API тем — молча ничего не показываем", async () => {
    topicsMock.mockResolvedValue({ ok: false } as never);
    const { container } = render(<PreClassPackSection selected={selected} lesson={lesson} />);
    await waitFor(() => expect(topicsMock).toHaveBeenCalledTimes(1));
    expect(practiceMock).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it("пустой банк по теме — секция не рендерится", async () => {
    topicsMock.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "t-2", title: "Рефлекторная дуга" }] },
    } as never);
    practiceMock.mockResolvedValue({ ok: true, data: { items: [] } } as never);

    const { container } = render(<PreClassPackSection selected={selected} lesson={lesson} />);
    await waitFor(() => expect(practiceMock).toHaveBeenCalledTimes(1));
    expect(container).toBeEmptyDOMElement();
  });
});
