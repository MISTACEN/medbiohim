import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { HistologyTrainerFilters } from "@/components/trainers/HistologyTrainerFilters";

/**
 * «Своя серия»: вариант «Подписи (выбор)» появляется, когда у серии есть
 * легенда (или доступность неизвестна), и не ломает прежние режимы.
 */

const legendCard = {
  id: "c1",
  preparation: { name: "Электронограмма", captions: ["А – альвеола", "1. капилляр"] },
};
const plainCard = {
  id: "c2",
  preparation: { name: "Микропрепарат", captions: ["Окраска: гематоксилин"] },
};

type FiltersProps = Parameters<typeof HistologyTrainerFilters>[0];

function props(over: Partial<FiltersProps> = {}): FiltersProps {
  return {
    contentType: "all" as const,
    setContentType: vi.fn(),
    labelMode: "without" as const,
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
    atlasByTopic: [["Тема", [legendCard, plainCard]]] as [string, any[]][],
    selectedCardIds: [] as string[],
    setSelectedCardIds: vi.fn(),
    error: null,
    working: false,
    onStart: vi.fn(),
    ...over,
  } as FiltersProps;
}

const renderFilters = (over: Partial<FiltersProps> = {}) =>
  render(<HistologyTrainerFilters {...props(over)} />);

describe("своя серия: режим «Подписи (выбор)»", () => {
  it("показывает вариант, когда доступность неизвестна (карточки не выбраны)", () => {
    renderFilters();
    expect(screen.getByRole("radio", { name: "Подписи (выбор)" })).toBeInTheDocument();
  });

  it("показывает вариант для выбранной карточки с легендой и выбирает labels", () => {
    const setLabelMode = vi.fn();
    renderFilters({ selectedCardIds: ["c1"], setLabelMode });

    const chip = screen.getByRole("radio", { name: "Подписи (выбор)" });
    fireEvent.click(chip);
    expect(setLabelMode).toHaveBeenCalledWith("labels");
  });

  it("скрывает вариант, если у выбранных карточек легенды нет", () => {
    renderFilters({ selectedCardIds: ["c2"] });
    expect(screen.queryByRole("radio", { name: "Подписи (выбор)" })).toBeNull();
  });

  it("сбрасывает недоступный labels на «Варианты», не трогая manual", () => {
    const setLabelMode = vi.fn();
    renderFilters({ selectedCardIds: ["c2"], labelMode: "labels", setLabelMode });
    expect(setLabelMode).toHaveBeenCalledWith("without");
    expect(screen.getByRole("radio", { name: "Ввод вручную" })).toBeInTheDocument();
  });

  it("прежние режимы на месте: клик по ручному вводу выбирает manual", () => {
    const setLabelMode = vi.fn();
    renderFilters({ setLabelMode });

    fireEvent.click(screen.getByRole("radio", { name: "Ввод вручную" }));
    expect(setLabelMode).toHaveBeenCalledWith("manual");
    expect(screen.getByRole("radio", { name: "Варианты" })).toBeInTheDocument();
  });
});
