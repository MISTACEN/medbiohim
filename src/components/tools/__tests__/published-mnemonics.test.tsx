import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * У-788, студенческая часть: проверенные мнемоники на /tools → «Мнемоники».
 * Видны только published-записи (approved + проверяющий teacher/admin) —
 * их отдаёт GET /teacher/mnemonics/published; очередь модерации недоступна.
 */

vi.mock("@/lib/api/teacherMnemonics", () => ({
  listPublishedMnemonics: vi.fn(),
}));

import { listPublishedMnemonics } from "@/lib/api/teacherMnemonics";
import { PublishedMnemonics } from "@/components/tools/PublishedMnemonics";

const publishedMock = vi.mocked(listPublishedMnemonics);

beforeEach(() => {
  publishedMock.mockReset();
});

describe("PublishedMnemonics", () => {
  it("показывает проверенные мнемоники с вопросом, текстом и источником", async () => {
    publishedMock.mockResolvedValue({
      ok: true,
      data: {
        items: [
          { id: "m-1", text: "ВОГ — Вода, Огонь, Газ: сверху вода, снизу газ", question: "Водогазоносность", status: "approved", source: "ai", published: true },
          { id: "m-2", text: "Мышцы плеча: БИцепс — двуглавый, значит «би»", status: "approved", source: "user", published: true },
        ],
      },
    } as never);

    render(<PublishedMnemonics />);

    expect(await screen.findByTestId("published-mnemonics")).toBeInTheDocument();
    expect(screen.getByText("Водогазоносность")).toBeInTheDocument();
    expect(screen.getByText(/ВОГ — Вода, Огонь, Газ/)).toBeInTheDocument();
    expect(screen.getByText(/Мышцы плеча/)).toBeInTheDocument();
    expect(screen.getAllByText("проверено")).toHaveLength(2);
    expect(screen.getByText("предложила нейросеть")).toBeInTheDocument();
    expect(screen.getByText("предложение студента")).toBeInTheDocument();
    expect(publishedMock).toHaveBeenCalledTimes(1);
  });

  it("мнемоника без вопроса рисуется без заголовка", async () => {
    publishedMock.mockResolvedValue({
      ok: true,
      data: { items: [{ id: "m-3", text: "Порядок брюшного отдела", status: "approved", published: true }] },
    } as never);

    render(<PublishedMnemonics />);
    expect(await screen.findByText("Порядок брюшного отдела")).toBeInTheDocument();
    expect(screen.queryByRole("heading", { level: 3 })).not.toBeInTheDocument();
  });

  it("пустой список — честное «пока нет проверенных»", async () => {
    publishedMock.mockResolvedValue({ ok: true, data: { items: [] } } as never);

    render(<PublishedMnemonics />);
    expect(await screen.findByText(/Пока нет проверенных мнемоник/)).toBeInTheDocument();
  });

  it("ошибка API (в том числе 401 без входа) — ErrorState с повтором", async () => {
    publishedMock.mockResolvedValue({ ok: false, error: { code: "UNAUTHORIZED", message: "нужен вход" } } as never);

    render(<PublishedMnemonics />);
    expect(await screen.findByRole("button", { name: /Повторить/i })).toBeInTheDocument();
    expect(publishedMock).toHaveBeenCalledTimes(1);
  });
});
