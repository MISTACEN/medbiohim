/**
 * B-220/B-221/B-193: у подписей ЭМ не было ни снимка, ни полей редактирования,
 * а шапка ограничивалась «← Админ» с английским путём в аудите. Тест держит
 * снимок, построчный редактор, русские крошки и порядок заголовков H1 → H2.
 */
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const api = vi.hoisted(() => ({
  adminGetTrainerCard: vi.fn(),
  adminUpdateTrainerCard: vi.fn(),
  getTrainerImageUrl: vi.fn(),
}));

vi.mock("@/lib/api", () => ({ getTrainerImageUrl: api.getTrainerImageUrl }));
vi.mock("@/lib/api/admin", () => ({
  adminGetTrainerCard: api.adminGetTrainerCard,
  adminUpdateTrainerCard: api.adminUpdateTrainerCard,
}));

import AdminEmCaptionsPage from "@/app/admin/em-captions/page";

const manifest = {
  source: "test",
  files: [{ file: "Апоптоз.docx", paragraphs: ["Апоптоз", "Ядро сморщено", "Хроматин конденсирован"] }],
  matching: [{ file: "Апоптоз.docx", card_id: "feed-em-1", card_name: "Апоптоз", status: "confirmed" }],
};

beforeEach(() => {
  api.adminGetTrainerCard.mockReset().mockResolvedValue({
    ok: true,
    data: { item: { preparation: { captions: ["Ядро сморщено"] } } },
  });
  api.adminUpdateTrainerCard.mockReset().mockResolvedValue({ ok: true, data: {} });
  api.getTrainerImageUrl.mockReset().mockResolvedValue("https://img.test/em-1.jpg");
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      Promise.resolve(
        new Response(JSON.stringify(manifest), { status: 200, headers: { "content-type": "application/json" } }),
      ),
    ),
  );
});

describe("подписи электронограмм: экран, снимок и правка (B-220/B-221/B-193)", () => {
  it("крошки по-русски и один H1, раздел — H2", async () => {
    render(<AdminEmCaptionsPage />);

    const breadcrumbs = screen.getByRole("navigation", { name: "Хлебные крошки" });
    expect(breadcrumbs).toHaveTextContent("Главная");
    expect(breadcrumbs).toHaveTextContent("Администрирование");
    expect(breadcrumbs).not.toHaveTextContent(/\/\s*admin\b/);

    expect(screen.getByRole("heading", { level: 1, name: /Подписи электронограмм/ })).toBeInTheDocument();
    expect(await screen.findByRole("heading", { level: 2, name: "Карточки и подписи" }, { timeout: 10000 })).toBeInTheDocument();
  }, 20000);

  it("подписи редактируются построчно, снимок появляется после загрузки", async () => {
    render(<AdminEmCaptionsPage />);

    const input = await screen.findByLabelText("Подпись 1 для Апоптоз");
    expect(input).toHaveValue("Ядро сморщено");
    expect(screen.getByText("снимок при загрузке")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Загрузить текущие подписи и снимки/ }));

    const image = await screen.findByAltText("Снимок: Апоптоз");
    expect(image).toHaveAttribute("src", "https://img.test/em-1.jpg");

    fireEvent.change(screen.getByLabelText("Подпись 1 для Апоптоз"), { target: { value: "Ядро пикнотично" } });
    expect(screen.getByRole("button", { name: "Применить изменения (1)" })).toBeEnabled();

    fireEvent.click(screen.getByRole("button", { name: "Применить изменения (1)" }));
    await waitFor(
      () =>
        expect(api.adminUpdateTrainerCard).toHaveBeenCalledWith("feed-em-1", {
          preparation: { captions: ["Ядро пикнотично", "Хроматин конденсирован"] },
        }),
      { timeout: 10000 },
    );
  }, 20000);

  it("в видимом тексте нет литерала {\" \"}", async () => {
    render(<AdminEmCaptionsPage />);
    await screen.findByRole("heading", { level: 2, name: "Карточки и подписи" }, { timeout: 10000 });
    expect(document.body.textContent || "").not.toContain('{" "}');
  }, 20000);
});
