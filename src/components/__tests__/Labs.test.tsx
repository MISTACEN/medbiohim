import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import Labs from "../Labs";

/**
 * B-131: раздел «Лабораторные» не должен выглядеть рабочим, если каталог
 * шаблонов не опубликован. Проверяем честное пустое состояние, а не мёртвую
 * кнопку «Начать».
 */
vi.mock("@/lib/api", () => ({
  api: vi.fn(async () => ({
    ok: true,
    data: {
      items: [],
      available: false,
      note: "Раздел лабораторных готовится: каталог шаблонов ещё не опубликован.",
    },
  })),
}));

vi.mock("@/components/ui/ConfirmDialog", () => ({
  useConfirm: () => ({ confirm: vi.fn(async () => true), dialog: null }),
}));

describe("«Лабораторные» без опубликованного каталога", () => {
  it("объясняет, чего не хватает, и не обещает работ", async () => {
    render(<Labs subject="histology" />);
    expect(await screen.findByText("Раздел лабораторных ещё не наполнен")).toBeInTheDocument();
    expect(screen.getByText(/каталог шаблонов ещё не опубликован/i)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Начать" })).toBeNull();
    expect(screen.queryByText("Доступных лабораторных работ пока нет.")).toBeNull();
  });
});
