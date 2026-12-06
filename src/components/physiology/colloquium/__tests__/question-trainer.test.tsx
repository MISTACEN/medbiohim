import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import QuestionTrainer from "../QuestionTrainer";
import { questions, tasks } from "../data";
import { readDraft } from "../storage";

const question = questions[0];

function jsonResponse(payload: unknown) {
  return { ok: true, json: async () => payload } as unknown as Response;
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("QuestionTrainer", () => {
  it("отправляет ответ на проверку и показывает тезисы, цитату и «чего не хватило»", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({
      ok: true,
      data: {
        verdict: "partial",
        coverage: [
          { point: "Фосфолипидный бислой", hit: true, evidence: "мембрана собрана из липидов" },
          { point: "Работа Na/K-насоса", hit: false },
        ],
        missed: ["Работа Na/K-насоса"],
        hint: "Добавьте про активный транспорт",
        provider: "rules",
      },
    }));
    vi.stubGlobal("fetch", fetchMock);

    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);

    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Мембрана собрана из липидов и белков" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    expect(await screen.findByText("Засчитано частично")).toBeInTheDocument();
    expect(screen.getByText("Фосфолипидный бислой")).toBeInTheDocument();
    expect(screen.getByText("«мембрана собрана из липидов»")).toBeInTheDocument();
    expect(screen.getByText("Чего не хватило")).toBeInTheDocument();
    expect(screen.getByText("Добавьте про активный транспорт")).toBeInTheDocument();

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/colloquium/grade");
    expect(init.method).toBe("POST");
    expect(JSON.parse(String(init.body))).toMatchObject({
      questionId: question.id,
      transcript: "Мембрана собрана из липидов и белков",
      kind: "question",
    });
  });

  it("сохраняет черновик ответа в localStorage", () => {
    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Калий выходит из клетки" },
    });
    expect(readDraft(question.kind, question.id)).toBe("Калий выходит из клетки");
  });

  it("прячет эталон до первой попытки и просит подтверждение", () => {
    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);

    expect(screen.queryByText("Коротко")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Показать эталон" }));

    expect(screen.getByText("Сначала попробуйте ответить сами — открыть ответ?")).toBeInTheDocument();
    expect(screen.queryByText("Коротко")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Открыть ответ" }));
    expect(screen.getByText("Коротко")).toBeInTheDocument();
  });

  it("открывает эталон сразу, если попытка уже была", () => {
    render(<QuestionTrainer question={question} attempts={1} onGraded={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Показать эталон" }));
    expect(screen.getByText("Коротко")).toBeInTheDocument();
    expect(screen.queryByText("Сначала попробуйте ответить сами — открыть ответ?")).toBeNull();
  });

  it("после открытия эталона кнопка предлагает его скрыть", () => {
    render(<QuestionTrainer question={question} attempts={1} onGraded={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Показать эталон" }));
    expect(screen.getByText("Коротко")).toBeInTheDocument();

    const hide = screen.getByRole("button", { name: "Скрыть эталон" });
    expect(hide).toHaveAttribute("aria-expanded", "true");
    fireEvent.click(hide);

    expect(screen.queryByText("Коротко")).toBeNull();
    expect(screen.getByRole("button", { name: "Показать эталон" })).toHaveAttribute("aria-expanded", "false");
  });

  it("скрывает микрофон, если Web Speech API недоступен, и показывает подпись", () => {
    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);
    expect(screen.queryByRole("button", { name: "Записать ответ голосом" })).toBeNull();
    expect(screen.getByText("Браузер не поддерживает голосовой ввод — отвечайте текстом.")).toBeInTheDocument();
  });

  it("показывает микрофон, когда SpeechRecognition доступен", async () => {
    class FakeRecognition {
      lang = "";
      continuous = false;
      interimResults = false;
      onresult = null;
      onerror = null;
      onend = null;
      start() {}
      stop() {}
      abort() {}
    }
    vi.stubGlobal("SpeechRecognition", FakeRecognition);
    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);
    expect(await screen.findByRole("button", { name: "Записать ответ голосом" })).toBeInTheDocument();
    expect(screen.queryByText("Браузер не поддерживает голосовой ввод — отвечайте текстом.")).toBeNull();
  });

  it("запрашивает объяснение у /colloquium/explain и помечает ответ как ИИ", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, data: { text: "Мембрана — стена с воротами.", provider: "rules" } }));
    vi.stubGlobal("fetch", fetchMock);

    render(<QuestionTrainer question={question} attempts={0} onGraded={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: "Проще" }));

    expect(await screen.findByText("Объяснение ИИ, сверяйтесь с конспектом")).toBeInTheDocument();
    expect(screen.getByText("Мембрана — стена с воротами.")).toBeInTheDocument();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("/api/v1/colloquium/explain");
    expect(JSON.parse(String(init.body))).toMatchObject({ questionId: question.id, level: "simple" });
  });

  it("проверяет задачи с kind task и не падает без сервера", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
    const task = tasks[0];
    const onGraded = vi.fn();

    render(<QuestionTrainer question={task} attempts={0} onGraded={onGraded} />);
    fireEvent.change(screen.getByLabelText("Ответ своими словами"), {
      target: { value: "Потенциал покоя не изменится, а потенциал действия заблокируется полностью" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Проверить" }));

    await waitFor(() => expect(onGraded).toHaveBeenCalled());
    expect(screen.getByText(/Сервер проверки недоступен/)).toBeInTheDocument();
  });
});
