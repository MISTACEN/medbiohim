import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import Colloquium from "../../Colloquium";
import { getColloquium } from "../registry";
import { entryKey, PROGRESS_KEY } from "../storage";

const definition = getColloquium("physiology")!;
const { questions, tasks, topics } = definition;

function jsonResponse(payload: unknown) {
  return { ok: true, json: async () => payload } as unknown as Response;
}

function openTab(name: string | RegExp) {
  fireEvent.click(screen.getByRole("button", { name }));
}

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn().mockResolvedValue(
      jsonResponse({
        verdict: "pass",
        keyPoints: [{ text: "Бислой", hit: true, quote: "липиды" }],
        missed: [],
        hint: "",
      }),
    ),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Коллоквиум: вкладки и прогресс", () => {
  it("переключает все четыре вкладки", () => {
    render(<Colloquium />);

    expect(screen.getByRole("heading", { name: definition.title })).toBeInTheDocument();

    openTab(/Отработка/);
    expect(screen.getByRole("region", { name: "Отработка вопросов" })).toBeInTheDocument();

    openTab(/^Задачи/);
    expect(screen.getByRole("region", { name: "Ситуационные задачи" })).toBeInTheDocument();

    openTab(/^Справочник/);
    expect(screen.getByRole("region", { name: "Справочник ответов" })).toBeInTheDocument();

    openTab(/^Тесты банка/);
    expect(screen.getByRole("region", { name: "Тест по коллоквиуму" })).toBeInTheDocument();
  });

  it("рендерит все вопросы и считает прогресс после засчитанного ответа", async () => {
    render(<Colloquium />);

    expect(screen.getAllByRole("button", { name: /^Открыть вопрос \d+:/ })).toHaveLength(questions.length);

    const progress = screen.getByRole("region", { name: "Прогресс отработки" });
    expect(within(progress).getByText(/Отработано 0 из \d+/)).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Мембрана состоит из фосфолипидного бислоя, белков и холестерина" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    expect(await screen.findByText("Ответ засчитан")).toBeInTheDocument();
    expect(within(screen.getByRole("region", { name: "Прогресс отработки" })).getByText(/Отработано 1 из \d+/)).toBeInTheDocument();
  });

  it("показывает слабые темы, где доля pass ниже 60%", () => {
    const firstTopic = topics[0];
    const weak = questions.filter((item) => item.topic === firstTopic.id).slice(0, 3);
    const seeded = Object.fromEntries(
      weak.map((item, index) => [entryKey("question", item.id), { verdict: index === 2 ? "partial" : "fail", attempts: 1, at: index }]),
    );
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(seeded));

    render(<Colloquium />);

    const progress = screen.getByRole("region", { name: "Прогресс отработки" });
    expect(within(progress).getByText(/Слабые темы/)).toBeInTheDocument();
    expect(within(progress).getByText((content) => content.includes(firstTopic.title + ": 0 из 3"))).toBeInTheDocument();
  });

  it("открывает задачи, отправляет их с kind task и ведёт к эталону", async () => {
    render(<Colloquium />);
    openTab(/^Задачи/);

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
    openTab(/^Задачи/);

    fireEvent.click(screen.getByRole("button", { name: "Показать эталон" }));
    expect(screen.getByText("Сначала попробуйте ответить сами — открыть ответ?")).toBeInTheDocument();
  });

  it("в справочнике показывает эталон без попытки", () => {
    render(<Colloquium />);
    openTab(/^Справочник/);

    fireEvent.click(screen.getByRole("button", { name: /^Открыть ответ 1:/ }));
    // Эталон структурирован и разбит на блоки — проверяем наличие разбора,
    // а не точную строку целиком.
    expect(screen.getByText("Коротко")).toBeInTheDocument();
  });

  it("прогресс вопросов и задач не смешивается при совпадении id", () => {
    const seeded = {
      [entryKey("question", 1)]: { verdict: "pass", attempts: 1, at: 1 },
      [entryKey("task", 1)]: { verdict: "fail", attempts: 1, at: 2 },
    };
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(seeded));

    render(<Colloquium />);
    expect(within(screen.getByRole("region", { name: "Прогресс отработки" })).getByText(/Отработано 1 из \d+/)).toBeInTheDocument();
  });
});
