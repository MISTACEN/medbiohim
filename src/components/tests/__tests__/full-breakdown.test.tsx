import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";

const mocks = vi.hoisted(() => ({ aiChat: vi.fn(), aiBreakdownGet: vi.fn(), aiBreakdownCreate: vi.fn() }));

vi.mock("@/lib/features-api", () => ({
  aiChat: mocks.aiChat,
  aiCheckAnswer: vi.fn(async () => ({ ok: false })),
  aiBreakdownGet: mocks.aiBreakdownGet,
  aiBreakdownCreate: mocks.aiBreakdownCreate,
}));

vi.mock("@/lib/settings-api", () => ({
  getAccountSettings: async () => ({ ok: false, data: { preferences: {} } }),
}));

vi.mock("@/lib/api", () => ({
  getTrainerImageUrl: async () => null,
}));

// Химический модуль тянет RDKit/WASM — в jsdom он не нужен: проверяем, что
// разбор доехал до панели, а не как рисуется фигура.
vi.mock("@/modules/subjects/submodules/chemistry", () => ({
  ChemRichText: ({ text }: { text: string }) => <div>{text}</div>,
}));

import { ExplainWithAi, buildExplainPrompt } from "@/components/tests/ExplainWithAi";
import {
  BREAKDOWN_SECTIONS,
  BreakdownBody,
  missingBreakdownSections,
  splitBreakdownStructures,
} from "@/components/tests/FullBreakdown";

const ANSWER = [
  "## Что требует задание",
  "Найти заместитель, который ориентирует в мета-положение.",
  "",
  "## Что нужно знать",
  "- Ориентанты I рода направляют в орто/пара, II рода — в мета.",
  "",
  "## Решение по шагам",
  "| шаг | что делаем | почему |",
  "| --- | --- | --- |",
  "| 1 | смотрим эффект | −M тянет плотность из кольца |",
  "",
  "## Почему не другие варианты",
  "| вариант | почему не подходит |",
  "| --- | --- |",
  "| OH | ориентант I рода |",
  "",
  "## Типичная ошибка",
  "Путать −I и −M: у NO₂ работают оба.",
  "",
  "## Проверь себя",
  "Куда ориентирует CF₃? (в мета)",
  "",
  "## Источник",
  "Травень, т. 1, гл. 5",
].join("\n");

function answerWith(content: string) {
  mocks.aiChat.mockResolvedValue({ ok: true, data: { message: { role: "assistant", content }, sources: [] } });
  // По умолчанию серверного кэша нет: тесты без `questionId` идут локальным путём.
  mocks.aiBreakdownGet.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
  mocks.aiBreakdownCreate.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
}

describe("полный разбор: рендер", () => {
  it("вытаскивает структуры из чипов и не оставляет токены в тексте", () => {
    const parsed = splitBreakdownStructures(
      "Кислота: [chem:CC(=O)O|Уксусная кислота]\nСпека фигуры: [chem:smiles=CC size=compact]",
    );
    expect(parsed.tokens).toHaveLength(1);
    expect(parsed.tokens[0].smiles).toBe("CC(=O)O");
    expect(parsed.tokens[0].label).toBe("Уксусная кислота");
    expect(parsed.text).not.toContain("[chem:CC(=O)O");
    // Спека фигуры — не SMILES: она остаётся текстом, а не превращается в пустоту.
    expect(parsed.text).toContain("smiles=CC size=compact");
  });

  it("знает все семь разделов и показывает markdown-таблицы", () => {
    expect(BREAKDOWN_SECTIONS).toHaveLength(7);
    const { container } = render(<BreakdownBody content={ANSWER} />);
    expect(container.querySelector("table")).toBeTruthy();
    expect(container.textContent).toContain("Ориентанты I рода");
    expect(missingBreakdownSections(ANSWER)).toHaveLength(0);
  });

  it("рисует чип электронного эффекта вместо токена", () => {
    const { container } = render(<BreakdownBody content="Нитрогруппа {{eff:no2}} — акцептор." />);
    expect(container.textContent).not.toContain("{{eff:");
    expect(container.textContent).toContain("NO");
  });
});

describe("полный разбор: кнопка и панель", () => {
  it("кнопка стоит рядом с разбором ошибки и открывает сворачиваемую панель", async () => {
    answerWith(ANSWER);
    render(
      <ExplainWithAi
        question="Какой заместитель ориентирует в мета-положение?"
        chosen="OH"
        correct="NO₂"
        options={["OH", "NO₂", "CH₃"]}
      />,
    );
    expect(screen.getByRole("button", { name: /Объяснить · ИИ/ })).toBeTruthy();
    const button = screen.getByRole("button", { name: /Полный разбор/ });
    fireEvent.click(button);

    await waitFor(() => expect(screen.getAllByText(/Что требует задание/).length).toBeGreaterThan(0));

    // В модель ушёл именно режим full — с жёсткой структурой разделов.
    const sent = mocks.aiChat.mock.calls[0][0] as Array<{ role: string; content: string }>;
    expect(sent[0].content).toContain("## Проверь себя");
    expect(sent[0].content).toContain("## Источник");
    expect(sent[0].content).not.toContain("Что требует вопрос");

    fireEvent.click(screen.getByRole("button", { name: /Свернуть/ }));
    expect(screen.queryByText(/Что требует задание/)).toBeNull();
    expect(screen.getByRole("button", { name: /Развернуть/ })).toBeTruthy();
  });

  it("в режиме лестницы вместо «Полный разбор» открывает шаг 1", async () => {
    answerWith(ANSWER);
    const onHintUsed = vi.fn();
    render(
      <ExplainWithAi
        question="Какой заместитель ориентирует в мета-положение?"
        chosen="OH"
        correct="NO₂"
        options={["OH", "NO₂", "CH₃"]}
        ladder
        onHintUsed={onHintUsed}
      />,
    );

    expect(screen.queryByRole("button", { name: /Полный разбор/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Разбор по шагам/ }));

    await waitFor(() => expect(screen.getByTestId("hint-body-1")).toBeTruthy());
    expect(screen.getByTestId("hint-body-1").textContent).toContain("мета-положение");
    expect(onHintUsed).toHaveBeenCalledWith(1);
    // Следующий шаг ещё закрыт: лестница, а не весь разбор сразу.
    expect(screen.queryByTestId("hint-body-2")).toBeNull();
  });

  it("в режиме fullOnly остаётся только «Полный разбор» — ответ верный", () => {
    answerWith(ANSWER);
    render(
      <ExplainWithAi question="Вопрос" correct="A" chosen="A" options={["A", "B"]} fullOnly />,
    );
    expect(screen.getByRole("button", { name: /Полный разбор/ })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Объяснить · ИИ/ })).toBeNull();
  });

  it("ошибку модели показывает в панели, а не молча", async () => {
    mocks.aiChat.mockResolvedValue({ ok: false, error: { status: 429, code: "rate_limited", message: "Слишком много запросов" } });
    render(<ExplainWithAi question="Вопрос" review options={["A", "B"]} />);
    fireEvent.click(screen.getByRole("button", { name: /Полный разбор/ }));
    await waitFor(() => expect(screen.getByText(/Слишком много запросов/)).toBeTruthy());
  });
});

describe("полный разбор: промпт вызывается отдельно от подсказки", () => {
  it("buildExplainPrompt с mode: full и без него дают разные контракты", () => {
    const base = {
      question: "Установите соответствие: эффект → заместитель",
      chosen: "А-1",
      correct: "А-2",
      review: false,
      options: ["−I", "−M"],
    };
    expect(buildExplainPrompt({ ...base, mode: "full" })).toContain("## Решение по шагам");
    expect(buildExplainPrompt(base)).not.toContain("## Решение по шагам");
  });
});

describe("полный разбор: серверный кэш", () => {
  const cached = {
    question_id: "f1e2d3c4-0000-4000-8000-000000000001",
    subject_slug: "chemistry_organic_physical",
    markdown: ANSWER,
    model: "gemini",
    generated_at: "2026-12-02T00:10:00.000Z",
    schema_version: 1,
    cached: true,
  };

  it("берёт готовый разбор с сервера и не зовёт модель", async () => {
    answerWith(ANSWER);
    mocks.aiBreakdownGet.mockResolvedValue({ ok: true, data: cached });
    render(
      <ExplainWithAi
        question="Какой заместитель ориентирует в мета-положение?"
        chosen="OH"
        correct="NO₂"
        options={["OH", "NO₂", "CH₃"]}
        questionId={cached.question_id}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Полный разбор/ }));
    await waitFor(() => expect(screen.getAllByText(/Что требует задание/).length).toBeGreaterThan(0));
    expect(mocks.aiBreakdownGet).toHaveBeenCalledWith(cached.question_id);
    expect(mocks.aiBreakdownCreate).not.toHaveBeenCalled();
    expect(mocks.aiChat).not.toHaveBeenCalled();
  });

  it("при пустом кэше создаёт разбор через POST и показывает его", async () => {
    answerWith("не должно дойти");
    mocks.aiBreakdownGet.mockResolvedValue({ ok: false, error: { code: "NOT_FOUND", message: "нет" } });
    mocks.aiBreakdownCreate.mockResolvedValue({ ok: true, data: { ...cached, cached: false } });
    render(
      <ExplainWithAi
        question="Какой заместитель ориентирует в мета-положение?"
        correct="NO₂"
        options={["OH", "NO₂"]}
        questionId={cached.question_id}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Полный разбор/ }));
    await waitFor(() => expect(screen.getAllByText(/Что требует задание/).length).toBeGreaterThan(0));
    expect(mocks.aiBreakdownCreate).toHaveBeenCalledWith(cached.question_id);
    expect(mocks.aiChat).not.toHaveBeenCalled();
  });

  it("если маршрут недоступен — падает обратно на локальный промпт", async () => {
    answerWith(ANSWER);
    mocks.aiBreakdownGet.mockRejectedValue(new Error("сеть"));
    mocks.aiBreakdownCreate.mockRejectedValue(new Error("сеть"));
    render(
      <ExplainWithAi
        question="Какой заместитель ориентирует в мета-положение?"
        correct="NO₂"
        options={["OH", "NO₂"]}
        questionId={cached.question_id}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: /Полный разбор/ }));
    await waitFor(() => expect(screen.getAllByText(/Что требует задание/).length).toBeGreaterThan(0));
    expect(mocks.aiChat).toHaveBeenCalled();
  });
});
