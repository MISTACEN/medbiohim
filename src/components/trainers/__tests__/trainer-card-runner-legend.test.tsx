import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { TrainerCardRunner } from "@/components/trainers/TrainerCardRunner";
import type { TrainerFeedPageState } from "@/components/trainers/useTrainerFeedPage";

/**
 * Просмотрщик карточки: эталон подписей — только после ответа, служебные
 * строки легенды («Окраска:», «Дополнительный снимок») в блок не попадают.
 */

function makePage(captions: string[], result: boolean | null) {
  const card = {
    id: "card-1",
    mode_set: "electronogram",
    preparation: {
      name: "Электронограмма",
      stain: "гематоксилин, эозин",
      captions,
    },
    question: { prompt: "Что изображено?", options: [] },
    hotspots: [],
  };
  return {
    queue: [card],
    index: 0,
    card,
    selected: null,
    result,
    busy: false,
    answered: result !== null,
    note: null,
    backToPicker: vi.fn(),
    restartRun: vi.fn(),
    choose: vi.fn(),
    skip: vi.fn(),
    next: vi.fn(),
  } as unknown as TrainerFeedPageState;
}

const captions = [
  "А – альвеола",
  "Окраска: гематоксилин, эозин",
  "Дополнительный снимок",
  "1. капилляр",
];

describe("просмотрщик карточки: «Подписи (эталон)»", () => {
  it("до ответа блок не показывается", () => {
    render(<TrainerCardRunner page={makePage(captions, null)} imageUrl={null} imageLoading={false} />);

    expect(screen.queryByText("Подписи (эталон)")).toBeNull();
    expect(screen.queryByText("альвеола")).toBeNull();
  });

  it("после ответа показывает легенду без служебных строк", () => {
    render(<TrainerCardRunner page={makePage(captions, false)} imageUrl={null} imageLoading={false} />);

    expect(screen.getByText("Подписи (эталон)")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "А — альвеола",
      "1. капилляр",
    ]);
    expect(screen.queryByText(/Окраска/)).toBeNull();
    expect(screen.queryByText(/Дополнительный снимок/)).toBeNull();
  });

  it("список без маркеров остаётся доступным, но тоже без служебного", () => {
    render(
      <TrainerCardRunner
        page={makePage(["Окраска: гематоксилин", "Альвеола", "Капилляр"], true)}
        imageUrl={null}
        imageLoading={false}
      />,
    );

    expect(screen.getByText("Подписи (эталон)")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Альвеола",
      "Капилляр",
    ]);
  });

  it("без подписей блока нет даже после ответа", () => {
    render(<TrainerCardRunner page={makePage(["Окраска: гематоксилин"], true)} imageUrl={null} imageLoading={false} />);
    expect(screen.queryByText("Подписи (эталон)")).toBeNull();
  });
});
