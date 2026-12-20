/**
 * У-039c: превью импорта бонус-набора всегда показывало «в банке: 0».
 * adminListTrainerCards отдаёт плоский элемент {id, name, source_key, ...} без
 * preparation, а список резался до 50 карточек. Тест держит сопоставление по
 * source_key (histology-bonus-<slug>-NN) и по имени, и реальные счётчики.
 */
import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  adminContentManifest: vi.fn(),
  adminListTrainerCards: vi.fn(),
}));

vi.mock("@/lib/api/admin", () => ({
  adminContentManifest: api.adminContentManifest,
  adminListTrainerCards: api.adminListTrainerCards,
}));

import { BonusImportPreview } from "@/components/admin/BonusImportPreview";

const manifest = {
  source: "test",
  totals: { preparations: 3, files: 6, micro: 3 },
  preparations: [
    {
      exam: "1.1",
      slug: "cytology-fat-inclusions",
      name: "Жировые включения",
      images: [
        { role: "label", file: "cytology-fat-inclusions/label.jpg" },
        { role: "micro", file: "cytology-fat-inclusions/shot-01.jpg" },
      ],
    },
    {
      exam: "1.2",
      slug: "ct-tendon",
      name: "Сухожилие",
      images: [
        { role: "label", file: "ct-tendon/label.jpg" },
        { role: "micro", file: "ct-tendon/shot-01.jpg" },
      ],
    },
    {
      exam: "1.3",
      slug: "cytology-mitosis",
      name: "Митоз",
      images: [
        { role: "label", file: "cytology-mitosis/label.jpg" },
        { role: "micro", file: "cytology-mitosis/shot-01.jpg" },
      ],
    },
  ],
};

const flatCards = [
  // В банке — по source_key, имя в карточке другое (как в прод-БД: «Хрящ.тк. …»).
  { id: "feed-bonus-1", name: "Жировые включения (бонус)", source_key: "histology-bonus-cytology-fat-inclusions-01", organ: "Цитология", images: 2 },
  // В банке — по имени, плоский элемент без preparation.
  { id: "feed-bonus-2", name: "Сухожилие", source_key: null, organ: "Соединительная ткань", images: 1 },
  // Чужая карточка банка — не должна ломать и не должна считаться «Митозом».
  { id: "feed-other", name: "Многослойный эпителий", source_key: null, organ: "Эпителий", images: 0 },
];

beforeEach(() => {
  api.adminContentManifest.mockReset().mockResolvedValue({ ok: true, data: { payload: manifest } });
  api.adminListTrainerCards.mockReset().mockResolvedValue({ ok: true, data: { items: flatCards, total: flatCards.length } });
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response("{}", { status: 404 }))));
});

describe("BonusImportPreview: счётчик «в банке» и сопоставление (У-039c)", () => {
  it("2 карточки в банке из 3 → «в банке: 2», «новых: 1»", async () => {
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 2/)).toBeInTheDocument());
    expect(screen.getByText(/новых: 1/)).toBeInTheDocument();
    expect(screen.getAllByText("в банке")).toHaveLength(2);
    expect(screen.getAllByText("нет карточки")).toHaveLength(1);
    // Препарат, найденный только по source_key, отмечен «в банке».
    const fatRow = screen.getByText("Жировые включения").closest("li");
    expect(fatRow).toHaveTextContent("в банке");
    // Препарат без карточки остаётся новым.
    const mitosisRow = screen.getByText("Митоз").closest("li");
    expect(mitosisRow).toHaveTextContent("нет карточки");
  });

  it("плоские карточки без поля preparation не ломают превью", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "feed-1", name: "Митоз", source_key: "histology-bonus-cytology-mitosis-01", organ: "", images: 1 }] },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 1/)).toBeInTheDocument());
    expect(screen.getByText(/новых: 2/)).toBeInTheDocument();
    expect(screen.getByText("Митоз").closest("li")).toHaveTextContent("в банке");
  });

  it("запрашивает список с limit=1000 (максимум сервера)", async () => {
    render(<BonusImportPreview />);
    await waitFor(() => expect(api.adminListTrainerCards).toHaveBeenCalledWith("limit=1000"));
    expect(api.adminContentManifest).toHaveBeenCalledWith("bonus-manifest");
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe("BonusImportPreview: архив, дубли, обрезка списка (У-039d)", () => {
  it("архивная карточка — не «в банке», ряд помечен «в архиве»", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "feed-archived", name: "Сухожилие", source_key: "histology-bonus-ct-tendon-01", organ: "", images: 1, is_archived: true },
          { id: "feed-active", name: "Митоз", source_key: "histology-bonus-cytology-mitosis-01", organ: "", images: 1, is_archived: false },
        ],
        total: 2,
      },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 1/)).toBeInTheDocument());
    expect(screen.getByText(/в архиве: 1/)).toBeInTheDocument();
    expect(screen.getByText(/новых: 1/)).toBeInTheDocument();
    const tendonRow = screen.getByText("Сухожилие").closest("li");
    expect(tendonRow).toHaveTextContent("в архиве");
    expect(tendonRow).not.toHaveTextContent("в банке");
    expect(screen.getByText("Митоз").closest("li")).toHaveTextContent("в банке");
    expect(screen.getByText("Жировые включения").closest("li")).toHaveTextContent("нет карточки");
  });

  it("активная карточка важнее архивной с тем же именем", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "feed-archived", name: "Сухожилие", source_key: "histology-bonus-ct-tendon-01", organ: "", images: 1, is_archived: true },
          { id: "feed-active", name: "Сухожилие (новый снимок)", source_key: "histology-bonus-ct-tendon-02", organ: "", images: 1, is_archived: false },
        ],
        total: 2,
      },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 1/)).toBeInTheDocument());
    expect(screen.queryByText(/в архиве:/)).toBeNull();
    expect(screen.getByText("Сухожилие").closest("li")).toHaveTextContent("в банке");
    expect(screen.getByText("Сухожилие").closest("li")).not.toHaveTextContent("в архиве");
  });

  it("source_key без суффикса -NN тоже матчится", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: {
        items: [{ id: "feed-nosuffix", name: "Другое имя", source_key: "histology-bonus-ct-tendon", organ: "", images: 1, is_archived: false }],
        total: 1,
      },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 1/)).toBeInTheDocument());
    expect(screen.getByText("Сухожилие").closest("li")).toHaveTextContent("в банке");
  });

  it("дубль имени у карточек: счётчик считает различные карточки, а не ряды", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "feed-a", name: "Сухожилие", source_key: null, organ: "", images: 1, is_archived: false },
          { id: "feed-b", name: "Сухожилие", source_key: null, organ: "", images: 1, is_archived: false },
          { id: "feed-fat", name: "Жировые включения", source_key: "histology-bonus-cytology-fat-inclusions-01", organ: "", images: 2, is_archived: false },
        ],
        total: 3,
      },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 2/)).toBeInTheDocument());
    expect(screen.getByText(/новых: 1/)).toBeInTheDocument();
  });

  it("два препарата с одним именем и одна карточка → «в банке: 1»", async () => {
    const twinManifest = {
      ...manifest,
      preparations: [
        { exam: "1.1", slug: "ct-tendon", name: "Сухожилие", images: [{ role: "micro", file: "a.jpg" }] },
        { exam: "1.2", slug: "ct-tendon-2", name: "Сухожилие", images: [{ role: "micro", file: "b.jpg" }] },
      ],
    };
    api.adminContentManifest.mockResolvedValue({ ok: true, data: { payload: twinManifest } });
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: {
        items: [{ id: "feed-tendon", name: "Сухожилие", source_key: null, organ: "", images: 1, is_archived: false }],
        total: 1,
      },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 1/)).toBeInTheDocument());
    expect(screen.getByText(/новых: 0/)).toBeInTheDocument();
    expect(screen.getAllByText("в банке")).toHaveLength(2);
  });

  it("total больше загруженных строк → предупреждение об обрезке списка", async () => {
    api.adminListTrainerCards.mockResolvedValue({
      ok: true,
      data: { items: flatCards, total: 1236 },
    });
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent(/1236/));
    expect(screen.getByRole("status")).toHaveTextContent(/3/);
    expect(screen.getByRole("status")).toHaveTextContent(/обрезан/);
  });

  it("total равен числу загруженных строк → предупреждения нет", async () => {
    render(<BonusImportPreview />);

    await waitFor(() => expect(screen.getByText(/в банке: 2/)).toBeInTheDocument());
    expect(screen.queryByRole("status")).toBeNull();
  });
});
