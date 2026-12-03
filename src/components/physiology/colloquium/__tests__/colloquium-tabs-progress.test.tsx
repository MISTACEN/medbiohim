import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import Colloquium from "../../Colloquium";
import { questions, tasks, topics } from "../data";
import { testBank } from "../test-bank";
import { PROGRESS_KEY } from "../storage";

function jsonResponse(payload: unknown) {
  return { ok: true, json: async () => payload } as unknown as Response;
}

function openTab(name: string) {
  fireEvent.click(screen.getByRole("button", { name }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({
    verdict: "pass",
    keyPoints: [{ text: "Бислой", hit: true, quote: "липиды" }],
    missed: [],
    hint: "",
  })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Коллоквиум: вкладки и прогресс", () => {
  it("переключает все пять вкладок", () => {
    render(<Colloquium />);

    expect(screen.getByRole("heading", { name: "Коллоквиум" })).toBeInTheDocument();

    openTab("Вопросы и ответы");
    expect(screen.getByRole("region", { name: "Вопросы и ответы" })).toBeInTheDocument();

    openTab("Ситуационные задачи");
    expect(screen.getByRole("region", { name: "Ситуационные задачи" })).toBeInTheDocument();

    openTab("Банк тестов (" + testBank.length + ")");
    expect(screen.getByRole("region", { name: "Банк тестов" })).toBeInTheDocument();

    openTab("Проверочный тест");
    expect(screen.getByRole("region", { name: "Проверочный тест" })).toBeInTheDocument();

    openTab("Темы");
    expect(screen.getByRole("region", { name: "Темы коллоквиума" })).toBeInTheDocument();
  });

  it("рендерит все 38 вопросов и считает прогресс после засчитанного ответа", async () => {
    render(<Colloquium />);
    openTab("Вопросы и ответы");

    expect(screen.getAllByRole("button", { name: /^Открыть вопрос \d+:/ })).toHaveLength(questions.length);
    expect(questions.length).toBe(38);

    const progress = screen.getByRole("region", { name: "Прогресс отработки" });
    expect(within(progress).getByText(/Отработано 0 из 38/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Мембрана состоит из фосфолипидного бислоя, белков и холестерина" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    expect(await screen.findByText("Ответ засчитан")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Прогресс отработки" })).getByText(/Отработано 1 из 38/)).toBeInTheDocument();
  });

  it("показывает слабые темы, где доля pass ниже 60%", () => {
    const firstTopic = topics[0];
    const weakIds = questions.filter((item) => item.topic === firstTopic.id).slice(0, 3).map((item) => item.id);
    const seeded = Object.fromEntries(weakIds.map((id, index) => [id, { verdict: index === 2 ? "partial" : "fail", attempts: 1, at: index }]));
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(seeded));

    render(<Colloquium />);
    openTab("Вопросы и ответы");

    const progress = screen.getByRole("region", { name: "Прогресс отработки" });
    expect(within(progress).getByText(/Слабые темы/)).toBeInTheDocument();
    expect(within(progress).getByText((content) => content.includes(firstTopic.title + ": 0 из 3"))).toBeInTheDocument();
  });

  it("открывает задачи, отправляет их с kind task и ведёт к эталону", async () => {
    render(<Colloquium />);
    openTab("Ситуационные задачи");

    expect(screen.getAllByRole("button", { name: /^Открыть задачу \d+:/ })).toHaveLength(tasks.length);

    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Потенциал покоя не изменится, потенциал действия исчезнет" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    await screen.findByText("Ответ засчитан");
    const fetchMock = vi.mocked(fetch);
    expect(JSON.parse(String(fetchMock.mock.calls[0][1]?.body))).toMatchObject({
      questionId: tasks[0].id,
      kind: "task",
    });
  });

  it("открывает эталон задачи только после попытки", () => {
    render(<Colloquium />);
    openTab("Ситуационные задачи");

    fireEvent.click(screen.getByRole("button", { name: "Показать эталон" }));
    expect(screen.getByText("Сначала попробуйте ответить сами — открыть ответ?")).toBeInTheDocument();
  });
});
