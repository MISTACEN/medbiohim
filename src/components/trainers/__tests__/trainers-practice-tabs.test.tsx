import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

/**
 * B-125: табы режимов внутри «Своей серии» — настоящие tab-кнопки с
 * `aria-controls`, подписанной панелью и клавиатурной навигацией.
 */

vi.mock("next/navigation", () => ({
  useSearchParams: () => new URLSearchParams(""),
}));

vi.mock("@/lib/content-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/content-api")>();
  return {
    ...actual,
    listTrainerFeed: async () => ({ ok: true, data: { items: [] } }),
    listTrainerCatalog: async () => ({ ok: true, data: { items: [] } }),
    listTrainings: async () => ({ ok: true, data: { items: [] } }),
    listPreparationGuides: async () => ({ ok: true, data: { items: [] } }),
  };
});

vi.mock("@/lib/settings-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/settings-api")>();
  return { ...actual, getAccountSettings: async () => ({ ok: false, error: {} }) };
});

import HistologyTrainer from "@/components/trainers/HistologyTrainer";

describe("режимы практики: aria-controls и клавиатура", () => {
  it("таб управляет панелью и переключается стрелками", async () => {
    render(<HistologyTrainer />);
    const cards = await screen.findByRole("tab", { name: "Своя серия" });
    expect(cards).toHaveAttribute("aria-controls", "practice-panel-cards");
    const panel = screen.getByRole("tabpanel");
    expect(panel).toHaveAttribute("aria-labelledby", "practice-tab-complex");

    fireEvent.click(cards);
    await waitFor(() => expect(cards).toHaveAttribute("aria-selected", "true"));
    expect(screen.getByRole("tabpanel")).toHaveAttribute("id", "practice-panel-cards");

    fireEvent.keyDown(cards.parentElement as HTMLElement, { key: "ArrowRight" });
    await waitFor(() =>
      expect(screen.getByRole("tab", { name: "Атлас" })).toHaveAttribute("aria-selected", "true"),
    );
    expect(document.activeElement?.id).toBe("practice-tab-atlas");
  });
});
