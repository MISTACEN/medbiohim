import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";

/** У-798: из материала — к связанным карточкам повторения. */
const srsListCards = vi.fn();
vi.mock("@/lib/features-api", () => ({ srsListCards: (...a: unknown[]) => srsListCards(...a) }));

import { MaterialCardsBlock } from "@/components/materials/MaterialCardsBlock";

const card = (i: number) => ({ id: "c-" + i, front: "Вопрос " + i, back: "Ответ " + i, subject: "", subject_slug: "", topic: "", source: "personal", ease: 2.5, interval: 0, reps: 0, due_at: 0, due_in_hours: 0 });

describe("MaterialCardsBlock — карточки по материалу", () => {
  beforeEach(() => srsListCards.mockReset());

  it("запрашивает карточки по source_href материала и показывает список", async () => {
    srsListCards.mockResolvedValue({ ok: true, data: { items: [card(1), card(2)], count: 2 } });
    render(<MaterialCardsBlock materialId="m-1" />);
    expect(await screen.findByTestId("material-cards")).toBeInTheDocument();
    expect(srsListCards).toHaveBeenCalledWith(50, undefined, undefined, undefined, "/materials?open=m-1");
    expect(screen.getByText(/Мои карточки: 2/)).toBeInTheDocument();
    expect(screen.getByText("Вопрос 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Открыть повторение/ }).getAttribute("href")).toBe("/cards");
  });

  it("показывает первые пять и «и ещё N»", async () => {
    srsListCards.mockResolvedValue({ ok: true, data: { items: Array.from({ length: 8 }, (_, i) => card(i + 1)), count: 8 } });
    render(<MaterialCardsBlock materialId="m-1" />);
    await waitFor(() => expect(screen.getByTestId("material-cards")).toBeInTheDocument());
    expect(screen.getByText("Вопрос 5")).toBeInTheDocument();
    expect(screen.queryByText("Вопрос 6")).toBeNull();
    expect(screen.getByText("и ещё 3")).toBeInTheDocument();
  });

  it("карточек нет — блока нет", async () => {
    srsListCards.mockResolvedValue({ ok: true, data: { items: [], count: 0 } });
    render(<MaterialCardsBlock materialId="m-1" />);
    await waitFor(() => expect(srsListCards).toHaveBeenCalled());
    expect(screen.queryByTestId("material-cards")).toBeNull();
  });
});
