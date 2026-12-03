import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { HistologyAtlas } from "@/components/trainers/HistologyAtlas";

/**
 * B-130: пустой каталог показывал «0 микропрепаратов и 0 электронограмм»,
 * «Показано 0 из 0» и «атлас появится после импорта» — ноль читался как сбой,
 * а что делать студенту, сказано не было.
 */

vi.mock("next/link", () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock("@/lib/api", () => ({
  getTrainerImageUrl: vi.fn(async () => null),
  retryTrainerImage: vi.fn(async () => null),
}));

vi.mock("@/lib/content-api", () => ({
  listTrainerCatalog: vi.fn(async () => ({ ok: true, data: { items: [] } })),
  listPreparationGuides: vi.fn(async () => ({ ok: true, data: { items: [] } })),
  listPreparationStructures: vi.fn(async () => ({ ok: true, data: { items: [] } })),
  listMyPreparations: vi.fn(async () => ({ ok: true, data: { items: [] } })),
}));

const CARD = {
  id: "card-1",
  title: "Нейтрофил",
  tags: ["Неделя 5 · Кровь и соединительная ткань"],
  preparation: { name: "Нейтрофил" },
};

beforeEach(() => vi.clearAllMocks());

describe("Атлас: пустой каталог (B-130)", () => {
  it("вместо нулей и «Показано 0 из 0» называет следующий шаг", async () => {
    render(<HistologyAtlas cards={[]} />);

    expect(await screen.findByText("Атлас пока пуст")).toBeInTheDocument();
    expect(screen.queryByText(/0 микропрепаратов/)).toBeNull();
    expect(screen.queryByText(/Показано/)).toBeNull();
    expect(screen.queryByText(/атлас появится после импорта/)).toBeNull();
    expect(screen.queryByPlaceholderText(/Найти препарат/)).toBeNull();

    const link = screen.getByRole("link", { name: /Разбирать задания диагностикума/ });
    expect(link).toHaveAttribute("href", "/trainers/feed/histology?section=diagnosticum");
    expect(screen.getByText(/Добавить свой снимок/)).toBeInTheDocument();
  });

  it("непустой каталог по-прежнему показывает счётчики и поиск", async () => {
    render(<HistologyAtlas cards={[CARD]} />);

    await waitFor(() => expect(screen.getByText(/1 микропрепаратов/)).toBeInTheDocument());
    expect(screen.getByText(/Показано/)).toBeInTheDocument();
    expect(screen.getByPlaceholderText(/Найти препарат/)).toBeInTheDocument();
    expect(screen.queryByText("Атлас пока пуст")).toBeNull();
  });
});
