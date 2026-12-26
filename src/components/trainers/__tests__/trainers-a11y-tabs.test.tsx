import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * B-115/B-118: вкладки — настоящие `role="tab"` с `aria-selected`,
 * `aria-controls` и подписанной панелью; «Свои препараты» активируются
 * кликом по доступному имени, а не только по внутренней иконке.
 * B-125: переключатели количества/типа сообщают выбор через `aria-pressed`
 * или `role="radiogroup"`.
 * B-135: «Общие / Мои» в SRS — кнопки-переключатели с `aria-pressed`.
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/lib/features-api", () => ({
  srsSummary: async () => ({ ok: true, data: { due: 3, total: 10 } }),
  srsDue: async () => ({ ok: true, data: { items: [] } }),
  srsReview: async () => ({ ok: true, data: { summary: { due: 2, total: 10 } } }),
  srsEnsure: async () => ({ ok: true, data: {} }),
  srsAddCard: async () => ({ ok: true, data: { added: 1 } }),
}));

vi.mock("@/lib/content-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content-api")>();
  return {
    ...actual,
    listMyPreparations: async () => ({ ok: true, data: { items: [] } }),
    listTrainerFeed: async () => ({ ok: true, data: { items: [] } }),
    listTrainerCatalog: async () => ({ ok: true, data: { items: [] } }),
    listTrainings: async () => ({ ok: true, data: { items: [] } }),
    listPreparationGuides: async () => ({ ok: true, data: { items: [] } }),
  };
});

// FA6: статистика тренажёра (TrainerStatsCard) подключена во вкладке «Тренажёр».
vi.mock("@/lib/api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/api")>();
  return {
    ...actual,
    getTrainerStats: async () => ({
      ok: true,
      data: {
        summary: { answered: 5, correct: 4, accuracy: 80, cards: 3 },
        by_topic: [{ topic: "Эпителий", attempts: 5, correct: 4, accuracy: 80 }],
        mistakes: [{ card_id: "c-1", topic: "Эпителий" }],
      },
    }),
  };
});

import { SubjectTrainersHub } from "@/components/trainers/SubjectTrainersHub";
import { HistologyTrainerFilters } from "@/components/trainers/HistologyTrainerFilters";

type FiltersProps = Parameters<typeof HistologyTrainerFilters>[0];

function filtersProps(over: Partial<FiltersProps> = {}): FiltersProps {
  return {
    contentType: "all",
    setContentType: vi.fn(),
    labelMode: "without",
    setLabelMode: vi.fn(),
    count: "20",
    setCount: vi.fn(),
    custom: "",
    setCustom: vi.fn(),
    allQuestions: false,
    setAllQuestions: vi.fn(),
    topicsForSetup: ["Тема"],
    selectedTopics: [],
    setSelectedTopics: vi.fn(),
    pickMode: false,
    setPickMode: vi.fn(),
    atlasByTopic: [],
    selectedCardIds: [],
    setSelectedCardIds: vi.fn(),
    error: null,
    working: false,
    onStart: vi.fn(),
    ...over,
  } as FiltersProps;
}

describe("вкладки практики: доступные табы (B-115/B-118)", () => {
  it("каждый таб сообщает выбор и управляемую панель", () => {
    render(<SubjectTrainersHub />);
    const tabs = screen.getAllByRole("tab");
    expect(tabs.length).toBeGreaterThanOrEqual(4);
    for (const tab of tabs) {
      expect(tab).toHaveAttribute("aria-selected");
      expect(tab).toHaveAttribute("aria-controls");
      expect(tab.id).toMatch(/^hub-tab-/);
      // Иконка не должна быть отдельным кликабельным узлом a11y-tree.
      const svg = tab.querySelector("svg");
      expect(svg?.getAttribute("aria-hidden")).toBe("true");
    }
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", tabs.find((tab) => tab.getAttribute("aria-selected") === "true")?.id);
  });

  it("«Свои препараты» активируются по доступному имени таба", async () => {
    render(<SubjectTrainersHub />);
    const tab = screen.getByRole("tab", { name: "Свои препараты" });
    fireEvent.click(tab);
    await waitFor(() => expect(tab).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tabpanel")).toHaveAttribute("aria-labelledby", tab.id);
    // В панели два заголовка «Свои препараты»: шапка раздела и карточка самой
    // формы. Достаточно, что панель отрисовалась с этим содержимым.
    expect(screen.getAllByRole("heading", { name: "Свои препараты" }).length).toBeGreaterThan(0);
  });

  it("стрелки клавиатуры переключают вкладки", async () => {
    render(<SubjectTrainersHub />);
    const trainer = screen.getByRole("tab", { name: "Тренажёр" });
    trainer.focus();
    fireEvent.keyDown(trainer.parentElement as HTMLElement, { key: "ArrowRight" });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Свои препараты" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(document.activeElement?.id).toBe("hub-tab-mine");
  });

  it("SRS: «Общие / Мои» — переключатели с aria-pressed (B-135)", async () => {
    render(<SubjectTrainersHub />);
    fireEvent.click(screen.getByRole("tab", { name: /Карточки SRS/ }));
    const shared = await screen.findByRole("button", { name: "Общие" });
    const personal = screen.getByRole("button", { name: "Мои" });
    expect(shared).toHaveAttribute("aria-pressed", "true");
    expect(personal).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(personal);
    // Во время обновления колоды SrsPanel показывает скелетон, поэтому кнопки
    // перезапрашиваются заново — ссылки на старые узлы не переиспользуем.
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Мои" })).toHaveAttribute("aria-pressed", "true"),
    );
    expect(screen.getByRole("button", { name: "Общие" })).toHaveAttribute("aria-pressed", "false");
  });
});

describe("«Своя серия»: переключатели количества и типа (B-125)", () => {
  it("количество и «Все» сообщают выбор через aria-pressed", () => {
    const setCount = vi.fn();
    const setAllQuestions = vi.fn();
    render(<HistologyTrainerFilters {...filtersProps({ setCount, setAllQuestions })} />);
    const twenty = screen.getByRole("button", { name: "20" });
    expect(twenty).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "10" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Все" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(twenty);
    expect(setCount).toHaveBeenCalledWith("20");
  });

  it("тип и режим ответа — радиогруппы с доступными именами", () => {
    render(<HistologyTrainerFilters {...filtersProps()} />);
    expect(screen.getByRole("radiogroup", { name: "Тип" })).toBeInTheDocument();
    expect(screen.getByRole("radiogroup", { name: "Режим ответа" })).toBeInTheDocument();
    expect(screen.getByRole("radio", { name: "Микропрепараты" })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Своё количество вопросов" })).toBeInTheDocument();
  });

  it("темы — кнопки-переключатели с aria-pressed", () => {
    render(<HistologyTrainerFilters {...filtersProps({ selectedTopics: ["Тема"] })} />);
    expect(screen.getByRole("button", { name: "Тема" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("вкладка «Тренажёр»: личная статистика (FA6)", () => {
  it("под тренажёром показывает «Моя статистика» и deep-link на повтор ошибок", async () => {
    render(<SubjectTrainersHub />);

    expect(await screen.findByRole("heading", { name: /Моя статистика/ })).toBeInTheDocument();
    expect(screen.getByText("точность: 80%")).toBeInTheDocument();
    expect(screen.getByText("ответов: 5")).toBeInTheDocument();
    const retry = screen.getByRole("link", { name: /Повторить ошибки/ });
    expect(retry).toHaveAttribute("href", "/trainers/feed/histology?cards=c-1");
  });
});
